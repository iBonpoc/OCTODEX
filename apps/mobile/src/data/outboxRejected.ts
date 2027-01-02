/**
 * A change the server refused (docs/specs/23 §3, decision of the director 07.11; any change, not only money — #787): after MAX_TRIES refusals the
 * op leaves the outbox (the server said «no» — sending it again changes nothing), but a deposit, an invoice, a payment
 * or an expense the phone showed as done must not vanish silently. It is kept here, by owner, until the person says
 * «Понятно»: a card in «Профиль и аккаунт» and an item in «Требует внимания» that opens the estimate / invoice / job / visit.
 * Money — the same rule as the confirmation of «Отменить изменение…» (outboxDeps.isMoneyOp): a money kind, or an op
 * that makes an invoice or a payment (the client's approval with its deposit invoice, the company's countersign).
 * The key starts with «octo.cloud.v1.» — company data: the account deletion wipes it with the caches.
 * Pure: test/outboxRejected.test.ts.
 */
import type { Op } from "@/cloud/ops";
import { createdBy, createdOf, isMoneyOp } from "./outboxDeps";
import { changesClient } from "./estimateClient";
import { mineOf, sameRun, REJECTED_KEY, sameOwner, type Owner, type OwnedItem } from "./outboxOwner";
import { MONEY_KINDS } from "./syncLink";
import type { RejectedEstimateEdit } from "./rejectedEstimateCopy";
import { isUnreadOrder, laterOrderOps, type PoOp } from "./purchaseOrderVersion";
import type { EstimateBase, ExpenseEdit, PurchaseOrder } from "./types";
import { clientEditOf, type RejectedClientEdit } from "./rejectedClientEdit";
import { formOf, mergeForm, type RejectedForm } from "./rejectedForm";

export { REJECTED_KEY };
/** a refused change older than this leaves the list by itself (review #263 №10) */
export const REJECTED_KEEP_MS = 30 * 24 * 3600_000;

/** module: a batch of an add-on module's changes the server refused because the module is not active (spec 33 П21.1);
 *  estimate: a send the server refused for a known reason (REJECT_REASONS) */
/** change (#787): any other change the server refused — never dropped silently (rule 6) */
export type RejectedWhat = "deposit" | "invoice" | "payment" | "expense" | "module" | "estimate" | "merge" | "price" | "supplier" | "job" | "client" | "change";
/**
 * The server's refusals we can explain: its hint (a code we chose in a migration) → our own words. Only these: the
 * server's text is never shown (review #259). estimate_lines_mismatch — the lock check of a version (migration
 * 20261108190000, Н1 of spec 33 П23.9).
 */
export const REJECT_REASONS = {
  estimate_lines_mismatch: "sync.stuck.reason.estimateLines",
  // #5571: our own name, told by the server's message (HIDDEN_CHOICE): a line both hidden from the client and «на выбор клиента»
  estimate_hidden_choice: "sync.stuck.reason.hiddenChoice",
  // #1147 (migration 20261112030000): the client signed on the phone another total than the estimate has now
  estimate_total_mismatch: "sync.stuck.reason.estimateTotalChanged",
  // #5381 (migration 20261226485000): …another version than the one sent now, the total may be the same
  estimate_version_changed: "c5381.rejVersion",
  // #2474 (cloud/ops.ts saveEstimate): an edit made while the client signed meanwhile — the signature stays, the edit is not saved
  estimate_signed_meanwhile: "est.rej.signedMeanwhileWhy",
  // #795 (migration 20261118130000, save_estimate_version 9 arguments): another phone saved or sent the estimate first — the
  // edits are kept on the card for «Сделать копию»; the server's hint is row_version_conflict (rejectedOf names it so)
  estimate_changed_meanwhile: "est.rej.changedMeanwhileWhy",
  // #5243 (migration 20261226160000): the estimate was given to another client while the send, the signature or the deposit waited
  estimate_client_changed: "est.rej.clientChanged.why",
  // #5152: any other refusal of an estimate's save (its client or address is not on the server: the lead's link was refused first) —
  // what was typed is kept on the card. Our own name, no server hint
  estimate_not_saved: "est.rej.notSaved.why",
  // #795 PR-2 (migration 20261118140000, update_customer_checked / save_*_people with a base): another phone changed the
  // client's fields or people (the lead's people) first — the edit is not written over theirs; the server's hint is
  // row_version_conflict (rejectedOf names it so)
  client_changed_meanwhile: "client.rej.changedMeanwhileWhy",
  lead_changed_meanwhile: "client.rej.changedMeanwhileLeadWhy",
  // #795 PR-3 (update_job_checked / set_job_tags with a base): another phone changed the job's fields or tags first
  job_changed_meanwhile: "job.rej.changedMeanwhileWhy",
  // #2009 (cloud/ops.ts expense.update): the expense was corrected or removed on another phone first
  expense_changed_meanwhile: "exp.rej.changedMeanwhileWhy",
  // #2009: the server does not let this person write it: deleted, not his any more, or onto a job that is not his
  expense_not_allowed: "exp.rej.notAllowedWhy",
  // step 17 C3 (migration 20261109120000): the merge of two clients
  merge_payment_in_flight: "clientDup.rej.inFlight",
  merge_already_merged: "clientDup.rej.merged",
  // an old phone's people / tags for a card merged meanwhile (save_customer_people, set_customer_tags)
  customer_merged: "clientDup.rej.cardMerged",
  // #3162 (migration 20261117710000): a client who owes is not made inactive — the move the server refused (the phone thought he
  // owed nothing: an invoice came from another phone meanwhile); the client is back «Активный», the card says why
  client_owes: "clients.rej.owes",
  // #4841 (migration 20261226150000, move_lead_client): the lead stays where the server has it; lead_client_changed — also what an old phone
  // still writes for the client the lead has left
  lead_client_changed: "leadMove.rej.changed",
  lead_client_made_here: "leadMove.rej.madeHere",
  lead_is_won: "leadMove.rej.won",
  lead_estimate_sent: "leadMove.rej.sent",
  lead_has_job: "leadMove.rej.job",
  lead_visit_started: "leadMove.rej.visit",
  lead_visit_office: "leadMove.rej.visitOffice",
  lead_estimate_other_client: "leadMove.rej.otherClient",
  lead_estimate_not_yours: "leadMove.rej.notYours",
  lead_unlink_has_work: "leadMove.rej.unlinkWork",
  lead_unlink_trash: "leadMove.rej.unlinkTrash",
  lead_client_no_service: "leadMove.rej.noService",
  // spec 37 (migration 20261110090000): purchase orders
  po_receiving: "po.rej.receiving",
  po_cancelled: "po.rej.cancelled",
  // #5318: a draft's form saved after the order went to the supplier (cloud/ops.ts saveDraft, store savePurchaseOrder): the order stays as sent
  po_sent: "po.rej.sent",
  // …and the order sent from two phones: the first one's stays (sendOrder)
  po_sent_twice: "po.rej.sentTwice",
  // #5411: the sending taken back on another phone: an edit of the sent order does not send it again (savePurchaseOrder)
  po_unsent: "po.rej.unsent",
  // …and what cannot be taken back any more (migration 20261226490000, po_unsend)
  po_unsend_stale: "po.rej.unsendStale",
  po_stale: "po.rej.stale",
  po_received_office: "po.rej.officeOnly",
  po_not_open: "po.rej.notOpen",
  // #865 В1-4б (the server refusal comes with voiding, #1107): the job's invoices would be more than its contract
  invoice_over_contract: "inv.rej.overContract",
  // В1-5 (#1107): a void the server refused — a payment came in meanwhile, or the person may not void
  invoice_has_payments: "inv.void.rej.paid",
  // #5161 (migration 20261226310000, t43): paid by another job's refund, and this job's own refund already paid another invoice with that
  // money. Our own name: the server sends the hint above, for the released phones, and says the case in its message
  invoice_paid_by_credit: "inv.void.rej.credit",
  invoice_void_forbidden: "inv.void.rej.role",
  // a payment into an invoice voided meanwhile (migration 20261112090000, t06_payment_not_void)
  invoice_void: "inv.void.rej.payment",
  // #2015 (migration 20261117570000, cancel_job): the cancel the server refused — the job stays as it was
  job_paid: "job.cancel.rej.paid",
  job_invoice_open: "job.cancel.rej.invoiceOpen",
  job_visit_on_site: "job.cancel.rej.onSite",
  job_done: "job.cancel.rej.done",
  // #1913 (migration 20261117210000): a price group has at most 200 items
  price_group_full: "price.group.rejFull",
  // #3639 (migration 20261117820000): a tech's write on a property deleted meanwhile — said, never dropped silently (rule 6)
  property_deleted: "sync.rej.propertyDeleted",
  // «Доп. работы» (spec 82, #3131; migrations 20261117840000, 20261117860000)
  change_order_conflict: "co.rej.conflict",
  change_order_total_mismatch: "co.rej.totalMismatch",
  change_order_below_billed: "co.rej.belowBilled",
  change_order_locked: "co.rej.locked",
  change_order_job_closed: "co.rej.jobClosed",
  change_order_signature_required: "co.rej.signatureRequired",
  change_order_bad_doc: "co.rej.badDoc",
  // #3371 PR-D1 (migration 20261118170000, #4675: PT402 hint tariff): the company plan is not paid — the change waits, it is
  // saved after the payment (spec 44 §7.0 п.5); the card's words when the store shows it (D2)
  tariff: "plan.rej.notPaid",
  // #5432 (public.trash_items / trash_restore, the server's reasons with «trash_»): what was deleted on the phone is back in its list
  trash_noRight: "c5432.rej.noRight",
  trash_notYours: "c5432.rej.noRight",
  trash_signed: "c5432.why.signed",
  trash_sentOnce: "c5432.why.sent",
  trash_hasDocs: "c5432.rej.hasDocs",
  trash_expired: "c5432.rej.expired",
  trash_parentDeleted: "c5432.rej.parent",
  trash_doNotService: "c5432.rej.doNotService",
  trash_refused: "c5432.rej.again",
  // …and what was made for a client or a lead that went to «Корзина» meanwhile (app.tg_parent_in_trash): kept on the card, sent again after he is back
  customer_in_trash: "c5432.rej.inTrash.customer",
  lead_in_trash: "c5432.rej.inTrash.lead",
} as const;
export type RejectReason = keyof typeof REJECT_REASONS;
/** the server's words of the void it refuses for a credit (test creditWithinJobMoneyWords reads them from the migration) */
export const PAID_BY_CREDIT = "was paid by another job's credit";
/** what app.version_lines_mismatch calls such a line in its refusal (test hiddenChoiceRefusal reads it from the migration) */
export const HIDDEN_CHOICE = "bundled and optional";
/** a refused signature (estimate.sign, estimate.approve): the client's signature was not kept — take it again (review #415 №4) */
const SIGNED_KINDS: readonly string[] = ["estimate.sign", "estimate.approve"];
export const rejectReasonKey = (reason: RejectReason, kind?: string) =>
  kind && SIGNED_KINDS.includes(kind) && (reason === "estimate_lines_mismatch" || reason === "estimate_hidden_choice")
    ? (reason === "estimate_hidden_choice" ? ("sync.stuck.reason.hiddenChoiceSigned" as const) : ("sync.stuck.reason.estimateLinesSigned" as const))
    : REJECT_REASONS[reason];
/** #5152, #5245: the copy of these edits goes to the client of the lead now, not to the one in the edits (copyPlaceOf) */
export const copyMoves = (r: Pick<RejectedOp, "reason">): boolean => r.reason === "estimate_not_saved" || r.reason === "estimate_client_changed";
export const rejectReasonOf = (hint: unknown): RejectReason | undefined =>
  typeof hint === "string" && Object.prototype.hasOwnProperty.call(REJECT_REASONS, hint) ? (hint as RejectReason) : undefined;
export interface RejectedOp {
  /** the outbox item's id */
  id: string;
  owner?: Owner;
  kind: Op["k"];
  what: RejectedWhat;
  /** where it opens: the record the change was about */
  href: string;
  amountCents?: number;
  /** what = module: which module, how many changes were not saved, its own text (ModuleDef.rejectedKey; params {count}) */
  module?: string;
  count?: number;
  labelKey?: string;
  /** a refusal we can explain (REJECT_REASONS): the card says why in our words */
  reason?: RejectReason;
  /** #5571: …and the server's own reason where `reason` says only what was not done (estimate_not_saved): the editor says what to change */
  cause?: RejectReason;
  /** the server's text, kept for support; never shown (our own words on the card, review #259) */
  error: string;
  at: string;
  /** what = price (#1913): the group whose price someone changed first, the item it was written through, the price the
   *  person meant (the screen offers «Поставить $X» — a new write against the price the server has now) */
  groupPrice?: { group: string; itemId: string; mineCents: number; placeholder: boolean };
  /** #5618: the cards of this estimate's earlier refused saves this one was made over: it holds what they hold and takes their place */
  over?: string[];
  /** #2478: an estimate's save refused because the client signed meanwhile — the edits, for «Сделать копию» */
  estimateEdit?: RejectedEstimateEdit;
  /** #4601: a client's edit refused because another phone changed the client first — kept for «Сохранить мои» (rejectedClientEdit) */
  clientEdit?: RejectedClientEdit;
  /** #5318: the order as the person had it in the form (no prices: the card may outlive the right to see them) — the card says what was not saved */
  orderEdit?: OrderEdit;
  /** #5318: what he did with the order after that and it is not done either: cancelled it, marked the material received (how much came, by line) */
  orderUndone?: OrderUndone;
  /** #5387: a refused new expense: its receipt's file on this phone. Named here, the sweep of files (localFiles.ts) leaves it */
  receiptUri?: string;
  /** #5387: …its original instead, not prepared yet: the cloud never gets it as it is (#1558) */
  receiptRaw?: string;
  /** #5432: refused because this client or lead is in «Корзина»: the change itself, whole — «Вернуть клиента» sends it again (store.resendAfterTrash) */
  again?: { parent: { kind: "customer" | "lead"; id: string }; op: Op; /** what he did with that new record after it, in order (laterOfRecord) */ rest?: Op[] };
  /** #2009: everything the person changed in the expense and the server did not take — the card names it (expenseRejectedLines) */
  expenseEdit?: ExpenseEdit;
  /** #5387: what was typed — a new lead or its edit, a new client, a new expense (rejectedForm.ts): the form opens with it */
  form?: RejectedForm;
  /** when it was typed and refused, if the card is newer (a call refused later): its own 30 days */
  formAt?: string;
}

/** "" — nothing in the field; a field not here (a card kept by an older build) — not known */
export type OrderEdit = Partial<Pick<PurchaseOrder, "note" | "neededOn" | "supplierId" | "fulfillment" | "deliverTo" | "taxRatePpm">> & { lines: Pick<PurchaseOrder["lines"][number], "id" | "name" | "qty" | "unit">[] };
export type OrderUndone = { cancel?: true; received?: Pick<PurchaseOrder["lines"][number], "id" | "name" | "qty" | "unit">[] };
/** #5318: a person's save of an order that cannot take it (sent, cancelled, being received there), or a sending after another phone's: one card
 *  per order, with what he had */
const isDraftRefusal = (reason?: RejectReason) => reason === "po_sent" || reason === "po_cancelled" || reason === "po_receiving" || reason === "po_unsent";
export const isOrderSaveRefused = (op: Op, hint: unknown) => op.k === "po.unsend" ? hint === "po_unsend_stale" : op.k === "po.save" && !op.auto && (rejectReasonOf(hint) === "po_sent_twice" || isDraftRefusal(rejectReasonOf(hint)));

/**
 * #5318: a refused save or sending of an order takes the person's later ops on the same order with it: each was made on his version of the order,
 * which the server does not have — sent alone, an edit would go over the other phone's order without a word, a cancel or a marking would be
 * done to it. In their order, the refused one first
 */
export function orderOpsGone(items: readonly OwnedItem[], item: OwnedItem, who: Owner | null): OwnedItem[] {
  const mine = mineOf(items, who);
  const behind = mine.slice(mine.findIndex((x) => x.id === item.id) + 1);
  const later = new Set<Op>(laterOrderOps(item.op, behind.map((x) => x.op)));
  return [item, ...behind.filter((x) => later.has(x.op))];
}

/** the title says the loss that matters most: material that came and is not marked, then a cancel */
const orderTitle = (r: { orderUndone?: OrderUndone }, or: string): string => (r.orderUndone?.received ? "po.rej.receiveTitle" : r.orderUndone?.cancel ? "po.rej.cancelTitle" : or);

const orderCardId = (orderId: string, owner: Owner | undefined, of: string) => `po-${owner?.userId ?? "x"}-${orderId}-${of}`;
const isOrderCard = (r: RejectedOp) => !!r.orderEdit || !!r.orderUndone || r.kind === "po.unsend";
/** the newest card of the order among `list` (the person's own: rejectedMine) */
export const orderCardOf = (list: readonly RejectedOp[], orderId: string): RejectedOp | undefined =>
  list.filter((r) => isOrderCard(r) && r.href === `/purchase-order/${orderId}`).reduce<RejectedOp | undefined>((a, r) => (a && a.at > r.at ? a : r), undefined);

/** the card of the refused ops of one order (orderOpsGone): the last form he typed, and what is not done. `was` — the order before them: the names
 *  of the lines and what had been received. `of` — whose refusal it is (the refused op's id): the same again is the same card (keepRejected) */
export function orderRejected(ops: readonly PoOp[], was: PurchaseOrder, reason: RejectReason, error: string, now: number, owner: Owner | undefined, of: string): RejectedOp {
  const saves = ops.filter((x) => x.k === "po.save");
  // the app's own change of a draft is not what he typed; a cancel is the order as it was
  const own = saves.filter((x) => !x.auto).map((x) => x.order);
  const form = own.filter((o) => o.status !== "cancelled").pop();
  const lines = new Map([was, ...saves.map((x) => x.order)].flatMap((o) => o.lines).map((l) => [l.id, l]));
  const came = new Map(ops.flatMap((x) => (x.k === "po.receive" ? x.lines : [])).map((l) => [l.id, l.received]));
  const received = [...came]
    // on an order not read yet the phone's own number may be the refused one: what he marks now is said all the same
    .filter(([id, qty]) => Number(qty) !== Number(was.lines.find((l) => l.id === id)?.receivedQty ?? 0) || (isUnreadOrder(was) && Number(qty) !== 0))
    .map(([id, qty]) => ({ id, qty, name: lines.get(id)?.name ?? "", unit: lines.get(id)?.unit ?? "" }));
  const cancel = own[own.length - 1]?.status === "cancelled" && reason !== "po_cancelled";
  const orderUndone: OrderUndone | undefined = cancel || received.length ? { ...(cancel ? { cancel } : {}), ...(received.length ? { received } : {}) } : undefined;
  const { note = "", neededOn = "", supplierId = "", deliverTo = "", fulfillment, taxRatePpm } = form ?? was;
  const sending = reason === "po_sent_twice" || saves.some((x) => x.send);
  return {
    id: orderCardId(was.id, owner, of), ...(owner ? { owner } : {}), kind: ops[0]!.k, error, at: new Date(now).toISOString(),
    what: "change", href: `/purchase-order/${was.id}`, labelKey: orderTitle({ orderUndone }, reason === "po_unsend_stale" ? "po.rej.unsendTitle" : sending ? "po.rej.sendTitle" : "po.rej.title"), reason,
    ...(form ? { orderEdit: { note, neededOn, supplierId, deliverTo, fulfillment, ...(taxRatePpm !== undefined ? { taxRatePpm } : {}), lines: form.lines.map(({ id, name, qty, unit }) => ({ id, name, qty, unit })) } } : {}),
    ...(orderUndone ? { orderUndone } : {}),
  };
}

/** «Доп. работы»: what the card says was not done, by the kind of the refused op (#3131) */
const CO_REJ_TITLE = {
  "co.save": "co.rej.title", "co.approve": "co.rej.approveTitle", "co.delete": "co.rej.deleteTitle",
  "co.send": "co.rej.sendTitle", "co.revoke": "co.rej.revokeTitle", "co.decline": "co.rej.declineTitle",
} as const;

/** #5432: what cannot be made while its client or lead is in «Корзина» */
const AGAIN_TITLE = {
  "estimate.add": "c5432.rej.lost.estimate", "estimate.save": "c5432.rej.lost.estimate", "task.save": "c5432.rej.lost.task", "lead.add": "c5432.rej.lost.lead",
  "lead.update": "c5432.rej.lost.leadEdit", "lead.link": "c5432.rej.lost.leadEdit", "lead.convert": "c5432.rej.lost.leadEdit", "lead.book": "c5432.rej.lost.leadEdit",
} as const;
/** the server names the parent in its message («customer_in_trash: <id>») */
function againOf(op: Op, error: string, hint: unknown): RejectedOp["again"] {
  const id = /_in_trash: ([0-9a-f-]{36})/i.exec(error)?.[1];
  if ((hint !== "customer_in_trash" && hint !== "lead_in_trash") || !id || !(op.k in AGAIN_TITLE)) return undefined;
  return { parent: { kind: hint === "lead_in_trash" ? "lead" : "customer", id }, op };
}

/** the lead, estimate or task an op is about; another kind's op — none */
function recordOf(op: Op): string | undefined {
  const [kind] = op.k.split(".");
  const x = op as { id?: string; leadId?: string; estimateId?: string; task?: { id: string } };
  if (op.k === "lead.contactRemove") return undefined; // the id is the contact's
  return kind === "lead" ? x.leadId ?? x.id : kind === "estimate" ? x.estimateId ?? x.id : kind === "task" ? x.task?.id ?? x.id : undefined;
}
/** #5432: a new lead, estimate or task is refused — what waits after it about the same record goes to its card: sent alone, an update of a row
 *  that is not there is no error and vanishes. An op that makes nothing takes nothing: the record is there, its other changes go on their own */
export function laterOfRecord(items: readonly OwnedItem[], item: OwnedItem, who: Owner | null): OwnedItem[] {
  const id = recordOf(item.op);
  if (!id || !createdOf(item).has(id.toLowerCase())) return [];
  const mine = mineOf(items, who);
  return mine.slice(mine.findIndex((x) => x.id === item.id) + 1).filter((x) => recordOf(x.op) === id);
}
/** …and the card with them; a deposit among them — with its sum: the money is in the hand */
export function withLaterOfRecord(rej: RejectedOp, later: readonly OwnedItem[]): RejectedOp {
  if (!rej.again || !later.length) return rej;
  const deposit = later.reduce((n, x) => n + (x.op.k === "estimate.deposit" ? x.op.depositCents : 0), 0);
  return { ...rej, again: { ...rej.again, rest: later.map((x) => x.op) }, ...(deposit ? { amountCents: deposit } : {}) };
}

/**
 * a refused op → what to keep about it; null when it is not money. Whose: the op's owner, else the person signed in
 * when it was refused (an op of an older version has none — never «everybody's», review #263 №6)
 */
export function rejectedOf(item: OwnedItem, error: string, now: number, who: Owner | null, hint?: unknown): RejectedOp | null {
  // #5461: the app's own save — nobody pressed, nothing of a person's is lost: no card. Another phone was first (row_version_conflict) — what it
  // saved comes and is counted anew; any other refusal is remembered for this version of the estimate (`autoRefused`), never tried in a circle
  if (item.op.k === "estimate.save" && item.op.auto) return null;
  const card = cardOf(item, error, now, who, hint);
  if (card && item.op.k === "estimate.save" && item.over) return { ...card, over: item.over };
  const form = card && formOf(item.op);
  return form ? { ...card, form } : card;
}
/** #5618: in the id of a refused estimate save's card — after it the save's own id: what another save held is never taken off by this one's */
const ONE = "~";
/** the id of a card without the save's own part: whose estimate it is (features/estimate/autosave.refusedSaves) */
export const cardRecordId = (id: string): string => id.split(ONE)[0]!;
/**
 * #5618: a save of an estimate is refused — the person's later saves of it still in the queue were made over it (each carries the whole estimate):
 * marked, so that the card of one of them takes the place of this one's. Not marked — not known to hold these edits: both cards stay. A change of
 * the client (`gone` — what left the queue with it) has its own chain (estimateClient.dropClientSave): what is left behind it was made from another
 * client's lines. One sent again from a card was not on the screen: nothing typed since was made over it (sameRun)
 */
export function madeOver(items: readonly OwnedItem[], item: OwnedItem, cards: readonly string[], who: Owner | null, gone: readonly OwnedItem[] = []): OwnedItem[] {
  const op = item.op;
  if (op.k !== "estimate.save" || !cards.length || changesClient(op) || gone.some((x) => changesClient(x.op))) return items as OwnedItem[];
  const at = op.doc?.savedAt ?? "";
  const mine = new Set(mineOf(items, who).filter((x) => x.op.k === "estimate.save" && x.op.id === op.id && x.id !== item.id && sameRun(x, item) && !!at && (x.op.doc?.savedAt ?? "") >= at).map((x) => x.id));
  return mine.size ? items.map((x) => (mine.has(x.id) ? { ...x, over: [...new Set([...(x.over ?? []), ...(item.over ?? []), ...cards])] } : x)) : (items as OwnedItem[]);
}
/** whose estimate a card of a refused save is */
const estimateOf = (r: RejectedOp): string => (r.again?.op.k === "estimate.save" ? r.again.op.id : undefined) ?? /^\/estimate\/([^/?]+)$/.exec(r.href)?.[1] ?? cardRecordId(r.id);
/** #5618: the save time of the document a card keeps — which save it was (features/estimate/autosave.ownCard) */
export const savedAtOf = (r: Pick<RejectedOp, "again" | "estimateEdit">): string | undefined => (r.again?.op.k === "estimate.save" ? r.again.op.doc : r.estimateEdit?.doc)?.savedAt;
/** what a card of a refused estimate save holds, as one text; none — another card, or one that holds more than the save (a deposit made after it) */
function editsOf(r: RejectedOp): string | undefined {
  const op = r.again && !r.again.rest?.length && r.again.op.k === "estimate.save" ? r.again.op : undefined;
  const e = op ?? r.estimateEdit;
  if (r.kind !== "estimate.save" || !e?.doc) return undefined;
  const { savedAt: _s, ...doc } = e.doc;
  return JSON.stringify([!!op, estimateOf(r), e.title, e.customerId, e.propertyId, e.leadId ?? null, e.templateId ?? null, doc, e.costs ?? {}]);
}
function cardOf(item: OwnedItem, error: string, now: number, who: Owner | null, hint?: unknown): RejectedOp | null {
  const op = item.op;
  const owner = item.owner ?? who ?? undefined;
  const base = { id: item.id, ...(owner ? { owner } : {}), kind: op.k, error, at: new Date(now).toISOString() };
  const again = againOf(op, error, hint);
  if (again) {
    const own = op.k === "estimate.save" ? `est-${op.id}${ONE}${item.id}` : op.k === "estimate.add" ? `est-${op.id}` : op.k === "task.save" ? `task-${op.task.id}` : item.id;
    return { ...base, id: `trash-${owner?.userId ?? "x"}-${own}`, what: "change", href: "/settings/trash", labelKey: AGAIN_TITLE[op.k as keyof typeof AGAIN_TITLE], reason: hint as RejectReason, again };
  }
  // a send refused for a reason we can explain: the estimate is back to a draft on the server, the card says why
  const reason = hint === "invoice_has_payments" && error.includes(PAID_BY_CREDIT) ? "invoice_paid_by_credit" : hint === "estimate_lines_mismatch" && error.includes(HIDDEN_CHOICE) ? "estimate_hidden_choice" : rejectReasonOf(hint);
  // (estimate.sign sends first: a quick estimate signed on site — the client's signature is not lost silently, review №1)
  // estimate.approve (the client signs on site / by link) sends first too (review #415 №3)
  if ((op.k === "estimate.send" || op.k === "estimate.sign" || op.k === "estimate.approve") && (reason === "estimate_lines_mismatch" || reason === "estimate_hidden_choice")) return { ...base, what: "estimate", href: `/estimate/${op.id}`, reason };
  // #1147: the client signed on the phone another total than the server's — a refusal for good (22023, never retried);
  // the card says the estimate changed and the client signs again
  if ((op.k === "estimate.sign" || op.k === "estimate.approve") && (reason === "estimate_total_mismatch" || reason === "estimate_version_changed")) return { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: "est.rej.signatureLost", reason };
  if (op.k === "po.save" && reason && isOrderSaveRefused(op, hint)) return orderRejected([op], op.order, reason, error, now, owner, item.id);
  // #5243: said by what was not done; a deposit — with its sum: the money is in the hand
  if (reason === "estimate_client_changed" && op.k !== "estimate.save") {
    if (op.k === "estimate.deposit") return { ...base, what: "deposit", href: `/estimate/${op.id}`, amountCents: op.depositCents, reason };
    if (op.k === "estimate.send" || op.k === "estimate.sign" || op.k === "estimate.approve" || op.k === "estimate.countersign")
      return { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: op.k === "estimate.send" ? "est.rej.notSent" : op.k === "estimate.countersign" ? "est.rej.countersignLost" : "est.rej.signatureLost", reason };
  }
  // #2474: the client signed while the phone's edit waited — the signature stays, the card says the edit was not saved
  // #2478: the edits are kept for «Сделать копию» (rejectedEstimateCopy) — never lost with the refusal
  // #795: another phone saved or sent it first (row_version_conflict) — the same: the edits kept for «Сделать копию»
  const changed = op.k === "estimate.save" && hint === "row_version_conflict";
  if (op.k === "estimate.save" && (reason === "estimate_signed_meanwhile" || changed || !reason || reason === "customer_merged" || reason === "property_deleted" || reason === "lead_client_changed" || reason === "estimate_client_changed")) {
    const estimateEdit: RejectedEstimateEdit = {
      title: op.title, customerId: op.customerId, propertyId: op.propertyId, ...(op.leadId ? { leadId: op.leadId } : {}),
      ...(op.templateId ? { templateId: op.templateId } : {}), doc: op.doc, ...(op.costs ? { costs: op.costs } : {}), ...(changed && op.base ? { base: op.base } : {}),
    };
    // #5245: another client there — the same card, its words say so
    if (reason === "estimate_client_changed") return { ...base, id: `est-${owner?.userId ?? "x"}-${op.id}${ONE}${item.id}`, what: "estimate", href: `/estimate/${op.id}`, labelKey: "est.rej.editsNotSaved", reason, estimateEdit };
    // #5152: a new one is not on the server — its lead or client opens
    if (!changed && reason !== "estimate_signed_meanwhile") return { ...base, id: `est-${owner?.userId ?? "x"}-${op.id}${ONE}${item.id}`, what: "estimate", href: op.base ? `/estimate/${op.id}` : op.leadId ? `/lead/${op.leadId}` : `/client/${op.customerId}`, labelKey: op.base ? "est.rej.editsNotSaved" : "est.rej.notSaved", reason: "estimate_not_saved", estimateEdit, ...(reason ? { cause: reason } : {}) };
    return changed
      ? { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: "est.rej.changedMeanwhile", reason: "estimate_changed_meanwhile", estimateEdit }
      : { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: "est.rej.signedMeanwhile", reason: "estimate_signed_meanwhile", estimateEdit };
  }
  // #2478: «don't sign — change it» queued while the client signed another version — that signature stays, the card says so
  if (op.k === "estimate.reopen" && reason === "estimate_signed_meanwhile") return { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: "est.rej.signedMeanwhile", reason };
  // a merge of two clients the phone showed as done (step 17 C3): never back silently — the kept card, and why
  if ((op.k === "customer.people" || op.k === "customer.tags") && reason === "customer_merged") return { ...base, what: "merge", href: `/client/${op.id}`, labelKey: "clientDup.rej.cardMergedTitle", reason };
  // #3162: «Неактивный» refused — the client owes (an invoice from another phone meanwhile): never back to «Активный» silently
  if (op.k === "customer.status" && reason === "client_owes") return { ...base, what: "client", href: `/client/${op.id}`, reason };
  // #795 PR-2: another phone changed the client (its fields or people) or the lead's people first — a card, never a silent loss
  // #4601: the edit kept on the card — «Сохранить мои» queues it again against what the server has now
  if ((op.k === "customer.update" || op.k === "customer.people") && hint === "row_version_conflict") {
    const clientEdit = clientEditOf(op);
    return { ...base, what: "client", href: `/client/${op.id}`, labelKey: "client.rej.changedMeanwhile", reason: "client_changed_meanwhile", ...(clientEdit ? { clientEdit } : {}) };
  }
  if (op.k === "lead.people" && hint === "row_version_conflict") return { ...base, what: "change", href: `/lead/${op.id}`, labelKey: "client.rej.changedMeanwhileLead", reason: "lead_changed_meanwhile" };
  // #795 PR-3: another phone changed the job (its tax, type, tags, category) first — a card on the job, never a silent loss
  if ((op.k === "job.update" || op.k === "job.tags" || op.k === "job.category") && hint === "row_version_conflict") return { ...base, what: "job", href: `/job/${op.id}`, labelKey: "job.rej.changedMeanwhile", reason: "job_changed_meanwhile" };
  // #4841: the move the server refused — the lead, its draft and visit are back at the first client: the card says why
  if (op.k === "lead.move") return { ...base, what: "change", href: `/lead/${op.leadId}`, labelKey: "leadMove.rej.title", ...(reason ? { reason } : {}) };
  // …and what this phone still wrote for the client the lead has left (a booking, an inspection)
  if (reason === "lead_client_changed" && "leadId" in op && op.leadId) return { ...base, what: "change", href: `/lead/${op.leadId}`, reason };
  // #5432: «Удалить» or «Вернуть» the server did not take — the record is back where it was (the next read), the card says why
  if (op.k === "trash.put" || op.k === "trash.restore")
    return { ...base, what: "change", href: op.k === "trash.put" ? packHref(op.kind, op.ids) : "/settings/trash", labelKey: op.k === "trash.put" ? "c5432.rej.put" : "c5432.rej.restore", ...(reason ? { reason } : {}) };
  if (op.k === "customer.merge") return { ...base, what: "merge", href: `/client/${op.keepId}`, ...(reason ? { reason } : {}) };
  // #1913: an item that did not go into its price group (full): never dropped silently
  if (op.k === "catalog.save" && reason === "price_group_full") return { ...base, what: "price", href: `/catalog/${op.item.id}`, labelKey: "price.group.rejFull", reason };
  // #3639: a tech's late estimate or measurement on a property deleted meanwhile (22023 property_deleted): a card says why
  if (op.k === "estimate.add" && reason === "property_deleted") return { ...base, what: "estimate", href: `/estimate/${op.id}`, labelKey: "sync.rej.propertyDeletedTitle", reason };
  if (op.k === "module.op" && reason === "property_deleted") return { ...base, what: "module", href: `/module/${op.module}/draw`, labelKey: "sync.rej.propertyDeletedTitle", reason };
  // «Доп. работы» are money: any refusal is a card on the job, never dropped silently (rule 6); a known reason says why
  // (a delete of a change order the server never had — 42501 «no such change order» — is gone already: no card)
  if (op.k === "co.delete" && !reason) return null;
  if (op.k === "co.save" || op.k === "co.approve" || op.k === "co.delete" || op.k === "co.send" || op.k === "co.revoke" || op.k === "co.decline") {
    const labelKey = CO_REJ_TITLE[op.k];
    return { ...base, what: "job", href: `/job/${op.jobId}`, labelKey, ...(reason ? { reason } : {}) };
  }
  if (!isMoneyOp(item, MONEY_KINDS)) return changeRejected(op, base);
  switch (op.k) {
    case "estimate.deposit": return { ...base, what: "deposit", href: `/estimate/${op.id}`, amountCents: op.depositCents };
    // the client's approval / the company's countersign that makes the deposit invoice: the estimate it was about
    // the client's signature on site / by link that the server did not keep: say it is the signature, not «a deposit» —
    // the client has to sign again (spec 35 §4д п.10: a tech's on-site signature was dropped this way)
    case "estimate.approve": return { ...base, what: "deposit", href: `/estimate/${op.id}`, labelKey: "est.rej.signatureLost" };
    case "estimate.countersign": return { ...base, what: "deposit", href: `/estimate/${op.id}` };
    // #865: billed above the contract (another phone billed the job meanwhile) — the card says so
    case "invoice.issue": return { ...base, what: "invoice", href: `/job/${op.jobId}`, amountCents: op.totalCents, ...(reason === "invoice_over_contract" ? { reason } : {}) };
    // В1-5: the void the server did not take — the invoice stays live; the card says why
    case "invoice.void": return { ...base, what: "invoice", href: `/invoice/${op.id}`, amountCents: op.totalCents, labelKey: "inv.void.rej.title", ...(reason ? { reason } : {}) };
    // #2015: the cancel of a job the server did not take — the job is back in its list; the card says why
    case "job.cancel": return { ...base, what: "job", href: `/job/${op.jobId}`, labelKey: "job.cancel.rej.title", ...(reason ? { reason } : {}) };
    case "invoice.pay": return { ...base, what: "payment", href: `/invoice/${op.invoiceId}`, amountCents: op.amountCents, ...(reason === "invoice_void" ? { reason } : {}) };
    // #5303: with a visit — the technician's: the money is in his hand, as visit.pay below
    case "payment.record": return { ...base, what: "payment", href: `/invoice/${op.invoiceId}`, amountCents: op.amountCents, ...(reason === "invoice_void" ? { reason } : op.visitId ? { labelKey: "visit.rej.moneyInHand" } : {}) };
    // the money in the tech's hand the server did not take (more than due, the visit cancelled meanwhile…): say it in
    // the tech's words — the office records it (record_visit_payment, #857 О1)
    case "visit.pay": return { ...base, what: "payment", href: `/visit/${op.visitId}`, amountCents: op.amountCents, labelKey: "visit.rej.moneyInHand" };
    case "expense.add": return { ...base, what: "expense", href: op.jobId ? `/job/${op.jobId}` : "/settings/profile", amountCents: op.amountCents, ...(op.receiptUri ? { receiptUri: op.receiptUri } : op.receiptRaw ? { receiptRaw: op.receiptRaw } : {}) };
    // #2009: one card per expense (a later edit of it waited too and is refused the same way) — the store replaces by id
    case "expense.update": {
      const rej = { ...base, id: `exp-${owner?.userId ?? "x"}-${op.id}`, what: "expense" as const, href: `/expense/${op.id}`, labelKey: "exp.rej.edit", expenseEdit: op.set };
      return hint === "row_version_conflict" ? { ...rej, reason: "expense_changed_meanwhile" } : reason === "expense_not_allowed" ? { ...rej, reason } : rej;
    }
    default: return changeRejected(op, base);
  }
}

/**
 * #787: the device's own writes the person did not make as an edit (where they are, a notice read, a snoozed item, a
 * «client notified» mark, a push switch, a lead's contact time) — a refusal of these is no card: nothing they typed is lost
 */
export const QUIET_REJECTED: ReadonlySet<Op["k"]> = new Set<Op["k"]>(["me.location", "notice.read", "attention.snooze", "lead.open", "lead.openRemove", "doc.open", "doc.openRemove", "doc.openResolve", "visit.notified", "me.pushKind", "me.locale"]);
/** a lead's contact time is quiet; the call's outcome or a note the person wrote is not (review №4) */
const quiet = (op: Op): boolean => QUIET_REJECTED.has(op.k) || (op.k === "lead.touch" && !op.outcome && !op.note);
/** #5432: the page of a record of «Корзина» */
export const trashHref = (kind: import("./types").TrashKind, id: string): string =>
  kind === "estimate" ? `/estimate/${id}` : kind === "lead" ? `/lead/${id}` : kind === "customer" ? `/client/${id}` : kind === "expense" ? `/expense/${id}` : kind === "catalog_item" ? `/catalog/${id}` : "/tasks";
/** …of a pack refused whole (no rights): its list — never one record of it as if it alone were to blame */
const packHref = (kind: import("./types").TrashKind, ids: readonly string[]): string => (kind === "lead" && ids.length > 1 ? "/leads" : trashHref(kind, ids[0]!));
/** #5432 (DS Б14): the server took some of the pack — a card for each it did not, with its own reason and its own record */
export function trashRefusals(item: OwnedItem, error: string, now: number, who: Owner | null, e: unknown): RejectedOp[] {
  const op = item.op;
  const no = (e as { no?: unknown } | null)?.no;
  if ((op.k !== "trash.put" && op.k !== "trash.restore") || op.ids.length < 2 || !Array.isArray(no)) return [];
  const card = (ids: string[], key: string, hint: unknown) => {
    const c = rejectedOf({ ...item, op: { ...op, ids } }, error, now, who, hint);
    return c ? [{ ...c, id: `${item.id}-${key}` }] : [];
  };
  const { whole = [], hint } = e as { whole?: readonly string[]; hint?: unknown };
  return [
    ...(no as { id: string; hint: string }[]).filter((r) => op.ids.includes(r.id)).flatMap((r) => card([r.id], r.id, r.hint)),
    ...(whole.length ? card([...whole], "rest", hint) : []),
  ];
}
/** where a subject (a note, a task, a message) lives */
const subjectHref = (type: string, id: string): string | undefined =>
  type === "customer" ? `/client/${id}` : type === "lead" ? `/lead/${id}` : type === "job" ? `/job/${id}` : type === "estimate" ? `/estimate/${id}` : type === "property" ? `/property/${id}` : undefined;
/** #787: the record a refused change was about — where the person fixes it (rule 33); none → «Профиль и аккаунт», where the cards live */
export function changeHref(op: Op): string {
  switch (op.k) {
    case "customer.update": case "customer.people": case "customer.tags": case "customer.status": case "customer.notDup": return `/client/${op.id}`;
    case "file.add": return `/client/${op.customerId}`;
    case "lead.update": case "lead.people": return `/lead/${op.id}`;
    // a record that was never made on the server cannot open: the place it was made from (review №3)
    case "lead.add": return "/leads";
    case "lead.convert": case "lead.book": case "lead.visit": case "lead.prospect": case "lead.link": case "lead.move":
    case "lead.reply": case "lead.touch": case "lead.open": case "lead.openRemove": case "lead.close": case "lead.reopen": case "lead.assign": case "lead.cost": case "lead.contactSave": return `/lead/${op.leadId}`;
    case "job.create": return `/client/${op.customerId}`;
    case "customer.create": return "/clients";
    case "job.category": case "job.complete": case "job.update": case "job.tags": return `/job/${op.id}`;
    case "job.schedule": case "job.material": return `/job/${op.jobId}`;
    case "jobLine.save": return `/job/${op.line.jobId}`;
    case "visit.step": case "visit.checklist": case "chk.item.set": case "chk.item.edit": case "chk.item.remove": case "chk.visit.review": case "chk.visit.mins":
    case "visit.sign": case "visit.inspection": case "visit.cancel": case "visit.noShow": case "visit.reschedule": case "visit.assign": case "photo.add": case "photo.retry":
      return `/visit/${op.visitId}`;
    case "chk.item.add": return `/visit/${op.item.visitId}`;
    case "estimate.add": return `/client/${op.customerId}`;
    case "est.template.save": return "/estimate/templates";
    case "chk.template.save": return `/company/checklist/${op.template.id}`;
    case "estimate.save": case "estimate.send": case "estimate.sign": case "estimate.countersign": case "estimate.revoke": case "estimate.decline":
    case "estimate.reopen": case "estimate.category": case "estimate.approve": case "estimate.deposit":
      return `/estimate/${op.id}`;
    case "doc.open": return op.docType === "invoice" ? `/invoice/${op.docId}` : `/estimate/${op.docId}`;
    case "estimate.remind": return `/estimate/${op.estimateId}`;
    case "invoice.remind": return `/invoice/${op.invoiceId}`;
    case "property.update": case "property.gate": return `/property/${op.id}`;
    case "property.save": return op.isNew ? `/client/${op.property.customerId}` : `/property/${op.property.id}`;
    case "catalog.save": return `/catalog/${op.item.id}`;
    case "catalog.variant": case "catalog.groupPrice": return `/catalog/${op.itemId}`;
    case "supplier.save": return `/suppliers/${op.supplier.id}`;
    case "supplier.tax": return `/suppliers/${op.supplierId}`;
    case "po.save": return `/purchase-order/${op.order.id}`;
    case "po.receive": case "po.unsend": return `/purchase-order/${op.id}`;
    case "note.add": return subjectHref(op.subjectType, op.subjectId) ?? "/settings/profile";
    case "task.save": return subjectHref(op.task.subjectType, op.task.subjectId) ?? "/tasks";
    case "activity.message": case "activity.call": return subjectHref(op.subjectType, op.subjectId) ?? "/settings/profile";
    case "co.save": case "co.approve": case "co.delete": case "co.send": case "co.revoke": case "co.decline": return `/job/${op.jobId}`;
    case "trash.put": return packHref(op.kind, op.ids);
    case "trash.restore": return "/settings/trash";
    case "company.visitSettings": return "/company/schedule";
    case "company.save": case "license.save": case "license.remove": case "contact.save": case "contact.remove": case "company.materialMarkup":
      return "/company";
    case "module.enable": case "module.disable": case "module.saveSettings": case "module.op": return "/company/modules";
    default: return "/settings/profile";
  }
}
/**
 * #787: any other refused change → a card «не сохранено» that opens its record; the device's own quiet writes → none.
 * One card per record and person, not per change (review №1: twenty refused checklist marks of one visit — one card):
 * its id is the person's and the record's, so the store's «replace by id» keeps the latest refusal only
 */
const ID_IN = /[0-9a-f]{8}-[0-9a-f]{4}-/i;
const OWN_CARD: ReadonlySet<Op["k"]> = new Set<Op["k"]>(["job.create", "property.save", "note.add", "note.update", "task.save", "calendarEvent.save", "estimate.add"]);
/** the id of what the op writes; a module's changes are told together */
const ownId = (op: Op): string | undefined =>
  op.k === "module.op" ? undefined : ([...createdBy(op)][0] ?? ("id" in op && typeof op.id === "string" ? op.id : op.k === "calendarEvent.save" ? op.event.id : undefined));
function changeRejected(op: Op, base: Omit<RejectedOp, "what" | "href">): RejectedOp | null {
  if (quiet(op)) return null;
  const href = changeHref(op);
  // #5387: a new record has no page of its own yet («/leads»): its own id tells two of them apart. The company too: «/company» is in each
  // …and a new record under another one's page («/client/…» for a job, a note) is not that one
  const own = OWN_CARD.has(op.k) || !ID_IN.test(href) ? ownId(op) : undefined;
  const key = `${base.owner?.companyId ?? "x"}-${href}${own && !href.includes(own) ? `-${own}` : ""}`.replace(/[^A-Za-z0-9]+/g, "-");
  return { ...base, id: `chg-${base.owner?.userId ?? "x"}-${key}`, what: "change", href };
}

const old = (at: string, now: number) => now - Date.parse(at) >= REJECTED_KEEP_MS;
/** not older than REJECTED_KEEP_MS (a record without a readable time stays: never drop what cannot be dated) */
export const freshRejected = (list: readonly RejectedOp[], now: number): RejectedOp[] =>
  list.filter((r) => !old(r.at, now)).map((r) => (r.formAt && old(r.formAt, now) ? { ...r, form: undefined, formAt: undefined } : r));

/** a card in the place of an earlier one of the same record: what was typed and refused before is still not saved (#2009, #5387) */
export function overCard(was: RejectedOp | undefined, rej: RejectedOp): RejectedOp {
  const form = mergeForm(was?.form, rej.form);
  return { ...rej, ...(was?.expenseEdit && rej.expenseEdit ? { expenseEdit: { ...was.expenseEdit, ...rej.expenseEdit } } : {}), ...(form ? { form } : {}), ...(was?.form && !rej.form ? { formAt: was.formAt ?? was.at } : {}) };
}
/** a refused change kept: one card per id, the newest, over what an earlier one held (overCard); an order's —
 *  what the same refusal left not done (#5318). Another refusal of the order takes the place of a card that has only his form; one that
 *  says what is not done (material that came, a cancel) stays, on its own, until he puts it away */
export function keepRejected(prev: readonly RejectedOp[], rej: RejectedOp, now: number): RejectedOp[] {
  const list = freshRejected(prev, now);
  const old = list.find((x) => x.id === rej.id);
  const replaced = (x: RejectedOp) => x.id === rej.id || ((!!rej.orderEdit || !!rej.orderUndone) && isOrderCard(x) && !x.orderUndone && x.href === rej.href && (sameOwner(x.owner ?? null, rej.owner ?? null) || (!x.owner && !rej.owner)));
  // #5618: this save was made over the refused one, or the very same edits are refused again — nothing of that card is only there
  const edits = editsOf(rej);
  const mine = (x: RejectedOp) => (!x.owner && !rej.owner) || sameOwner(x.owner ?? null, rej.owner ?? null);
  const held = (x: RejectedOp) => mine(x) && (!!rej.over?.includes(x.id) || (!!edits && editsOf(x) === edits));
  return [...list.filter((x) => !replaced(x) && !held(x)), old && isOrderCard(old) ? withOrderBefore(old, rej) : overCard(old, rej)];
}
function withOrderBefore(old: RejectedOp, rej: RejectedOp): RejectedOp {
  const [a, b] = [old.orderUndone, rej.orderUndone];
  const received = [...(a?.received ?? []).filter((l) => !b?.received?.some((x) => x.id === l.id)), ...(b?.received ?? [])];
  const cancel = a?.cancel || b?.cancel;
  const orderUndone = cancel || received.length ? { ...(cancel ? { cancel } : {}), ...(received.length ? { received } : {}) } : undefined;
  const orderEdit = rej.orderEdit ?? old.orderEdit;
  return { ...rej, ...(orderEdit ? { orderEdit } : {}), ...(orderUndone ? { orderUndone, labelKey: orderTitle({ orderUndone }, rej.labelKey ?? "po.rej.title") } : {}) };
}

/** the signed-in person's, in this company, not older than 30 days (one without an owner — the person's, as in the outbox) */
export const rejectedMine = (list: readonly RejectedOp[], who: Owner | null, now: number = Date.now()): RejectedOp[] =>
  who ? freshRejected(list, now).filter((r) => !r.owner || (r.owner.userId === who.userId && r.owner.companyId === who.companyId)) : [];

/** the account of `userId` is deleted: what stays — other people's (one without an owner goes, as in the outbox) */
export const rejectedOthers = (list: readonly RejectedOp[], userId: string | null): RejectedOp[] =>
  list.filter((r) => !!r.owner && r.owner.userId !== userId);

/** #5152: after the person's erasing sign-out: other people's stay, and theirs refused after they were asked (`until`) — nobody told them
 *  of those. One that cannot be dated goes; a card of changes still waiting in the queue stays with them */
export const rejectedAfterErase = (list: readonly RejectedOp[], userId: string, until: number, companies?: ReadonlySet<string>): RejectedOp[] =>
  // #5387: `companies` — only of these; one without an owner stays (whose company it is, is not known)
  list.filter((r) => (!!companies && !(r.owner && companies.has(r.owner.companyId))) || (!!r.owner && r.owner.userId !== userId) || Date.parse(r.at) > until || waitsInQueue(r));

/** the stored text → the list (a broken value → none) */
export function parseRejected(raw: string | null): RejectedOp[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as RejectedOp[]) : [];
  } catch {
    return [];
  }
}

/** #5461: the app's own save refused for another reason than «another phone was first»: this version of this estimate is not counted by itself again */
export const autoRefused = (op: Op, hint: unknown): string | null =>
  op.k === "estimate.save" && op.auto && hint !== "row_version_conflict" ? autoKey(op.id, op.base) : null;
export const autoKey = (id: string, base: EstimateBase | undefined): string => `${id}|${base ? `${base.versionId}|${base.rowVersion}` : ""}`;

/**
 * A module's settings refused as «changed by someone else first» (row_version_conflict): this write and every later
 * waiting settings write of the module go. Each later one was built on this one's base (the phone counts the version up
 * for its own writes), so sending it after the refusal would quietly overwrite the other person's change (review #372 №1).
 */
export function dropSettingsOps(items: readonly OwnedItem[], module: string, who: Owner | null): { kept: OwnedItem[]; gone: OwnedItem[] } {
  const mine = new Set(mineOf(items, who).map((x) => x.id));
  const isGone = (x: OwnedItem) => mine.has(x.id) && x.op.k === "module.saveSettings" && x.op.module === module;
  return { kept: items.filter((x) => !isGone(x)), gone: items.filter(isGone) };
}

/**
 * An estimate template's edit refused as «someone changed it first» (row_version_conflict, spec 07 §12.7): it and every
 * later waiting save or removal of the same template go — each was built on this one's version, and sending it now
 * would quietly overwrite the other phone's change (the lesson of review #372 №1).
 */
export function dropTemplateOps(items: readonly OwnedItem[], templateId: string, who: Owner | null): { kept: OwnedItem[]; gone: OwnedItem[] } {
  const mine = new Set(mineOf(items, who).map((x) => x.id));
  const isGone = (x: OwnedItem) =>
    mine.has(x.id) && x.op.k === "est.template.save" && x.op.template.id === templateId;
  return { kept: items.filter((x) => !isGone(x)), gone: items.filter(isGone) };
}

/**
 * #1913 (the price-key spec, §4.6): a group's price refused as «someone changed it first» (row_version_conflict):
 * it and every later waiting price write of the same group go — each was built on this one's expected price.
 */
export function dropGroupPriceOps(items: readonly OwnedItem[], group: string, who: Owner | null): { kept: OwnedItem[]; gone: OwnedItem[] } {
  const mine = new Set(mineOf(items, who).map((x) => x.id));
  const isGone = (x: OwnedItem) => mine.has(x.id) && x.op.k === "catalog.groupPrice" && x.op.group === group;
  return { kept: items.filter((x) => !isGone(x)), gone: items.filter(isGone) };
}

/**
 * #1834: a supplier's tax refused as «someone changed it first» (row_version_conflict): it and every later waiting tax write of
 * the same supplier go — each was built on the rate this one saw; sending them would quietly overwrite the other office's rate.
 */
export function dropSupplierTaxOps(items: readonly OwnedItem[], supplierId: string, who: Owner | null): { kept: OwnedItem[]; gone: OwnedItem[] } {
  const mine = new Set(mineOf(items, who).map((x) => x.id));
  const isGone = (x: OwnedItem) => mine.has(x.id) && x.op.k === "supplier.tax" && x.op.supplierId === supplierId;
  return { kept: items.filter((x) => !isGone(x)), gone: items.filter(isGone) };
}

/** the card «the supplier's tax was not saved: someone changed it first» — it opens the supplier; one card per supplier and person */
export function supplierTaxRejected(prev: readonly RejectedOp[], gone: readonly OwnedItem[], error: string, now: number, who: Owner | null): RejectedOp[] {
  const last = [...gone].reverse().find((x) => x.op.k === "supplier.tax");
  if (!last || last.op.k !== "supplier.tax") return [...prev];
  const id = `supplierTax.${last.op.supplierId}.${who?.userId ?? ""}.${who?.companyId ?? ""}`;
  const owner = last.owner ?? who ?? undefined;
  const rec: RejectedOp = { id, ...(owner ? { owner } : {}), kind: "supplier.tax", what: "supplier", href: `/suppliers/${last.op.supplierId}`, labelKey: "sup.rej.taxStale", error, at: new Date(now).toISOString() };
  return [...freshRejected(prev, now).filter((x) => x.id !== id), rec];
}

/** the one card per group and person «the group's price was changed by someone else — yours $X is not saved»: the last
 *  price meant (the latest of the dropped writes) */
export function groupPriceRejected(prev: readonly RejectedOp[], gone: readonly OwnedItem[], error: string, now: number, who: Owner | null, labelKey = "price.group.rejConflict"): RejectedOp[] {
  const last = [...gone].reverse().find((x) => x.op.k === "catalog.groupPrice");
  if (!last || last.op.k !== "catalog.groupPrice") return [...prev];
  const op = last.op;
  const id = `groupPrice.${op.group}.${who?.userId ?? ""}.${who?.companyId ?? ""}`;
  const owner = last.owner ?? who ?? undefined;
  const rec: RejectedOp = {
    id, ...(owner ? { owner } : {}), kind: "catalog.groupPrice", what: "price", href: `/catalog/${op.itemId}`, labelKey,
    groupPrice: { group: op.group, itemId: op.itemId, mineCents: op.priceCents, placeholder: op.placeholder }, error, at: new Date(now).toISOString(),
  };
  return [...freshRejected(prev, now).filter((x) => x.id !== id), rec];
}

/** the card «the template was not saved: changed on another phone» — it opens «Шаблоны смет» (spec 07 §12.7) */
/**
 * #1958 (а): an item's cost refused as «changed meanwhile» (catalog_set_item_costs, row_version_conflict — another phone
 * or a price-list upload changed it first): one card per item and person, the newest refusal; it opens the item, and the
 * truth is read again. The rest of the save (name, unit…) was written — only the cost was not. The same card, other words,
 * for «the tax of this item is its supplier's» (hint supplier_tax, #1834).
 */
export function itemCostRejected(prev: readonly RejectedOp[], item: OwnedItem, error: string, now: number, who: Owner | null, labelKey = "price.cost.rejConflict"): RejectedOp[] {
  if (item.op.k !== "catalog.save") return [...prev];
  const owner = item.owner ?? who ?? undefined;
  const id = `cost.${item.op.item.id}.${owner?.userId ?? ""}.${owner?.companyId ?? ""}`;
  const rec: RejectedOp = {
    id, ...(owner ? { owner } : {}), kind: "catalog.save", what: "price", href: `/catalog/${item.op.item.id}`,
    labelKey, error, at: new Date(now).toISOString(),
  };
  return [...prev.filter((x) => x.id !== id), rec];
}

export function templateRejected(item: OwnedItem, error: string, now: number, who: Owner | null): RejectedOp {
  const owner = item.owner ?? who ?? undefined;
  return { id: item.id, ...(owner ? { owner } : {}), kind: item.op.k, what: "estimate", href: "/estimate/templates", labelKey: "est.tpl.rejConflict", error, at: new Date(now).toISOString() };
}

/** the one card «settings not saved: someone else changed them» per module and person; a later batch adds to its count */
export function settingsRejected(prev: readonly RejectedOp[], module: string, count: number, error: string, now: number, who: Owner | null): RejectedOp[] {
  const id = `settings.${module}.${who?.userId ?? ""}.${who?.companyId ?? ""}`;
  const was = prev.find((x) => x.id === id && sameOwner(x.owner ?? null, who));
  const rec: RejectedOp = {
    id, ...(who ? { owner: who } : {}), kind: "module.saveSettings", what: "module", href: "/company/modules", module, count: (was?.count ?? 0) + count,
    labelKey: "mod.settingsConflict", error, at: new Date(now).toISOString(),
  };
  return [...freshRejected(prev, now).filter((x) => x.id !== id), rec];
}

const moduleCardId = (module: string, who: Owner | null) => `module.${module}.${who?.userId ?? ""}.${who?.companyId ?? ""}`;

/**
 * The one card «not saved on the server: the module is not active» per module and person. #808 (spec 85): the changes are
 * not erased — they wait on the phone (data/outboxParked.ts) and go when the module is usable again; `count` is how many
 * wait now (not added to the card's count: the same changes are counted once).
 */
export function moduleRejected(prev: readonly RejectedOp[], module: string, count: number, error: string, now: number, who: Owner | null, labelKey?: string): RejectedOp[] {
  const id = moduleCardId(module, who);
  const rec: RejectedOp = {
    id, ...(who ? { owner: who } : {}), kind: "module.op", what: "module", href: "/company/modules", module, count,
    ...(labelKey ? { labelKey } : {}), error, at: new Date(now).toISOString(),
  };
  return [...freshRejected(prev, now).filter((x) => x.id !== id), rec];
}

/** #808: the card says how many wait NOW — a change made after the refusal waits with them (code-reviewer №6); the same array
 *  when every card already says so */
export function withModuleCounts(prev: readonly RejectedOp[], count: (module: string) => number, who: Owner | null): readonly RejectedOp[] {
  let changed = false;
  const out = prev.map((x) => {
    if (x.kind !== "module.op" || !x.module || x.id !== moduleCardId(x.module, who)) return x;
    const n = count(x.module);
    if (n <= 0 || n === x.count) return x;
    changed = true;
    return { ...x, count: n };
  });
  return changed ? out : prev;
}

/** #808: the module is usable again and its waiting changes go — its card goes (the same array when it has none) */
export function withoutModuleCards(prev: readonly RejectedOp[], modules: readonly string[], who: Owner | null): readonly RejectedOp[] {
  const ids = new Set(modules.map((m) => moduleCardId(m, who)));
  return prev.some((x) => ids.has(x.id)) ? prev.filter((x) => !ids.has(x.id)) : prev;
}

// ---------------------------------------------------------------------------------------------------------------------
// #4722 (#3371 PR-D2): the company plan is not paid (the server's hint «tariff», #4675). One card per person and company:
// the changes are not erased — they wait on the phone (outboxParked.parkTariffOps) and go after the payment; `count` is how
// many wait now. Its words: «not on the server yet: the plan is not paid» + why (REJECT_REASONS.tariff). Opens the settings
// (the «Тариф» screen of spec 44 §11 lives there).

const tariffCardId = (who: Owner | null) => `tariff.${who?.userId ?? ""}.${who?.companyId ?? ""}`;
/** the tariff card of this person (its testID: `rejected-${id}`) */
export const isTariffCard = (r: Pick<RejectedOp, "id">, who: Owner | null) => r.id === tariffCardId(who);

/** #5152: a card about changes that are not gone — parked in the queue until the module or the plan is back (moduleRejected, tariffRejected) */
export const waitsInQueue = (r: RejectedOp): boolean =>
  r.kind === "module.op" && ((!!r.module && r.id === moduleCardId(r.module, r.owner ?? null)) || isTariffCard(r, r.owner ?? null));

export function tariffRejected(prev: readonly RejectedOp[], count: number, error: string, now: number, who: Owner | null): RejectedOp[] {
  const id = tariffCardId(who);
  const rec: RejectedOp = {
    id, ...(who ? { owner: who } : {}), kind: "module.op", what: "module", href: "/settings", count,
    labelKey: "plan.rej.title", reason: "tariff", error, at: new Date(now).toISOString(),
  };
  return [...freshRejected(prev, now).filter((x) => x.id !== id), rec];
}

/** the card says how many wait NOW (a change made after the refusal waits with them); the same array when it already does */
export function withTariffCount(prev: readonly RejectedOp[], count: number, who: Owner | null): readonly RejectedOp[] {
  const id = tariffCardId(who);
  const i = prev.findIndex((x) => x.id === id);
  if (i < 0 || count <= 0 || prev[i]!.count === count) return prev;
  return prev.map((x, k) => (k === i ? { ...x, count } : x));
}

/** the plan is paid and the waiting changes go — the card goes (the same array when there is none) */
export function withoutTariffCard(prev: readonly RejectedOp[], who: Owner | null): readonly RejectedOp[] {
  const id = tariffCardId(who);
  return prev.some((x) => x.id === id) ? prev.filter((x) => x.id !== id) : prev;
}
