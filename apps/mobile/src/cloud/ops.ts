/**
 * Outbox operations: every change made on the phone is applied locally at once and recorded here,
 * then sent to the OCTODEX database when online (offline-first, docs/06-architecture, ADR-003).
 * Ops are idempotent where money is involved (payments carry idempotency_key = payment id).
 */
// due_date is the company's calendar day (features/zone.ts, docs/specs/03 П4b), not the UTC date of the phone; it is the
// day the invoice was made (op.dueDate, set when the op is queued), not the day the op reaches the server
import { deviceKind } from "@/data/deviceKind";
import { withSavedOn, type TheirEstimate } from "@/data/estimateConflict";
import { reminderMeta } from "@/features/invoiceReminders";
import { companyToday } from "@/features/zone";
import { cleanText, TEMPLATE_NAME_MAX } from "@/features/checklist";
import { cleanName } from "@/features/nameAsk";
import { supplierToRow } from "@/features/suppliers";
import { normalizeBarcode, normalizeProductUrl } from "@/features/catalogCard";
import { bySameColumns, poLineToRow, poToRow, lineRowTries, PO_LINE_SNAPSHOT } from "@/features/purchaseOrderRows";
import { JOB_MATERIAL_ANSWER, JOB_MATERIAL_KEY, jobMaterialToRow, type MaterialPart } from "@/features/jobMaterialRecord";
import { poContentIsThere, poHeaderIsThere, poLineIsThere, poLinesAreThere, poOpsAreThere, type PoOnServer, type PoOp } from "@/data/purchaseOrderVersion";
import { linesEditable as poLinesEditable } from "@/features/purchaseOrders";
import { realJob } from "./inspectionBridge";
import { ENGINE_VERSION, bpsFromPpm, jobLineQty, taxRatePpm } from "@octo/estimating-engine";
import type { ExpenseEdit, JobMaterial, Photo, PhotoFail, PurchaseOrder, PurchaseOrderLine, EstimateTemplate, BillingAddress, CalendarEvent, ChecklistItemKind, ChecklistTemplate, NaReason, VisitSettings, MemberPrefs, PushGroup, CustomField, CustomFieldValue, JobLineItem, JobType, CallOutcome, CatalogItem, Company, CompanyContact, CompanyLicense, CustomerStatus, EstimateDoc, ExpenseCategory, PaymentMethod, Person, CancelReason, Property, ServiceCategory, Tag, VisitStep, Supplier, ChangeOrderLine, EstimateBase, EstimateClientAt } from "@/data/types";
import { changesClient } from "@/data/estimateClient";
import type { DocLang } from "@/i18n/translate";
import { assigneeToSend, cleanPayText, COMPANY_STORED_COLUMNS, companyToDb, contactToDb, licenseToDb } from "./companyMap";
import { supabase } from "./client";
import { expenseCategoryToDb, pages } from "./repo";
import { classify } from "@/data/outboxRetry";
import { photoFailOf, storageNotNow, tooBig } from "@/data/photoUpload";
import { companyModulesFromRows, moduleDef, moduleState, moduleUsable } from "@/modules/registry";
import { photoFileUri } from "@/data/photoPath";
import { webPhotosReady } from "@/data/webPhotos";
import { ESTIMATE_IN_TRASH, LEAD_ASSIGNEE_GONE, MODULE_INACTIVE, unknownOp } from "@/data/outboxRetry";
import { withSendablePages } from "@/features/docPages";
import { versionRows } from "./estimateRows";
import { consentArgs, rpcShown } from "./consentShown";
import type { ConsentShown } from "@/data/esign";

/** #5243: whom the person saw, and the op's own id */
export interface SeenClient { customerId?: string; opId?: string }
export type Op =
  /** at: phone time of the step — en_route: visits.en_route_at (П3c); working: visits.work_started_at (#866); older ops have none */
  | { k: "visit.step"; visitId: string; to: VisitStep; at?: string }
  // #1521 `at`: the moment the photo was taken on the phone (its files.taken_at); an op queued by an older build has none — now
  | { k: "photo.add"; id: string; visitId: string; jobId?: string; stage: Photo["kind"]; uri?: string; at?: string }
  | { k: "photo.remove"; id: string }
  /** #4185: a photo moved to another stage on purpose («Перенести в „После“») — only files.stage changes */
  | { k: "photo.stage"; id: string; stage: Photo["kind"] }
  /** #3085: a photo of the client, no visit (files.customer_id); its bytes go the photo's way (uploadPhoto) */
  | { k: "file.add"; id: string; customerId: string; uri?: string; at?: string }
  /** #1431 «Повторить»: the file of a photo the cloud refused, sent again (its files row is already there) */
  | { k: "photo.retry"; id: string; visitId: string; uri: string }
  /** #1558: a receipt's bytes once the phone could prepare them (the files row went with expense.add) */
  | { k: "file.send"; id: string; expenseId: string; uri: string }
  /** the whole list at once — what the app sent before step 14; kept for ops still in old queues (the server's
   *  legacy trigger moves only ticks and new optional items of it into the rows, migration 20261108140000) */
  | { k: "visit.checklist"; visitId: string; checklist: { id: string; label: string; done: boolean }[] }
  /**
   * step 14 (docs/specs/08 §11.3): a tick, a skip, the photos of items of one visit — an UPDATE of the rows only
   * (never an upsert: a tech's write would be checked by the insert policy). `at` — the phone's time of the change; the
   * server takes it only at the tick / skip itself, and writes who. addPhotoId: one photo added to the item's photos on
   * the server (read and merged there — never the phone's whole array: two people adding photos would drop one).
   */
  | { k: "chk.item.set"; visitId: string; itemIds: string[]; done?: boolean; skipped?: boolean; naReason?: NaReason | null; naText?: string | null; addPhotoId?: string; at: string }
  /** a new item of a visit (the office's; a tech's own — always optional) */
  | { k: "chk.item.add"; item: { id: string; visitId: string; position: number; label: string; kind: ChecklistItemKind; required: boolean; hint?: string; templateId?: string; templateName?: string } }
  /** the office edits an item before the visit (§7.4, CH3): only the fields it names; «required» off — the director */
  | { k: "chk.item.edit"; id: string; visitId: string; label?: string; required?: boolean; position?: number }
  /** an item removed (soft: deleted_at, undo 5 s) */
  | { k: "chk.item.remove"; id: string; visitId: string }
  /** «Просмотрено» on the «not done» card (at = null: «Отменить»); the server writes who */
  | { k: "chk.visit.review"; visitId: string; at: string | null }
  /** the photo minimums of the visit's templates, with the snapshot (S4, S9; docs/specs/08 §11.7 №7); null — the company's */
  | { k: "chk.visit.mins"; visitId: string; before: number | null; after: number | null }
  /** an estimate template, whole (owner, admin, office; docs/specs/07 §11); archive = archivedAt */
  /** ifNew: a module's starter (fixed id) — inserted once, never updated over the office's edits (spec 07 §12 №6) */
  | {
      k: "est.template.save"; template: EstimateTemplate; ifNew?: boolean;
      /** the builder's edit (spec 07 §12.7): saved only over this row_version, else «someone changed it first» */
      baseRowVersion?: number;
      /** lines whose cost was wiped (who sees costs): sent as unitCostCents null — the server clears it (T124) */
      clearCosts?: string[];
    }
  /** a checklist template, whole (owner, admin, office) */
  /** ifNew: a module's starter (fixed id) — inserted once, never over the office's edits (another phone added it first) */
  | { k: "chk.template.save"; template: ChecklistTemplate; ifNew?: boolean }
  /** spec 36: a supplier made, changed, archived or restored (the whole row) */
  | { k: "supplier.save"; supplier: Supplier }
  /** #1834: the supplier's purchase tax through the one door (supplier_set_tax); seenBps — the rate the phone saw (a stale one → «changed first») */
  | { k: "supplier.tax"; supplierId: string; taxBps: number | null; seenBps: number | null }
  /** spec 37: a purchase order made or changed (header, its lines, the lines taken out) */
  // #5318: `auto` — the app brought a draft to the job's need, nobody saved the order: only `lines` (changed or new) and the lines taken out go,
  // each only over what the phone saw (`seen`); the order changed on the server meanwhile — nothing goes, the phone reads and counts again.
  // `after` — what another draft must hold before this one is cancelled. `send` — the order went to the supplier: its PDF is made of these lines
  // #5411: `of: "sent"` — an edit (or a cancel) of an order sent already: on a server where it is a draft again it is refused, never a sending
  | { k: "po.save"; order: PurchaseOrder; removedLineIds: string[]; auto?: PoAuto; send?: true; of?: "sent" }
  // #5318 (spec 90 §4.1): a decision about a material of a job, whole (no `save` — it is taken back); `gone` — the records taken out: the
  // one taken back, or older ones the new one takes the place of (their items were merged)
  /** `part` — the only thing changed in the record (jobMaterialToRow); none — the whole record */
  | { k: "job.material"; jobId: string; save?: JobMaterial; gone: JobMaterial[]; part?: MaterialPart }
  /** spec 37: what came, line by line (public.po_receive) */
  | { k: "po.receive"; id: string; lines: { id: string; received: string }[]; rowVersion?: number }
  /** #5411: «Вернуть»: the first sending of the order taken back (public.po_unsend); rowVersion — the order's after that sending */
  | { k: "po.unsend"; id: string; rowVersion: number }
  /** the company's photo rules, whole (owner, admin) */
  | { k: "company.visitSettings"; settings: VisitSettings }
  /** at: when the client signed on the phone — visits.signed_at (#866); an op queued by an older build has none — the send time */
  | { k: "visit.sign"; visitId: string; svg: string; at?: string }
  /** dueDate: the company's day when the invoice was made (offline at 11:50 PM it stays that day); older queued ops have none */
  /** #5089: `parts` — the money goes into more than the rest of the job (a deposit, a stage…): one payment per invoice, `invoiceId` absent
   *  — the rest; `amountCents` is their sum, `paymentId` the first one's. No `parts` — all of it is the rest (as before) */
  | { k: "visit.pay"; visitId: string; jobId: string; customerId: string; invoiceId: string; paymentId: string; amountCents: number; method: PaymentMethod; dueDate?: string; methodLabel?: string; parts?: { paymentId: string; invoiceId?: string; amountCents: number }[] }
  | { k: "lead.reply"; leadId: string }
  | {
      k: "lead.book";
      leadId: string;
      customerId: string;
      contactId: string;
      propertyId: string;
      jobId: string;
      visitId: string;
      name: string;
      phone: string;
      sourceId: string;
      address: string;
      city: string;
      message: string;
      start: string;
    }
  /** S4 (docs/specs/03): an inspection — a visit of the lead at the property, no job; replaces lead.visit (kept for old queues) */
  | { k: "visit.notified"; visitId: string }
  | { k: "visit.inspection"; leadId?: string; propertyId: string; visitId: string; start: string; durationMin: number; techId: string | null; assigneeIds?: string[]; note?: string; scope: string[] }
  /** the office cancels a visit with a reason; S4a / S9a roll the lead / job back when nothing open is left */
  | { k: "visit.cancel"; visitId: string; reason: CancelReason; text?: string; leadBack?: string; jobBack?: string }
  /** #2066 «Клиента нет дома»: the visit's own tech (or the office) at the door — public.visit_no_show (20261117580000) */
  | { k: "visit.noShow"; visitId: string; note?: string; leadBack?: string; jobBack?: string }
  /** the office moves a visit (time, length); the status does not change */
  | { k: "visit.reschedule"; visitId: string; start: string; durationMin: number; allDay?: boolean }
  /** estimate visit for a lead whose client and property already exist (lead.prospect or earlier); replaced by visit.inspection */
  | {
      k: "lead.visit";
      leadId: string;
      customerId: string;
      propertyId: string;
      jobId: string;
      visitId: string;
      start: string;
      durationMin: number;
      techId: string | null;
      scope: string[];
    }
  | { k: "lead.add"; id: string; name: string; phone: string; city: string; address?: string; sourceId: string; message: string; costCents?: number; cols?: Record<string, unknown> }
  /** the whole list of people on a visit (wave П3a, public.assign_visit); userId — old queues with one person */
  | { k: "visit.assign"; visitId: string; userIds?: string[]; userId?: string }
  | {
      k: "estimate.add";
      id: string;
      versionId: string;
      optionId: string;
      customerId: string;
      propertyId: string;
      title: string;
      totalCents: number;
      depositCents?: number;
      marginPct?: string | null;
      lines: { name: string; qty: string; totalCents: number; optional?: boolean }[];
    }
  /** #5243: `customerId` — the client the person saw, `opId` — the op's own id (sent again, it says its first answer): the server sends, signs and
   *  takes the deposit only for him. An op of an older build has neither — the old door */
  | ({ k: "estimate.send"; id: string; token?: string } & SeenClient)
  | {
      k: "estimate.save";
      id: string;
      versionId: string;
      /** #795: the server's version this edit was made from (Estimate.serverVersion); an older one there → refused
       *  (40001 row_version_conflict), never written over. Absent: a new estimate, or an older build's op — only over
       *  what this person wrote last (#5249) */
      base?: EstimateBase;
      /** #5461: the app's own save (a draft counted again), nobody pressed: refused — no card, what the server has stays (outboxRejected) */
      auto?: true;
      /** #5505: the lines were written from this measurement, nobody typed in the estimate: another version there — it stays, no card, and the
       *  measurement is marked as not in it (ModuleDef.behind) */
      drawing?: { module: string; id: string };
      customerId: string;
      propertyId: string;
      /** #5245: the client and the address the estimate had on this phone when the editor opened. The same as above — the person did not change
       *  them: they are not written; another — written with the lines or not at all. Absent: a new estimate, or an older build's op (as before) */
      clientFrom?: EstimateClientAt;
      leadId?: string;
      /** E3: made from this template (version source = 'template'; the server counts the use) */
      templateId?: string;
      title: string;
      /** client-visible content (no costs) */
      doc: EstimateDoc;
      /** line id → unit cost incl. supplier tax (estimate_line_costs, hidden from tech) */
      costs: Record<string, number>;
      /** a sent estimate edited: new line id → the line of the sent version it was copied from (the server copies its
       *  cost to the new line for who cannot write costs — migration 20261108200000, debt 4); absent in older builds */
      linesFrom?: Record<string, string>;
      totalCents: number;
      depositCents: number;
      marginPct: string | null;
      /** #2474: the phone saw the client's signature and the person chose «Сохранить и снять подпись» (#2381) — only then
       *  the cloud save reopens a client-signed estimate; absent in older builds and for any other save */
      fromStatus?: "awaiting_countersign";
      /** #2478: with fromStatus — the option the phone saw the client sign (reopen_signed_estimate); absent in older builds */
      signedOptionId?: string;
    }
  | {
      k: "estimate.approve";
      customerId?: string;
      opId?: string;
      id: string;
      token: string;
      optionId: string;
      addonIds: string[];
      signer: string;
      svg: string;
      channel: "on_site" | "portal";
      /** #5330: which consent the client saw; absent in older builds */
      shown?: ConsentShown;
      jobId: string;
      invoiceId?: string;
      /** on site: the total the client saw — the server refuses another (#1147; an older app's op has none) */
      totalCents?: number;
    }
  /** methodLabel (#4858): the name of an «Other» way — payments.method_label; an older queued op has none */
  | { k: "payment.record"; id: string; invoiceId: string; customerId: string; amountCents: number; method: PaymentMethod; reference?: string; methodLabel?: string; /** #5303: a technician's — his visit of the job (payments_insert_tech) */ visitId?: string }
  | { k: "invoice.issue"; id: string; jobId: string; customerId: string; kind: "progress" | "final"; title: string; totalCents: number; dueDate?: string }
  /** В1-5 (#1107): void a sent invoice without payments, with the reason (owner / admin; the server checks the same) */
  | { k: "invoice.void"; id: string; jobId: string; reason: string; totalCents: number }
  /** #2015 (spec 38 §12): cancel a job — the visits, the unpaid invoices and the job in one server transaction */
  | { k: "job.cancel"; jobId: string; reason: string }
  | { k: "job.schedule"; jobId: string; visitId: string; start: string; end: string; techId: string | null; assigneeIds?: string[]; note?: string; scope: string[]; allDay?: boolean }
  | { k: "company.save"; company: Company; einChanged: boolean; /** the zone was chosen (docs/specs/22 §1.3); absent in older ops */ tzChanged?: boolean;
      /** Р-7: the default lead assignee was chosen in this save; absent in older ops */ assigneeChanged?: boolean;
      /** #5154: the sales tax of new estimates was changed in this save; absent in older ops — not sent */ salesTaxChanged?: boolean }
  | { k: "license.save"; license: CompanyLicense }
  | { k: "license.remove"; id: string }
  | { k: "contact.save"; contact: CompanyContact }
  | { k: "contact.remove"; id: string }
  | {
      k: "lead.prospect";
      leadId: string; customerId: string; contactId: string; propertyId: string;
      name: string; phone: string; email?: string; sourceId: string; address: string; city: string; state?: string; zip?: string;
      /** #5058: the request's language — the new client's main person gets it */
      language?: DocLang;
    }
  /** #4841: the lead goes to a client that already exists (found by phone / email, or chosen) — no new client; `newProperty` when that client has no property to work at */
  | {
      k: "lead.link";
      leadId: string; customerId: string; propertyId: string;
      newProperty?: { address: string; city: string; state?: string; zip?: string };
      /** «Тот же клиент» (the person's own choice): the server then also links an archived / «do not service» client and one the phone did not match */
      byHand?: boolean;
      /** #5152: an archived client the person chose is active again — written here, after the link: a refused link never wakes him */
      activate?: boolean;
    }
  /** #4841 «Не тот клиент?»: the lead with its draft, visit and measurement goes from the client `fromCustomerId` to another one, to a new one
   *  (`newClient`: made on the server from the lead, with this id) or to none (no `toCustomerId`); `moveId` — sent twice, moved once */
  | {
      k: "lead.move";
      leadId: string; moveId: string; fromCustomerId?: string; toCustomerId?: string; propertyId?: string;
      newProperty?: { address: string; city: string; state?: string; zip?: string };
      newClient?: boolean;
    }
  | {
      k: "lead.convert";
      leadId: string; needCustomer: boolean; customerId: string; contactId: string; noteId: string;
      /** none (#5331) — there is no address: no property is made and the lead's own is left alone; an older build always has one */
      propertyId?: string;
      name: string; phone: string; email?: string; sourceId: string; address: string; city: string; state?: string; zip?: string; note: string;
      /** #5058: the request's language — only for a client this op makes (a client the lead has already keeps their own choice) */
      language?: DocLang;
    }
  /** columns of public.leads already in DB names (mapped by the store) */
  /** #5387 `was`: the same columns before the edit — only for the card of a refusal (data/rejectedForm.ts), never sent */
  | { k: "lead.update"; id: string; cols: Record<string, unknown>; was?: Record<string, unknown> }
  // wave 6-2: a call carries its outcome, and may carry the person, minutes and a note (the app never sends a call without an outcome)
  | { k: "lead.touch"; activityId: string; leadId: string; kind: "call" | "sms" | "email" | "marketplace" | "reply"; at: string; outcome?: CallOutcome; contactId?: string; durationMin?: number; note?: string; direction?: "in"; confirmedAt?: string }
  | { k: "lead.open"; id: string; leadId: string; channel: "sms" | "email" | "call" | "marketplace"; at: string; contactId?: string; note?: string; remind?: boolean }
  | { k: "lead.openRemove"; id: string; leadId: string }
  | { k: "activity.message"; activityId: string; subjectType: "customer" | "job"; subjectId: string; at: string; channel: "sms" | "email"; text: string; contactId?: string }
  | { k: "activity.call"; activityId: string; subjectType: "customer" | "job"; subjectId: string; at: string; outcome: CallOutcome; contactId?: string; durationMin?: number; note?: string; direction?: "in" }
  | { k: "invoice.remind"; activityId: string; customerId: string; invoiceId: string; channel: "sms" | "email" | "call"; at: string; confirmedAt?: string }
  | { k: "estimate.remind"; activityId: string; customerId: string; estimateId: string; channel: "sms" | "email"; at: string; confirmedAt?: string }
  | { k: "doc.open"; id: string; docType: "invoice" | "estimate"; docId: string; channel: "sms" | "email" | "call"; at: string }
  | { k: "doc.openRemove"; id: string }
  | { k: "doc.openResolve"; id: string; outcome: "sent" | "later" | "talked" | "no_answer" | "other" | null }
  | { k: "lead.close"; leadId: string; status: "lost" | "declined"; reason: string; text?: string; activityId: string; from: string }
  | { k: "lead.reopen"; leadId: string; activityId: string; from: string }
  | { k: "lead.assign"; leadId: string; userId: string; activityId: string }
  | { k: "lead.cost"; leadId: string; cents: number }
  | { k: "lead.contactSave"; leadId: string; contact: { id: string; name: string; role: string; phone?: string; email?: string } }
  | { k: "lead.contactRemove"; id: string }
  | { k: "task.save"; task: { id: string; subjectType: string; subjectId: string; title: string; dueAt?: string; assigneeId?: string; doneAt?: string; startsAt?: string; endsAt?: string; allDay?: boolean; description?: string } }
  // wave П-2b: events and days off; own fields (owner / admin) and their values (staff)
  | { k: "calendarEvent.save"; event: CalendarEvent; isNew: boolean }
  | { k: "calendarEvent.remove"; id: string }
  /** wave 7б-1: my personal settings in this company (public.set_my_prefs: only for yourself) */
  | { k: "me.prefs"; prefs: MemberPrefs }
  /** #2097: a reason of «Разбор дел» put off until a day (null — back now), for the company */
  | { k: "attention.snooze"; itemId: string; until: string | null }
  /** wave 7б-2: my location consent (public.set_location_consent: only for yourself; on — after the notice) */
  | { k: "me.location"; on: boolean }
  /** step 18 P4b: my push switch of one group (public.set_push_kind: only for yourself, an active member) */
  | { k: "me.pushKind"; kind: PushGroup; enabled: boolean }
  /** #1606: my own name (public.users.full_name: update of the own row only, column grant + users_update) */
  | { k: "me.name"; name: string }
  /** #4901: my language (the app's) — public.users.locale of my own row; the crew's papers are printed in it */
  | { k: "me.locale"; locale: import("@/i18n/translate").DocLang }
  /** spec 33 П15 (C2a): owner / admin switch an add-on module on (the first time — the 7-day trial) or off; its settings
   *  (only while it is active — founder О2; baseRowVersion = the version edited, a newer one is a conflict) */
  | { k: "module.enable"; module: string }
  | { k: "module.disable"; module: string }
  | { k: "module.saveSettings"; module: string; settings: Record<string, unknown>; baseRowVersion: number }
  /** spec 33 П15 C2c: a change of an add-on module, sent by the module's own handler (ModuleDef.ops). coalesceKey: a newer
   *  change with the same key replaces a waiting one in the queue (a drawn line: one write per element, not per move).
   *  made: the ids it creates — later ops that refer to them wait for it (outboxDeps). */
  | { k: "module.op"; module: string; kind: string; payload: Record<string, unknown>; coalesceKey?: string; made?: string[] }
  | { k: "customField.save"; field: CustomField; isNew: boolean }
  | { k: "customFieldValue.save"; value: CustomFieldValue; isNew: boolean }
  | { k: "customFieldValue.remove"; id: string }
  | { k: "source.save"; source: { id: string; name: string; kind: string; phone?: string; email?: string; customerId?: string; note?: string; active: boolean; position?: number } }
  | {
      k: "customer.create";
      customerId: string; contactId: string;
      /** none (#5331) — a client without an address: no property; an older build's op always has one, and what waits behind it needs it */
      propertyId?: string;
      name: string; phone: string; email?: string; sourceId: string; address: string; city: string;
      /** #5046: the language of the client's documents, picked by hand; absent (an older build, not picked) — the company's */
      language?: DocLang;
    }
  // wave П-1: name parts and the address for invoices (billing null = same as the property)
  | {
      k: "customer.update"; id: string; name?: string; phone?: string; email?: string; firstName?: string; lastName?: string; companyName?: string; billing?: BillingAddress | null; taxExempt?: boolean; taxExemptNote?: string; sourceId?: string;
      /** #795 PR-2: the values this edit was made FROM (the editor's opening): a field another phone changed meanwhile → refused
       *  (40001 row_version_conflict), never written over; unchanged fields are not sent. Absent: an older build's op (no check) */
      was?: CustomerWas;
    }
  /** #795 PR-2 `base`: the people list the sheet opened with — another phone's save meanwhile → refused. Absent: no check */
  | { k: "customer.people"; id: string; people: Person[]; base?: Person[] }
  | { k: "lead.people"; id: string; people: Person[]; base?: Person[] }
  | { k: "customer.tags"; id: string; tagIds: string[] }
  | { k: "customer.status"; id: string; status: CustomerStatus; reason?: string; /** #4841: only from this status — «Тот же клиент» takes a client out of the archive, never a «do not service» set meanwhile */ from?: CustomerStatus }
  /** step 17 C3 (docs/specs/04 §13): everything of dropId moves to keepId (public.merge_customers; a repeat changes nothing) */
  | { k: "customer.merge"; keepId: string; dropId: string }
  /** «not a duplicate»: one more id on the card's list (public.mark_not_duplicate; never the whole list — two devices) */
  | { k: "customer.notDup"; id: string; otherId: string }
  | { k: "tag.save"; tag: Tag }
  | { k: "serviceCategory.save"; category: ServiceCategory; isNew: boolean }
  /** #795 PR-3 `was`: the category the phone had — another phone's change meanwhile → refused. Absent: no check */
  | { k: "job.category"; id: string; serviceCategoryId: string | null; was?: { serviceCategoryId: string | null } }
  /** wave 3b (S17): a job without an estimate, one server function (public.create_job; a repeat returns the same job) */
  /** wave 3c (S10): the office closes the job (public.complete_job; a repeat on a closed job changes nothing) */
  | { k: "job.complete"; id: string }
  | { k: "job.create"; id: string; customerId: string; propertyId: string; title: string; description: string | null; jobTypeId: string | null; serviceCategoryId: string | null }
  // wave П-1 (13 §5): description and type of a job; the company's list of job types
  | {
      k: "job.update"; id: string; description?: string | null; jobTypeId?: string | null; taxEnabled?: boolean; taxRateBps?: number; taxRatePpm?: number;
      /** #795 PR-3: the values this edit was made FROM — a field another phone changed meanwhile → refused (40001
       *  row_version_conflict), never written over; unchanged fields are not sent. Absent: an older build's op (no check) */
      was?: JobWas;
    }
  // wave П-2a: tags and own lines of a job (the server counts line and job totals)
  /** #795 PR-3 `base`: the tags the phone had — another phone's change meanwhile → refused. Absent: no check */
  | { k: "job.tags"; id: string; tagIds: string[]; base?: string[] }
  | { k: "jobLine.save"; line: Omit<JobLineItem, "totalCents">; isNew: boolean }
  | { k: "jobLine.remove"; id: string }
  /** «Undo» of a removed line (rule 5) */
  | { k: "jobLine.restore"; id: string }
  | { k: "jobType.save"; jobType: JobType; isNew: boolean }
  | { k: "estimate.category"; id: string; serviceCategoryId: string | null }
  | { k: "property.update"; id: string; address?: string; city?: string }
  /** isNew (#4503): a new address — public.add_property (only an insert: the tech may add one, never change one); none — a save
   *  of one there (or an op of an older build) — the upsert, as before */
  | { k: "property.save"; property: Omit<Property, "gateCode">; isNew?: boolean }
  | { k: "property.gate"; id: string; code: string }
  | { k: "note.add"; id: string; subjectType: string; subjectId: string; body: string; visibility: "team" | "private" }
  | { k: "note.update"; id: string; pinned?: boolean; body?: string; deleted?: boolean }
  /** onlyNew (spec 33 П22.10): «insert, or nothing if this id is there» — a module's items made with a fixed id; a second
   *  phone or a second send never overwrites a price someone already set */
  /**
   * costs: the cost fields this save changed (19 §9) — only these are written; a field left out keeps the server's value
   * (a cache without costs never erases them). No `costs` (an op queued by an older build): no cost field at all (#1958 —
   * its three cached fields would put back a cost changed meanwhile; a cost change queued before the update is not sent),
   * but onlyNew as before (an insert only).
   * costsSeen (#1958 (а)): what the phone had in the same fields before the change — the server writes them only over
   * that (catalog_set_item_costs), else 40001 row_version_conflict and nothing; none (a new item) — as before.
   */
  /** fields (spec 53-0): the item's columns this save changed (catalogItemChange) — an item already on the server gets only
   *  these (PRD 04 §9, merge by field); none (a new item, an op queued by an older build) — the whole row */
  | { k: "catalog.save"; item: CatalogItem; onlyNew?: true; costs?: CatalogCostChange; costsSeen?: CatalogCostChange; fields?: string[] }
  /** #2437: «the markup is the company's» on (or off, with the item's own markupBps; null — none) for these materials,
   *  one step (catalog_set_markup_from_company) */
  | { k: "catalog.markupFromCompany"; ids: string[]; on: boolean; markupBps: number | null; onlyWithoutMarkup?: true }
  /** #2437: the company's markup on materials (company_cost_settings; owner / admin) — the server counts every item «as the company» again */
  | { k: "company.materialMarkup"; bps: number }
  /** #1913 (the price-key spec, §4.6): one price for the whole price group of `itemId` (catalog_set_group_price).
   *  `expected*` — the item's values on the phone before the change: someone else changed them first → 40001
   *  row_version_conflict, nothing written. Costs only for who sees them (absent otherwise). `group` — its priceGroup, for
   *  merging and dropping in the queue. */
  | { k: "catalog.groupPrice"; itemId: string; group: string; priceCents: number; placeholder: boolean;
      costCents?: number | null; vendorTaxBps?: number | null; markupBps?: number | null;
      expectedPriceCents: number; expectedCostCents?: number | null; expectedTaxBps?: number | null; expectedMarkupBps?: number | null }
  /** #2227 (spec 33-price-key §11.5): ONE value of the item's variant property (catalog_set_variant); null data — removed.
   *  One value at a time: two phones writing two colours never erase each other */
  | { k: "catalog.variant"; itemId: string; attr: string; value: string; data: { sku?: string; supplierId?: string; purchaseUnit?: string; packSize?: string } | null }
  | { k: "catalog.remove"; id: string }
  /** #5432: into «Корзина» and back (public.trash_items / trash_restore — the server decides, one reason per record) */
  | { k: "trash.put"; kind: import("@/data/types").TrashKind; ids: string[] }
  | { k: "trash.restore"; kind: import("@/data/types").TrashKind; ids: string[] }
  | { k: "notice.read"; ids: string[] }
  /** sent: the estimate was already sent when the client signed on the phone (#1126; an older app's op has none);
   *  totalCents: the total the client saw — the server refuses another (#1147; an older app's op has none) */
  /** …`versionId` (#5381): the version on the phone — another one with the same total is refused too (hint estimate_version_changed) */
  | ({ k: "estimate.sign"; id: string; svg: string; signer?: string; sent?: boolean; totalCents?: number; versionId?: string; shown?: ConsentShown } & SeenClient)
  /* ---- wave E2a: the company signs; the client link can be revoked (docs/specs/07 §2.2 А, Б) ---- */
  | ({ k: "estimate.countersign"; id: string; svg?: string; memberSignatureId?: string; jobId?: string; invoiceId?: string } & SeenClient)
  | { k: "estimate.revoke"; id: string }
  /* ---- «Доп. работы» (spec 82 §4.3–§4.4, #3131): the server counts the amount and refuses another; rowVersion — the
   *  server's last answer (absent only while this phone's own save of it is still queued) ---- */
  | { k: "co.save"; id: string; jobId: string; lines: ChangeOrderLine[]; reason?: string; expectedCents: number; rowVersion?: number }
  | { k: "co.approve"; id: string; jobId: string; method: "manual" | "on_site"; svg?: string; consent?: boolean; shown?: ConsentShown; expectedCents: number; rowVersion?: number }
  | { k: "co.delete"; id: string; jobId: string }
  /* #3131 В2 (server 20261117890000): the client's link — draft → sent (send_change_order, the token comes from the server),
   * the office ends it (sent → draft), the client's «no» by phone (sent → declined, the reason on one line ≤ 1000) */
  | { k: "co.send"; id: string; jobId: string }
  | { k: "co.revoke"; id: string; jobId: string }
  | { k: "co.decline"; id: string; jobId: string; reason?: string }
  /* ---- wave E2b-1 ---- */
  | { k: "estimate.decline"; id: string; text: string }
  | { k: "estimate.reopen"; id: string; reason: string; /** #2478: the option the phone saw the client sign; absent in older builds */ signedOptionId?: string }
  /* ---- wave E2b-2 ---- */
  | { k: "member.signature"; id: string; userId: string; svg: string; name: string; title?: string }
  | { k: "member.update"; id: string; title?: string; hisNumber?: string; canSignContracts?: boolean }
  | {
      k: "estimate.deposit";
      /** #5243: with it the server compares `customerId`; an op of an older build has none */
      opId?: string;
      id: string;
      jobId: string;
      invoiceId: string;
      paymentId: string;
      method: PaymentMethod;
      /** #4858: the name of an «Other» way */
      methodLabel?: string;
      customerId: string;
      propertyId: string;
      title: string;
      totalCents: number;
      depositCents: number;
      /** the company's day the deposit invoice was made (see visit.pay) */
      dueDate?: string;
    }
  | { k: "invoice.pay"; invoiceId: string; paymentId: string; customerId: string; amountCents: number; method: PaymentMethod; methodLabel?: string }
  /** #1538: receiptFileId + receiptUri — the receipt's files row, then its bytes (an older op has neither: as before) */
  /** #2009: a corrected expense — only the fields that change (`set`) and what each held when the screen opened (`was`): a field
   *  another phone changed meanwhile → refused (row_version_conflict), never written over (as job.update, #795) */
  | { k: "expense.update"; id: string; set: ExpenseEdit; was: ExpenseEdit }
  | { k: "expense.add"; id: string; jobId: string | null; vendor: string; category: ExpenseCategory; amountCents: number; receiptFileId?: string; receiptUri?: string; at?: string;
      /** #5387: the receipt's original while the phone has not prepared it (#1558) — named for the card of a refusal, never sent */
      receiptRaw?: string };

export interface OutboxItem {
  id: string;
  op: Op;
  at: string;
  tries: number;
  error?: string;
}


/**
 * An answer of the server that is not «done», with its HTTP status and its code (PostgREST / Postgres), so the outbox
 * can tell a refusal from «try later» (src/data/outboxRetry.ts; review #244). Status 0 — no answer at all.
 */
export class ServerError extends Error {
  override name = "ServerError";
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    /** the server's hint (e.g. row_version_conflict — outboxRetry.classify reads it before the code) */
    readonly hint?: string,
  ) {
    super(message);
  }
}
/** A refusal that will not change on retry (permission, constraint, a broken row): counted, dropped after the tries. */
export class PermanentError extends ServerError {
  override name = "PermanentError";
}
/** #5432: «Корзина» took some of the pack and not these — each with its own reason (`trash_<reason>`); the store makes a card of each */
export class TrashRefusal extends PermanentError {
  constructor(
    readonly no: readonly { id: string; hint: string }[],
    /** a part of a long pack refused whole (no rights): one card for all of it, not hundreds */
    readonly whole: readonly string[] = [],
    why?: ServerError,
  ) {
    // «refused» is a failure of the moment: while there is one the pack is asked again (what is in «Корзина» already answers «ok»)
    const hint = why ? why.hint : (no.find((r) => r.hint === "trash_refused")?.hint ?? no[0]!.hint);
    super(why?.message ?? `trash: ${hint}`, why?.status ?? 409, why?.code ?? "23514", hint);
  }
}
/** public.trash_items / trash_restore take no more at once */
const TRASH_PACK = 500;

/** is the company's module active on the server now (= app.module_active)? undefined — the read failed */
async function moduleActiveOnServer(companyId: string, module: string): Promise<boolean | undefined> {
  try {
    // one row (company, module key is unique); read() throws on a failed request → «not known»
    const { data } = await read(supabase.from("company_modules").select("module_key, enabled, trial_ends_at, paid_until, settings, row_version").eq("company_id", companyId).eq("module_key", module).maybeSingle());
    // the phone's clock may run ahead of the server's: near the trial's end judge it 10 minutes late, so another refusal
    // is never read as «not active» (then it stays a plain refusal — review M5a)
    const row = companyModulesFromRows(data ? [data as Record<string, unknown>] : [])[module];
    if (moduleUsable(moduleState(row, Date.now() - 10 * 60_000).access)) return true;
    if (!row?.enabled) return false;
    // #2410: switched on, the term over — the developer's company has none (app.module_active reads the same flag). A
    // server before the column: no flag, as before; any other failed read — not known (the queue keeps the changes, rule 6)
    return read(supabase.from("companies").select("developer_account").eq("id", companyId).maybeSingle()).then(
      (r) => (r.data as { developer_account?: unknown } | null)?.developer_account === true,
      (e: { code?: string }) => (e?.code === "42703" || e?.code === "PGRST204" ? false : undefined),
    );
  } catch {
    return undefined;
  }
}

/** the sign-in expired (401 / PGRST301): renew it quietly before the outbox tries again (review #244) */
export async function renewSession(): Promise<void> {
  await supabase.auth?.refreshSession?.().catch(() => {});
}

/**
 * #1147: the client's signature on the device goes with the total the client saw (the server refuses another: 22023,
 * hint estimate_total_mismatch — the client signs again). A server without that door yet (PostgREST «no such function»,
 * PGRST202) and an older op without the total: the door without it, as before.
 */
async function rpcWithTotal(fn: string, args: Record<string, unknown>, totalCents: number | undefined) {
  if (totalCents === undefined) return supabase.rpc(fn, args);
  const r = await supabase.rpc(fn, { ...args, p_total_cents: totalCents });
  return r.error?.code === "PGRST202" ? supabase.rpc(fn, args) : r;
}

/** #5243: the door that compares the client (`args` besides the estimate, the client and the op's id); a server before 20261226160000 (until #5246), or an op of an older build — `old` */
async function forClient(fn: string, op: { id: string } & SeenClient, args: Record<string, unknown>, old: () => PromiseLike<RpcAnswer>): Promise<RpcAnswer> {
  if (!op.customerId || !op.opId) return old();
  const r = await supabase.rpc(fn, { p_estimate_id: op.id, p_customer_id: op.customerId, p_op_id: op.opId, ...args });
  return r.error?.code === "PGRST202" ? old() : r;
}
/** #5330: …with the consent the client saw; a server before 20261226330000 has the same door without the two — then `old`, as before */
async function forClientSigned(fn: string, op: { id: string; shown?: ConsentShown } & SeenClient, args: Record<string, unknown>, old: () => PromiseLike<RpcAnswer>): Promise<RpcAnswer> {
  const plain = () => forClient(fn, op, args, old);
  return op.shown ? forClient(fn, op, { ...args, ...consentArgs(op.shown) }, plain) : plain();
}
type RpcAnswer = { error: { message: string; code?: string; hint?: string } | null; status?: number };

async function run(p: PromiseLike<{ error: { message: string; code?: string; hint?: string } | null; status?: number }>) {
  const { error, status } = await p;
  if (!error) return;
  // «someone else changed it first» (40001 + hint row_version_conflict, module_save_settings): a retry never helps —
  // the server's «no», the queue drops it and reads the truth (spec 33 П15.3); a plain 40001 is a serialization retry
  const permanent = error.code ? /^(42|23|22|P0)/.test(error.code) || error.hint === "row_version_conflict" : false;
  if (permanent) throw new PermanentError(error.message, status, error.code, error.hint);
  throw new ServerError(error.message, status, error.code, error.hint);
}

/**
 * A read inside an op: a failed request (dropped connection, server error) is not «no row» — it stops the op through
 * run(), like a failed write, so nothing is written on a guess (second deposit invoice, second primary contact, a locked
 * version edited as open). supabase-js gives `{ data: null, error }` here, not an exception.
 */
async function read<R extends { error: { message: string; code?: string } | null; status?: number }>(p: PromiseLike<R>): Promise<R> {
  const r = await p;
  await run(Promise.resolve({ error: r.error, status: r.status }));
  return r;
}

/** #4841: a lead with no client yet, or with this one (a repeat of the op) */
const freeOrHis = (customerId: string) => `customer_id.is.null,customer_id.eq.${customerId}`;

/** people on a new visit: the same server function as «Назначить» (nobody → nothing to send) */
async function assignPeople(visitId: string, ids: string[]) {
  if (ids.length) await run(supabase.rpc("assign_visit", { p_visit_id: visitId, p_user_ids: ids }));
}

/** the columns of one chk.item.set (only what the op says; the server sets who and keeps the time after the change) */

/** #4858: the name of an «Other» way as the server takes it (payments.method_label: only with other, one line, 1–40, no
 *  invisible characters) — nothing for any other method or an empty name, so an op never fails the server's check */
export function cleanMethodLabel(method: PaymentMethod, label: string | undefined): string | undefined {
  if (method !== "other" || !label) return undefined;
  return cleanPayText(label, 40) || undefined;
}
/** a direct insert: the column only when there is a name (an older server without the column is not asked for it) */
export const methodLabelToDb = (method: PaymentMethod, label: string | undefined) => {
  const v = cleanMethodLabel(method, label);
  return v ? { method_label: v } : {};
};
/** a server door (record_visit_payment / record_estimate_deposit): p_method_label only when there is a name */
export const methodLabelArg = (method: PaymentMethod, label: string | undefined) => {
  const v = cleanMethodLabel(method, label);
  return v ? { p_method_label: v } : {};
};

export function chkItemPatch(op: Extract<Op, { k: "chk.item.set" }>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (op.done !== undefined) {
    row.done = op.done;
    if (op.done) row.done_at = op.at;
  }
  if (op.skipped !== undefined) {
    row.skipped = op.skipped;
    if (op.skipped) {
      row.na_at = op.at;
      row.na_reason = op.naReason ?? null;
      row.na_text = cleanText(op.naText ?? "") || null;
    }
  }
  return row;
}

/** a template → its row (docs/specs/08 §3.1; server checklist_templates) */
export function templateToDb(t: ChecklistTemplate, companyId: string): Record<string, unknown> {
  return {
    id: t.id, company_id: companyId, name: cleanText(t.name, TEMPLATE_NAME_MAX),
    items: t.items.map((i) => ({ id: i.id, label: cleanText(i.label), kind: i.kind, required: i.required, ...(cleanText(i.hint) ? { hint: cleanText(i.hint) } : {}) })),
    applies_every_visit: t.appliesTo.everyVisit, applies_visit_kinds: t.appliesTo.visitKinds, applies_catalog_item_ids: t.appliesTo.catalogItemIds,
    min_photos_before: t.minPhotosBefore ?? null, min_photos_after: t.minPhotosAfter ?? null,
    module_key: t.module ?? null, archived_at: t.archivedAt ?? null,
  };
}

/** an estimate template → its row (server estimate_templates). The doc carries unitCostCents only for who sees costs
 *  (toTemplateDoc): the server moves them to estimate_template_line_costs and keeps a line's cost when the key is absent. */
export function estimateTemplateToDb(t: EstimateTemplate, companyId: string, clearCosts: readonly string[] = []): Record<string, unknown> {
  const wipe = new Set(clearCosts);
  const doc = t.costs || wipe.size
    ? {
        ...t.doc,
        options: t.doc.options.map((o) => ({
          ...o,
          lines: o.lines.map((l) => (t.costs?.[l.id] !== undefined ? { ...l, unitCostCents: t.costs[l.id] } : wipe.has(l.id) ? { ...l, unitCostCents: null } : l)),
        })),
      }
    : t.doc;
  return { id: t.id, company_id: companyId, name: cleanText(t.name, TEMPLATE_NAME_MAX), doc, module_key: t.module ?? null, archived_at: t.archivedAt ?? null };
}
async function saveEstimateTemplate(t: EstimateTemplate, c: string, o: { ifNew?: boolean; baseRowVersion?: number; clearCosts?: string[] } = {}) {
  // module_key only on insert (no update grant, an upsert would send it in the update too): insert if new (a retry or
  // another phone's insert does nothing), then the update of what may change
  const row = estimateTemplateToDb(t, c, o.clearCosts);
  const { module_key: _m, id: _id, company_id: _c, ...upd } = row;
  await run(ins("estimate_templates", row));
  // a starter: the insert only — another phone added it first and the office may have edited it since
  if (o.ifNew) return;
  if (o.baseRowVersion !== undefined) {
    // the builder's edit: over the version it was opened on, or nothing — then «someone changed it first» (never a retry)
    const { data, error, status } = await supabase.from("estimate_templates").update(upd).eq("id", t.id).eq("company_id", c).eq("row_version", o.baseRowVersion).select("id");
    if (error) return run(Promise.resolve({ error, status }));
    if (!data?.length) throw new PermanentError("the template was changed on another phone", 409, "40001", "row_version_conflict");
    return;
  }
  return run(supabase.from("estimate_templates").update(upd).eq("id", t.id).eq("company_id", c));
}

/** Insert by client-made id; a retry after a partial failure does not duplicate rows (ON CONFLICT DO NOTHING). */
function ins(table: string, row: Record<string, unknown>) {
  return supabase.from(table).upsert(row, { onConflict: "id", ignoreDuplicates: true });
}

const JOB_PATH = ["draft", "scheduled", "in_progress", "completed"];
async function advanceJob(jobId: string, to: "scheduled" | "in_progress" | "completed") {
  if (!realJob(jobId)) return;
  const { data } = await read(supabase.from("jobs").select("status").eq("id", jobId).maybeSingle());
  let cur = (data?.status as string | undefined) ?? "draft";
  let i = JOB_PATH.indexOf(cur);
  const target = JOB_PATH.indexOf(to);
  while (i >= 0 && i < target) {
    i += 1;
    cur = JOB_PATH[i]!;
    await run(supabase.from("jobs").update({ status: cur }).eq("id", jobId));
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Source id of the company. Ops queued by older builds carried the source name ("Thumbtack") — resolve those by name. */
async function sourceRef(companyId: string, op: { sourceId?: string; source?: string }): Promise<string> {
  const v = op.sourceId ?? op.source ?? "";
  if (UUID.test(v)) return v;
  // #4368: no source chosen — none (null in the row), never «Website» or the first one guessed. An older build always sends one.
  if (!v.trim()) return "";
  // every source of the company, page by page (they grow with imports and marketplaces; PostgREST gives ≤ 1000 at once)
  const rows = await pages<{ id: string; name: string }>(() => supabase.from("lead_sources").select("id, name").eq("company_id", companyId), [{ col: "id" }]).catch(
    (e: unknown) => {
      // a dropped connection is not «the company has no sources»: the op waits and is retried. A refusal keeps the old
      // way (the lead is saved without a source) — dropping the whole lead after MAX_TRIES would lose more.
      if (classify(e) !== "refusal") throw e;
      return [] as { id: string; name: string }[];
    },
  );
  const name = v.replace(/^src-/, "").toLowerCase();
  return (rows.find((r) => r.name.toLowerCase() === name) ?? rows.find((r) => r.name === "Website") ?? rows[0])?.id ?? "";
}

/** the files row already records its upload (#1557); a read that fails throws — the op waits, nothing marked on a guess */
async function uploadRecorded(fileId: string): Promise<boolean> {
  const { data } = await read(supabase.from("files").select("upload_status, storage_key").eq("id", fileId).maybeSingle());
  return data?.upload_status === "uploaded" && !!data?.storage_key;
}

/**
 * a photo's bytes to Storage and its files row marked; shared with modules (a measurement's photo, spec 33 П21.10).
 * The storage's «no» marks the photo failed and says why (#1431): null — taken. No network or the server's «not now»
 * throws: the op stays in the queue and the upload is tried again (upsert: true).
 */
export async function uploadPhoto(companyId: string, fileId: string, uri: string): Promise<PhotoFail | null> {
  const failed = async (why: PhotoFail) => {
    // #1557: a repeat after a lost answer (the file then gone, too big or refused) — the row already records the upload:
    // taken, not «not uploaded» (a stored file is written by nobody again)
    if (await uploadRecorded(fileId)) return null;
    await run(supabase.from("files").update({ upload_status: "failed" }).eq("id", fileId));
    return why;
  };
  let blob: Blob;
  try {
    // #1523: a web photo of an earlier page is read from IndexedDB — its address revived first
    if (uri.startsWith("blob:")) await webPhotosReady();
    blob = await (await fetch(photoFileUri(uri))).blob(); // #786: a kept photo's path re-rooted to this run's folder
  } catch {
    // the photo is gone from the phone: nothing to send again
    return failed("gone");
  }
  // over the bucket's limit: the storage would refuse it — not 25 MB sent for nothing (#1430)
  if (tooBig(blob.size)) return failed("tooBig");
  try {
    const key = `${companyId}/${fileId}.jpg`;
    const { error } = await supabase.storage.from("files").upload(key, blob, { contentType: blob.type || "image/jpeg", upsert: true });
    if (error) throw error;
    await run(supabase.from("files").update({ storage_key: key, upload_status: "uploaded", mime: blob.type || "image/jpeg", size: blob.size }).eq("id", fileId));
    return null;
  } catch (e) {
    // only a refusal marks the photo failed
    if (classify(e) !== "refusal" || storageNotNow(e)) throw e;
    return failed(photoFailOf(e));
  }
}

/** task.save → the time columns (wave П-2b); an end without a start is not sent (the server refuses it) */
/** the columns of an outgoing event: the outcome and minutes of a call in meta, the person, the note as the body (20 §3).
 *  No key of money in meta: a technician does not read such an entry (#5146), so the server would refuse his insert */
export function callCols(op: { at: string; outcome?: CallOutcome; contactId?: string; durationMin?: number; note?: string; direction?: "in"; confirmedAt?: string }): Record<string, unknown> {
  const meta: Record<string, string> = {};
  if (op.outcome) meta.outcome = op.outcome;
  if (op.confirmedAt) meta.confirmed_at = op.confirmedAt;
  if (op.durationMin && op.durationMin > 0) meta.duration_min = String(Math.round(op.durationMin));
  return {
    // #4530: the client's call we missed comes in (the server moves the lead's last_inbound_at, t61); anything else is ours
    direction: op.direction === "in" ? "in" : "out", at: op.at, meta,
    // a person the app made up for an old client / lead (`<id>-main`) is not a contact row: never sent (20 §3)
    ...(op.contactId && !op.contactId.endsWith("-main") ? { contact_id: op.contactId } : {}),
    ...(op.note?.trim() ? { body: op.note.trim() } : {}),
  };
}

export function taskTimeCols(t: { startsAt?: string; endsAt?: string; allDay?: boolean; description?: string }) {
  return {
    starts_at: t.startsAt ?? null, ends_at: t.startsAt ? t.endsAt ?? null : null, all_day: !!t.allDay, description: t.description?.trim() || null,
  };
}

/** customer.update → the customers columns it changes (wave П-1: first / last / company name, billing_address_*) */
export function customerCols(op: Extract<Op, { k: "customer.update" }>): Record<string, string | boolean | null> {
  const cols: Record<string, string | boolean | null> = {};
  if (op.name !== undefined) cols.display_name = op.name;
  if (op.firstName !== undefined) cols.first_name = op.firstName.trim() || null;
  if (op.lastName !== undefined) cols.last_name = op.lastName.trim() || null;
  if (op.companyName !== undefined) cols.company_name = op.companyName.trim() || null;
  // wave 4: the source changed in the client form; a cloud source is always a uuid (repo.ts), a demo name never reaches here
  if (op.sourceId !== undefined && UUID.test(op.sourceId)) cols.lead_source_id = op.sourceId;
  if (op.taxExempt !== undefined) cols.tax_exempt = op.taxExempt;
  if (op.taxExemptNote !== undefined) cols.tax_exempt_note = op.taxExemptNote.trim() || null;
  if (op.billing !== undefined) {
    const b = op.billing;
    Object.assign(cols, {
      billing_address_line1: b?.line1.trim() || null, billing_address_line2: b?.line2?.trim() || null, billing_address_unit: b?.unit?.trim() || null,
      billing_address_city: b?.city.trim() || null, billing_address_state: b?.state?.trim() || null, billing_address_zip: b?.zip?.trim() || null,
    });
  }
  return cols;
}

/** #795 PR-2: the client's fields as the editor opened them (the same fields customer.update changes, phone / email aside) */
export type CustomerWas = Pick<Extract<Op, { k: "customer.update" }>, "name" | "firstName" | "lastName" | "companyName" | "billing" | "taxExempt" | "taxExemptNote" | "sourceId">;

/**
 * #795 PR-2: what update_customer_checked gets — the columns this edit changes (`set`) and what each held when the editor
 * opened (`was`). A column the edit leaves as it was is not sent at all: another phone's edit of it stays (no conflict, no
 * write over). The main contact's phone / email go unchecked (no editor sends them with a `was`). Pure: test/opsCustomerBase.
 */
export function customerChecked(op: Extract<Op, { k: "customer.update" }>): { set: Record<string, string | boolean | null>; was: Record<string, string | boolean | null> } {
  const cols = customerCols(op);
  const before = customerCols({ k: "customer.update", id: op.id, ...op.was });
  const set: Record<string, string | boolean | null> = {};
  const was: Record<string, string | boolean | null> = {};
  for (const [k, v] of Object.entries(cols)) {
    const w = before[k] ?? null;
    if (w === v) continue;
    set[k] = v;
    was[k] = w;
  }
  if (op.phone !== undefined) set.phone = op.phone || null;
  if (op.email !== undefined) set.email = op.email || null;
  return { set, was };
}

/** #795 PR-3: a job's fields as the phone had them before the edit (the same fields job.update changes) */
export type JobWas = Pick<Extract<Op, { k: "job.update" }>, "description" | "jobTypeId" | "taxEnabled" | "taxRateBps" | "taxRatePpm">;

/** job.update → the jobs columns it changes */
export function jobCols(op: Extract<Op, { k: "job.update" }>): Record<string, string | boolean | number | null> {
  const cols: Record<string, string | boolean | number | null> = {};
  if (op.description !== undefined) cols.description = op.description?.trim() || null;
  if (op.jobTypeId !== undefined) cols.job_type_id = op.jobTypeId;
  if (op.taxEnabled !== undefined) cols.tax_enabled = op.taxEnabled;
  if (op.taxRateBps !== undefined) cols.tax_rate_bps = op.taxRateBps;
  // #1219: the rate in ppm when set (the server writes its basis points); a rate in basis points only (an older
  // queued change, «Отменить» back to a job without ppm) says ppm is gone — the server keeps a ppm it is not told
  // about while the basis points stay the same (888 for 8.875 % and 8.88 %)
  if (op.taxRatePpm !== undefined) cols.tax_rate_ppm = op.taxRatePpm;
  else if (op.taxRateBps !== undefined) cols.tax_rate_ppm = null;
  return cols;
}

/**
 * #795 PR-3: what update_job_checked gets — the columns that change against what they held before the edit, each with that
 * value. A column the edit leaves as it was is not sent: another phone's edit of it stays. Pure: test/opsJobBase.test.ts.
 */
export function jobSetWas(cols: Record<string, string | boolean | number | null>, before: Record<string, string | boolean | number | null>) {
  const set: Record<string, string | boolean | number | null> = {};
  const was: Record<string, string | boolean | number | null> = {};
  for (const [k, v] of Object.entries(cols)) {
    const w = before[k] ?? null;
    if (w === v) continue;
    set[k] = v;
    was[k] = w;
  }
  // the rate is two columns: ppm goes with the basis points it had, even unchanged — another phone's rate written in basis
  // points only (an older build) is then a conflict, never recounted away by the server's ppm → bps (code-reviewer №1)
  if ("tax_rate_ppm" in set && "tax_rate_bps" in cols && !("tax_rate_bps" in set)) {
    set.tax_rate_bps = cols.tax_rate_bps!;
    was.tax_rate_bps = before.tax_rate_bps ?? null;
  }
  return { set, was };
}

/** #2009: the hint of an expense's edit the server does not allow (REJECT_REASONS: the card's words) */
const EXPENSE_NOT_ALLOWED = "expense_not_allowed";
/** #2009: expense.update → the expenses columns; a field that is not in the edit is not sent */
export function expenseCols(e: ExpenseEdit): Record<string, string | number | null> {
  const cols: Record<string, string | number | null> = {};
  if (e.jobId !== undefined) cols.job_id = realJob(e.jobId);
  if (e.vendor !== undefined) cols.vendor = e.vendor;
  if (e.category !== undefined) cols.category = expenseCategoryToDb[e.category];
  if (e.amountCents !== undefined) cols.amount_cents = e.amountCents;
  return cols;
}

/** #795 PR-3: the checked write; undefined — a server before that migration (PGRST202): the caller writes as before */
async function jobChecked(id: string, cols: Record<string, string | boolean | number | null>, before: Record<string, string | boolean | number | null>) {
  const { set, was } = jobSetWas(cols, before);
  if (!Object.keys(set).length) return { result: undefined };
  const checked = await supabase.rpc("update_job_checked", { p_job_id: id, p_set: set, p_was: was });
  if (checked.error?.code === "PGRST202") return undefined;
  return { result: await run(Promise.resolve(checked)) };
}

/** #795 PR-2: a people save with the list it was made from (3 arguments); a server before that migration (PGRST202) — as before */
async function savePeople(fn: "save_customer_people" | "save_lead_people", args: Record<string, string | Person[]>, base: Person[] | undefined) {
  if (base) {
    const checked = await supabase.rpc(fn, { ...args, p_base: base });
    if (checked.error?.code !== "PGRST202") return run(Promise.resolve(checked));
  }
  return run(supabase.rpc(fn, args));
}

/** what a sent op tells the phone back: a photo's file refused by the cloud, or taken (#1431) */
/** what the queue tells the phone back: a visit photo's file taken or refused (#1431); an expense's receipt (#1538) */
export type PoAuto = { jobId: string; lines: string[]; seen: PurchaseOrderLine[]; after?: { orderId: string; note?: string; neededOn?: string } };
export type OpResult = {
  /** #5318: the draft on the server is not the one the phone counted from: read it and count the job's drafts again */
  recount?: { jobId: string };
  photo?: { id: string; failed: PhotoFail | null };
  receipt?: { expenseId: string; failed: PhotoFail | null };
  /** #795: an estimate saved — the version the server has now (the next save of this phone is checked against it) */
  estimate?: { id: string; base: EstimateBase };
};

/**
 * #1521: a photo's (a receipt's) files.taken_at is the moment it was taken on the phone, not the moment the queue sent it
 * (a photo taken offline at 9:00 and sent at 17:00 says 9:00). An op from an older build carries no `at` — the send time,
 * as before (rule 16 for phones whose queue is already there); a broken value is never sent.
 */
export const takenAt = (at: unknown): string => (typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : new Date().toISOString());

/** `later` — the ops on the same purchase order waiting behind this one (#5257: after a reload several go again) */
export async function applyOp(op: Op, companyId: string, userId: string, later: readonly PoOp[] = []): Promise<OpResult | void> {
  const c = companyId;
  switch (op.k) {
    case "visit.step": {
      // «on the way» carries the phone time; an op queued by an older build has none — the server notes now() (migration 20261105360000)
      if (op.to === "en_route") return run(supabase.from("visits").update(op.at ? { status: op.to, en_route_at: op.at } : { status: op.to }).eq("id", op.visitId));
      if (op.to === "on_site") return run(supabase.from("visits").update({ status: op.to }).eq("id", op.visitId));
      if (op.to === "working") return run(supabase.from("visits").update({ work_started_at: op.at ?? new Date().toISOString() }).eq("id", op.visitId));
      // an inspection ends on site: completed (S10); a job visit with nothing to pay ends here too
      if (op.to === "done") return run(supabase.from("visits").update({ status: "completed" }).eq("id", op.visitId).eq("status", "on_site"));
      return;
    }
    case "file.add": {
      await run(ins("files", { id: op.id, company_id: c, kind: "photo", customer_id: op.customerId, taken_at: takenAt(op.at) }));
      if (op.uri) return { photo: { id: op.id, failed: await uploadPhoto(c, op.id, op.uri) } };
      return;
    }
    case "photo.add": {
      await run(
        ins("files", { id: op.id, company_id: c, kind: "photo", visit_id: op.visitId, job_id: realJob(op.jobId), stage: op.stage, taken_at: takenAt(op.at) }),
      );
      if (op.uri) return { photo: { id: op.id, failed: await uploadPhoto(c, op.id, op.uri) } };
      return;
    }
    case "photo.retry":
      return { photo: { id: op.id, failed: await uploadPhoto(c, op.id, op.uri) } };
    case "file.send":
      return { receipt: { expenseId: op.expenseId, failed: await uploadPhoto(c, op.id, op.uri) } };
    case "photo.remove":
      return run(supabase.from("files").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "photo.stage":
      // files_update: the author of the row (the tech who took it) or the office; no trigger reads `stage` (#4185)
      return run(supabase.from("files").update({ stage: op.stage }).eq("id", op.id));
    case "visit.checklist":
      return run(supabase.from("visits").update({ checklist: op.checklist }).eq("id", op.visitId));
    case "chk.item.set": {
      if (!op.itemIds.length) return;
      const row = chkItemPatch(op);
      if (op.addPhotoId) {
        // the photos of one item: what the server has now + this one (a retry adds nothing twice)
        const { data } = await read(supabase.from("visit_checklist_items").select("photo_ids").eq("visit_id", op.visitId).eq("id", op.itemIds[0]!).maybeSingle());
        const now = ((data as { photo_ids?: string[] | null } | null)?.photo_ids ?? []).filter((x) => x !== op.addPhotoId);
        row.photo_ids = [...now, op.addPhotoId].slice(-20);
      }
      return run(supabase.from("visit_checklist_items").update(row).eq("visit_id", op.visitId).in("id", op.itemIds));
    }
    case "chk.item.add": {
      const it = op.item;
      return run(
        ins("visit_checklist_items", {
          id: it.id, company_id: c, visit_id: it.visitId, position: it.position, label: cleanText(it.label), kind: it.kind, required: it.required,
          hint: cleanText(it.hint) || null, template_id: it.templateId ?? null, template_name: cleanText(it.templateName, TEMPLATE_NAME_MAX) || null,
        }),
      );
    }
    case "chk.item.edit": {
      const row: Record<string, unknown> = {};
      const label = op.label === undefined ? "" : cleanText(op.label);
      if (label) row.label = label;
      if (op.required !== undefined) row.required = op.required;
      if (op.position !== undefined) row.position = Math.max(0, Math.min(100000, Math.round(op.position)));
      if (!Object.keys(row).length) return;
      return run(supabase.from("visit_checklist_items").update(row).eq("id", op.id).eq("visit_id", op.visitId));
    }
    case "chk.item.remove":
      return run(supabase.from("visit_checklist_items").update({ deleted_at: new Date().toISOString() }).eq("id", op.id).eq("visit_id", op.visitId));
    case "chk.visit.review":
      return run(supabase.from("visits").update({ checklist_reviewed_at: op.at }).eq("id", op.visitId));
    case "chk.visit.mins": {
      const r = await supabase.from("visits").update({ checklist_min_photos_before: op.before, checklist_min_photos_after: op.after }).eq("id", op.visitId);
      // a server before migration 20261108150000 has no such columns: the minimums stay on the phone, the queue goes on
      if (r.error && (r.error.code === "PGRST204" || r.error.code === "42703")) return;
      return run(Promise.resolve(r));
    }
    case "est.template.save":
      return saveEstimateTemplate(op.template, c, { ifNew: op.ifNew, baseRowVersion: op.baseRowVersion, clearCosts: op.clearCosts });
    case "po.save":
      if (op.auto) {
        const { jobId } = op.auto;
        // the server keeps the lines of an order being received or closed: between two requests it became one — nobody typed this change
        return saveDraftChange(op.order, op.removedLineIds, op.auto, c, userId).catch((e: unknown): OpResult => {
          if (!isOrderClosed(e)) throw e;
          return { recount: { jobId } };
        });
      }
      return savePurchaseOrder(op, c, userId, later);
    // #5318: one statement — the decision and the records it replaces, all or none. On the row's own key: a repeat, or
    // another phone's decision about the same material, is the same row (the last one wins)
    case "job.material": {
      const at = new Date().toISOString();
      // his own taken back: only that — the record goes when it holds no answer (another phone's may be there)
      const back = op.part === "own" && !op.save;
      const rows = [
        ...(op.save ? [jobMaterialToRow(op.save, c, null, op.part)] : []),
        ...op.gone.map((m) => {
          if (!back) return jobMaterialToRow(m, c, at);
          const { deleted_at: _d, ...row } = jobMaterialToRow({ ...m, ownQty: "0", skipped: false, skipQty: undefined }, c, null, "own");
          return row;
        }),
      ];
      const put = (rs: Record<string, unknown>[]) => supabase.from("job_materials").upsert(rs, { onConflict: JOB_MATERIAL_KEY });
      const r = await put(rows);
      // a server before 20261226440000: the decision without the answers (they are asked again)
      const old = r.error && (r.error.code === "PGRST204" || r.error.code === "42703") && rows.some((x) => JOB_MATERIAL_ANSWER.some((k) => k in x));
      await run(old ? put(rows.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !(JOB_MATERIAL_ANSWER as readonly string[]).includes(k))))) : Promise.resolve(r));
      if (!back) return;
      for (const m of op.gone) {
        const of = () => supabase.from("job_materials").update({ deleted_at: at }).eq("company_id", c).eq("job_id", m.jobId).eq("item_id", m.catalogItemId)
          .eq("variant_attr", m.variant?.attr ?? "").eq("variant_value", m.variant?.value ?? "").eq("own_qty", 0).eq("skipped", false);
        await run(old ? of() : of().is("ordered_basis", null).is("need_by", null).is("skip_qty", null));
      }
      return;
    }
    case "catalog.groupPrice": {
      const { error, status } = await supabase.rpc("catalog_set_group_price", {
        p_item_id: op.itemId, p_price_cents: op.priceCents, p_placeholder: op.placeholder,
        p_cost_cents: op.costCents ?? null, p_tax_bps: op.vendorTaxBps ?? null, p_markup_bps: op.markupBps ?? null,
        p_expected_price_cents: op.expectedPriceCents,
        p_expected_cost_cents: op.expectedCostCents ?? null, p_expected_tax_bps: op.expectedTaxBps ?? null, p_expected_markup_bps: op.expectedMarkupBps ?? null,
      });
      return run(Promise.resolve({ error, status }));
    }
    case "catalog.variant": {
      const { error, status } = await supabase.rpc("catalog_set_variant", { p_item: op.itemId, p_attr: op.attr, p_value: op.value, p_data: op.data });
      return run(Promise.resolve({ error, status }));
    }
    case "po.receive": {
      const { error, status } = await supabase.rpc("po_receive", {
        p_po_id: op.id, p_lines: op.lines.map((l) => ({ id: l.id, received: Number(l.received) })),
        ...(op.rowVersion !== undefined ? { p_row_version: op.rowVersion } : {}),
      });
      // #5257: refused for the order's state, but it is this very marking that made it (its answer was lost) — done
      if (error && op.rowVersion !== undefined && ["po_stale", "po_received_office", "po_not_open"].includes(error.hint ?? "")) {
        const now = await orderOnServer(op.id, c);
        if (now && poOpsAreThere([op, ...later], now, c, userId)) return;
      }
      return run(Promise.resolve({ error, status }));
    }
    case "po.unsend": {
      const { error, status } = await supabase.rpc("po_unsend", { p_po_id: op.id, p_row_version: op.rowVersion });
      // sent again after it from this very queue, and that answer was lost: this one was done before
      if (error?.hint === "po_unsend_stale" && later.length) {
        const now = await orderOnServer(op.id, c);
        const at = Date.parse(String(now?.row.sent_at ?? ""));
        if (now && (poOpsAreThere([op, ...later], now, c, userId) || later.some((x) => x.k === "po.save" && Date.parse(x.order.sentAt ?? "") === at))) return;
      }
      return run(Promise.resolve({ error, status }));
    }
    case "supplier.save":
      return run(supabase.from("suppliers").upsert(supplierToRow(op.supplier, c), { onConflict: "id" }));
    case "supplier.tax": {
      const { error, status } = await supabase.rpc("supplier_set_tax", { p_supplier: op.supplierId, p_tax_bps: op.taxBps, p_seen_bps: op.seenBps });
      return run(Promise.resolve({ error, status }));
    }
    case "chk.template.save":
      return run(supabase.from("checklist_templates").upsert(templateToDb(op.template, c), { onConflict: "id", ...(op.ifNew ? { ignoreDuplicates: true } : {}) }));
    case "catalog.markupFromCompany":
      return run(supabase.rpc("catalog_set_markup_from_company", { p_item_ids: op.ids, p_on: op.on, p_markup_bps: op.markupBps, p_only_without_markup: !!op.onlyWithoutMarkup }));
    case "company.materialMarkup":
      return run(supabase.from("company_cost_settings").upsert({ company_id: c, material_markup_bps: op.bps }, { onConflict: "company_id" }));
    case "company.visitSettings":
      return run(supabase.from("companies").update({ visit_settings: op.settings }).eq("id", c));
    case "visit.sign":
      return run(supabase.from("visits").update({ signed_at: op.at ?? new Date().toISOString(), signature_svg: op.svg }).eq("id", op.visitId));
    case "visit.pay":
      // one server function (#757, audit B-02 / B-05 / A-17): the tech may not insert an invoice himself, and the job may
      // already have its final invoice — the server picks the invoice, counts the amount and completes the visit. An old
      // queued visit.pay (it inserted the invoice and the payment itself) goes here too. The job is not moved: «На месте»
      // starts it (visit trigger), the office closes it (complete_job) — S10
      return run(supabase.rpc("record_visit_payment", { p_visit_id: op.visitId, p_invoice_id: op.invoiceId, p_payment_id: op.paymentId, p_method: op.method, p_due_date: op.dueDate ?? null, p_expected_cents: op.amountCents, ...methodLabelArg(op.method, op.methodLabel),
        ...(op.parts ? { p_parts: op.parts.map((x) => ({ payment_id: x.paymentId, amount_cents: x.amountCents, ...(x.invoiceId ? { invoice_id: x.invoiceId } : {}) })) } : {}) }));
    case "lead.reply":
      // older queued op: "I replied" — the activity trigger records the first response
      return run(ins("activities", { company_id: c, subject_type: "lead", subject_id: op.leadId, kind: "reply", direction: "out" }));
    case "lead.book": {
      const src = await sourceRef(c, op);
      await run(ins("customers", { id: op.customerId, company_id: c, display_name: op.name, lead_source_id: src || null }));
      await run(ins("contacts", { id: op.contactId, company_id: c, customer_id: op.customerId, name: op.name, phone: op.phone, is_primary: true }));
      await run(supabase.from("customers").update({ primary_contact_id: op.contactId }).eq("id", op.customerId));
      await run(
        ins("properties", { id: op.propertyId, company_id: c, customer_id: op.customerId, address_line1: op.address || op.city || "—", address_city: op.city || "—", stories: 1 }),
      );
      // an inspection is a visit of the lead at the property, without a job (as visit.inspection, 20261105280000); the app
      // inserts no job any more (17-job §12.1, 20261107040000) — op.jobId of an old queue is not used
      const end = new Date(new Date(op.start).getTime() + 45 * 60000).toISOString();
      await run(
        ins("visits", {
          id: op.visitId, company_id: c, lead_id: op.leadId, property_id: op.propertyId, kind: "inspection", starts_at: op.start, ends_at: end, scope: op.message ? [op.message] : [],
        }),
      );
      // the status apart from the client: a lead another phone has moved meanwhile (#4841) keeps its client, and is booked all the same
      await run(supabase.from("leads").update({ customer_id: op.customerId, property_id: op.propertyId }).eq("id", op.leadId).or(freeOrHis(op.customerId)));
      return run(supabase.from("leads").update({ status: "inspection_scheduled" }).eq("id", op.leadId));
    }
    case "visit.inspection": {
      const end = new Date(new Date(op.start).getTime() + op.durationMin * 60000).toISOString();
      await run(ins("visits", { id: op.visitId, company_id: c, lead_id: op.leadId ?? null, property_id: op.propertyId, kind: "inspection", starts_at: op.start, ends_at: end, scope: op.scope, notes: op.note ?? null }));
      // the lead first, the people last: a refused assignment must not leave the lead behind (security check of П3a)
      if (op.leadId) {
        await run(supabase.from("leads").update({ first_response_at: op.start < new Date().toISOString() ? op.start : new Date().toISOString(), first_response_kind: "manual" }).eq("id", op.leadId).is("first_response_at", null));
        await run(supabase.from("leads").update({ status: "inspection_scheduled" }).eq("id", op.leadId).in("status", ["new", "contacted", "qualified"]));
      }
      return assignPeople(op.visitId, op.assigneeIds ?? (op.techId ? [op.techId] : []));
    }
    case "visit.cancel":
      // one server function for S4a / S9a (migration 20261105300000): the cancel and the roll-backs in one transaction;
      // a repeat after a partial failure changes nothing
      return run(supabase.rpc("cancel_visit", { p_visit_id: op.visitId, p_reason: op.reason, p_text: op.text ?? null }));
    case "visit.noShow":
      // one server function: the no-show, who and when, and the roll-backs (S4a / S9a); a repeat from the queue changes nothing
      return run(supabase.rpc("visit_no_show", { p_visit_id: op.visitId, p_note: op.note ?? null }));
    case "job.cancel":
      // public.cancel_job (migration 20261117570000): rights, the same refusals as the guard, the visits and invoices of the job;
      // a repeat on a cancelled job changes nothing
      return run(supabase.rpc("cancel_job", { p_job: op.jobId, p_reason: op.reason }));
    case "visit.notified":
      // the time is the server's (t07_visit_notified_stamp sets now()); any non-null value only marks «told»
      return run(supabase.from("visits").update({ customer_notified_at: new Date(0).toISOString() }).eq("id", op.visitId));
    case "visit.reschedule": {
      const end = new Date(new Date(op.start).getTime() + op.durationMin * 60000).toISOString();
      // all_day is sent always by this version (false clears it); the server keeps it only on whole days (t03_visit_all_day)
      return run(supabase.from("visits").update({ starts_at: op.start, ends_at: end, all_day: !!op.allDay }).eq("id", op.visitId));
    }
    case "lead.visit": {
      // the same as lead.book: an inspection without a job (17-job §12.1); op.jobId of an old queue is not used
      const end = new Date(new Date(op.start).getTime() + op.durationMin * 60000).toISOString();
      await run(ins("visits", { id: op.visitId, company_id: c, lead_id: op.leadId, property_id: op.propertyId, kind: "inspection", starts_at: op.start, ends_at: end, scope: op.scope }));
      // upsert: a replay after a partial failure must not die on unique (visit_id, user_id)
      if (op.techId) await run(supabase.from("visit_assignees").upsert({ company_id: c, visit_id: op.visitId, user_id: op.techId }, { onConflict: "visit_id,user_id", ignoreDuplicates: true }));
      // booking a visit is an answer to the client (same as the app); only the first one counts
      await run(supabase.from("leads").update({ first_response_at: op.start < new Date().toISOString() ? op.start : new Date().toISOString(), first_response_kind: "manual" }).eq("id", op.leadId).is("first_response_at", null));
      // only an open lead before "estimate sent" moves to "inspection scheduled"
      return run(supabase.from("leads").update({ status: "inspection_scheduled" }).eq("id", op.leadId).in("status", ["new", "contacted", "qualified"]));
    }
    case "lead.add": {
      const src = await sourceRef(c, op);
      await run(
        ins("leads", {
          id: op.id, company_id: c, source_id: src || null, contact_name: op.name, phone: op.phone,
          address_text: [op.address, op.city].filter(Boolean).join(", "), message: op.message,
          ...(op.cols ?? {}),
        }),
      );
      if (op.costCents) await run(supabase.from("lead_costs").upsert({ lead_id: op.id, company_id: c, cost_cents: op.costCents }, { onConflict: "lead_id" }));
      return;
    }
    case "lead.update":
      return run(supabase.from("leads").update(op.cols).eq("id", op.id));
    case "lead.touch":
      // the server sets first_response_at and moves new → contacted (trigger on activities)
      // an unanswered call / voicemail only counts an attempt (meta.outcome, migration 20261104130000)
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "lead", subject_id: op.leadId, kind: op.kind, ...callCols(op) }));
    case "lead.open":
      // #5646: only «a window was opened» — no activity, so the server counts no reply
      return run(ins("lead_opens", { id: op.id, company_id: c, lead_id: op.leadId, channel: op.channel, opened_at: op.at, contact_id: op.contactId ?? null, body: op.note?.slice(0, 4000) ?? null, remind: op.remind ?? false }));
    case "lead.openRemove":
      return run(supabase.from("lead_opens").delete().eq("id", op.id).eq("company_id", c));
    case "activity.message":
      // wave 6-3: an SMS / email opened in the phone's app, on a client or a job (RLS: like a call); the text is the body
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: op.subjectType, subject_id: op.subjectId, kind: op.channel, ...callCols({ at: op.at, contactId: op.contactId, note: op.text }) }));
    case "activity.call":
      // wave 6-2: a call on a client or a job (RLS: staff; a tech only on the job of his visit, with that job's person)
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: op.subjectType, subject_id: op.subjectId, kind: "call", ...callCols(op) }));
    case "invoice.remind":
      // S20 (wave 8): a reminder is an outgoing event in the client's feed, linked to the invoice by meta (no migration: check and RLS allow it)
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "customer", subject_id: op.customerId, kind: op.channel, direction: "out", at: op.at, meta: { ...reminderMeta(op.invoiceId, op.channel), ...(op.confirmedAt ? { confirmed_at: op.confirmedAt } : {}) } }));
    case "estimate.remind":
      // #2802: «Напомнить» of a sent estimate — the same outgoing event in the client's feed, linked to the estimate by meta (no
      // migration: the activities check and RLS take it as the invoice's); «Без ответа N дн» counts from it (features/estimateRemind.ts)
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "customer", subject_id: op.customerId, kind: op.channel, direction: "out", at: op.at, meta: { estimateId: op.estimateId, reminder: "1", ...(op.confirmedAt ? { confirmed_at: op.confirmedAt } : {}) } }));
    // #5646 PR 2: «only a window was opened» of a document; the server sets the author and the time of the answer
    case "doc.open":
      return run(ins("doc_opens", { id: op.id, company_id: c, invoice_id: op.docType === "invoice" ? op.docId : null, estimate_id: op.docType === "estimate" ? op.docId : null, channel: op.channel, opened_at: op.at }));
    case "doc.openRemove":
      return run(supabase.from("doc_opens").delete().eq("id", op.id).eq("company_id", c));
    case "doc.openResolve":
      return run(supabase.from("doc_opens").update({ outcome: op.outcome }).eq("id", op.id).eq("company_id", c));
    case "lead.close":
      await run(supabase.from("leads").update({ status: op.status, lost_reason: op.reason, lost_reason_text: op.text ?? null }).eq("id", op.leadId));
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "lead", subject_id: op.leadId, kind: "status", meta: { from: op.from, to: op.status, reason: op.reason } }));
    case "lead.reopen":
      await run(supabase.from("leads").update({ status: "contacted", lost_reason: null, lost_reason_text: null }).eq("id", op.leadId));
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "lead", subject_id: op.leadId, kind: "status", meta: { from: op.from, to: "replied" } }));
    case "lead.assign":
      await run(supabase.from("leads").update({ assigned_to: op.userId }).eq("id", op.leadId));
      return run(ins("activities", { id: op.activityId, company_id: c, subject_type: "lead", subject_id: op.leadId, kind: "assigned", meta: { to: op.userId } }));
    case "lead.cost":
      return run(supabase.from("lead_costs").upsert({ lead_id: op.leadId, company_id: c, cost_cents: op.cents }, { onConflict: "lead_id" }));
    case "lead.people":
      // all people of a lead in one transaction (migration 20261105120000); the lead caches the main phone / email
      return savePeople("save_lead_people", { p_lead_id: op.id, p_people: op.people }, op.base);
    // older queued ops (before L2 part 2): the migration copied lead_contacts once, so these still land somewhere readable
    case "lead.contactSave":
      return run(
        supabase.from("lead_contacts").upsert(
          { id: op.contact.id, company_id: c, lead_id: op.leadId, name: op.contact.name, role: op.contact.role, phone: op.contact.phone ?? null, email: op.contact.email ?? null },
          { onConflict: "id" },
        ),
      );
    case "lead.contactRemove":
      return run(supabase.from("lead_contacts").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "task.save":
      return run(
        supabase.from("tasks").upsert(
          {
            id: op.task.id, company_id: c, subject_type: op.task.subjectType, subject_id: op.task.subjectId, title: op.task.title,
            due_at: op.task.dueAt ?? null, assignee_id: op.task.assigneeId ?? null, done_at: op.task.doneAt ?? null, // done_by: the server (S26, 20261107060000)
            ...taskTimeCols(op.task),
          },
          { onConflict: "id" },
        ),
      );
    case "calendarEvent.save": {
      const x = op.event;
      const cols = {
        kind: x.kind, user_id: x.userId ?? null, title: x.title?.trim() || null, description: x.description?.trim() || null,
        starts_at: x.startsAt, ends_at: x.endsAt, all_day: x.allDay,
      };
      return run(op.isNew ? ins("calendar_events", { id: x.id, company_id: c, ...cols }) : supabase.from("calendar_events").update(cols).eq("id", x.id));
    }
    case "me.prefs":
      return run(supabase.rpc("set_my_prefs", { p_company_id: c, p_plan_show_done: op.prefs.planShowDone }));
    case "attention.snooze":
      return run(supabase.rpc("snooze_attention", { p_company_id: c, p_item_id: op.itemId, p_until: op.until }));
    case "me.location":
      return run(supabase.rpc("set_location_consent", { p_company_id: c, p_on: op.on }));
    case "me.name":
      return run(supabase.from("users").update({ full_name: cleanName(op.name) }).eq("id", userId));
    case "me.locale":
      // only the three languages the base takes (its check); anything else is never sent
      if (op.locale !== "en" && op.locale !== "es" && op.locale !== "ru") return;
      return run(supabase.from("users").update({ locale: op.locale }).eq("id", userId));
    case "me.pushKind":
      return run(supabase.rpc("set_push_kind", { p_company_id: c, p_kind: op.kind, p_enabled: op.enabled }));
    case "module.enable":
      return run(supabase.rpc("module_enable", { p_company_id: c, p_module_key: op.module }));
    case "module.disable":
      return run(supabase.rpc("module_disable", { p_company_id: c, p_module_key: op.module }));
    case "module.op": {
      const handler = moduleDef(op.module)?.ops;
      // an app without the module (an older version, a module removed): the server would get nothing it knows — a try
      if (!handler) throw new PermanentError(`no handler for ${op.module}.${op.kind}`, 400, "22023");
      try {
        return await handler({ kind: op.kind, payload: op.payload }, { companyId: c, userId, run });
      } catch (e) {
        // RLS says 42501 both for «not allowed» and for «the module is not active» (founder О2): after a refusal read the
        // module's row — not active → module_inactive, and the queue drops this module's waiting changes at once instead of
        // five tries each (spec 33 П21.1). A failed read says nothing: the refusal stays as it was.
        if (classify(e) === "refusal" && (await moduleActiveOnServer(c, op.module)) === false)
          throw new PermanentError(`module ${op.module} is not active`, 403, "42501", MODULE_INACTIVE);
        throw e;
      }
    }
    case "module.saveSettings":
      return run(supabase.rpc("module_save_settings", { p_company_id: c, p_module_key: op.module, p_settings: op.settings, p_base_row_version: op.baseRowVersion }));
    case "calendarEvent.remove":
      return run(supabase.from("calendar_events").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "customField.save": {
      // what a field is (entity, type) is set once (column grants and t05_custom_field_guard, migration 20261106030000)
      const x = op.field;
      const common = { label: x.label.trim(), options: x.options, group_name: x.group?.trim() || null, searchable: x.searchable, position: x.position, archived_at: x.archivedAt ?? null };
      return run(op.isNew ? ins("custom_fields", { id: x.id, company_id: c, entity: x.entity, type: x.type, ...common }) : supabase.from("custom_fields").update(common).eq("id", x.id));
    }
    case "customFieldValue.save": {
      const x = op.value;
      return run(
        op.isNew
          ? ins("custom_field_values", { id: x.id, company_id: c, field_id: x.fieldId, entity_id: x.entityId, value: x.value })
          : supabase.from("custom_field_values").update({ value: x.value, deleted_at: null }).eq("id", x.id),
      );
    }
    case "customFieldValue.remove":
      return run(supabase.from("custom_field_values").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "source.save":
      return run(
        supabase.from("lead_sources").upsert(
          {
            id: op.source.id, company_id: c, name: op.source.name, kind: op.source.kind, phone: op.source.phone ?? null, email: op.source.email ?? null,
            customer_id: op.source.customerId ?? null, note: op.source.note ?? null, is_active: op.source.active, position: op.source.position ?? 100,
          },
          { onConflict: "id" },
        ),
      );
    case "visit.assign":
      // the whole list in one transaction (migration 20261105320000): taken off = deleted_at; a replay changes nothing
      return run(supabase.rpc("assign_visit", { p_visit_id: op.visitId, p_user_ids: op.userIds ?? (op.userId ? [op.userId] : []) }));
    case "estimate.add": {
      await run(
        ins("estimates", { id: op.id, company_id: c, customer_id: op.customerId, property_id: op.propertyId, title: op.title, created_via: "drawing", number: "" }),
      );
      await run(
        ins("estimate_versions", {
          id: op.versionId, company_id: c, estimate_id: op.id, version_no: 1, source: "drawing", engine_version: "0.1.0",
          totals: { total: op.totalCents, deposit: op.depositCents ?? 0, marginPct: op.marginPct ?? null },
          deposit_rule: { kind: "pct", value: "0.1", contractType: "ca_hic" }, contract_type: "ca_home_improvement",
        }),
      );
      await run(ins("estimate_options", { id: op.optionId, company_id: c, version_id: op.versionId, name: op.title.split(":")[0] ?? "Option", is_recommended: true }));
      const { count } = await read(supabase.from("estimate_line_items").select("id", { count: "exact", head: true }).eq("option_id", op.optionId));
      if (op.lines.length && !count) {
        await run(
          supabase.from("estimate_line_items").insert(
            op.lines.map((l, i) => {
              const qty = Number(l.qty) || 1;
              return {
                company_id: c, option_id: op.optionId, position: i, name: l.name, quantity: qty,
                unit_price_cents: Math.round(l.totalCents / qty), is_optional: !!l.optional, origin: "assembly",
              };
            }),
          ),
        );
      }
      return run(supabase.from("estimates").update({ current_version_id: op.versionId }).eq("id", op.id));
    }
    case "estimate.save":
      return saveEstimate(op, c, userId);
    case "estimate.approve": {
      if (op.channel === "on_site") {
        // the client signs on an employee's device (spec 35 §4д п.10). The office sends first, as before (a draft gets its
        // locked version; lines that changed are refused by send). A tech may not send — the office did: that refusal is
        // not the end. Then the signature by the estimate's id: no token, the server checks who holds the device.
        try {
          await applyOp({ k: "estimate.send", id: op.id, token: op.token, customerId: op.customerId, opId: op.opId }, c, userId);
        } catch (e) {
          if (!(e instanceof PermanentError && e.code === "42501")) throw e;
        }
        const args = { p_option_id: op.optionId, p_addon_ids: op.addonIds, p_signer: op.signer, p_svg: op.svg, p_consent: true, p_job_id: op.jobId, p_invoice_id: op.invoiceId ?? null };
        const { error, status } = await forClientSigned("accept_on_site_as", op, { ...args, p_total_cents: op.totalCents ?? null }, () => rpcWithTotal("accept_on_site", { p_estimate_id: op.id, ...args }, op.totalCents));
        // a server without the door yet (PostgREST «no such function»): the old way — by the token, as before
        if (error?.code !== "PGRST202") return run(Promise.resolve({ error, status }));
      }
      await applyOp({ k: "estimate.send", id: op.id, token: op.token, customerId: op.customerId, opId: op.opId }, c, userId);
      const { error, status } = await rpcShown("portal_accept", {
        p_token: op.token, p_option_id: op.optionId, p_addon_ids: op.addonIds, p_signer: op.signer, p_svg: op.svg, p_consent: true,
        p_channel: op.channel, p_job_id: op.jobId, p_visit_id: null, p_invoice_id: op.invoiceId ?? null,
      }, op.shown);
      return run(Promise.resolve({ error, status }));
    }
    case "co.save":
      return run(supabase.rpc("change_order_save", {
        p_id: op.id, p_job_id: op.jobId, p_doc: { lines: op.lines }, p_reason: op.reason ?? null,
        p_expected_cents: op.expectedCents, p_row_version: op.rowVersion ?? null,
      }));
    case "co.approve":
      return run(rpcShown("change_order_approve", {
        p_id: op.id, p_method: op.method, p_signature_svg: op.svg ?? null, p_consent: op.consent === true,
        p_expected_cents: op.expectedCents, p_row_version: op.rowVersion ?? null,
      }, op.shown));
    case "co.delete":
      return run(supabase.rpc("change_order_delete", { p_id: op.id }));
    case "co.send":
      return run(supabase.rpc("send_change_order", { p_id: op.id }));
    case "co.revoke":
      return run(supabase.rpc("revoke_change_order_link", { p_id: op.id }));
    case "co.decline":
      return run(supabase.rpc("decline_change_order", { p_id: op.id, p_reason: op.reason ?? null }));
    case "job.complete":
      return run(supabase.rpc("complete_job", { p_job_id: op.id }));
    case "job.create":
      return run(
        supabase.rpc("create_job", {
          p_job_id: op.id, p_customer_id: op.customerId, p_property_id: op.propertyId, p_title: op.title,
          p_description: op.description, p_job_type_id: op.jobTypeId, p_service_category_id: op.serviceCategoryId,
        }),
      );
    case "job.schedule": {
      await run(ins("visits", { id: op.visitId, company_id: c, job_id: op.jobId, kind: "install", starts_at: op.start, ends_at: op.end, all_day: !!op.allDay, scope: op.scope, notes: op.note ?? null }));
      await advanceJob(op.jobId, "scheduled");
      return assignPeople(op.visitId, op.assigneeIds ?? (op.techId ? [op.techId] : []));
    }
    case "company.save": {
      const { data: stored } = await read(supabase.from("companies").select([...COMPANY_STORED_COLUMNS, "timezone", "lead_default_assignee_id"].join(", ")).eq("id", c).maybeSingle());
      const st = (stored ?? {}) as Record<string, unknown>;
      await run(supabase.from("companies").update(companyToDb(op.company, st, op.tzChanged, op.salesTaxChanged)).eq("id", c));
      // Р-7: the lead assignee by its own request, after the rest — the server refuses one who has left the team
      // (42501), and that drops only the assignee, not the name, hours and brand saved above
      if (assigneeToSend(op.company.leadDefaultAssigneeId, st.lead_default_assignee_id, op.assigneeChanged)) {
        try {
          await run(supabase.from("companies").update({ lead_default_assignee_id: op.company.leadDefaultAssigneeId ?? null }).eq("id", c));
        } catch (e) {
          if (e instanceof PermanentError && e.code === "42501") throw new PermanentError("the default lead assignee is no longer on the team", e.status, "42501", LEAD_ASSIGNEE_GONE);
          throw e;
        }
      }
      if (op.einChanged) {
        const ein = op.company.ein?.trim() || null;
        await run(supabase.from("company_secrets").upsert({ company_id: c, ein }, { onConflict: "company_id" }));
      }
      return;
    }
    case "license.save":
      return run(supabase.from("company_licenses").upsert(licenseToDb(op.license, c), { onConflict: "id" }));
    case "license.remove":
      return run(supabase.from("company_licenses").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "contact.save": {
      if (op.contact.isPrimary) await run(supabase.from("company_contacts").update({ is_primary: false }).eq("company_id", c).neq("id", op.contact.id));
      return run(supabase.from("company_contacts").upsert(contactToDb(op.contact, c, 0), { onConflict: "id" }));
    }
    case "contact.remove":
      return run(supabase.from("company_contacts").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "payment.record":
      return run(
        ins("payments", {
          id: op.id, company_id: c, invoice_id: op.invoiceId, customer_id: op.customerId, method: op.method, amount_cents: op.amountCents,
          status: "succeeded", idempotency_key: op.id, received_by: userId, reference: op.reference ?? null,
          ...(op.visitId ? { visit_id: op.visitId } : {}),
          ...methodLabelToDb(op.method, op.methodLabel),
        }),
      );
    case "invoice.issue":
      return run(
        ins("invoices", {
          id: op.id, company_id: c, number: "", customer_id: op.customerId, job_id: op.jobId, kind: op.kind, status: "sent", title: op.title,
          subtotal_cents: op.totalCents, total_cents: op.totalCents, due_date: op.dueDate ?? companyToday(),
          // #5062: the server puts its own clock instead (t02_invoice_sent_at) — this one is for a server before that migration
          sent_at: new Date().toISOString(),
        }),
      );
    case "invoice.void":
      // only a sent one: a retry after the server already voided it changes nothing (a void invoice is immutable)
      return run(supabase.from("invoices").update({ status: "void", void_reason: op.reason }).eq("id", op.id).eq("status", "sent"));
    case "lead.prospect": {
      await createCustomer(c, op, "prospect");
      // #4841: a lead another phone has linked to someone else meanwhile stays his; this client is kept all the same — the estimate or the
      // visit made with it offline waits behind this op and must not be lost (the pair shows as «Возможный дубль»)
      return run(supabase.from("leads").update({ customer_id: op.customerId, property_id: op.propertyId }).eq("id", op.leadId).or(freeOrHis(op.customerId)));
    }
    case "lead.link": {
      // #4932: one transaction on the server (rights by meaning, the match checked there); a server before that migration (PGRST202) — the two writes as before
      const n0 = op.newProperty;
      const linked = await supabase.rpc("link_lead_to_client", {
        p_lead_id: op.leadId, p_customer_id: op.customerId, p_property_id: op.propertyId,
        p_new_property: n0 ? { address: n0.address, city: n0.city, state: n0.state ?? null, zip: n0.zip ?? null } : null,
        p_by_hand: !!op.byHand,
      });
      // the request's language is the server's to hand on (#5062: t87_lead_people_to_client) — it knows «как у компании» by hand
      // #5152: only an archived client, only once the link is written (a repeat of the op finds the link and does this again)
      const wake = async () => {
        if (op.activate) await run(supabase.from("customers").update({ status: "active", do_not_service_reason: null }).eq("id", op.customerId).eq("status", "archived"));
      };
      if (linked.error?.code !== "PGRST202") {
        await run(Promise.resolve(linked));
        return wake();
      }
      if (op.newProperty) {
        const n = op.newProperty;
        const place = { ...(n.state?.trim() ? { address_state: n.state.trim().toUpperCase() } : {}), ...(n.zip?.trim() ? { address_zip: n.zip.trim() } : {}) };
        await run(ins("properties", { id: op.propertyId, company_id: c, customer_id: op.customerId, address_line1: n.address || n.city || "—", address_city: n.city || "—", ...place, stories: 1 }));
      }
      // only a lead with no client or with this one; nothing changed — nobody is woken
      const { data: got } = await read(supabase.from("leads").update({ customer_id: op.customerId, property_id: op.propertyId }).eq("id", op.leadId).or(freeOrHis(op.customerId)).select("id"));
      if (Array.isArray(got) && got.length) await wake();
      return;
    }
    case "lead.move": {
      // one transaction on the server; no other way: a server before the migration (PGRST202) refuses — half a move is worse than none
      const n = op.newProperty;
      return run(supabase.rpc("move_lead_client", {
        p_lead_id: op.leadId, p_from_customer_id: op.fromCustomerId ?? null, p_to_customer_id: op.toCustomerId ?? null, p_property_id: op.propertyId ?? null,
        p_new_property: n ? { address: n.address, city: n.city, state: n.state ?? null, zip: n.zip ?? null } : null,
        p_new_client: !!op.newClient, p_move_id: op.moveId,
      }));
    }
    case "lead.convert": {
      if (op.needCustomer) await createCustomer(c, op, "active");
      await run(
        supabase.from("leads").update({ status: "won", won_via: "manual", customer_id: op.customerId, ...(op.propertyId ? { property_id: op.propertyId } : {}) }).eq("id", op.leadId).not("status", "in", "(won,lost,declined,archived)")
          .or(freeOrHis(op.customerId)),
      );
      // #4841: a lead another phone has linked to someone else meanwhile (or his client was merged) is won all the same, and stays his
      await run(supabase.from("leads").update({ status: "won", won_via: "manual" }).eq("id", op.leadId).neq("customer_id", op.customerId).not("status", "in", "(won,lost,declined,archived)"));
      // #5152: the win and its note are of the client the lead has on the server, not of the one this phone meant
      const { data: now } = await read(supabase.from("leads").select("customer_id").eq("id", op.leadId).maybeSingle());
      const his = (now as { customer_id?: string | null } | null)?.customer_id ?? op.customerId;
      await run(supabase.from("customers").update({ status: "active" }).eq("id", his).eq("status", "prospect"));
      return run(ins("notes", { id: op.noteId, company_id: c, subject_type: "customer", subject_id: his, body: op.note, visibility: "team" }));
    }
    case "customer.create":
      return addCustomer(c, op);
    case "customer.update": {
      // #795 PR-2: an edit that knows what it was made from — checked and written in one transaction on the server
      if (op.was) {
        const { set, was } = customerChecked(op);
        if (!Object.keys(set).length) return;
        const checked = await supabase.rpc("update_customer_checked", { p_customer_id: op.id, p_set: set, p_was: was });
        if (checked.error?.code !== "PGRST202") return run(Promise.resolve(checked));
        // a server before that migration: as before (no check)
      }
      const cols = customerCols(op);
      if (Object.keys(cols).length) await run(supabase.from("customers").update(cols).eq("id", op.id));
      if (op.phone !== undefined || op.email !== undefined) {
        const patch: Record<string, string | null> = {};
        if (op.phone !== undefined) patch.phone = op.phone || null;
        if (op.email !== undefined) patch.email = op.email || null;
        const { data: primary } = await read(supabase.from("contacts").select("id").eq("customer_id", op.id).eq("is_primary", true).is("deleted_at", null).maybeSingle());
        if (primary?.id) await run(supabase.from("contacts").update(patch).eq("id", primary.id));
        else await run(supabase.from("contacts").insert({ company_id: c, customer_id: op.id, name: op.name ?? "—", is_primary: true, ...patch }));
      }
      return;
    }
    // one transaction each on the server: a refused phone or tag never leaves the client half-saved
    case "customer.people":
      return savePeople("save_customer_people", { p_customer_id: op.id, p_people: op.people }, op.base);
    case "customer.tags":
      return run(supabase.rpc("set_customer_tags", { p_customer_id: op.id, p_tag_ids: op.tagIds }));
    case "customer.status": {
      const set = supabase.from("customers").update({ status: op.status, do_not_service_reason: op.status === "do_not_service" ? op.reason || "—" : null }).eq("id", op.id);
      return run(op.from ? set.eq("status", op.from) : set);
    }
    case "customer.merge":
      return run(supabase.rpc("merge_customers", { p_keep: op.keepId, p_drop: op.dropId }));
    case "customer.notDup":
      return run(supabase.rpc("mark_not_duplicate", { p_id: op.id, p_other: op.otherId }));
    case "serviceCategory.save": {
      // seed_key is set once; afterwards only name, position and archive change (column grants, migration 20261105250000)
      const x = op.category;
      const common = { name: x.name ?? null, position: x.position, archived_at: x.archivedAt ?? null };
      return run(
        op.isNew
          ? ins("service_categories", { id: x.id, company_id: c, seed_key: x.seedKey ?? null, ...common })
          : supabase.from("service_categories").update(common).eq("id", x.id),
      );
    }
    case "job.update": {
      // #795 PR-3: an edit that knows what it was made from — checked and written in one transaction on the server
      if (op.was) {
        const done = await jobChecked(op.id, jobCols(op), jobCols({ ...op.was, k: "job.update", id: op.id }));
        if (done) return done.result;
      }
      const cols = jobCols(op);
      return Object.keys(cols).length ? run(supabase.from("jobs").update(cols).eq("id", op.id)) : undefined;
    }
    case "job.tags":
      // #795 PR-3: with the set the phone had (3 arguments); a server before that migration (PGRST202) — as before
      if (op.base) {
        const checked = await supabase.rpc("set_job_tags", { p_job_id: op.id, p_tag_ids: op.tagIds, p_base: op.base });
        if (checked.error?.code !== "PGRST202") return run(Promise.resolve(checked));
      }
      return run(supabase.rpc("set_job_tags", { p_job_id: op.id, p_tag_ids: op.tagIds }));
    case "jobLine.save": {
      // a line stays on its job: only a new line names it (column grants, migration 20261106020000)
      const l = op.line;
      const cols = {
        position: l.position, name: l.name.trim() || "—", description: l.description?.trim() || null,
        catalog_item_id: l.catalogItemId ?? null, quantity: jobLineQty(l.quantity), unit_price_cents: l.unitPriceCents, taxable: l.taxable,
      };
      return run(op.isNew ? ins("job_line_items", { id: l.id, company_id: c, job_id: l.jobId, ...cols }) : supabase.from("job_line_items").update(cols).eq("id", l.id));
    }
    case "jobLine.remove":
      return run(supabase.from("job_line_items").update({ deleted_at: new Date().toISOString() }).eq("id", op.id));
    case "jobLine.restore":
      return run(supabase.from("job_line_items").update({ deleted_at: null }).eq("id", op.id));
    case "jobType.save": {
      // seed_key is set once; afterwards only name, position and archive change (column grants, migration 20261106010000)
      const x = op.jobType;
      const common = { name: x.name?.trim() || null, position: x.position, archived_at: x.archivedAt ?? null };
      return run(
        op.isNew
          ? ins("job_types", { id: x.id, company_id: c, seed_key: x.seedKey ?? null, ...common })
          : supabase.from("job_types").update(common).eq("id", x.id),
      );
    }
    case "job.category": {
      if (op.was) {
        const done = await jobChecked(op.id, { service_category_id: op.serviceCategoryId }, { service_category_id: op.was.serviceCategoryId });
        if (done) return done.result;
      }
      return run(supabase.from("jobs").update({ service_category_id: op.serviceCategoryId }).eq("id", op.id));
    }
    case "estimate.category":
      return run(supabase.from("estimates").update({ service_category_id: op.serviceCategoryId }).eq("id", op.id));
    case "tag.save":
      return run(
        supabase.from("tags").upsert(
          { id: op.tag.id, company_id: c, name: op.tag.name, is_active: op.tag.active, position: op.tag.position },
          { onConflict: "id" },
        ),
      );
    case "property.save": {
      const p = op.property;
      const place = p.place ?? { city: p.city };
      if (op.isNew) {
        // #4503: one server step that only inserts (a repeat changes nothing); the tech has no right to the upsert below
        const r = await supabase.rpc("add_property", {
          p_property_id: p.id, p_customer_id: p.customerId, p_address: p.address || "—", p_unit: p.unit ?? null,
          p_city: place.city || "—", p_state: place.state || null, p_zip: place.zip || null, p_label: p.label ?? null,
          p_kind: p.kind ?? null, p_access_notes: p.accessNotes ?? null, p_contact_ids: p.contactIds ?? [], p_stories: p.stories || 1,
        });
        // a server before migration 20261118080000 (no such function): the upsert, as before
        if (r.error?.code !== "PGRST202") return run(Promise.resolve(r));
      }
      return run(
        supabase.from("properties").upsert(
          {
            id: p.id, company_id: c, customer_id: p.customerId, address_line1: p.address || "—", address_unit: p.unit ?? null,
            // #2065: the store fills the company's state; never a guessed «CA» (the column is NOT NULL)
            address_city: place.city || "—", address_state: place.state || "", address_zip: place.zip || null,
            label: p.label ?? null, kind: p.kind ?? null, access_notes: p.accessNotes ?? null, contact_ids: p.contactIds ?? [], stories: p.stories || 1,
          },
          { onConflict: "id" },
        ),
      );
    }
    case "property.gate":
      // kept apart from the property (migration 20261105160000); written through the server's function (20261117568000):
      // sales set the code without reading it back, a tech and sales read it only on the visit days
      return run(supabase.rpc("set_gate_code", { p_property_id: op.id, p_code: op.code || "" }));
    case "property.update": {
      const patch: Record<string, string> = {};
      if (op.address !== undefined) patch.address_line1 = op.address || "—";
      if (op.city !== undefined) patch.address_city = op.city || "—";
      return run(supabase.from("properties").update(patch).eq("id", op.id));
    }
    case "note.add":
      return run(ins("notes", { id: op.id, company_id: c, subject_type: op.subjectType, subject_id: op.subjectId, body: op.body, visibility: op.visibility }));
    case "note.update": {
      const patch: Record<string, unknown> = {};
      if (op.pinned !== undefined) patch.pinned = op.pinned;
      if (op.body !== undefined) patch.body = op.body;
      if (op.deleted) patch.deleted_at = new Date().toISOString();
      return run(supabase.from("notes").update(patch).eq("id", op.id));
    }
    case "catalog.save": {
      const it = op.item;
      // #1958 (а): an item already there whose cost this save changed — the cost goes over what the phone saw
      // (catalog_set_item_costs), never in the item's row (t30 would put it over whatever is there)
      let seen = op.costsSeen && !op.onlyNew && Object.keys(catalogCostCols(op)).length ? op.costsSeen : undefined;
      let costCols = seen ? {} : catalogCostCols(op);
      const card = catalogCardCols(it);
      const seenWrite = async () => {
        const r = await supabase.rpc("catalog_set_item_costs", { p_item_id: it.id, p_costs: catalogCostCols(op), p_seen: costColsOf(seen!) });
        // a server before the migration (no such function, PGRST202): the side table as before
        if (r.error?.code === "PGRST202") {
          const k = await supabase.from("catalog_item_costs").upsert({ item_id: it.id, company_id: c, ...catalogCostCols(op) }, { onConflict: "item_id" });
          if (k.error && !["42501", "42P01", "PGRST205"].includes(k.error.code ?? "")) await run(Promise.resolve(k));
          return;
        }
        // no right to our costs (42501 no_costs: the right was taken meanwhile), or the item went to the Trash (P0002) —
        // the item itself is saved, as the side table's refusal below (code review of #1958 №5)
        if (r.error?.code === "42501" || r.error?.code === "P0002") return;
        await run(Promise.resolve(r));
      };
      // spec 53-0 (PRD 04 §9 «merge by field»): an item already there gets only the columns this save changed — a save
      // queued on another phone before a price update never puts back the fields its person did not touch. A new item,
      // onlyNew and an op queued by an older build (no `fields`): the whole row, as before (rule 16)
      let r: { error: { message: string; code?: string; hint?: string } | null; status?: number; data?: unknown } | null = null;
      if (op.fields && !op.onlyNew) {
        const cols = catalogItemCols(it);
        /** the changed columns, but those named in `drop` */
        const pick = (drop: readonly string[] = []): Record<string, unknown> => ({
          ...Object.fromEntries(op.fields!.filter((f) => own(cols, f) && !drop.includes(f)).map((f) => [f, cols[f]])),
          ...costCols,
        });
        const update = (row: Record<string, unknown>) => supabase.from("catalog_items").update(row).eq("id", it.id).eq("company_id", c).select("id");
        let row = pick();
        if (!Object.keys(row).length) return seen ? seenWrite() : undefined; // nothing else changed: only the cost
        r = await update(row);
        // the card's fields never cost the save (as the upsert below): a refused direction — without it alone; a server
        // before the migration (no such column) — without the card's fields
        const refused =
          r.error?.code === "23503" && "service_category_id" in row && /service_category/.test(r.error.message ?? "")
            ? ["service_category_id"]
            : r.error?.code === "PGRST204"
              ? Object.keys(card)
              : null;
        if (refused) {
          row = pick(refused);
          // only the card's fields changed and the server takes none of them: nothing else to write
          if (!Object.keys(row).length) return seen ? seenWrite() : undefined;
          r = await update(row);
        }
        await run(Promise.resolve(r));
        // no row updated (not on the server yet, or not ours to change) — the whole row, as before: the server decides;
        // its cost goes with it (a new row: nothing there to be changed meanwhile — code review of #1958 №3)
        if (!(Array.isArray(r.data) && r.data.length)) {
          r = null;
          seen = undefined;
          costCols = catalogCostCols(op);
        }
      }
      const upsertItem = (cardCols: Record<string, string | null>) =>
        supabase.from("catalog_items").upsert(
          { id: it.id, company_id: c, ...catalogItemCols({ ...it, sku: undefined, barcode: undefined, productUrl: undefined, serviceCategoryId: undefined }), ...costCols, ...cardCols },
          // onlyNew: INSERT … ON CONFLICT (id) DO NOTHING — the row there stays as it is; a refusal (RLS) stays a refusal
          op.onlyNew ? { onConflict: "id", ignoreDuplicates: true } : { onConflict: "id" },
        );
      if (op.fields && !op.onlyNew && r) {
        // written by field: the side table of costs as below
        if (seen) return seenWrite();
        if (!op.costs || !Object.keys(costCols).length) return;
        const k = await supabase.from("catalog_item_costs").upsert({ item_id: it.id, company_id: c, ...costCols }, { onConflict: "item_id" });
        if (k.error && !["42501", "42P01", "PGRST205"].includes(k.error.code ?? "")) await run(Promise.resolve(k));
        return;
      }
      r = await upsertItem(card);
      // РС-10 (code-reviewer): the card's fields never cost the item's save — a direction the server does not have (made
      // offline and refused, 23503 on catalog_items_service_category_fk) goes without it; a server before the migration
      // (PGRST204, no such column) gets the item without the card's fields
      if (r.error?.code === "23503" && "service_category_id" in card && /service_category/.test(r.error.message ?? "")) {
        const { service_category_id: _sc, ...rest } = card;
        r = await upsertItem(rest);
      } else if (r.error?.code === "PGRST204" && Object.keys(card).length) {
        r = await upsertItem({});
      }
      await run(Promise.resolve(r));
      if (!op.onlyNew) {
        // 19 §9: the server moves a cost sent above into catalog_item_costs, but a null there means «not sent» (old
        // phones); the changed fields go to the side table as they are, so a cost can be cleared. Nothing changed —
        // nothing written (an upsert sets only the columns it sends). No right to see costs (42501, sales) or a server
        // before the migration (no table) — the item itself is saved.
        if (seen) return seenWrite();
        if (!op.costs || !Object.keys(costCols).length) return;
        const r = await supabase.from("catalog_item_costs").upsert({ item_id: it.id, company_id: c, ...costCols }, { onConflict: "item_id" });
        if (r.error && !["42501", "42P01", "PGRST205"].includes(r.error.code ?? "")) await run(Promise.resolve(r));
        return;
      }
      // «nothing» is not «done» (security check #377): the row with this id must now be this company's
      const { data: row } = await read(supabase.from("catalog_items").select("id, deleted_at").eq("id", it.id).eq("company_id", c).maybeSingle());
      // not visible: the id is another company's row (RLS hides it) — the item was never made; the server's «no»
      if (!row) throw new PermanentError("catalog item id is taken", 409, "23505", "id_taken");
      // our own row deleted before: back in the list as it was — its price and properties are not touched
      if ((row as { deleted_at: string | null }).deleted_at) {
        await run(supabase.from("catalog_items").update({ deleted_at: null, is_active: true }).eq("id", it.id).eq("company_id", c));
      }
      return;
    }
    case "trash.put":
    case "trash.restore": {
      // several records: what the server could do is done; the refused ones are named
      const no: { id: string; hint: string }[] = [];
      for (let i = 0; i < op.ids.length; i += TRASH_PACK) {
        const part = op.ids.slice(i, i + TRASH_PACK);
        const { data } = await read(supabase.rpc(op.k === "trash.put" ? "trash_items" : "trash_restore", { p_kind: op.kind, p_ids: part })).catch((e: unknown) => {
          // the names refused before it are not lost; no network, a busy server — the whole pack again later
          if (no.length && e instanceof ServerError && classify(e) === "refusal") throw new TrashRefusal(no, op.ids.slice(i), e);
          throw e;
        });
        for (const r of (data ?? []) as { id: string; ok: boolean; reason: string | null }[]) if (!r.ok) no.push({ id: r.id, hint: `trash_${r.reason ?? "refused"}` });
      }
      if (no.length) throw new TrashRefusal(no);
      return;
    }
    case "catalog.remove":
      return run(supabase.from("catalog_items").update({ deleted_at: new Date().toISOString(), is_active: false }).eq("id", op.id));
    case "notice.read": {
      // Р-8b (20261117569000): read for me only — my own marks; the server sets who and when. A server before the migration
      // (no such table): the shared column, as before
      // (public.mark_notifications_read: an id the server does not know, or one not visible, is left out, the others marked)
      // (only server ids: a notice made on the phone has no uuid and never reaches the server)
      const ids = op.ids.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
      if (!ids.length) return;
      const r = await supabase.rpc("mark_notifications_read", { p_ids: ids });
      if (r.error?.code === "PGRST202") return run(supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids));
      return run(Promise.resolve(r));
    }
    case "estimate.send": {
      if (op.customerId && op.opId) {
        // #5243: compared, sent and the lead moved in one transaction
        const { error, status } = await supabase.rpc("send_estimate_to", { p_estimate_id: op.id, p_customer_id: op.customerId, p_op_id: op.opId, p_token: op.token ?? null });
        if (error?.code !== "PGRST202") return run(Promise.resolve({ error, status }));
      }
      // E2a, security-check 05.11: the server locks the version, sets "valid until" and the link token
      // (it takes the phone's token only if it was never revoked; otherwise makes its own — the next refresh brings it)
      const { error, status } = await supabase.rpc("send_estimate", { p_estimate_id: op.id, p_token: op.token ?? null });
      await run(Promise.resolve({ error, status }));
      // a lost connection here is «try later», never «no lead» (review #244)
      const { data: est } = await read(supabase.from("estimates").select("lead_id").eq("id", op.id).maybeSingle());
      if (est?.lead_id) {
        await run(
          supabase.from("leads").update({ status: "estimate_sent" }).eq("id", est.lead_id).in("status", ["new", "contacted", "qualified", "inspection_scheduled"]),
        );
      }
      return;
    }
    case "estimate.sign": {
      // a quick estimate signed on site: the server records the client's signature and the total (sign_estimate_on_site);
      // the app no longer writes the signature or the status directly (security-check 05.11)
      // #1126: a tech may not send — the office did (the client signed an estimate already sent): that refusal is not the
      // end, as estimate.approve on site; other refusals (changed lines) still stop it. An older app's op (no `sent`) may be
      // a tech's draft the office has changed and sent since — it stays refused, never signed onto another version.
      try {
        await applyOp({ k: "estimate.send", id: op.id, customerId: op.customerId, opId: op.opId }, c, userId);
      } catch (e) {
        if (!(op.sent && e instanceof PermanentError && e.code === "42501")) throw e;
      }
      const args = { p_estimate_id: op.id, p_signer: op.signer ?? "Client", p_svg: op.svg };
      const door = (more: Record<string, unknown>, old: () => PromiseLike<RpcAnswer>) =>
        forClientSigned("sign_estimate_on_site_as", op, { p_signer: args.p_signer, p_svg: args.p_svg, p_total_cents: op.totalCents ?? null, ...more }, old);
      const before = () => door({}, () => rpcWithTotal("sign_estimate_on_site", args, op.totalCents));
      // a server before 20261226485000 has the door without the version
      return run(op.versionId ? door({ p_version_id: op.versionId }, before) : before());
    }
    case "estimate.countersign": {
      const args = { p_svg: op.svg ?? null, p_member_signature_id: op.memberSignatureId ?? null, p_job_id: op.jobId ?? null, p_invoice_id: op.invoiceId ?? null };
      const { error, status } = await forClient("countersign_estimate_as", op, args, () => supabase.rpc("countersign_estimate", { p_estimate_id: op.id, ...args }));
      return run(Promise.resolve({ error, status }));
    }
    case "member.signature":
      // own signature only (RLS); the previous one is revoked by the server trigger
      return run(ins("member_signatures", { id: op.id, company_id: c, user_id: op.userId, svg: op.svg, name: op.name, title: op.title ?? null }));
    case "member.update": {
      const patch: Record<string, unknown> = {};
      if (op.title !== undefined) patch.title = op.title.trim() || null;
      if (op.hisNumber !== undefined) patch.his_registration_number = op.hisNumber.trim() || null;
      if (op.canSignContracts !== undefined) patch.can_sign_contracts = op.canSignContracts;
      if (!Object.keys(patch).length) return;
      return run(supabase.from("memberships").update(patch).eq("company_id", c).eq("user_id", op.id));
    }
    case "estimate.decline": {
      const { error, status } = await supabase.rpc("decline_countersign", { p_estimate_id: op.id, p_text: op.text });
      return run(Promise.resolve({ error, status }));
    }
    case "estimate.reopen":
      return reopenSigned(op.id, op.reason || null, op.signedOptionId);
    case "estimate.revoke": {
      const { error, status } = await supabase.rpc("revoke_estimate_link", { p_estimate_id: op.id });
      return run(Promise.resolve({ error, status }));
    }
    case "estimate.deposit":
      // one server function (17-job §12.1, 20261107040000): the job and the deposit invoice are the signature's; the payment is
      // the balance of that invoice as the server knows it; a replay with the same payment id changes nothing. Not signed on
      // the server → P0001, a refusal: the op is dropped, the phone reloads and the estimate shows its deposit as due again
      // (never a silent «received»). The app inserts no job any more.
      return run(
        forClient("record_estimate_deposit_as", op, { p_payment_id: op.paymentId, p_method: op.method, ...methodLabelArg(op.method, op.methodLabel) }, () =>
          supabase.rpc("record_estimate_deposit", { p_estimate_id: op.id, p_payment_id: op.paymentId, p_method: op.method, ...methodLabelArg(op.method, op.methodLabel) })),
      );
    case "invoice.pay":
      return run(
        ins("payments", {
          id: op.paymentId, company_id: c, invoice_id: op.invoiceId, customer_id: op.customerId, method: op.method,
          amount_cents: op.amountCents, status: "succeeded", idempotency_key: op.paymentId, received_by: userId,
          ...methodLabelToDb(op.method, op.methodLabel),
        }),
      );
    case "expense.update": {
      const set = expenseCols(op.set);
      if (!Object.keys(set).length) return;
      const was = expenseCols(op.was);
      // one UPDATE that finds the row only while every changed field holds what the person saw: the check and the write are one
      // step on the server. RLS decides who may (expenses_update), t12_expense_job_guard — onto which job
      let q = supabase.from("expenses").update(set).eq("id", op.id).eq("company_id", c).is("deleted_at", null);
      for (const col of Object.keys(set)) {
        const old = was[col] ?? null;
        if (old === null) q = q.is(col, null);
        // the phone shows every kind it does not know as «Другое» (repo.ts expenseCategoryFromDb)
        else if (col === "category" && old === "other") q = q.not("category", "in", "(materials,fuel,tools,dump_fee)");
        else q = q.eq(col, old);
      }
      const { data, error, status } = await q.select("id");
      // the server's «not allowed» (the policy, the job's or the columns' guard) — with the card's own words for it
      if (error) return run(Promise.resolve({ error: error.code === "42501" && !error.hint ? { ...error, hint: EXPENSE_NOT_ALLOWED } : error, status }));
      if (data?.length) return;
      // no row written: this very edit is there already (its answer was lost, the queue sends it again), another phone changed or
      // deleted the expense — or the server shows this person no such expense. The last one is «no rights», not «changed»: a person
      // switched off meanwhile keeps his edit in the queue (#1633 A2, isAccessDenied), so it must not look like a conflict
      const { data: now } = await read(supabase.from("expenses").select("job_id, vendor, category, amount_cents, deleted_at").eq("id", op.id).eq("company_id", c).maybeSingle());
      const row = now as Record<string, unknown> | null;
      if (!row) throw new PermanentError("the expense is not this person's to change", 403, "42501", EXPENSE_NOT_ALLOWED);
      if (!row.deleted_at && Object.entries(set).every(([col, v]) => (row[col] ?? null) === v)) return;
      throw new PermanentError("the expense was changed on another phone", 409, "40001", "row_version_conflict");
    }
    case "expense.add": {
      // #1538: the receipt's row first (the expense points at it), then the expense, then the bytes — as a visit's photo
      // (a refusal marks the file «failed», no network repeats the op; every step is idempotent)
      if (op.receiptFileId)
        await run(ins("files", { id: op.receiptFileId, company_id: c, kind: "receipt", job_id: realJob(op.jobId), taken_at: takenAt(op.at) }));
      await run(
        ins("expenses", {
          id: op.id, company_id: c, job_id: realJob(op.jobId), vendor: op.vendor, category: expenseCategoryToDb[op.category],
          amount_cents: op.amountCents, idempotency_key: op.id, ...(op.receiptFileId ? { receipt_file_id: op.receiptFileId } : {}),
        }),
      );
      // the phone is told whether the cloud took the receipt (a refusal or a vanished file is shown on the card)
      if (op.receiptFileId && op.receiptUri) return { receipt: { expenseId: op.id, failed: await uploadPhoto(c, op.receiptFileId, op.receiptUri) } };
      return;
    }
    default:
      // an op this build does not know (a newer build queued it) is never «sent»: it stays in the outbox (A-19, #784)
      throw unknownOp((op as { k?: unknown }).k);
  }
}

/** the cost fields of a price-list item (CatalogItem) and their columns */
export type CatalogCostChange = Partial<Record<"costCents" | "vendorTaxBps" | "markupBps", number | null>>;
/** РС-10: catalog_items.sku / barcode / product_url / service_category_id of a save — only what is set; a link or
 *  barcode the server would refuse (23514 would drop the whole save from the queue) is left out */
export function catalogCardCols(it: Pick<CatalogItem, "sku" | "barcode" | "productUrl" | "serviceCategoryId">): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (it.sku !== undefined) out.sku = it.sku.trim() || null;
  if (it.barcode !== undefined) {
    const b = normalizeBarcode(it.barcode);
    if (b.ok) out.barcode = b.barcode || null;
  }
  if (it.productUrl !== undefined) {
    const u = normalizeProductUrl(it.productUrl);
    if (u.ok) out.product_url = u.url || null;
  }
  if (it.serviceCategoryId !== undefined) out.service_category_id = it.serviceCategoryId || null;
  return out;
}

/**
 * The item's own columns a save writes (not the id, the company or the costs): what it has; the module's properties,
 * the purchase unit, the supplier and the card's fields only once set (an item without them never writes them).
 */
export function catalogItemCols(it: CatalogItem): Record<string, unknown> {
  return {
    kind: it.kind, name: it.name, description: it.description ?? null, unit: it.unit,
    unit_price_cents: it.priceCents, vendor: it.vendor ?? null,
    components: (it.components ?? []).map((x) => ({ item_id: x.itemId, qty: x.qty })), is_placeholder_price: !!it.placeholder,
    // C3 (docs/specs/33 П16): only what is set — an item without them never writes the new columns
    ...(it.attributes !== undefined ? { attributes: it.attributes } : {}),
    ...(it.purchaseUnit !== undefined ? { purchase_unit: it.purchaseUnit.trim() || null } : {}),
    ...(it.packSize !== undefined ? { pack_size: it.packSize || null } : {}),
    // spec 36: the same — only once set ("" = cleared)
    ...(it.supplierId !== undefined ? { supplier_id: it.supplierId || null } : {}),
    ...(it.supplierSku !== undefined ? { supplier_sku: it.supplierSku || null } : {}),
    // РС-10: the card's fields, the same — only once set ("" = cleared); the link and the barcode as the server keeps
    // them, and one the server would refuse is not sent (the item itself is saved; the store cleans first)
    ...catalogCardCols(it),
  };
}
/** the object's own key (never an inherited one such as «__proto__»: a queued op's field names are only data) */
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** a value as text with an object's keys in order: {a, b} and {b, a} are the same properties */
const canon = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x));
/**
 * spec 53-0 (PRD 04 §9 «merge by field»): the item's columns this save changed — both sides through the same columns
 * (catalogItemCols cleans the card's fields alike), so a value written another way is no change. A new item (no prev):
 * undefined — written whole. Only what the phone has now counts: a field it does not carry is never sent.
 */
export function catalogItemChange(prev: CatalogItem | undefined, it: CatalogItem): string[] | undefined {
  if (!prev) return undefined;
  const a = catalogItemCols(prev);
  const b = catalogItemCols(it);
  return Object.keys(b).filter((k) => canon(a[k]) !== canon(b[k]));
}

const COST_COL = { costCents: "unit_cost_cents", vendorTaxBps: "vendor_tax_bps", markupBps: "markup_bps" } as const;
/** what changed between the item on the phone before and now (a new item: what it has); empty — nothing */
export function catalogCostChange(prev: CatalogItem | undefined, it: CatalogItem): CatalogCostChange {
  const out: CatalogCostChange = {};
  for (const f of Object.keys(COST_COL) as (keyof typeof COST_COL)[]) {
    const now = it[f] ?? null;
    if (prev ? now !== (prev[f] ?? null) : now !== null) out[f] = now;
  }
  return out;
}
/**
 * the cost columns a save writes: the changed ones. An old op without `costs`: none (#1958 — its three cached fields
 * would put back a cost changed meanwhile), but an onlyNew one all three as before (an insert that never touches a row
 * already there: ON CONFLICT DO NOTHING moves no cost — T99)
 */
function catalogCostCols(op: Extract<Op, { k: "catalog.save" }>): Record<string, number | null> {
  if (!op.costs && op.onlyNew) return costColsOf({ costCents: op.item.costCents ?? null, vendorTaxBps: op.item.vendorTaxBps ?? null, markupBps: op.item.markupBps ?? null });
  return costColsOf(op.costs ?? {});
}
const costColsOf = (ch: CatalogCostChange): Record<string, number | null> =>
  Object.fromEntries((Object.keys(ch).filter((f) => f in COST_COL) as (keyof typeof COST_COL)[]).map((f) => [COST_COL[f], ch[f] ?? null]));
/**
 * #1958 (а): what the phone had in the fields it changed, before the change — from the item as the phone saw it. Only for
 * an item already there (a new one has nothing to be changed meanwhile).
 */
export function catalogCostSeen(prev: CatalogItem | undefined, costs: CatalogCostChange): CatalogCostChange | undefined {
  if (!prev || !Object.keys(costs).length) return undefined;
  return Object.fromEntries((Object.keys(costs) as (keyof CatalogCostChange)[]).map((f) => [f, prev[f] ?? null]));
}
/** the op's `costsSeen` field, or nothing (a new item, no cost change) */
export const withCostsSeen = (prev: CatalogItem | undefined, costs: CatalogCostChange): { costsSeen?: CatalogCostChange } => {
  const seen = catalogCostSeen(prev, costs);
  return seen ? { costsSeen: seen } : {};
};

/**
 * #2478: «don't sign — change it» names the client's signature it takes off — the option the phone saw signed. The server
 * refuses for good when the client signed another one meanwhile, or none is named (22023 + hint estimate_signed_meanwhile,
 * T473): a card, never a quiet loss of a signature. #2656 (rule 16, step 2): the old reopen_estimate — any signature,
 * unchecked — is closed for the app; an op of an older build without the option gets that refusal too.
 */
async function reopenSigned(id: string, reason: string | null, signedOptionId: string | undefined) {
  const { error, status } = await supabase.rpc("reopen_signed_estimate", { p_estimate_id: id, p_reason: reason, p_signed_option_id: signedOptionId ?? null });
  return run(Promise.resolve({ error, status }));
}

/**
 * Draft estimate → database: estimate row, an unlocked version (a new one if the current is already sent),
 * options and line items mirrored from the doc (same ids), costs in the restricted side table.
 * The doc without costs is kept in estimate_versions.calc_inputs for the app and the client page.
 */
async function saveEstimate(op: Extract<Op, { k: "estimate.save" }>, c: string, userId: string): Promise<OpResult | undefined> {
  const make = () => run(
    ins("estimates", { id: op.id, company_id: c, customer_id: op.customerId, property_id: op.propertyId, lead_id: op.leadId ?? null, title: op.title, created_via: op.templateId ? "template" : "manual", number: "" }),
  );
  // the connection dropped after the insert: «try later», never «not visible» (that would drop the estimate, review #244)
  const now = async () => (await read(supabase.from("estimates").select("status, current_version_id, customer_id, property_id, deleted_at").eq("id", op.id).maybeSingle())).data;
  // #5245: an estimate the phone had before is looked for first — an insert that names the client its lead has left is refused (t02_left_client)
  let est = op.clientFrom || op.auto ? await now() : null;
  if (!est && !op.auto) {
    await make();
    est = await now();
  }
  if (!est) throw new PermanentError("estimate is not visible");
  // #4561, #5513: it is in «Корзина» (deleted on another phone, or an id taken by a deleted one): nothing is written into it — the card keeps
  // what was typed, a copy of it is a new estimate
  if (est.deleted_at) throw new PermanentError("the estimate is in the trash", 409, "23514", ESTIMATE_IN_TRASH);
  // #5461: the app's own recount waited in the queue while the draft was sent or signed (from another phone too): nothing is written
  if (op.auto && est.status !== "draft") throw new PermanentError("the estimate is not a draft any more", 409, "40001", "row_version_conflict");
  // #2643: the client / property chosen for a draft after its first sync (the insert above leaves an existing row as it
  // is). Only for the server's draft as it was read here — a sent / viewed one keeps its client (#2406, #2630), also when
  // this save turns it back into a draft below. Written after the version (end of this function).
  // #5245: only an op of an older build (or a new estimate) comes here with its client; the others say whether the person changed him
  const newClient = changesClient(op) ? op.clientFrom : null;
  const clientMoved = !op.clientFrom && est.status === "draft"
    && (est.customer_id !== op.customerId || est.property_id !== op.propertyId);
  // «don't sign — change it» (E2a): the client signed, the company changes it → back to draft on the server, signature kept in history.
  // #2474: only when the phone edited the signed estimate on purpose (fromStatus). An edit of a sent estimate made without
  // the network while the client signed meanwhile never takes the signature off: refused for good, nothing written, a card
  if (!newClient && est.status === "awaiting_countersign" && op.fromStatus !== "awaiting_countersign") {
    throw new PermanentError("the client signed the estimate meanwhile", 409, "22023", "estimate_signed_meanwhile");
  }
  // #795: the version this edit was made from is not the server's any more (someone saved or sent it meanwhile): refused for
  // good before anything is written — the edits stay on a card («Сделать копию»). The server checks it again under its lock
  // (save_estimate_version, 9 arguments); this check keeps the writes below (back to a draft, a new version) from happening
  // A repeat of this very save (its answer was lost, the queue sends it again) is no conflict: the server has it already —
  // saved again over the version it made (code-reviewer №3)
  // (a changed client: all of it is the server's one transaction, which knows this very save by its own id — nothing is written before it)
  const base = op.base && newClient ? op.base : op.base ? await baseToSend(op, est.current_version_id as string | null, userId) : undefined;
  if (base === null || (!op.base && !newClient && !(await wroteLast(op.id, est.current_version_id as string | null, userId)))) throw new PermanentError("the estimate was changed on another phone", 409, "40001", "row_version_conflict");
  if (!newClient && est.status === "awaiting_countersign") {
    await reopenSigned(op.id, null, op.signedOptionId);
    est.status = "draft";
  }
  if (!newClient && !["draft", "sent", "viewed"].includes(est.status as string)) return;
  if (!newClient && est.status !== "draft") await run(supabase.from("estimates").update({ status: "draft" }).eq("id", op.id));
  let versionId = est.current_version_id as string | null;
  if (newClient) versionId = op.versionId;
  else if (versionId) {
    const { data: v } = await read(supabase.from("estimate_versions").select("locked_at, version_no").eq("id", versionId).maybeSingle());
    if (v?.locked_at) {
      const { data: last } = await read(supabase.from("estimate_versions").select("version_no").eq("estimate_id", op.id).order("version_no", { ascending: false }).limit(1).maybeSingle());
      await run(ins("estimate_versions", { id: op.versionId, company_id: c, estimate_id: op.id, version_no: Number(last?.version_no ?? 1) + 1 }));
      versionId = op.versionId;
    }
  } else {
    await run(ins("estimate_versions", { id: op.versionId, company_id: c, estimate_id: op.id, version_no: 1 }));
    versionId = op.versionId;
  }
  const s = op.doc.settings;
  // what the server counts the totals from (#1147: the same rows as the phone's summarize — test/signTotals.test.ts, T195)
  const rows = versionRows(op.doc);
  const taxOn = rows.taxEnabled;
  // #1220: the version, the estimate's current version, the options, lines and costs — one transaction on the server
  // (public.save_estimate_version): a refusal leaves the version, its lines and the current version as they were. Only a
  // server without the function yet (PGRST202) gets the separate requests below; any other refusal is the op's, as before.
  const versionCols = (doc: unknown) => ({
    calc_inputs: doc, engine_version: ENGINE_VERSION,
    source: op.templateId ? "template" : "scratch", template_id: op.templateId ?? null, intro_text: op.doc.note ?? null,
    totals: { total: op.totalCents, deposit: op.depositCents, marginPct: op.marginPct },
    // #1219: the rate in ppm and its basis points (a ppm left behind by an editor that writes only the basis points
    // does not count — taxRatePpm)
    tax_enabled: taxOn, tax_rate_ppm: taxRatePpm(s.tax), tax_rate_bps: bpsFromPpm(taxRatePpm(s.tax)), tax_mode: "added_on_top", deposit_rule: s.deposit,
    contract_type: s.caHic ? "ca_home_improvement" : "non_hic",
  });
  const optionRows = rows.options.map((o) => ({
    id: o.id, name: o.name, position: o.position, is_recommended: o.isRecommended, discount_mode: o.discountMode, discount_value: o.discountValue,
  }));
  const lineRows = rows.lines.map((l) => ({
    id: l.id, option_id: l.optionId, position: l.position, line_group: l.group, catalog_item_id: null,
    origin: l.catalogItemId ? "catalog" : "manual", name: l.name, description: l.description,
    quantity: l.quantity, unit: l.unit, unit_price_cents: l.unitPriceCents, taxable: l.taxable, is_optional: l.isOptional,
    client_visible: l.clientVisible !== false,
    ...(op.linesFrom?.[l.id] ? { copied_from_line_id: op.linesFrom[l.id] } : {}),
  }));
  const costRows = lineRows.filter((l) => op.costs[l.id] !== undefined).map((l) => ({ line_item_id: l.id, unit_cost_cents: op.costs[l.id] }));
  // the server keeps at most 500 characters of the title (a longer one would be refused for good): cut here, by
  // character — an emoji stays whole
  const title500 = Array.from(op.title ?? "").slice(0, 500).join("");
  const txArgs = (doc: unknown) => ({
    p_estimate_id: op.id, p_version_id: versionId, p_title: title500, p_version: versionCols(doc),
    p_options: op.doc.options.length ? optionRows : [], p_lines: op.doc.options.length ? lineRows : [], p_costs: op.doc.options.length ? costRows : [],
  });
  // #795: the 9-argument save checks the base and answers the saved version's row_version; a server before that migration
  // (PGRST202) — the 7-argument one, as before (no check there: the check above stays)
  const saveTx = async (doc: unknown) => {
    const a = txArgs(doc);
    if (newClient) {
      return supabase.rpc("save_estimate_for_client", {
        p_estimate_id: a.p_estimate_id, p_op_id: op.versionId, p_from_customer_id: newClient.customerId, p_customer_id: op.customerId, p_property_id: op.propertyId,
        p_new_version_id: a.p_version_id, p_title: a.p_title, p_version: a.p_version, p_options: a.p_options, p_lines: a.p_lines, p_costs: a.p_costs,
        p_base_version_id: base?.versionId ?? null, p_base_row_version: base?.rowVersion ?? null,
      });
    }
    const checked = await supabase.rpc("save_estimate_version", {
      p_estimate_id: a.p_estimate_id, p_version_id: a.p_version_id, p_title: a.p_title, p_version: a.p_version, p_options: a.p_options, p_lines: a.p_lines,
      p_costs: a.p_costs, p_base_version_id: base?.versionId ?? null, p_base_row_version: base?.rowVersion ?? null,
    });
    if (checked.error?.code !== "PGRST202") return checked;
    return supabase.rpc("save_estimate_version", txArgs(doc));
  };
  // pages the server would refuse are left out, the estimate itself goes (spec 33 П24.7; trigger t07_doc_pages)
  // #732: the key always goes — `[]` is «no pages on purpose», a doc without the key is an older build's (the server keeps
  // the pages it had then)
  const marked = withSavedOn(op.doc, deviceKind(), base ?? undefined, op.auto);
  const sendable = withPagesKey(withSendablePages(marked));
  const first = await saveTx(sendable);
  let saved: unknown = null;
  // #5245: a server without the function yet — the save waits (never two requests: a repeat after a lost answer would give the first client back)
  if (newClient && first.error?.code === "PGRST202") throw new ServerError(first.error.message, 500);
  if (first.error?.code !== "PGRST202") {
    try {
      await run(Promise.resolve(first));
      saved = first.data;
    } catch (e) {
      if (!(e instanceof PermanentError) || !/doc_pages:/.test(e.message) || !sendable.pages.length) throw e;
      const again = await saveTx(withEmptyPages(marked));
      await run(Promise.resolve(again));
      saved = again.data;
    }
  } else {
    await saveLegacy(op, c, versionId!, rows, taxOn, s);
  }
  if (newClient) {
    const at = saved as { version_id?: unknown; row_version?: unknown } | null;
    return typeof at?.version_id === "string" && typeof at.row_version === "number" ? { estimate: { id: op.id, base: { versionId: at.version_id, rowVersion: at.row_version } } } : undefined;
  }
  // #2643: after the version — a refused client (e.g. «do not service») never takes the lines with it; only while it is
  // still a draft (sent meanwhile from another phone: nothing written)
  if (clientMoved) {
    await run(supabase.from("estimates").update({ customer_id: op.customerId, property_id: op.propertyId }).eq("id", op.id).eq("status", "draft"));
  }
  // #795: the version the server has now — this phone's next save of the estimate is checked against it (a server before the
  // 9-argument save answers nothing: read, only when this person wrote it — code-reviewer №6)
  if (typeof saved === "number" && versionId) return { estimate: { id: op.id, base: { versionId, rowVersion: saved } } };
  const after = await estimateBaseAfter(op.id, userId);
  return after ? { estimate: { id: op.id, base: after } } : undefined;
}

/**
 * #795: the base the save goes with. The version the edit was made from is still the current one at the same row_version — that
 * base. The server has this very save already (a repeat after a lost answer: the current version is the one this op made, or
 * the same version written last by this person with this document's save time) — the version as it is now. Else null: a
 * conflict (another phone saved or sent it meanwhile).
 */
async function baseToSend(op: Extract<Op, { k: "estimate.save" }>, currentVersionId: string | null, userId: string): Promise<EstimateBase | null> {
  const base = op.base!;
  if (!currentVersionId) return null;
  const { data } = await read(supabase.from("estimate_versions").select("row_version, updated_by, saved_at:calc_inputs->>savedAt").eq("id", currentVersionId).eq("estimate_id", op.id).maybeSingle());
  if (!data || typeof data.row_version !== "number") return null;
  const now: EstimateBase = { versionId: currentVersionId, rowVersion: data.row_version };
  if (currentVersionId === base.versionId && data.row_version === base.rowVersion) return now;
  const savedAt = (op.doc as { savedAt?: unknown }).savedAt;
  const mine = data.updated_by === userId && (currentVersionId === op.versionId || (typeof savedAt === "string" && data.saved_at === savedAt));
  return mine ? now : null;
}

/**
 * #5249: a save that names no version (an old draft, the editor of a new estimate opened before the first sync) has nothing to be compared with:
 * it goes only over what this person wrote last — a repeat of his own save too — or over no version at all. Another's edit, or a write of the
 * server's own (updated_by null): a conflict. The server checks it again under its lock (20261226430000).
 */
async function wroteLast(estimateId: string, currentVersionId: string | null, userId: string): Promise<boolean> {
  if (!currentVersionId) return true;
  const { data } = await read(supabase.from("estimate_versions").select("updated_by").eq("id", currentVersionId).eq("estimate_id", estimateId).maybeSingle());
  return !!data && data.updated_by === userId;
}

/** #795: the estimate's current version and its row_version now (before this person's op on it): who wrote it does not matter */
export async function estimateBaseNow(estimateId: string): Promise<EstimateBase | null> {
  try {
    const { data: e } = await read(supabase.from("estimates").select("current_version_id").eq("id", estimateId).maybeSingle());
    const vid = (e?.current_version_id as string | null) ?? null;
    if (!vid) return null;
    const { data: v } = await read(supabase.from("estimate_versions").select("row_version").eq("id", vid).maybeSingle());
    return v && typeof v.row_version === "number" ? { versionId: vid, rowVersion: v.row_version } : null;
  } catch {
    return null;
  }
}

/** #5505: the estimate as the server has it now, for a save it refused; null — no answer, not visible, no document */
export async function estimateOnServer(estimateId: string): Promise<TheirEstimate | null> {
  try {
    const { data: e } = await read(supabase.from("estimates").select("status, title, current_version_id").eq("id", estimateId).maybeSingle());
    const versionId = (e?.current_version_id as string | null) ?? null;
    if (!e || !versionId) return null;
    const { data: v } = await read(supabase.from("estimate_versions").select("row_version, calc_inputs").eq("id", versionId).maybeSingle());
    const doc = v?.calc_inputs as EstimateDoc | null | undefined;
    if (!v || typeof v.row_version !== "number" || !Array.isArray(doc?.options) || !doc.settings) return null;
    const ids = doc.options.flatMap((o) => o.lines.map((l) => l.id));
    const costs: Record<string, number> = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await read(supabase.from("estimate_line_costs").select("line_item_id, unit_cost_cents").in("line_item_id", ids.slice(i, i + 100)));
      for (const c of (data ?? []) as { line_item_id: string; unit_cost_cents: number | string }[]) costs[c.line_item_id] = Number(c.unit_cost_cents);
    }
    return { status: String(e.status), title: String(e.title ?? ""), base: { versionId, rowVersion: v.row_version }, doc, costs };
  } catch {
    return null;
  }
}

/** #5505: one small question instead of the whole company: is the estimate another one there now? «status|version|row_version»; null — not known */
export async function estimateMark(estimateId: string): Promise<{ mark: string; base: EstimateBase } | null> {
  try {
    const { data: e } = await read(supabase.from("estimates").select("status, current_version_id").eq("id", estimateId).maybeSingle());
    const versionId = (e?.current_version_id as string | null) ?? null;
    if (!e || !versionId) return null;
    const { data: v } = await read(supabase.from("estimate_versions").select("row_version").eq("id", versionId).maybeSingle());
    return v && typeof v.row_version === "number" ? { mark: `${e.status}|${versionId}|${v.row_version}`, base: { versionId, rowVersion: v.row_version } } : null;
  } catch {
    return null;
  }
}

/**
 * #795: after this person's own op on an estimate (a send locks the version, a signature reopens it…) — the server's version
 * now, for the saves of this phone still in the queue. Only when this person wrote the version last: a version someone else
 * wrote meanwhile stays a conflict (never taken as «mine»). Null — not known (no row, someone else's, no answer).
 */
export async function estimateBaseAfter(estimateId: string, userId: string): Promise<EstimateBase | null> {
  try {
    const { data: e } = await read(supabase.from("estimates").select("current_version_id").eq("id", estimateId).maybeSingle());
    const vid = (e?.current_version_id as string | null) ?? null;
    if (!vid) return null;
    const { data: v } = await read(supabase.from("estimate_versions").select("row_version, updated_by").eq("id", vid).maybeSingle());
    return v && v.updated_by === userId && typeof v.row_version === "number" ? { versionId: vid, rowVersion: v.row_version } : null;
  } catch {
    return null;
  }
}

/**
 * #732 (rule 16): a build before #727 does not know `pages` and saves a doc without the key — the server keeps the pages a
 * newer phone put there (save_estimate_version, step 2 of #543/#732). So this build always names them: its own pages, or
 * `[]` — removed on purpose (the last page taken off, or pages the server refused).
 */
export const withPagesKey = <D extends { pages?: unknown }>(doc: D): D & { pages: NonNullable<D["pages"]> | [] } =>
  ({ ...doc, pages: doc.pages ?? [] }) as D & { pages: NonNullable<D["pages"]> | [] };
/** the estimate without its pages: the key stays, empty (not «an older build's doc») */
const withEmptyPages = <D extends { pages?: unknown }>(doc: D): D & { pages: [] } => ({ ...doc, pages: [] });

/** the separate requests of a save (a server before #1220's public.save_estimate_version) — as they were */
async function saveLegacy(op: Extract<Op, { k: "estimate.save" }>, c: string, versionId: string, rows: ReturnType<typeof versionRows>, taxOn: boolean, s: Extract<Op, { k: "estimate.save" }>["doc"]["settings"]) {
  const saveVersion = (doc: unknown) =>
    run(
      supabase
        .from("estimate_versions")
        .update({
          calc_inputs: doc, engine_version: ENGINE_VERSION,
          // E3: the server counts a use on version 1 (estimate_template_uses); every save keeps the same source
          source: op.templateId ? "template" : "scratch", template_id: op.templateId ?? null, intro_text: op.doc.note ?? null,
          totals: { total: op.totalCents, deposit: op.depositCents, marginPct: op.marginPct },
          // #1219: the rate in ppm and its basis points (a ppm left behind by an editor that writes only the basis points
          // does not count — taxRatePpm)
          tax_enabled: taxOn, tax_rate_ppm: taxRatePpm(s.tax), tax_rate_bps: bpsFromPpm(taxRatePpm(s.tax)), tax_mode: "added_on_top", deposit_rule: s.deposit,
          contract_type: s.caHic ? "ca_home_improvement" : "non_hic",
        })
        .eq("id", versionId),
    );
  // pages the server would refuse are left out, the estimate itself goes (spec 33 П24.7; trigger t07_doc_pages). The
  // server measures its own text (a number as it keeps it): when it still says no to the pages, the estimate goes without them.
  const sendable = withPagesKey(withSendablePages(op.doc));
  try {
    await saveVersion(sendable);
  } catch (e) {
    if (!(e instanceof PermanentError) || !/doc_pages:/.test(e.message) || !sendable.pages.length) throw e;
    await saveVersion(withEmptyPages(op.doc));
  }
  await run(supabase.from("estimates").update({ title: op.title, current_version_id: versionId }).eq("id", op.id));

  // Replace options and lines of this (unlocked) version.
  const { data: oldOpts } = await read(supabase.from("estimate_options").select("id").eq("version_id", versionId));
  const oldIds = ((oldOpts ?? []) as { id: string }[]).map((o) => o.id);
  if (oldIds.length) {
    await run(supabase.from("estimate_line_items").delete().in("option_id", oldIds));
    await run(supabase.from("estimate_options").delete().in("id", oldIds));
  }
  if (!op.doc.options.length) return;
  await run(
    supabase.from("estimate_options").insert(
      rows.options.map((o) => ({
        id: o.id, company_id: c, version_id: versionId, name: o.name, position: o.position, is_recommended: o.isRecommended,
        discount_mode: o.discountMode, discount_value: o.discountValue,
      })),
    ),
  );
  const lines = rows.lines.map((l) => ({
    id: l.id, company_id: c, option_id: l.optionId, position: l.position, line_group: l.group, catalog_item_id: null,
    origin: l.catalogItemId ? "catalog" : "manual", name: l.name, description: l.description,
    quantity: l.quantity, unit: l.unit, unit_price_cents: l.unitPriceCents, taxable: l.taxable, is_optional: l.isOptional,
    // a line hidden from the client ($0 only — the check of estimate_line_items): the page and the PDF leave it out. On
    // every row: a batch insert sends the columns of all rows, a row without the key would send NULL (not null column)
    client_visible: l.clientVisible !== false,
    // only when this save made new ids for a sent estimate (debt 4): the column stays out of older builds' rows
    ...(op.linesFrom?.[l.id] ? { copied_from_line_id: op.linesFrom[l.id] } : {}),
  }));
  if (lines.length) {
    const r = await supabase.from("estimate_line_items").insert(lines);
    // a server before migration 20261108200000 has no copied_from_line_id: the lines go without it (the cost is not
    // copied — as before), never a save that keeps failing and leaves a draft with no lines (director's review #420 №1)
    const noColumn = r.error && (r.error.code === "PGRST204" || r.error.code === "42703") && lines.some((l) => "copied_from_line_id" in l);
    if (noColumn) await run(supabase.from("estimate_line_items").insert(lines.map(({ copied_from_line_id: _, ...l }) => l)));
    else await run(Promise.resolve(r));
  }
  const costRows = lines.filter((l) => op.costs[l.id] !== undefined).map((l) => ({ line_item_id: l.id, company_id: c, unit_cost_cents: op.costs[l.id] }));
  if (costRows.length) {
    // Tech without "view costs" cannot write costs (42501): the estimate itself is still saved. Any other failure
    // (no network, the server's «not now») stops the op — a resend replaces the lines and writes the costs again.
    const r = await supabase.from("estimate_line_costs").upsert(costRows, { onConflict: "line_item_id" });
    if (r.error?.code !== "42501") await run(Promise.resolve(r));
  }
}

/**
 * «＋ Новый клиент» (#4503): the client, its main person and the first address in one server step, public.add_customer —
 * only inserts, for the office and the tech alike (the four writes of createCustomer need the right to change a client,
 * which the tech has not); a repeat with the same ids changes nothing. A server before migration 20261118080000 (no such
 * function): the four writes, as before. #5046: the picked language goes as p_language (only when picked); a server before
 * 20261222100000 does not know it — the client is saved without it rather than refused.
 */
async function addCustomer(c: string, op: Extract<Op, { k: "customer.create" }>) {
  const src = await sourceRef(c, op);
  const args = {
    p_customer_id: op.customerId, p_contact_id: op.contactId, p_property_id: op.propertyId ?? null, p_company_id: c, p_name: op.name,
    p_phone: op.phone || null, p_email: op.email ?? null, p_source_id: src || null, p_address: op.address || op.city || null,
    p_city: op.city || null, p_state: null, p_zip: null, p_status: "active",
  };
  let r = await supabase.rpc("add_customer", op.language ? { ...args, p_language: op.language } : args);
  if (op.language && r.error?.code === "PGRST202") r = await supabase.rpc("add_customer", args);
  if (r.error?.code === "PGRST202") return createCustomer(c, op, "active");
  return run(Promise.resolve(r));
}

/** Customer + primary contact + property (lead → prospect / client); no property without its id (#5331: no address). */
async function createCustomer(
  c: string,
  op: { customerId: string; contactId: string; propertyId?: string; name: string; phone: string; email?: string; sourceId: string; address: string; city: string; state?: string; zip?: string; language?: DocLang },
  status: "prospect" | "active",
) {
  const src = await sourceRef(c, op);
  await run(ins("customers", { id: op.customerId, company_id: c, display_name: op.name, lead_source_id: src || null, status }));
  await run(ins("contacts", { id: op.contactId, company_id: c, customer_id: op.customerId, name: op.name, phone: op.phone, email: op.email ?? null, is_primary: true, ...(op.language ? { preferred_language: op.language } : {}) }));
  await run(supabase.from("customers").update({ primary_contact_id: op.contactId }).eq("id", op.customerId));
  if (!op.propertyId) return;
  // #4369: the lead's state and ZIP (S3); an older queued op without them keeps the column's default
  const place = { ...(op.state?.trim() ? { address_state: op.state.trim().toUpperCase() } : {}), ...(op.zip?.trim() ? { address_zip: op.zip.trim() } : {}) };
  await run(ins("properties", { id: op.propertyId, company_id: c, customer_id: op.customerId, address_line1: op.address || op.city || "—", address_city: op.city || "—", ...place, stories: 1 }));
}

/** wave 7б-2: a location point goes straight away, never through the offline queue — an old point is worthless, and the
 *  server skips one older than 5 min anyway. user_id and company_id come from the server (migration 20261106210000). */
export async function sendVisitPoint(p: { visitId: string; lat: number; lng: number; accuracyM?: number; at: string; source: "status_change" | "foreground" }): Promise<"ok" | "off" | "error"> {
  try {
    const { error } = await supabase.from("user_locations").insert({
      visit_id: p.visitId, lat: p.lat, lng: p.lng, accuracy_m: p.accuracyM ?? null, source: p.source, recorded_at: p.at,
    });
    if (!error) return "ok";
    // the server's own text (migration 20261106210000): sharing is off for me or for the company
    return /location sharing is off/.test(error.message) ? "off" : "error";
  } catch {
    return "error";
  }
}

/** #5257: the order as the server has it now (null — not there, or not this person's to see); `gone` — its lines taken out. The lines first
 *  (#5318): sent between the two reads, the order is «sent» here and the lines are older than its PDF — nothing goes over them; the other
 *  way round it would be a draft with the lines of the PDF, free to be written */
async function orderOnServer(id: string, c: string): Promise<(PoOnServer & { gone: PoOnServer["lines"] }) | null> {
  const all = await pages<PoOnServer["lines"][number]>(() => supabase.from("purchase_order_lines").select("*").eq("po_id", id).eq("company_id", c), [{ col: "id" }]);
  const { data: row } = await read(supabase.from("purchase_orders").select("*").eq("id", id).eq("company_id", c).maybeSingle());
  return row ? { row, lines: all.filter((l) => !l.deleted_at), gone: all.filter((l) => l.deleted_at) } : null;
}

/** #5318: the lines of an order to a server that may not have the newest columns yet: then the order as before, without them */
async function runLines<R extends { error: { code?: string } | null }>(rows: Record<string, unknown>[], put: (rs: Record<string, unknown>[]) => PromiseLike<R>): Promise<R> {
  let r: R | undefined;
  for (const rs of lineRowTries(rows)) {
    r = await put(rs);
    if (r.error?.code !== "PGRST204" && r.error?.code !== "42703") break;
  }
  await run(Promise.resolve(r! as never));
  return r!;
}

/** t25_po_line_lock: the order is being received or closed, its lines do not change */
const isOrderClosed = (e: unknown) => ["po_receiving", "po_cancelled"].includes(String((e as { hint?: unknown } | null)?.hint));

/** lines put in a draft that was sent meanwhile: the sending writes all of its lines again (sendOrder), so one still as it was put in came
 *  after the PDF — it is not in it and goes out */
async function takeBackLines(ids: string[], at: PoOnServer | null, c: string, status = "sent") {
  if (at?.row.status !== status || !at.lines.some((l) => ids.includes(String(l.id)) && Number(l.row_version) === 1)) return;
  await run(supabase.from("purchase_order_lines").update({ deleted_at: new Date().toISOString() }).in("id", ids).eq("company_id", c).eq("row_version", 1));
}

/** the lines written over what was read (`over` — the rows as they were), in an order that turned out to be sent: what the supplier got stands
 *  there again. Only a line nobody wrote since */
async function putBackLines(over: PoOnServer["lines"][number][], at: PoOnServer | null, c: string, status = "sent") {
  if (at?.row.status !== status) return;
  const COLUMNS = ["position", "catalog_item_id", "name", "supplier_sku", "note", "bom_qty", "qty", "unit", "check_pack", ...PO_LINE_SNAPSHOT, "deleted_at"];
  for (const was of over) {
    const row = Object.fromEntries(COLUMNS.filter((k) => k in was).map((k) => [k, was[k]]));
    await run(supabase.from("purchase_order_lines").update(row).eq("id", was.id as string).eq("company_id", c).eq("row_version", Number(was.row_version) + 1));
  }
}

/** one line over the very row that was read (a line taken out comes back); false — it is another row now */
async function writeLineOver(l: { id: string; to?: PurchaseOrderLine; version: unknown }, orderId: string, c: string): Promise<boolean> {
  const { id: _id, company_id: _c, po_id: _p, ...row }: Record<string, unknown> = l.to ? { ...poLineToRow(l.to, orderId, c), deleted_at: null } : { deleted_at: new Date().toISOString() };
  const r = await runLines([row], ([x]) => supabase.from("purchase_order_lines").update(x!).eq("id", l.id).eq("company_id", c).eq("row_version", l.version as number).select("id"));
  return !!(r as { data?: unknown[] | null }).data?.length;
}
const addLines = async (ls: PurchaseOrderLine[], orderId: string, c: string) => {
  for (const rows of bySameColumns(ls.map((l) => poLineToRow(l, orderId, c)))) await runLines(rows, (rs) => supabase.from("purchase_order_lines").upsert(rs, { onConflict: "id", ignoreDuplicates: true }));
};

/**
 * #5318: a draft a person saved. Over another person's draft — the last save wins, as before; never over an order that is not a draft any
 * more: what went to the supplier is what the server keeps (sendOrder). The header only while it is a draft, the lines only over the rows read
 * before it: a sending after that writes them all again, so they are other rows. Sent all the same (a repeat takes no header again) — what was
 * written here goes back to what it was, what was put in goes out, and the person is told.
 */
async function saveDraft(op: Extract<Op, { k: "po.save" }>, c: string, userId: string, later: readonly PoOp[], isThere: (now: PoOnServer) => boolean): Promise<void> {
  const o = op.order;
  const ids = o.lines.map((l) => l.id);
  const over: PoOnServer["lines"][number][] = [];
  const refuse = async (now: PoOnServer | null) => {
    await takeBackLines(ids, now, c);
    await putBackLines(over, now, c);
    // this person sends the order himself right after: that carries all of this
    if (later.some((x) => x.k === "po.save" && x.send)) return;
    if (!now) throw new PermanentError("the order is not there", 404);
    const st = String(now.row.status);
    throw new PermanentError(`the order is ${st}, not a draft`, 400, "P0001", st === "sent" ? "po_sent" : st === "cancelled" ? "po_cancelled" : "po_receiving");
  };
  let now = await orderOnServer(o.id, c);
  if (now && isThere(now)) return writeLineCosts(o.lines, c);
  if (now?.row.status !== "draft") return refuse(now);
  // cut off after the header: it is there, one step of the version is enough
  if (!(Number(now.row.row_version) === o.rowVersion && now.row.updated_by === userId && poHeaderIsThere(o, now, c))) {
    const { id: _id, company_id: _c, ...patch } = poToRow(o, c);
    const { data } = await read(supabase.from("purchase_orders").update(patch).eq("id", o.id).eq("company_id", c).eq("status", "draft").select("id"));
    if (!data?.length) return refuse(await orderOnServer(o.id, c));
  }
  for (let i = 1; ; i++) {
    // a line another phone took out is in this form: it comes back, as the last save says (it would be lost without a word)
    const at = new Map([...now.lines, ...now.gone].map((l) => [String(l.id), l]));
    await addLines(o.lines.filter((l) => !at.has(l.id)), o.id, c);
    let lost = false;
    for (const id of [...ids, ...op.removedLineIds]) {
      const cur = at.get(id);
      const to = o.lines.find((l) => l.id === id);
      if (!cur || (to ? !cur.deleted_at && poLineIsThere(to, cur, o.id, c) : cur.deleted_at)) continue;
      if (await writeLineOver({ id, ...(to ? { to } : {}), version: cur.row_version }, o.id, c)) over.push(cur);
      else lost = true;
    }
    now = await orderOnServer(o.id, c);
    if (now?.row.status !== "draft") return refuse(now);
    // another phone wrote the same line of the draft between the two: once more over it
    if (!lost || i === 3) break;
  }
  await writeLineCosts(o.lines, c);
}

/**
 * #5318 (spec 90 §3.9): a draft the app itself brought to the job's need. Never over a person's number: the order's version is taken first (as
 * nobody saved it, one step), then each line only while it is the very row read here and what the phone saw. Anything else — `recount`:
 * the phone reads the order and counts again from what is there. Sent again after a lost answer it goes on where it stopped.
 */
async function saveDraftChange(o: PurchaseOrder, removed: string[], a: PoAuto, c: string, userId: string): Promise<OpResult | void> {
  const recount: OpResult = { recount: { jobId: a.jobId } };
  const now = await orderOnServer(o.id, c);
  if (!now || o.rowVersion === undefined) return recount;
  // the lines this change adds
  const added = a.lines.filter((id) => !a.seen.some((l) => l.id === id));
  const version = Number(now.row.row_version);
  const again = version === o.rowVersion && now.row.updated_by === userId;
  if (version !== o.rowVersion - 1 && !again) return recount;
  if (again && now.row.status === "cancelled" && o.status === "cancelled") return;
  if (now.row.status !== "draft") {
    await takeBackLines(added, now, c);
    return recount;
  }
  // «again» is told by the person, and he may have two devices: a line the phone does not know, or one it knows gone, is the other's change
  if (again && (now.lines.some((l) => !removed.includes(String(l.id)) && !o.lines.some((x) => x.id === l.id))
    || o.lines.some((l) => !a.lines.includes(l.id) && !now.lines.some((x) => x.id === l.id)))) return recount;
  const at = (id: string) => now.lines.find((l) => l.id === id);
  const target = (id: string) => o.lines.find((l) => l.id === id);
  // each line: there as it is to be (sent before) — nothing to do; as the phone saw it — to write; anything else is a person's
  const write: { id: string; to?: PurchaseOrderLine; version?: unknown }[] = [];
  for (const id of [...a.lines, ...removed]) {
    const cur = at(id);
    const to = target(id);
    const seen = a.seen.find((l) => l.id === id);
    if (to ? cur && poLineIsThere(to, cur, o.id, c) : !cur) continue;
    // a new line not there yet; one the phone saw and another took out — his
    if (!cur) {
      if (seen) return recount;
      write.push({ id, to });
    } else if (seen && poLineIsThere(seen, cur, o.id, c)) write.push({ id, ...(to ? { to } : {}), version: cur.row_version });
    else return recount;
  }
  // a draft is cancelled only as it was seen: no line in it the phone does not know, and its note and date are in the other one
  if (o.status === "cancelled") {
    if (now.lines.some((l) => !removed.includes(String(l.id)))) return recount;
    if (a.after) {
      const other = await orderOnServer(a.after.orderId, c);
      if (!other || other.row.status !== "draft" || (a.after.note && other.row.note !== a.after.note) || (a.after.neededOn && other.row.needed_on !== a.after.neededOn)) return recount;
    }
  }
  if (!again) {
    const { id: _id, company_id: _c, ...patch } = poToRow(o, c);
    const { data } = await read(supabase.from("purchase_orders").update(patch).eq("id", o.id).eq("company_id", c).eq("row_version", o.rowVersion - 1).select("id"));
    if (!data?.length) return recount;
  }
  // a cancelled order's lines stay as they are: nothing came of them
  if (o.status === "cancelled") return;
  let foreign = false;
  const landed: PurchaseOrderLine[] = [];
  const over: PoOnServer["lines"][number][] = [];
  for (const w of write) {
    if (w.to && w.version === undefined) await addLines([w.to], o.id, c);
    else if (!(await writeLineOver({ id: w.id, ...(w.to ? { to: w.to } : {}), version: w.version }, o.id, c))) {
      foreign = true;
      continue;
    } else over.push(at(w.id)!);
    if (w.to) landed.push(w.to);
  }
  // sent from another phone while the lines went: they are not in its PDF
  if (write.length) {
    const after = await orderOnServer(o.id, c);
    if (after?.row.status !== "draft") {
      await takeBackLines(added, after, c);
      await putBackLines(over, after, c);
      return recount;
    }
    // the same person's other device took this very step at the same moment and put in the same material: the next count makes them one
    if (after.lines.some((l) => !o.lines.some((x) => x.id === l.id) && !removed.includes(String(l.id)))) foreign = true;
  }
  // …and the prices of the lines written, also when an earlier try stopped before them
  await writeLineCosts(foreign ? landed : o.lines.filter((l) => a.lines.includes(l.id)), c);
  return foreign ? recount : undefined;
}

async function writeLineCosts(lines: PurchaseOrderLine[], c: string) {
  const costs = lines.filter((l) => l.costCents !== undefined).map((l) => ({ line_id: l.id, company_id: c, unit_cost_cents: l.costCents }));
  if (!costs.length) return;
  const r = await supabase.from("purchase_order_line_costs").upsert(costs, { onConflict: "line_id" });
  if (r.error && !["42501", "42P01", "PGRST205"].includes(r.error.code ?? "")) await run(Promise.resolve(r));
}

/**
 * #5318: an order that goes to the supplier: on the server it is what its PDF is — these lines, all of them and no other, whatever another phone
 * or the app's own change left there. The lines that are the same are touched too: their version moves, so a change of a draft that is on its
 * way on another phone finds other rows than it read (saveDraft, saveDraftChange). Lines, prices, the header last, over the very version read before the lines;
 * not that one — once more. Sent from another phone first (its own PDF is with the supplier) — that one stays: what was written here goes back
 * and the person is told. false — the order is not a draft or a sent one there (being received, closed): the usual save says what comes of it.
 */
async function sendOrder(o: PurchaseOrder, c: string, later: readonly PoOp[], isThere: (now: PoOnServer) => boolean): Promise<boolean> {
  const { id: _id, company_id: _c, ...patch } = poToRow(o, c);
  const header = () => supabase.from("purchase_orders").update(patch).eq("id", o.id).eq("company_id", c);
  type Now = NonNullable<Awaited<ReturnType<typeof orderOnServer>>>;
  const open = (now: Now | null): now is Now => now?.row.status === "draft" || now?.row.status === "sent";
  // one sending is told from another by its time: a repeat of this one has the same
  const isOf = (x: PurchaseOrder, now: Now) => !x.sentAt || !now.row.sent_at || Date.parse(x.sentAt) === Date.parse(String(now.row.sent_at));
  const sentByOther = (now: Now | null) => !!now && ["sent", "partially_received", "received"].includes(String(now.row.status)) && !isOf(o, now) && Number(now.row.revision) >= o.revision;
  const mine = new Set(o.lines.map((l) => l.id));
  const added: string[] = [];
  const over: PoOnServer["lines"][number][] = [];
  // the lines not of this PDF that are out, touched or taken out here: whoever took one out before cannot put it back any more (putBackLines)
  const out = new Set<string>();
  const strayOut = (now: Now) => now.gone.map((l) => String(l.id)).filter((id) => !mine.has(id) && !out.has(id));
  const lines = async (now: Now) => {
    const at = new Map([...now.lines, ...now.gone].map((l) => [String(l.id), l]));
    const fresh = o.lines.filter((l) => !at.has(l.id));
    await addLines(fresh, o.id, c);
    added.push(...fresh.map((l) => l.id));
    const isSame = (l: PurchaseOrderLine) => !at.get(l.id)?.deleted_at && poLineIsThere(l, at.get(l.id)!, o.id, c);
    const known = o.lines.filter((l) => at.has(l.id));
    const same = known.filter(isSame).map((l) => l.id);
    if (same.length) await run(supabase.from("purchase_order_lines").update({ po_id: o.id }).in("id", same).eq("company_id", c).is("deleted_at", null));
    const stray = strayOut(now);
    if (stray.length) await run(supabase.from("purchase_order_lines").update({ po_id: o.id }).in("id", stray).eq("company_id", c));
    stray.forEach((id) => out.add(id));
    for (const w of [...known.filter((l) => !isSame(l)).map((to) => ({ id: to.id, to })), ...now.lines.filter((l) => !mine.has(String(l.id))).map((l) => ({ id: String(l.id) }))]) {
      const cur = at.get(w.id)!;
      if (await writeLineOver({ ...w, version: cur.row_version }, o.id, c)) {
        over.push(cur);
        if (!mine.has(w.id)) out.add(w.id);
      }
    }
  };
  let now = await orderOnServer(o.id, c);
  for (let i = 1; ; i++) {
    if (now && isThere(now)) break;
    if (sentByOther(now)) {
      // this phone's later sending is the one that is there: it says the rest
      if (later.some((x) => x.k === "po.save" && x.order.status === "sent" && x.order.sentAt && isOf(x.order, now!))) return true;
      await takeBackLines(added, now, c);
      await putBackLines(over, now, c);
      throw new PermanentError("the order was sent from another phone", 400, "P0001", "po_sent_twice");
    }
    // this very sending is there, and the goods are being received (its answer was lost): the header went last, so all of it is there
    if (now && ["partially_received", "received"].includes(String(now.row.status)) && o.sentAt && now.row.sent_at && isOf(o, now)) return true;
    if (!open(now)) return false;
    await lines(now);
    // the prices before the header: from it on the order can be received, and what came is written into the cost history by them
    await writeLineCosts(o.lines, c);
    // two phones never chase each other: the fourth time it is written whatever the version — but never over another sending
    const { data } = await read((i < 4 ? header().eq("row_version", Number(now.row.row_version)) : header().eq("status", String(now.row.status)).eq("revision", Number(now.row.revision))).select("id"));
    now = await orderOnServer(o.id, c);
    if (data?.length) break;
  }
  // a line that came between the read and the header; the other phone may be putting its own back at this moment — once more
  for (let i = 1; i < 4 && open(now) && isOf(o, now) && (strayOut(now).length > 0 || !poLinesAreThere(o, now, c)); i++) {
    await lines(now);
    now = await orderOnServer(o.id, c);
  }
  await writeLineCosts(o.lines, c);
  return true;
}

/**
 * spec 37: an order → database. The row first (the lines point to it), then the lines as they are, the lines taken
 * out (deleted_at; the app has no DELETE), and the expected costs — only for who sees costs (42501 for the others:
 * the order itself is saved). A server before the migration has no table: the whole op is a «no» (the store does not
 * send it there: purchaseOrdersLegacy).
 */
async function savePurchaseOrder(op: Extract<Op, { k: "po.save" }>, c: string, userId: string, later: readonly PoOp[]) {
  const o = op.order;
  // made as a draft if new (the server makes every new order a draft, t26), then changed to what the phone has: an
  // upsert would carry the forced draft into the update (EXCLUDED holds what BEFORE INSERT made)
  const row = poToRow(o, c);
  await run(supabase.from("purchase_orders").upsert(row, { onConflict: "id", ignoreDuplicates: true }));
  const { id: _id, company_id: _c, ...patch } = row;
  const write = () => supabase.from("purchase_orders").update(patch).eq("id", o.id).eq("company_id", c);
  /** over whatever is there — #5411: but an edit of a sent order never over a draft (taken back a moment ago): it would send it */
  const writeOver = async (before?: Awaited<ReturnType<typeof orderOnServer>>) => {
    if (op.of !== "sent") return run(write());
    const { data } = await read(write().neq("status", "draft").select("id"));
    if (data?.length) return;
    if (before) {
      // its lines went first, into that draft: they are as they were
      const at = await orderOnServer(o.id, c);
      const known = [...before.lines, ...before.gone];
      await takeBackLines(o.lines.map((l) => l.id).filter((id) => !known.some((l) => l.id === id)), at, c, "draft");
      await putBackLines(known.filter((l) => o.lines.some((x) => x.id === l.id) || op.removedLineIds.includes(String(l.id))), at, c, "draft");
    }
    throw new PermanentError("the order is a draft again", 400, "P0001", "po_unsent");
  };
  const writeLines = async () => {
    // a closed order's lines are not sent (the server keeps them as they are anyway — review SUP2-а №1)
    if (!poLinesEditable(o)) return;
    if (o.lines.length) {
      for (const rows of bySameColumns(o.lines.map((l) => poLineToRow(l, o.id, c)))) {
        await runLines(rows, (rs) => supabase.from("purchase_order_lines").upsert(rs, { onConflict: "id" }));
      }
    }
    if (op.removedLineIds.length) {
      await run(supabase.from("purchase_order_lines").update({ deleted_at: new Date().toISOString() }).in("id", op.removedLineIds).eq("company_id", c));
    }
  };
  const writeCosts = () => writeLineCosts(poLinesEditable(o) ? o.lines : [], c);
  // #5257: a repeat after a lost answer moves nothing — else the version runs ahead of the one the phone counts and the
  // marking that waits is refused as stale. The server has this save already (or this phone's later one), or the very
  // same order: only the costs go, they do not touch the version
  const isThere = (now: PoOnServer) => poOpsAreThere([op, ...later], now, c, userId) || poContentIsThere(op, now, c);
  let now: Awaited<ReturnType<typeof orderOnServer>> = null;
  if (o.status === "draft") return saveDraft(op, c, userId, later, isThere);
  // #5318: a cancel made on a draft (it was never sent here): only while it is one there — an order another phone sent is not cancelled by it.
  // Cancelled there already (this very cancel, its answer lost, too) — done. A sent order cancelled knowingly goes below, as before
  if (o.status === "cancelled" && !o.sentAt && !o.revision) {
    const { data } = await read(write().eq("status", "draft").select("id"));
    if (data?.length) return;
    const st = String((await read(supabase.from("purchase_orders").select("status").eq("id", o.id).eq("company_id", c).maybeSingle())).data?.status ?? "");
    if (st === "cancelled") return;
    if (!st) throw new PermanentError("the order is not there", 404);
    throw new PermanentError(`the order is ${st}, not a draft`, 400, "P0001", st === "sent" ? "po_sent" : "po_receiving");
  }
  if (o.status === "sent") {
    // a save queued by an older build says nothing of sending: a draft there becomes sent only by it
    const there = async () => (await read(supabase.from("purchase_orders").select("status, row_version").eq("id", o.id).eq("company_id", c).maybeSingle())).data;
    // #5411: this sending was there and «Вернуть» behind it too, both go again: a draft is what is wanted — it is not sent once more
    if (op.send && later[0]?.k === "po.unsend" && o.rowVersion !== undefined) {
      const at = await there();
      if (at?.status === "draft" && Number(at.row_version) >= o.rowVersion) return;
    }
    const isDraft = !op.send && (await there())?.status === "draft";
    // …and an edit of a sent order from a phone that does not know the sending was taken back never sends it
    if (isDraft && op.of === "sent") throw new PermanentError("the order is a draft again", 400, "P0001", "po_unsent");
    const sends = op.send || isDraft;
    if (sends && (await sendOrder(o, c, later, isThere))) return;
  }
  if (o.rowVersion !== undefined) {
    const base = o.rowVersion - 1;
    now = await orderOnServer(o.id, c);
    if (now && Number(now.row.row_version) === base) {
      // the header last: its version there means the whole save is there
      await writeLines();
      await writeCosts();
      const { data } = await read(write().eq("row_version", base).select("id"));
      if (data?.length) return;
      // someone was between the two requests: the first try of this very save, or another phone
      const after = await orderOnServer(o.id, c);
      if (!after || !isThere(after)) await writeOver(now);
      return;
    }
    if (now && isThere(now)) return writeCosts();
  }
  // no version known, or someone else's edit: the last save wins, as before — and a marking that waits is refused (po_stale)
  // (lines that are there already are not sent: cut off before the header, then marked by the tech — they would be refused)
  await writeOver();
  if (!now || !poLinesAreThere(o, now, c)) await writeLines();
  await writeCosts();
}
