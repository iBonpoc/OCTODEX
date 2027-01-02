import type { DocAttachPage } from "@/features/docPages";
import type { CustomOption, CustomSettings, LineGroup } from "@octo/estimating-engine";
import type { PortalData } from "@/cloud/portal";

/**
 * Local domain types (subset of docs/04-domain-model.md v0.3.1).
 * Same shape the Supabase/PowerSync layer will provide in wave 5. Money is integer cents.
 */
/** sales (wave П3a security check): the office without planning — leads, estimates, clients; does not move, assign or cancel visits */
export type Role = "tech" | "dispatcher" | "director" | "sales";
export type ID = string;

export interface Member {
  id: ID;
  name: string;
  initials: string;
  kind: "employee" | "sub";
  roles: Role[];
  email?: string;
  phone?: string;
  /** not working in the company now: invited and not joined yet, or switched off (`disabled` tells which).
   *  Pickers, assignment and signing leave such people out; old records still find their name in `members`. */
  pending?: boolean;
  /** wave 7-2 (S21): the invitation behind a pending person (cloud: public.invitations) and when its link stops working */
  invitationId?: ID;
  expiresAt?: string;
  /** wave 7-2: switched off by the owner/admin (membership «disabled»); always together with `pending` */
  disabled?: boolean;
  /** wave 7а-2b (S22): deleted their account (membership «deleted»); always together with `pending`. The name is not in the
   *  data (the server no longer gives it): screens show `memberName` / `memberLabel` (features/team.ts) → «Удалённый пользователь». */
  deleted?: boolean;
  /* ---- signing for the company (docs/specs/07 §2.2 А, wave E2a) ---- */
  /** may sign contracts for the company (everyone by default; the owner can take it away) */
  canSignContracts?: boolean;
  /** shown under the signature: "Technician" */
  title?: string;
  /** CA home improvement salesperson registration number */
  hisNumber?: string;
  /** #4901: the person's own language — the language of their app (public.users.locale, written by them only); the crew's papers
   *  (the work order) are printed in it (rule 7). Unknown (demo people, an invitation) — absent; the server's default is en */
  language?: import("@/i18n/translate").DocLang;
  /** E2b-2: the company owner (the only one who gives or takes the right to sign); absent in demo data → a director counts */
  isOwner?: boolean;
  /** wave 7б-2: shares their location during visits (server: memberships.share_location); unknown → not said */
  sharesLocation?: boolean;
}

/**
 * Where leads come from — the company's own list (founder 04.11): a marketplace (Thumbtack, Yelp…), ads, a person
 * (friend, contractor Kolya…) or own channels (website, repeat client, referral). Hidden, never deleted, once it has leads.
 */
export type SourceKind = "marketplace" | "ads" | "person" | "own";
export const SOURCE_KINDS: SourceKind[] = ["marketplace", "ads", "person", "own"];
export interface Source {
  id: ID;
  name: string;
  kind: SourceKind;
  /** a person source: how to reach them; optionally an existing client */
  phone?: string;
  email?: string;
  customerId?: ID;
  note?: string;
  active: boolean;
  system?: boolean;
  position?: number;
}

/** prospect: has an estimate but has not signed yet (not in the main client list); archived / do_not_service: closed */
export const CUSTOMER_STATUSES = ["prospect", "active", "archived", "do_not_service"] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];
/** a person in the company (story map §5 Membership): at work, switched off (S21), deleted their account (S22).
 *  The app keeps it on Member as flags (`pending` + `disabled` / `deleted`); an invitation is an Invitation, not a status here. */
export const MEMBERSHIP_STATUSES = ["active", "disabled", "deleted"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];
export interface Customer {
  id: ID;
  /** CLT-0001, assigned by the server (demo: by the app) */
  number?: string;
  name: string;
  /** cached main phone / email of the main person (search, duplicates, quick call) */
  phone: string;
  email?: string;
  sourceId: ID;
  /** positive = customer owes us */
  balanceCents: number;
  status?: CustomerStatus;
  /** why the client is "do not service" */
  statusReason?: string;
  /** people of the client, each with several phones and emails (docs/specs/04 §3.2) */
  people?: Person[];
  tagIds?: ID[];
  /** wave П-1 (13 §5): the parts of the name (server: first_name, last_name, company_name); name stays the shown one */
  firstName?: string;
  lastName?: string;
  companyName?: string;
  /** address for invoices when it is not the property (server: billing_address_*); absent = the property address */
  billing?: BillingAddress;
  /** wave П-2a: no sales tax on this client's new documents (server: tax_exempt; signed ones never change) */
  taxExempt?: boolean;
  /** certificate number or reason */
  taxExemptNote?: string;
  /** step 17 C3 (docs/specs/04 §13): this card was merged into that one (server: merged_into_customer_id; it is archived) */
  mergedIntoId?: ID;
  /** clients the office said are not duplicates of this one (server: not_duplicate_ids) */
  notDuplicateIds?: ID[];
  /** #4503: who added the card and when (server: created_by / created_at, set by the server from the login); absent — unknown (older) */
  createdBy?: ID;
  createdAt?: string;
}
export interface BillingAddress {
  line1: string;
  line2?: string;
  unit?: string;
  city: string;
  state?: string;
  zip?: string;
}

/** A person of a client or a lead: one shape for both (agreed with the leads chat, 05.11.2026). */
export type PersonRole = "main" | "spouse" | "assistant" | "tenant" | "property_manager" | "accountant" | "other";
export interface PersonPhone {
  number: string;
  label: PhoneLabel;
  primary?: boolean;
}
export interface PersonEmail {
  address: string;
  primary?: boolean;
}
export interface Person {
  id: ID;
  name: string;
  role: PersonRole;
  phones: PersonPhone[];
  emails: PersonEmail[];
  language?: import("@/i18n/translate").DocLang;
  /** #5062: who wrote `language` — "request": taken from a request while nothing was chosen; "company": «как у компании» put back by
   *  hand (`language` is empty on purpose); absent — chosen, or never touched. Server: contacts.language_source, kept by its trigger */
  languageSource?: "request" | "company";
  /** when it became so: what went to the client before keeps its language */
  languageSourceAt?: string;
}

/** Company tag on clients (VIP, Regular…): neutral, never coloured (colour is only for statuses). */
export interface Tag {
  id: ID;
  name: string;
  active: boolean;
  position: number;
  system?: boolean;
}

export const PROPERTY_KINDS = ["single_family", "multi_family", "commercial", "hoa_common"] as const;
export type PropertyKind = (typeof PROPERTY_KINDS)[number];
export interface Property {
  id: ID;
  customerId: ID;
  /** street line (line1) */
  address: string;
  /** shown line: "City, ST zip" (built from place when it is known) */
  city: string;
  stories: number;
  /** C2 (docs/specs/04 §3): apartment / suite, the city / state / zip apart, a label ("Home", "Rental"), the kind */
  unit?: string;
  place?: { city: string; state?: string; zip?: string };
  label?: string;
  kind?: PropertyKind;
  /** dog, side gate, parking — whoever sees the property sees these */
  accessNotes?: string;
  /** office always; a tech and sales only on the day of their visit and the day before (server: app.can_see_gate_code) */
  gateCode?: string;
  /** people of the property: links to the client's people (tenant, property manager) */
  contactIds?: ID[];
  /** wave П-1: where it is on the map (server: geo_lat / geo_lng), for the map and «distance from me»; absent = unknown */
  geo?: { lat: number; lng: number };
  /** #4503: who added the address and when (server: created_by / created_at); absent — unknown (older) */
  createdBy?: ID;
  createdAt?: string;
}

/** unscheduled: client signed, the contractor has not picked a date yet (not in the plan) */
/** an inspection is a visit, not a job: no "lead" / "estimate" statuses (docs/specs/03 §4.4) */
export const JOB_STATUSES = ["unscheduled", "scheduled", "in_progress", "done"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export interface Job {
  id: ID;
  /** #4986: another person's deal of this salesman — the server gave it without money (amountCents, tax are not real:
   *  show «—», never $0); he does not change it (opOnForeignDeal) */
  moneyHidden?: boolean;
  propertyId: ID;
  title: string;
  status: JobStatus;
  amountCents: number;
  estimateId?: ID;
  /** direction of the business (docs/specs/11-trade.md): from the estimate when the job is made */
  serviceCategoryId?: ID;
  /** wave П-1 (13 §5, 15-flows §3.1): JOB-0001 from the server; absent until the job is synced («New job»).
   *  title is the job's own name only — the number is never put in it */
  number?: string;
  /** the client of the job (server: jobs.customer_id); absent in old saved data → through the property */
  customerId?: ID;
  description?: string;
  /** a job type of the company (JobType); absent = not set (old jobs) */
  jobTypeId?: ID;
  /** wave П-2a: tags of the job (the company's Tag list, server: job_tags) */
  tagIds?: ID[];
  /** #865: the contract's tax as signed (server: the client's approval of the job's approved version, selection → tax) */
  contractTaxCents?: number;
  /** #5095: a tech's phone only — what the job's credit notes (he reads none) billed back, from the server's ready sum (visit_dues) */
  billedBackCents?: number;
  /** #5146: the server gave it without its sum (a technician). `amountCents` is then only what is still to take on its contract (the server's
   *  visit_dues): what a visit takes is counted from it as before, also after an extra signed on site; never shown as the job's sum */
  amountHidden?: true;
  /** a tech's phone only: with amountHidden — by how much the job is billed above its sum, nothing to take until an extra covers it; #5161: also
   *  how much a refund takes off the final he makes (visit_dues is already less by it) */
  overbilledCents?: number;
  /** wave П-2a: tax of a job without an estimate (server: jobs.tax_enabled / tax_rate_bps); an exempt client → off */
  taxEnabled?: boolean;
  taxRateBps?: number;
  /** #1219: the rate in ppm (8.875 % = 88750; server jobs.tax_rate_ppm) — the rate when set; absent — the basis points */
  taxRatePpm?: number;
  /** #2015 (spec 38 §12): a cancelled job (db.cancelledJobs) — why and when (server: jobs.cancel_reason / cancelled_at) */
  cancelReason?: string;
  cancelledAt?: string;
  /** #3868 (spec 82 §14.2 Р5): the job is closed on the server (jobs.status = 'closed'), not only completed — the app shows both as
   *  `done`, but a closed job takes no change orders (change_order_job_closed); a completed one does (#3860) */
  closed?: boolean;
  /** #5533: when the job was completed (server: jobs.completed_at); absent — not completed, or an older copy that does not say */
  completedAt?: string;
}

/** #2227: the supplier's data of one variant of an item (catalog_items.variant_skus); absent — the item's own */
export interface ItemVariant {
  sku?: string;
  supplierId?: ID;
  purchaseUnit?: string;
  packSize?: string;
}

/** A line of a job made without an estimate (wave П-2a, server: job_line_items). The server owns the totals:
 *  totalCents = floor(qty × price + 0.5), the job's amountCents = @octo/estimating-engine jobLinesTotals. */
export interface JobLineItem {
  id: ID;
  jobId: ID;
  position: number;
  name: string;
  description?: string;
  catalogItemId?: ID;
  /** decimal as text ("2.5"), as in estimate lines */
  quantity: string;
  unitPriceCents: number;
  taxable: boolean;
  totalCents: number;
  /** #5146: the server gave this line without its price (a technician). The two sums above are then NOT $0: never shown, counted
   *  or sent (features/jobLines.ts jobPricesHidden); the job's own sum is the server's */
  priceHidden?: true;
  /** with priceHidden: what «Наряд» takes from the catalog item, which is not given either */
  unit?: string;
  material?: true;
}

/** The company's list of job types (13 §3.4 п. 8, server: job_types): a preset (seedKey, translated in the app) or an
 *  own name; archived ones stay for old jobs. Not a status. */
export const JOB_TYPE_SEED_KEYS = ["install", "repair", "service", "warranty", "other"] as const;
export type JobTypeSeedKey = (typeof JOB_TYPE_SEED_KEYS)[number];
export interface JobType {
  id: ID;
  seedKey?: JobTypeSeedKey;
  name?: string;
  position: number;
  archivedAt?: string;
}

/** A file's record (server: public.files). The photos of a visit (Visit.photos) are a view on the same rows. */
export type FileKind = "photo" | "receipt" | "signature" | "drawing" | "document";
export interface FileItem {
  id: ID;
  kind: FileKind;
  jobId?: ID;
  visitId?: ID;
  customerId?: ID;
  stage?: "before" | "during" | "after" | "other";
  storageKey?: string;
  /** #4628 (#1080): whether the cloud has the file — from the row (repo.ts inCloudOf), as Photo.inCloud: false — a row whose file has
   *  not come (never asked for its link), true — in the cloud, absent — not known (a file of this phone, an older cache): as before */
  inCloud?: boolean;
  at: string;
  /** a module's measurement and its drawn element the photo belongs to (files.measurement_id / element_id, M5d) */
  measurementId?: ID;
  elementId?: ID;
  /** the photo on this phone until it is uploaded (never sent as a field) */
  uri?: string;
  /** #1441: the cloud refused the file — the same mark as a visit's photo (Photo.upload): shown with «Повторить». Optional:
   *  a record from an older build has none (rule 16) */
  upload?: { failed: PhotoFail; at: string };
}

export type VisitStep = "scheduled" | "en_route" | "on_site" | "working" | "signed" | "paid" | "done";
/** the steps a job visit walks through on site (an inspection ends with "done", docs/specs/03 §4.1) */
export const VISIT_STEPS: VisitStep[] = ["scheduled", "en_route", "on_site", "working", "signed", "paid"];
/** every status of a visit the story map lists (docs/15-story-map.md §5): the steps, "done" and "cancelled" */
export const VISIT_STATUSES = [...VISIT_STEPS, "done", "cancelled"] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export type VisitKind = "inspection" | "install" | "service" | "follow_up";
/** why a visit was cancelled (docs/specs/03 §4.1); "no_show" = the client was not home */
export const CANCEL_REASONS = ["client_cancelled", "no_show", "reschedule_later", "we_cancelled", "other"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];
/** a visit the office cancelled: the visit as it was + why and when */
export type CancelledVisit = Visit & {
  cancelReason: CancelReason;
  cancelText?: string;
  cancelledAt: string;
  /** who closed it (server: visits.cancelled_by) — #2066: the tech at the door, or the office */
  cancelledBy?: ID;
};

/** a checklist item: a tick, or a photo (docs/specs/08 §3.2) */
export type ChecklistItemKind = "check" | "photo";
/** why an item was skipped (optional): not on the site, the client refused, unsafe, other (docs/specs/08 §3.2) */
export const NA_REASONS = ["not_on_site", "client_refused", "unsafe", "other"] as const;
export type NaReason = (typeof NA_REASONS)[number];

/**
 * One item of a visit's checklist (docs/specs/08 §3.2, §10.1; server: visit_checklist_items, one row each).
 * Old saved data and old servers have only { id, label, done }: features/checklist.ts reads a missing kind as "check"
 * and a missing required as true (the app held the signature until every item was ticked).
 */
export interface ChecklistItem {
  id: ID;
  label: string;
  done: boolean;
  kind?: ChecklistItemKind;
  required?: boolean;
  /** a hint for the tech from the template */
  hint?: string;
  /** the template it came from (a snapshot: the name stays as it was) */
  templateId?: ID;
  templateName?: string;
  /** who ticked and when (the server's word for who; the phone's time) */
  doneBy?: ID;
  doneAt?: string;
  /** skipped («Пропустить»): NOT done; the reason is optional */
  na?: { reason?: NaReason; text?: string; by?: ID; at: string };
  /** a photo item: ids of the visit's photos (visit.photos) */
  photoIds?: ID[];
  /** who added it (a tech's own item on site is optional; he removes only his own, docs/specs/08 §11.2 №9) */
  addedBy?: ID;
  /** order in the visit */
  position?: number;
}

/** an item of a template (docs/specs/08 §3.1): it comes into a visit as a snapshot with a new id */
export interface TemplateItem {
  id: ID;
  label: string;
  kind: ChecklistItemKind;
  required: boolean;
  hint?: string;
}

/** «work» = any visit of a job (install, service, follow-up); «inspection» = an inspection (§11.2 №3) */
export type ChecklistVisitKind = "inspection" | "work";

/** a company's checklist template (docs/specs/08 §3.1; server: checklist_templates) */
export interface ChecklistTemplate {
  id: ID;
  name: string;
  items: TemplateItem[];
  appliesTo: { everyVisit: boolean; visitKinds: ChecklistVisitKind[]; catalogItemIds: ID[] };
  /** raise the company's minimum of photos for visits with this template (never lower it) */
  minPhotosBefore?: number;
  minPhotosAfter?: number;
  /** a module's starter template (the module's key) */
  module?: string;
  archivedAt?: string;
}

/** a company's estimate template (docs/specs/07 §3.5, §11; server: estimate_templates + _line_costs + _uses) */
export interface EstimateTemplate {
  id: ID;
  name: string;
  /** options, lines, add-ons, discount, tax, deposit, note — no client, property or lead; never a cost inside */
  doc: EstimateDoc;
  /** #5146: the ids of the lines whose price the server did not give (a technician): 0 in `doc` is «not known» — an estimate made from it
   *  asks to check the price, unless the line takes the catalog's */
  hiddenPrices?: string[];
  /** our cost per unit by template line id (only who sees costs gets it; estimate_template_line_costs) */
  costs?: Record<string, number>;
  /** a module's starter template (the module's key) */
  module?: string;
  /** estimates made from it and the latest (estimate_template_uses; the server counts) */
  uses?: number;
  lastUsedAt?: string;
  archivedAt?: string;
  /** the server's row_version as this phone knows it (moved +1 by its own saves); the builder's edit is checked against it
   *  (docs/specs/07 §12.7) — absent: not known yet, no check */
  rowVersion?: number;
}

/** the company's photo rules for visits (docs/specs/08 §3.3; server: companies.visit_settings) */
export interface VisitSettings {
  photosBeforeRequired: boolean;
  photosAfterRequired: boolean;
  minPhotosBefore: number;
  minPhotosAfter: number;
}

/**
 * why the cloud did not take a photo's file (#1431): tooBig — over the bucket's 25 MB (#1430); type — a type it does not
 * keep; gone — the file is no longer on this phone (nothing to send again); refused — any other «no» of the storage
 */
export type PhotoFail = "tooBig" | "type" | "gone" | "refused" | PhotoPrepFail;

/**
 * #1558 (spec 46 §5.3а): the file could not be made anew here, so nothing was sent — the original never goes to the
 * cloud. preparing — the phone tries again on its own; unreadable — 5 rounds and a day passed, «Подготовить снова»
 */
export type PhotoPrepFail = "preparing" | "unreadable";
/** a way of making the file anew (data/photoShrink.ts) */
export type PrepWay = "c1" | "c2" | "c3";
/** one failed round on this phone: when, the last way tried and its error text (never the photo) */
export interface PrepTry {
  at: string;
  way: PrepWay;
  why: string;
}

export interface Photo {
  id: ID;
  /** #4185: «during» — a shot of the work in progress; only «after» counts toward the «after» minimum (checklistGate) */
  kind: "before" | "during" | "after";
  uri?: string;
  /** the cloud refused the file (#1431): shown on the photo with «Повторить»; none — sent, waiting, or never asked */
  upload?: { failed: PhotoFail; at: string };
  /** #1558: the file was made by the second way (long side 1024) — a gallery knows it is a small frame */
  small?: true;
  /** #1558: the rounds that could not prepare it (this phone only) */
  prep?: PrepTry[];
  /**
   * #1080: whether the cloud has the file (files.upload_status / storage_key): true — shown from the cloud on another phone;
   * false — the row came, the file not yet (never asked); none — not known (an older cache, the demo): asked as before
   */
  inCloud?: boolean;
}

/** ach — a bank payment online (Stripe, step 20; docs/specs/35); people record card / cash / check / zelle by hand, and
 *  (#4858) Venmo / Cash App / PayPal / «Other» with the company's own name of it (Payment.methodLabel) */
export type PaymentMethod = "card" | "cash" | "check" | "zelle" | "venmo" | "cash_app" | "paypal" | "ach" | "other";

/** #4858: a way the company takes money by hand — its kind, the handle the client pays to (Zelle phone or email, @venmo,
 *  $cashtag, PayPal email or link, «checks payable to»), «Other» with its own name; on — shown to the client. Server:
 *  companies.payment_settings.methods (app.pay_ways_ok: ≤ 12, id ≤ 40, handle ≤ 120, label 1–40 only for other). */
export type PayWayKind = "zelle" | "venmo" | "cash_app" | "paypal" | "check" | "other";
export interface PayWay {
  id: string;
  kind: PayWayKind;
  handle?: string;
  /** only for «other»: its name («Binance») */
  label?: string;
  on: boolean;
}

export interface Visit {
  id: ID;
  /** the job of the visit; an inspection has none (docs/specs/03 §3.1) */
  jobId?: ID;
  /** the first person on the visit (kept for the screens that show one name); always assigneeIds[0] ?? null */
  techId: ID | null;
  /** everyone on the visit (docs/specs/03 §7.4, wave П3a; server: visit_assignees). Missing in old saved data → [techId] */
  assigneeIds?: ID[];
  /** the note for the tech from the visit form (server: visits.notes, wave П3b) */
  note?: string;
  start: string; // ISO
  durationMin: number;
  step: VisitStep;
  scope: string[];
  checklist: ChecklistItem[];
  photos: Photo[];
  amountDueCents: number;
  signature?: string; // SVG path data
  /** the money taken on the visit — all its payments together (#5089); `methodLabel` — the name of an «Other» way */
  payment?: { method: PaymentMethod; methodLabel?: string; amountCents: number; at: string };
  /** when the tech left (step «on the way»), phone time (docs/specs/03 П3c; server: visits.en_route_at). «Late» itself is computed (features/schedule.ts lateKind) */
  enRouteAt?: string;
  /** 3b-3 (17-job §11.1, server visits.all_day): the whole day, kept as 00:00–24:00 in the company zone; not «late», no time for the client */
  allDay?: boolean;
  /** the visit ended without the client's payment step: completed or no-show on the server (cancelled visits are not loaded) */
  closed?: boolean;
  /** the property of the visit (docs/specs/03 §3.1, migration 20261105280000); an inspection has it without a job */
  propertyId?: ID;
  /** the lead of an inspection */
  leadId?: ID;
  kind?: VisitKind;
  /** when the office sent the client the time (SMS / email opened from «Сообщить клиенту?», docs/specs/03 §7.1) */
  customerNotifiedAt?: string;
  /** «Просмотрено» on the «not done» card of the checklist (docs/specs/08 §8; server: visits.checklist_reviewed_at/_by) */
  checklistReviewedAt?: string;
  checklistReviewedBy?: ID;
  /** the photo minimums of its templates, taken with the snapshot of the items (S4, S9; docs/specs/08 §11.7 №7;
   *  server: visits.checklist_min_photos_before/_after) — they raise the company's, never lower it */
  photoMins?: { before?: number; after?: number };
}

/**
 * Funnel: new → replied ("in touch") → booked (estimate visit) → estimate_sent → won (client).
 * Closed: lost (the client decided) or declined (we decided) — always with a reason; both can be reopened.
 */
export const LEAD_STATUSES = ["new", "replied", "booked", "estimate_sent", "won", "lost", "declined"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_FUNNEL: LeadStatus[] = ["new", "replied", "booked", "estimate_sent", "won"];
/** the client decided */
export const LOST_REASONS = ["no_response", "chose_competitor", "price_too_high", "not_ready_timing", "other"] as const;
/** we decided */
export const DECLINE_REASONS = ["not_profitable", "service_not_offered", "out_of_service_area", "junk_spam", "duplicate", "other"] as const;
export type LostReason = (typeof LOST_REASONS)[number] | (typeof DECLINE_REASONS)[number];
export type PhoneLabel = "mobile" | "home" | "work" | "other";
export type ContactWay = "call" | "sms" | "email";
export type Timeframe = "asap" | "this_week" | "this_month" | "flexible" | "date";
export type ContactRole = "spouse" | "tenant" | "property_manager" | "owner" | "other";
export interface LeadContact {
  id: ID;
  name: string;
  role: ContactRole;
  phone?: string;
  email?: string;
}
export interface Lead {
  id: ID;
  name: string;
  phone: string;
  /** before wave L2 part 2 (read only; now a phone of the main person) */
  phone2?: string;
  phone2Label?: PhoneLabel;
  email?: string;
  preferredContact?: ContactWay;
  /** client documents and messages in this language */
  language?: import("@/i18n/translate").DocLang;
  /** job address */
  address?: string;
  city: string;
  state?: string;
  zip?: string;
  sourceId: ID;
  /** what the client asked for: a service from the catalog and/or own words */
  serviceItemId?: ID;
  service?: string;
  timeframe?: Timeframe;
  timeframeDate?: string;
  budgetCents?: number;
  /** what this lead cost (0 by default; Thumbtack later via webhook). Never shown to techs. */
  costCents?: number;
  receivedAt: string;
  message: string;
  status: LeadStatus;
  /** direction of the business (docs/specs/11-trade.md): the company's only one by default */
  serviceCategoryId?: ID;
  /** who works the lead (owner by default) */
  assigneeId?: ID;
  createdBy?: ID;
  /** first call / SMS / email / "I replied" — stops the reply timer */
  firstResponseAt?: string;
  /** before wave L2 part 2: extra people with one phone / email (read only; now in `people`) */
  contacts?: LeadContact[];
  /** people of the lead, each with several phones and emails (docs/14 §2, Р12); the first is the lead itself.
   *  `phone` / `email` above are the main person's primary ones, kept for search and lists. */
  people?: Person[];
  /** set when a prospect card / client exists for this lead */
  customerId?: ID;
  propertyId?: ID;
  wonVia?: "approval" | "deposit" | "manual";
  lostReason?: LostReason;
  lostReasonText?: string;
  /** last change by the contractor */
  lastActivityAt?: string;
  /** LEA-0001 — the server assigns it; a new lead made offline gets a provisional one */
  number?: string;
  /** owner's gut feeling after talking (docs/14 Р9) */
  interest?: LeadInterest;
  /** "call me in 3 months": hidden from open lists until this date; not a status (Р10) */
  snoozedUntil?: string;
  snoozeReason?: string;
  /** unanswered calls in a row — reset by a real conversation (Р13) */
  callAttempts?: number;
  /** our last call / SMS / email / marketplace reply */
  lastOutboundAt?: string;
  /** the client's last message (filled once inbound messages arrive) */
  lastInboundAt?: string;
  /** "Remind" was sent — starts the "lost or wait?" countdown */
  remindedAt?: string;
  /** "wait more" answer to "lost or wait?" — ask again after this date */
  askAgainAt?: string;
  archivedAt?: string;
}
export const LEAD_INTERESTS = ["hot", "warm", "cold"] as const;
export type LeadInterest = (typeof LEAD_INTERESTS)[number];
/** what happened on a call from the lead card */
export type CallOutcome = "answered" | "no_answer" | "voicemail";
/**
 * Wave 6-2 (docs/specs/20 §3, §5): a call written down by hand or after «Позвонить». The outcome is required: the server
 * counts a call without one as answered (a new lead would move to «replied» by itself). Duration in minutes → meta.duration_min.
 */
/**
 * Wave 6-3 (docs/specs/20 «6-3»): an SMS or an email opened in the phone's own app with a text; written as an event at
 * «Отправить» — OCTODEX does not know whether it was sent. The text only: never the phone number or the address.
 */
export interface MessageInput {
  subjectType: "lead" | "customer" | "job";
  subjectId: ID;
  contactId?: ID;
  channel: "sms" | "email";
  text: string;
}
export interface CallInput {
  subjectType: "lead" | "customer" | "job";
  subjectId: ID;
  contactId?: ID;
  /** #4530: «Клиент звонил — не взяли» — the client's call we missed (outcome no_answer); none — our call */
  direction?: "in";
  outcome: CallOutcome;
  durationMin?: number;
  note?: string;
}
/** what a lead's contact button writes without asking: everything but a call (a call always asks «Чем кончился?») */
export type LeadTouchKind = "sms" | "email" | "marketplace" | "reply";

/** A to-do with a date on a lead, client, job or estimate ("next step"). */
export interface Task {
  id: ID;
  subjectType: "lead" | "customer" | "job" | "estimate" | "property";
  subjectId: ID;
  title: string;
  dueAt?: string;
  assigneeId?: ID;
  doneAt?: string;
  /** wave П-2b (13 §3.7): a task with a time shows in the Plan; end needs a start (server: tasks_time_order) */
  startsAt?: string;
  endsAt?: string;
  allDay?: boolean;
  description?: string;
  /** #5432: who added it (server: tasks.created_by) — a technician deletes only his own; none — not known */
  createdBy?: ID;
}

/** An event or a day off (wave П-2b, server: calendar_events). userId absent = the whole company (an event only).
 *  The office sees all; a tech sees his own and the company's. Not a status. */
export type CalendarEventKind = "event" | "time_off";
export interface CalendarEvent {
  id: ID;
  kind: CalendarEventKind;
  userId?: ID;
  title?: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
}

/** The company's own field of a client or a job (wave П-2b, 13 §3.10, server: custom_fields). */
export const CUSTOM_FIELD_TYPES = ["text", "long_text", "number", "checkbox", "select", "date", "file", "multiselect"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];
export interface CustomField {
  id: ID;
  entity: "customer" | "job";
  label: string;
  type: CustomFieldType;
  /** choices of a list (select / multiselect) */
  options: string[];
  group?: string;
  searchable: boolean;
  position: number;
  archivedAt?: string;
}
/** A value: string (text, long_text, select, date YYYY-MM-DD, file id), number, boolean, or string[] (multiselect). */
export type CustomFieldValueData = string | number | boolean | string[];
export interface CustomFieldValue {
  id: ID;
  fieldId: ID;
  entityId: ID;
  value: CustomFieldValueData;
}

/** History line: contact attempts, status changes, assignment, edits. Notes, estimates and visits join the timeline from their own tables. */
/** intake — a repeat request of the same person from outside (docs/specs/34; the server writes it, unconfirmed) */
export type ActivityKind = "call" | "sms" | "email" | "marketplace" | "reply" | "status" | "assigned" | "edited" | "intake";
export interface Activity {
  id: ID;
  subjectType: "lead" | "customer" | "job" | "estimate";
  subjectId: ID;
  kind: ActivityKind;
  body?: string;
  /** status change: from → to; assignment: member id */
  meta?: Record<string, string>;
  at: string;
  actorId: ID;
  /** wave П-1: the person the call / message was with (a contact of the client or the lead), and which way it went */
  contactId?: ID;
  direction?: "in" | "out";
}

/** #5646 (docs/specs/98): a person opened a way to write or call a lead. Not a contact event — nothing says it went. */
export type OpenChannel = "sms" | "email" | "call" | "marketplace";
export interface LeadOpen {
  id: ID;
  leadId: ID;
  memberId: ID;
  channel: OpenChannel;
  openedAt: string;
  /** whom of the lead's people, and the words — they go into the event once it is confirmed */
  contactId?: ID;
  body?: string;
  /** opened as a reminder: confirming marks it */
  remind?: boolean;
}

/** #5646 PR 2 (public.doc_opens): a reminder of an invoice or a sent estimate whose window was opened */
export type DocType = "invoice" | "estimate";
export type OpenOutcome = "sent" | "later" | "talked" | "no_answer" | "other";
export interface DocOpen {
  id: ID;
  docType: DocType;
  docId: ID;
  memberId: ID;
  channel: Exclude<OpenChannel, "marketplace">;
  openedAt: string;
  /** what the author said of it; absent — not decided */
  outcome?: OpenOutcome;
}

/** awaiting_countersign: the client signed remotely, an employee has not signed for the company yet (docs/specs/07 §4, S8b) */
export const ESTIMATE_STATUSES = ["draft", "sent", "awaiting_countersign", "approved", "declined"] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

/** Universal estimate content (trade-agnostic): options → lines in groups, add-ons, discount, tax, deposit. */
export interface EstimateDoc {
  options: CustomOption[];
  settings: CustomSettings;
  /** «Notes» — a note to the client (scope, what is included) */
  note?: string;
  /** «Terms & conditions» (#1304, docs/specs/40): the text the client reads before signing, a snapshot in the version — a later
   *  change of the company's default never moves it. Absent = an estimate made before #1304 (the client sees the company's
   *  default in their language, features/estimateTerms termsForClient); "" = cleared on purpose (no block). ≤ TERMS_MAX */
  terms?: string;
  /** when the phone last saved this version: the server's version row has no time of its own, and estimates.updated_at moves with
   *  anything (a client's view, sending, signing) — «the last estimate» reads this (РС-7a) */
  savedAt?: string;
  /** #5505: the save of `at` (= savedAt, else an older build saved it since and the mark is not its own): in a browser or in the app; `auto` — the
   *  app counted it again by itself, over the version `from`. Written as it goes to the server; never sent to the client (app.client_doc) */
  savedOn?: { at: string; on: "web" | "app"; auto?: true; from?: EstimateBase };
  /** «страницы-вложения» a module adds (a drawing of shapes, a table of words) — after the lines on /p/ and in the PDF;
   *  drawn only through features/docPages (clientPages), the server passes them through app.doc_pages (spec 33 П24.7) */
  pages?: DocAttachPage[];
  /** #5555: how the client is shown the drawing — chosen by hand; none — over the photo of the house when it fits, else on white. Never sent to the client, with the next one */
  drawingPage?: "none" | "scheme" | "photo";
  /** whose picture that photo is: a map asks to be named under it */
  drawingSource?: "google" | "own";
}

/** #5384: the head of a document as it was when the client signed it — kept by the server in the signature's record (`signed_copy`), never
 *  written here. Its PDF prints this, not today's cards. No logo and no phone or mail of the client: those are of today */
export interface SignedHead {
  number?: string;
  title?: string;
  clientName?: string;
  company: PortalData["company"];
  property: PortalData["property"];
  lang: PortalData["lang"];
}

/** What the client chose and signed (on site or on the client page). */
export interface EstimateApproval {
  optionId: string;
  addonIds: string[];
  signerName: string;
  signature: string;
  at: string;
  channel: "on_site" | "portal";
  totalCents: number;
  depositCents: number;
  /** the contract's tax as signed (server: estimate_approvals.selection → tax); #865 splits the invoices by it */
  taxCents?: number;
  /* ---- company signature (docs/specs/07 §3.2, wave E2a) ---- */
  /** ids the job and the deposit invoice will get when the company signs (offline: the same ids on the phone and the server) */
  jobId?: ID;
  invoiceId?: ID;
  /** on site: the employee whose device the client signed on (signature record, security-check 05.11) */
  deviceUserId?: ID;
  /** #5384: absent — signed before it was kept, or the signature has not reached the server: the PDF is of today's cards */
  signedHead?: SignedHead;
}

/* ---------- Company signature on the contract (docs/specs/07 §2.2 А, §3, wave E2a) ---------- */
/** An employee signs for the company in their own name: "Alex Kim, Technician, for Acme". */
export interface EstimateCountersign {
  userId: ID;
  signerName: string;
  signerTitle?: string;
  /** CA home improvement salesperson registration, printed on the contract */
  his?: string;
  signature: string;
  at: string;
  method: "drawn" | "saved";
}
/** An employee's own saved signature: a new one replaces the old, the old stays in history. */
export interface MemberSignature {
  id: ID;
  userId: ID;
  svg: string;
  name: string;
  title?: string;
  createdAt: string;
  revokedAt?: string;
}
/** #795: the server's version of an estimate as this phone last knew it — its current version and that version's row_version */
export interface EstimateBase {
  versionId: ID;
  rowVersion: number;
}
/** #5245: the client and the address of an estimate as this phone had them when its editor opened */
export interface EstimateClientAt {
  customerId: ID;
  propertyId: ID;
}
/** …and, when that client was chosen on this phone and had not reached the server — the one the server knew */
export interface EstimateClientOpened extends EstimateClientAt {
  unsent?: EstimateClientAt;
}

export interface Estimate {
  id: ID;
  /** #4986: another person's deal of this salesman — without money (totalCents, deposit, lines' sums are not real: show
   *  «—», never $0); he does not change, send or sign it (opOnForeignDeal) */
  moneyHidden?: boolean;
  /** #5146: the server gave it without prices (a technician; the office made it): the sums of it and of its lines are then NOT $0 — never
   *  shown, counted or signed here. Its deposit is real (he takes it), the tax's rate too. features/techPrices.ts officeEstimate */
  pricesHidden?: true;
  /** #795 (cloud only): the version this phone last read or saved — a save carries it, the server refuses one made from an older
   *  version (row_version_conflict) instead of writing over it. None: made on this phone and never read back (no check) */
  serverVersion?: EstimateBase;
  /** #5505: a save of it was refused, and the server's version is not read yet (any read of the company takes this off) — not sent to the client */
  unread?: true;
  /** #5505 (cloud only): who wrote the current version, when (the server's clock) and where, as far as it is known. Gone with a save of this phone */
  lastSave?: { by: ID; at: string; on?: "web" | "app" };
  /** #5245: this phone's own (never sent, gone with a read): the client was changed here and waits — the one the server knows */
  clientUnsent?: EstimateClientAt;
  /** who made it (server: estimates.created_by) — a tech sees his own estimate (estimates_select, #1138) */
  createdBy?: ID;
  /** direction of the business (docs/specs/11-trade.md): from the lead, else the client's latest, else the only one */
  serviceCategoryId?: ID;
  customerId: ID;
  propertyId: ID;
  title: string;
  totalCents: number;
  status: EstimateStatus;
  sentAt?: string;
  /** #3058: when the last version that WENT to the client was sent — kept after an edit turns the estimate back into a draft (the server
   *  keeps estimates.sent_version_id; the new version has no sent_at). App-only: the cloud reads it from the sent version, no column */
  lastSentAt?: string;
  /** when this estimate was last SAVED by a phone: the document's own mark; for one saved before it existed — the time it was sent, else
   *  estimates.updated_at (that one moves with a client's view, so it is the last resort) */
  savedAt?: string;
  approvedAt?: string;
  /** client-visible lines of the chosen option (hidden BOM lines stay in the engine) */
  lines?: { name: string; qty: string; totalCents: number; optional?: boolean }[];
  depositCents?: number;
  marginPct?: string | null;
  signature?: string;
  depositPaidAt?: string;
  /** the lead this estimate was made from */
  leadId?: ID;
  /** universal estimate content; absent in old quick estimates */
  doc?: EstimateDoc;
  /** secret part of the client link /p/<token> */
  token?: string;
  number?: string;
  viewedAt?: string;
  approval?: EstimateApproval;
  /* ---- wave E2a (docs/specs/07 §3.1) ---- */
  /** E3: the template this estimate was made from (estimate_versions.template_id, source = 'template') */
  templateId?: ID;
  /** the company's signature: with the client's it makes the contract (approved) */
  countersign?: EstimateCountersign;
  /** YYYY-MM-DD: an unsigned estimate's link works until this day (founder 05.11: 7 days by default) */
  validUntil?: string;
  /** the client link was revoked (director / office); the next send makes a new one */
  linkRevokedAt?: string;
  /** #5381: when an earlier client link ended (revoked, or the draft was given to another client) — what went out before is not the new
   *  link's. App-only: the demo's page follows the server's rule by it; the cloud does not send it (there the page asks the server) */
  linkEndedAt?: string;
  /** E2b: why the company declined after the client signed (shown in the app, never to the client) */
  declinedText?: string;
}

/** Company catalog: services, labor, materials and kits (docs/04-domain-model.md CatalogItem). */
export type CatalogKind = LineGroup | "kit";
export interface CatalogItem {
  id: ID;
  kind: CatalogKind;
  name: string;
  description?: string;
  unit: string;
  /** client price per unit (service/labor: typed; material: cost × (1 + vendor tax) × (1 + markup)) */
  priceCents: number;
  /** purchase price per unit without supplier tax */
  costCents?: number;
  vendor?: string;
  vendorTaxBps?: number;
  markupBps?: number;
  /** #2437: the markup is the company's (Company.materialMarkupBps; the server keeps markupBps equal to it). Materials only.
   *  Absent — its own markup (old items, old builds) */
  markupFromCompany?: boolean;
  /** kit: items with quantities */
  components?: { itemId: ID; qty: string }[];
  /** test price (founder rule: real prices never in code) */
  placeholder?: boolean;
  /** #1807 (53-0б): the server counts this material's price from its cost (catalog_items.price_from_cost). Who does not
   *  see our costs reads the price and cannot change it. Absent = not counted (before the migration, local data). */
  priceFromCost?: boolean;
  /** properties set by a trade module: name → text (catalog_items.attributes, docs/specs/33 П16). The core keeps no list
   *  of names or values. Absent = none (and not sent: an old server without the column is never written to) */
  attributes?: Record<string, string>;
  /** how the supplier sells it (the supplier order, C7): "lb", "pc", "box", "bag"…; packSize = how many of `unit` are in
   *  one purchase unit (coil: 2.6 ft a lb; downspout: 10 ft a piece; a box of 30 elbows) — docs/specs/33 П16.6 */
  purchaseUnit?: string;
  packSize?: string;
  /** the main supplier (docs/specs/36 §5; catalog_items.supplier_id); `vendor` keeps its name for old phones (rule 16) */
  supplierId?: ID;
  /** the supplier's own code of the item */
  supplierSku?: string;
  /**
   * #2227 (spec 33-price-key §11.5; catalog_items.variant_skus): the item's variants — the values of ONE property (the
   * module chooses which; the core never names it), one price for all, the supplier's data per value. Values lower-cased
   * and trimmed. Absent = no variants. Written only by catalog.variant (one value at a time), never by catalog.save
   */
  variants?: Record<string, Record<string, ItemVariant>>;
  /* ---- РС-10 (the item's card, spec 2026-11-12-estimate-editor Р11): absent = not set, and not sent ---- */
  /** our own code of the item (catalog_items.sku) */
  sku?: string;
  /** letters, digits, space . _ / -; at most 64 (catalog_items.barcode) */
  barcode?: string;
  /** only https:// with a host (catalog_items.product_url; features/catalogCard normalizeProductUrl) */
  productUrl?: string;
  /** the direction of the business (catalog_items.service_category_id → ServiceCategory) */
  serviceCategoryId?: ID;
  /** when and by whom the item was made and last changed (the server's own columns; read only) */
  createdAt?: string;
  createdBy?: ID;
  updatedAt?: string;
  updatedBy?: ID;
}

/** how a supplier wants to be paid (printed on the supplier order, spec 36 §5) */
export type PaymentTerms = "cod" | "prepaid" | "net_15" | "net_30" | "net_60" | "custom";
/** a company's supplier (docs/specs/36; server: suppliers — owner / admin / office only) */
export interface Supplier {
  id: ID;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  accountNumber?: string;
  address?: string;
  terms?: PaymentTerms;
  termsNote?: string;
  /** the purchase tax of this supplier, copied into an item when the supplier is picked; absent = not set */
  taxBps?: number;
  notes?: string;
  active: boolean;
}
/** spec 37 (SUP2): a purchase order to a supplier — draft → sent → partially_received → received; cancelled */
export type PoStatus = "draft" | "sent" | "partially_received" | "received" | "cancelled";
export interface PurchaseOrderLine {
  id: ID;
  position: number;
  catalogItemId?: ID;
  name: string;
  supplierSku?: string;
  /** a module's words (colour, width) */
  note?: string;
  /** the quantity in the item's own unit (from the job), decimal text */
  bomQty?: string; // #5318: what was to be ordered when the line was counted, in the item's unit; absent — added by hand
  /** packs of the purchase unit to buy, decimal text */
  qty: string;
  unit: string;
  receivedQty: string;
  /** no pack size on the item: «check the pack size» */
  checkPack: boolean;
  /** our expected cost a pack without tax — only who sees costs (purchase_order_line_costs) */
  costCents?: number;
  /** #5318 (spec 90 §4.1): the item's variant ordered; absent — none, or a line made before it was kept */
  variant?: { attr: string; value: string };
  /** #5318: the item's unit in one pack WHEN ORDERED (the price list may change after); absent — not known («check the pack», an older line) */
  packSize?: string;
  /** #5318: the item's own unit WHEN ORDERED: the item counted in «ft» now says nothing about 2 boxes of 50 «pc»; absent — not known */
  itemUnit?: string;
}
/**
 * #5318 (spec 90 §4.1): what a person decided about a material of a job. One per job + item + variant — `id` is that key
 * (features/jobMaterialRecord.ts jobMaterialId), the server's own id is not kept. What the job needs is not here: it is counted.
 */
export interface JobMaterial {
  id: string;
  jobId: ID;
  catalogItemId: ID;
  variant?: { attr: string; value: string };
  /** our own, in the item's unit, decimal text */
  ownQty: string;
  /** «do not order» */
  skipped: boolean;
  /** #5318: «do not order» said when some was ordered already: only so much of it (the item's unit) is not to be ordered; absent — nothing */
  skipQty?: string;
  /** how much the job needed when it was decided */
  needSeen: string;
  /** #5318 PR 90-3: the answer about the earlier orders whose lines do not say how much they are of: `qty` of this material (the item's unit)
   *  is in them, all together; "0" — do not count them. Holds while those lines and their quantities are the same (`basis` —
   *  jobMaterialRecord.ts answerBasis); absent — not answered */
  ordered?: { qty: string; basis: string };
  /** #5318: an approved change order and the drawing say two numbers of it (jobNeedChanges.ts NeedTwo): the two, and which one a person chose.
   *  Holds while both are the same */
  pick?: { order: string; measured: string; by: "order" | "measured" };
}
export interface PurchaseOrder {
  id: ID;
  /** PO-0001, the server's; absent until it reaches the server */
  number?: string;
  supplierId?: ID;
  /** null / absent = for stock */
  jobId?: ID;
  status: PoStatus;
  revision: number;
  fulfillment: "delivery" | "pickup";
  deliverTo?: string;
  /** YYYY-MM-DD */
  neededOn?: string;
  note?: string;
  /** #4985: the order always shows prices — the screen and the PDF stop reading this with the switch (PR-3, «Экраны»);
   *  the column stays until rule 16 step 2 */
  printPrices: boolean;
  /** #4985: the order's tax rate in ppm (10.25 % = 102500), the office changes it while the order is open; absent (made by an
   *  older build, not read yet) = the default — read it through poTaxPpm(o) */
  taxRatePpm?: number;
  /** the supplier as it was when sent (the tech reads no suppliers) */
  supplierName?: string;
  supplierPhone?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  sentAt?: string;
  receivedAt?: string;
  createdAt: string;
  /** the server's row_version as this phone knows it (po_receive refuses a stale marking — director's check of #461 №3) */
  rowVersion?: number;
  lines: PurchaseOrderLine[];
}

/** one change of an item's purchase cost or supplier tax (server: catalog_cost_history, only who sees costs) */
export interface CostHistoryEntry {
  id: ID;
  itemId: ID;
  supplierId?: ID;
  costCents?: number;
  vendorTaxBps?: number;
  source: string;
  at: string;
  /** made by this phone at a save (shown at once); the server's rows replace it when the screen reads them */
  local?: boolean;
}

/** РС-10: one change of an item's selling price or markup, before and after (server: catalog_price_history — only who
 *  sees costs). A price row has no markup, a markup row no price. */
export interface PriceHistoryEntry {
  id: ID;
  itemId: ID;
  priceCents?: number;
  prevPriceCents?: number;
  markupBps?: number;
  prevMarkupBps?: number;
  source: string;
  at: string;
  by?: ID;
  /** made by this phone at a save (shown at once, offline too); kept while that save is still in the queue */
  local?: boolean;
}

/** visit.late — computed in the app for the office (docs/specs/03 П3c), never stored and not in the server notifications.kind */
export type NoticeKind = "estimate.viewed" | "estimate.approved" | "estimate.client_signed" | "deposit.paid" | "invoice.paid" | "visit.late"
  /** #3867 (spec 82 §15.7): a credit waits for the choice · «credit the next» took it · a refund by it failed */
  | "credit_note.created" | "credit_note.applied" | "credit_note.refund_failed";
export interface Notice {
  id: ID;
  kind: NoticeKind;
  estimateId?: ID;
  jobId?: ID;
  /** wave П-1: invoice.paid / deposit.paid lead to the invoice (server: notifications.invoice_id) */
  invoiceId?: ID;
  customer: string;
  /** visit.late: the visit, the tech, why late, and the time shown (left at, or the start) */
  visitId?: ID;
  tech?: string;
  late?: "en_route" | "not_left";
  lateAt?: string;
  totalCents?: number;
  depositCents?: number;
  /** #3867: the credit note of a credit_note.* notice (payload.credit_note_id), its number and the invoice's it went to */
  creditNoteId?: ID;
  number?: string;
  invoiceNumber?: string;
  at: string;
  read?: boolean;
}

/* ---------- Company profile (wave 7, docs/13 §2) ---------- */
export type EntityType = "llc" | "corporation" | "sole_proprietor" | "partnership" | "other";
export type LicenseKind = "cslb" | "city_business" | "his" | "other";
export interface CompanyLicense {
  id: ID;
  kind: LicenseKind;
  number: string;
  classes: string[];
  expiresOn?: string; // YYYY-MM-DD
  onDocuments: boolean;
}
/** People the client sees on documents (not app users; one person can be both). */
export interface CompanyContact {
  id: ID;
  name: string;
  title?: string;
  phone?: string;
  email?: string;
  isPrimary: boolean;
  onDocuments: boolean;
}
export interface Address {
  line1: string;
  city: string;
  state: string;
  zip: string;
}
/** #3371 PR-D1: the company's plan as a read shows it (spec 44 §3, §8; public.company_plans) */
export interface CompanyPlan {
  status: "trialing" | "active" | "past_due" | "read_only";
  /** the moment the company stopped writing (read_only); the client's day and the 3 months count from it */
  readOnlySince?: string | null;
  trialEndsAt?: string | null;
  paidUntil?: string | null;
  graceUntil?: string | null;
  source?: "web" | "apple" | "manual" | null;
  rowVersion?: number;
}

export interface Company {
  id: ID;
  /** #2437: the company's markup on bought materials, bps (company_cost_settings — only who sees our costs). Absent — not
   *  set (the default 15 %, DEFAULT_COMPANY_MATERIAL_MARKUP_BPS) or not this person's to see */
  materialMarkupBps?: number;
  /** name on file (legal) is legalName; name = what the app and clients see */
  name: string;
  dba?: string;
  legalName?: string;
  entityType?: EntityType;
  /** only owner/admin read it */
  ein?: string;
  phone?: string;
  email?: string;
  website?: string;
  address: Address;
  mailingAddress?: Address;
  timezone: string;
  /** language of what goes to clients when the client's own is not known (en in the US); docLanguageFor decides */
  docLanguage?: import("@/i18n/translate").DocLang;
  /** before docs/specs/11-trade.md: directions as text (read once by normalize; now `DB.serviceCategories`) */
  trades?: string[];
  brand: { logo?: string; color?: string };
  insurance: { cglCarrier?: string; cglPolicy?: string; wcCarrier?: string; wcPolicy?: string; wcExempt?: boolean };
  /** where the client sends a cancellation (CA 3-day right) */
  cancelEmail?: string;
  /** lead thresholds set by the company (features/leadSettings.ts fills the gaps with defaults) */
  leadSettings?: Partial<import("@/features/leadSettings").LeadSettings>;
  /** whom new leads go to (companies.lead_default_assignee_id; features/leadAssignee.ts — not at work → the owner).
   *  null = the owner (nothing chosen); absent = not known on this phone (older cache) — company.save leaves it alone. */
  leadDefaultAssigneeId?: ID | null;
  /** schedule settings (docs/specs/03 §6.1, П4a; features/scheduleSettings.ts fills the gaps with defaults) */
  scheduleSettings?: Partial<import("@/features/scheduleSettings").ScheduleSettings>;
  /** working hours by weekday (companies.business_hours; missing = Mon–Sat 8:00–18:00) */
  businessHours?: Partial<import("@/features/scheduleSettings").BusinessHours>;
  /** add-on modules by key (public.company_modules, docs/specs/33 П15; modules/registry.ts reads them). Written only
   *  through module.enable / module.disable / module.saveSettings, never by company.save; absent = none on this phone. */
  modules?: Record<string, import("@/modules/registry").CompanyModule>;
  /** #3371 PR-D1 (#4675, spec 44 §3): the company's plan (public.company_plans), read only — the server writes it.
   *  Absent = not read yet or an older server: the company writes as before. */
  plan?: CompanyPlan;
  /** #4725: a read whose company_plans request failed (not «no table») carries `planUnread` — the store keeps the plan it
     knew (cloud/repo.ts; data/plan.ts withKnownPlan); never saved */
  planUnread?: true;
  /** #2410: the developer's company (companies.developer_account) — every switched-on module has no term. Read only:
   *  set by the server (service_role, a migration), never by the app */
  developerAccount?: boolean;
  /** photo rules for visits (docs/specs/08 §3.3; features/checklist.ts visitSettings fills the gaps). Written only through
   *  company.visitSettings, never by company.save; absent = the defaults */
  visitSettings?: Partial<VisitSettings>;
  /** the «not done» card looks at visits started from here (docs/specs/08 §11.5 №26; companies.checklist_since) */
  checklistSince?: string;
  estimate: {
    validDays: number;
    depositBps: number | null;
    /** the old single default (rule 16, step 1: still written = termsByLang.en for older phones; read only as the last fallback) */
    terms?: string;
    /** #1304: the default «Terms & conditions» of a new estimate by the client's language — en is the fallback, es / ru optional */
    termsByLang?: Partial<Record<import("@/i18n/translate").DocLang, string>>;
    /** #5154: the company charges its clients sales tax — the tax a NEW estimate starts with, on the whole amount; absent — never set
     *  (off); off keeps the rate. A saved estimate keeps its own. Server: companies.estimate_settings.sales_tax { enabled, rate_ppm } */
    salesTax?: SalesTaxSetting;
  };
  /** invoiceDueDays (#3866, spec 82 §6, §14.3): «Срок оплаты счетов» — days from the invoice to its due date: 0 «при получении»
   *  (absent — 0), 15, 30; server: companies.payment_settings.invoice_due_days. A change order's new invoice is due by it. */
  payment: {
    zelle?: string;
    checkPayableTo?: string;
    invoiceDueDays?: number;
    /** #4858: the company's ways in its order; absent — never saved (the old zelle / checkPayableTo are the ways). When
     *  present, zelle / checkPayableTo are written as its mirror for older phones (rule 16) */
    ways?: PayWay[];
  };
  licenses: CompanyLicense[];
  contacts: CompanyContact[];
  /** onboarding steps the owner chose to skip */
  skipped: string[];
}

export interface SalesTaxSetting {
  enabled: boolean;
  /** 8.875 % = 88750; 1 … 1 000 000 */
  ratePpm: number;
}

export type NoteSubject = "lead" | "customer" | "property" | "job" | "estimate";
export interface Note {
  id: ID;
  subjectType: NoteSubject;
  subjectId: ID;
  body: string;
  visibility: "team" | "private";
  pinned: boolean;
  authorId: ID;
  at: string;
}

export interface Invoice {
  id: ID;
  customerId: ID;
  jobId: ID;
  totalCents: number;
  /** what pays it: money + credits of credit notes (#3867: «закрыт», not «деньги получены» — #3937) */
  paidCents: number;
  /** #5146: the server gave it without its sums (a technician): `totalCents` is only what is still to take (visit_dues), `paidCents` — what
   *  was paid on this phone since; never shown as the invoice's total or paid. `payState` — is it paid, as the server says */
  amountHidden?: true;
  payState?: "unpaid" | "partial" | "paid";
  /** with amountHidden: a payment of it is on its way (ACH) — the server's word, its sum is not given */
  onItsWay?: true;
  /** of paidCents — credited by credit notes (server: invoices.credited_cents; absent → 0) */
  creditedCents?: number;
  /** #5161 part 4, the cloud's phone only: of creditedCents — the refund this phone counted off an invoice it has just issued; its notes and
   *  rows are the server's, and the server's copy of the invoice comes without this mark */
  creditHereCents?: number;
  dueDate: string;
  paidAt?: string;
  method?: PaymentMethod;
  /** deposit → progress (by stage) → final balance; each takes partial payments */
  kind?: "deposit" | "progress" | "final" | "standalone" | "recurring";
  number?: string;
  /** what the client sees: "Deposit", "Progress: rough-in", "Final balance" */
  title?: string;
  sentAt?: string;
  /** before tax (server: invoices.subtotal_cents) — «revenue» in reports (PRD 14 §7, wave 8) */
  subtotalCents?: number;
  /** the invoice's tax and its mode (server: tax_cents, tax_mode) — a refund's tax part (step 20д, PRD 19 §7.9) */
  taxCents?: number;
  taxMode?: "included_in_price" | "added_on_top" | "tax_inclusive_display" | "exempt";
  /** В1-5 (#1107): voided (server: status void, void_reason, voided_at) — such an invoice lives in DB.voidInvoices */
  status?: "void";
  voidReason?: string;
  voidedAt?: string;
}

/** «Доп. работы» (spec 82, #3131): an extra estimate of a job — the signed estimate (the contract) never changes; an approved
 *  change order changes the job's sum and the invoice. Server: public.change_orders; the amount is the server's count. */
export interface ChangeOrderLine {
  id: string;
  name: string;
  /** as typed (≤ 4 decimals; a number in a string, as estimate lines) */
  quantity: string;
  /** whole cents, may be < 0 (a removed item) */
  unitPriceCents: number;
  /** #3754: the unit as the client reads it («ea», «sq ft»); ≤ 16 characters, no control / zero-width / direction
   *  characters (the server's change_order_bad_doc; coUnitOf cleans one taken from the catalog). Absent in old data. */
  unit?: string;
  taxable?: boolean;
  isOptional?: boolean;
  selected?: boolean;
  clientVisible?: boolean;
  /** #5571: of an estimate line kept from the client — the kind he reads instead («Other materials» with the sum, `coClientLines`); the name stays the company's */
  bundled?: LineGroup;
  /** only who sees costs (the server keeps it in change_order_line_costs, never in the document) */
  unitCostCents?: number;
  /** #5318: the price-list item it is of and the unit its quantity is in — the job needs that much more of it (jobNeedChanges.ts); `out` —
   *  taken out of the job. Never on the client's page (it gets the printed keys only) */
  item?: { id: ID; unit: string; out?: true };
  /** #5522: the line was counted from the change of a signed drawing. As `item` — the company's, never on the client's page */
  made?: ChangeOrderMade;
}
/**
 * #5522: what a counted line of a change order is of. `part` — a module's: its document (`of`), the part's key in it, the signed estimate's line, `off` — less of
 * it; `out` / `in` — the things of that document (a downspout) this change order takes off and puts on, the same in each of its lines. The core reads the
 * ids only to give them back to the module, and to put a thing back as it went: `own` — the ones this very line is of; `back` — a signed quantity that came
 * back, not a new one; `same` — other things of the same parts: the pair of lines says what for what and changes no quantity. `discount`, `keep` — the document's own lines (the estimate's discount; kept for the materials).
 */
export type ChangeOrderMade = { role: "discount" | "keep" } | { role: "part"; module: string; of: ID; key: string; line?: ID; off?: true; back?: true; same?: true; own?: ID[]; out?: ID[]; in?: ID[] };
export type ChangeOrderStatus = "draft" | "sent" | "approved" | "declined";

/** «Кредит-нота» (spec 82 §15, #3867, decision #3855): a change order that took more than was left to bill and unpaid on the
 *  final leaves a credit note of the rest; the office refunds it (owner/admin) or credits it to the client's invoices
 *  (owner/admin/office), in parts. Server: public.credit_notes (read by the office side; a tech reads none) — written only by
 *  the server's doors (online), never queued. `open` while anything is left (the engine's creditNoteRemaining). */
export const CREDIT_NOTE_STATUSES = ["open", "closed"] as const;
export type CreditNoteStatus = (typeof CREDIT_NOTE_STATUSES)[number];
export interface CreditNote {
  id: ID;
  /** CN-0001 from the server (the demo numbers its own) */
  number: string;
  customerId: ID;
  jobId: ID;
  propertyId?: ID;
  changeOrderId: ID;
  /** the credit (with tax), whole cents, > 0 */
  amountCents: number;
  taxCents: number;
  /** refunded (done or on its way) and credited to invoices — the rest waits for the office's choice */
  refundedCents: number;
  /** #5161: of `refundedCents` — went by Stripe to the card or the bank account («sent», Stripe never tells it arrived); the rest was
   *  handed over. Absent — not known (a server before 20261226260000) */
  refundSentCents?: number;
  /** #5161: the office gives the rest back as money; absent — the server does not know it */
  payBack?: boolean;
  appliedCents: number;
  /** «Зачесть в следующий счёт»: the client's next sent invoice takes it by itself */
  autoCredit: boolean;
  status: CreditNoteStatus;
  createdAt: string;
}
/** #5205: one refund off a payment; `method` — how it went back (public.refunds.method), absent when it was not written down */
export type RefundDay = { at: string; cents: number; onWay: boolean; method?: PaymentMethod };
/** #5161: one refund of a credit note (public.refunds, pending or succeeded); `sent` — the payment it goes back by was taken by Stripe */
export interface CreditRefund {
  id: ID;
  creditNoteId: ID;
  amountCents: number;
  method: PaymentMethod;
  methodLabel?: string;
  sent: boolean;
  at: string;
  createdBy?: ID;
}
/** one credit of a credit note to an invoice (public.credit_applications; a voided one is not loaded) */
export interface CreditApplication {
  id: ID;
  creditNoteId: ID;
  invoiceId: ID;
  amountCents: number;
  createdAt: string;
  /** null — by itself (the approval's step 3а, «в следующий») */
  createdBy?: ID;
}
export interface ChangeOrder {
  id: ID;
  jobId: ID;
  /** CO-0001 from the server; absent until the first save reaches it */
  number?: string;
  seq?: number;
  reason?: string;
  lines: ChangeOrderLine[];
  /** with tax; < 0 for a credit */
  amountCents: number;
  taxCents: number;
  status: ChangeOrderStatus;
  /** how it was approved — never changed by a signature added later (the server keeps «manual», #3828) */
  approvalMethod?: "manual" | "on_site" | "portal";
  /** #3828: the client signed after the office's «yes» by their word (the server's signature row, change_order_approvals);
   *  absent — not known to be signed (older records, a role that does not read the approvals): read through `coSignedVia` */
  signed?: boolean;
  /** where that signature was made: at the job (on_site) or on the client's page (portal, the demo) */
  signedVia?: "on_site" | "portal";
  /** #5384: absent — not signed by the client, or before it was kept: the PDF is of today's cards */
  signedHead?: SignedHead;
  approvedAt?: string;
  /** declined (by the client on /p/ or by the office on the client's word; #3131 В2) — when and why, as the server keeps it */
  declinedAt?: string;
  declinedReason?: string;
  /** the invoice the change order made (a final paid in full) — the visit's payment goes into it */
  billedInvoiceId?: ID;
  /** #5190: that invoice is the job's final it changed, not one of its own — told by the load: the phone holds no draft invoice */
  billedFinal?: boolean;
  /** the server's row_version, from its last answer: sent with save / approve (spec 82 §4.4) */
  rowVersion?: number;
  /** made by this phone, its save still in the queue (the server's number not known yet) */
  local?: boolean;
  /** #5146: the server gave it without the prices of the lines and its tax (a technician): they are then NOT $0 — never shown,
   *  counted or sent; the change order is not edited here. The whole sum is still there while the client can sign it (#3744) */
  priceHidden?: true;
  /** with priceHidden: the whole sum is not given either (signed, declined, nothing to sign) — `amountCents` is NOT $0 */
  amountHidden?: true;
}

/** One payment = one receipt (number RCT-… assigned by the server; locally in demo). */
export interface Payment {
  id: ID;
  invoiceId: ID;
  customerId: ID;
  amountCents: number;
  method: PaymentMethod;
  /** #4858: the name of an «Other» way («Binance»), payments.method_label — only with method other */
  methodLabel?: string;
  at: string;
  receiptNumber?: string;
  /** check number, Zelle confirmation… */
  reference?: string;
  /** who took it (server: payments.received_by = users.id) — «collected by person» (wave 8) */
  receivedBy?: ID;
  /** already taken off amountCents (amountCents is net); > 0 = partially refunded (wave 8) */
  refundedCents?: number;
  /** the server marked it for the owner (an online payment above the balance, a failed refund; docs/specs/35 §2) */
  needsReview?: boolean;
  /** Stripe's processing fee (payments.fee_cents, the webhook); it does not come back on a refund. Staff only, never to the client */
  feeCents?: number;
  /** refunds on their way that are not in refundedCents yet (as app.refund_available): not refundable twice (spec 35 §4г) */
  refundPendingCents?: number;
  /** #5205: of refundedCents — Stripe took it, the bank has not settled it (the client's page says the same: refund_on_way) */
  refundOnWayCents?: number;
  /** #5205: the refunds off this payment by their day, oldest first; one made before they had rows of their own is not here. For the paper */
  refunds?: RefundDay[];
  /** #5406: the bank holds the money (open) or took it back (lost; payments.dispute_status): it is not refunded and pays nothing else */
  disputed?: "open" | "lost";
  /** a refund of it is still «pending», or went less than 30 days ago (the bank may send it back): an advance is not applied
   *  meanwhile (t41: advance_refund_in_progress / advance_refund_settling) */
  refundOpen?: boolean;
}
/** the client's advance (spec 35 §4г): a payment without an invoice (an online payment above the balance, kept for the owner
 *  to refund or apply to an invoice). Not in payments, sums or balances until it is applied (moneyLists.ADVANCES_COLLECTED). */
export interface Advance extends Omit<Payment, "invoiceId"> {
  invoiceId: null;
}
/** a payment or an advance: what a receipt and a refund need */
export type AnyPayment = Payment | Advance;

export type ExpenseCategory = "materials" | "fuel" | "dump" | "tools" | "other";
export interface Expense {
  id: ID;
  jobId: ID | null;
  vendor: string;
  category: ExpenseCategory;
  amountCents: number;
  at: string;
  receiptUri?: string;
  /** #1538: the receipt's files row in the cloud (kind 'receipt') — the receipt is there on every phone and after a reload */
  receiptFileId?: ID;
  /** #1538: the cloud did not take the receipt's file (this phone knows why; another phone — «refused») */
  receiptFailed?: PhotoFail;
  /** #1558: the rounds that could not prepare the receipt (this phone only) */
  receiptPrep?: PrepTry[];
  /** who paid; reimbursements later */
  memberId: ID;
  /** #2009: the last correction — when and who; both absent while nobody changed it since it was entered */
  updatedAt?: string;
  updatedBy?: ID;
}
/** #2009: what may be corrected in an expense — only the fields that change (the receipt and who entered it stay) */
export type ExpenseEdit = Partial<Pick<Expense, "jobId" | "vendor" | "category" | "amountCents">>;

export interface QueuedAction {
  id: ID;
  label: string;
  at: string;
  /** #786 Ф-1б: the photo whose file this action carries (data/photoQueue.ts). Optional: older saves have none (rule 16) */
  photoId?: ID;
  /** #5509: it waits for the module or the company plan, not for the network — said at once (data/syncLink.ts) */
  parked?: true;
  /** #5571: a save of this estimate — the next ones are the same action (one line in the list). Optional: older saves have none (rule 16) */
  saveOf?: ID;
}

/** A direction of the business: a preset (seedKey, translated) or the company's own name. Never deleted, only archived. */
export interface ServiceCategory {
  id: ID;
  seedKey?: string;
  name?: string;
  position: number;
  archivedAt?: string;
}

/** wave 7б-1 (docs/specs/03 §12): personal settings (server table member_prefs, one row per person in a company) */
/** #2097: a reason of «Разбор дел» (AttentionItem.id) hidden until `until` (ISO) — then it comes back by itself */
export interface AttentionSnooze {
  itemId: string;
  until: string;
  /** when it was put off (#5646: «Позже» after an opening ends its question; the client coming back later ends «Позже») */
  at?: string;
}

export interface MemberPrefs {
  /** «Показывать выполненные» in the Plan */
  planShowDone: boolean;
}
export const MEMBER_PREFS_DEFAULT: MemberPrefs = { planShowDone: false };

/** step 18 P4b (docs/specs/27-push.md §4.8, §4.11): a group of push kinds a person switches on or off (server: push_prefs.kind,
 *  app.push_group) — «Клиент подписал», «Оплата», «Выезды» (assigned + rescheduled), «Лиды» (new, assigned, reminders),
 *  «Клиент открыл смету» */
export type PushGroup = "signed" | "payment" | "visits" | "leads" | "viewed";
export const PUSH_GROUPS: readonly PushGroup[] = ["signed", "payment", "visits", "leads", "viewed"];
/** my switches in this company: only the groups I changed (server: push_prefs rows of mine). A missing group is the
 *  default — on, except «viewed» (app.push_enabled, founder 07.11: «клиент открыл смету» off by default) */
export type PushPrefs = Partial<Record<PushGroup, boolean>>;

/** wave 7б-2 (docs/specs/03 §12): my consent to share my location in this company (server: memberships.share_location,
 *  location_notice_ack_at; the company flag app.company_flags.location_sharing — AB 1331, off until the lawyer's answer) */
export interface LocationState {
  /** the company allows location sharing at all (operator flag); off → no question, no section */
  allowed: boolean;
  /** I agreed (after reading the notice) and have not taken it back */
  on: boolean;
  /** when I read the notice and agreed */
  ackAt?: string;
}

/** wave 7б-2: the last point of a person on an open visit (server: public.user_locations; the phone keeps only the last) */
export interface VisitPoint {
  visitId: ID;
  userId: ID;
  lat: number;
  lng: number;
  accuracyM?: number;
  /** when the phone took it */
  at: string;
}

/** an online payment Stripe has not settled yet (payments.status = pending) — read-only, from the server */
export interface PendingPayment {
  id: string;
  invoiceId: string;
  amountCents: number;
  method: PaymentMethod;
  /** when it was started (received_at) */
  at: string;
}

/** #1807 (spec 53 §5.3б п.4): a price someone sent for a material counted from its cost, and the price that stayed */
export interface PriceRecalc {
  id: ID;
  itemId: ID;
  sentCents: number;
  serverCents: number;
  /** who sent it (a member's user id; absent — unknown) */
  by?: ID;
  at: string;
}

/** #5432 (docs/specs/38-deletion.md): what goes into «Корзина» — the server's kinds (public.trash_items) */
export type TrashKind = "estimate" | "lead" | "customer" | "task" | "expense" | "catalog_item";
/** a line of «Корзина». `kept` — the record as it was with what went with it, only on the phone that has it: «Вернуть» puts it back at once */
export interface TrashEntry {
  id: ID;
  kind: TrashKind;
  objectId: ID;
  label: string;
  at: string;
  byId: ID;
  /** the name, when the person is not in the company any more (the server's) */
  byName?: string;
  place?: string;
  /** an estimate's number; its client's name (the server's); a lead's and a client's phone; the day of an expense */
  number?: string;
  who?: string;
  phone?: string;
  on?: string;
  /** an expense's; an estimate's total */
  amountCents?: number;
  customerId?: ID;
  leadId?: ID;
  /** the server: what it stands on is deleted — that one first */
  parent?: "lead" | "customer";
  kept?: Partial<Pick<DB, "estimates" | "leads" | "customers" | "properties" | "tasks" | "expenses" | "catalog">>;
}
export interface DB {
  /** #5432: «Корзина»; none — an older saved copy, a server without it */
  trash?: TrashEntry[];
  /** #5513: ids of deleted estimates (also those out of «Корзина» by age): the server keeps the rows, a new estimate takes another id */
  trashedEstimates?: ID[];
  me: ID;
  members: Member[];
  sources: Source[];
  tags: Tag[];
  /** cancelled visits (docs/specs/03 §5.2): out of the Plan and the day, kept in the lead's feed with the reason */
  cancelledVisits?: CancelledVisit[];
  /** wave П-1: cancelled jobs (server: jobs.status = cancelled) are not in `jobs`; kept here so invoices and the
   *  history can still name them */
  cancelledJobs?: Job[];
  /** wave П-1: the company's job types (absent in old saved data → []) */
  jobTypes?: JobType[];
  /** wave П-1: file records (absent in old saved data → []) */
  files?: FileItem[];
  /** wave П-2a: lines of jobs without an estimate (absent in old saved data → []) */
  jobLines?: JobLineItem[];
  /** wave П-2b: events and days off; own fields and their values (absent in old saved data → []) */
  calendarEvents?: CalendarEvent[];
  customFields?: CustomField[];
  customFieldValues?: CustomFieldValue[];
  /** wave 7б-1: the personal settings of `me` in this company, the same on every device (absent in old saved data → defaults) */
  prefs?: MemberPrefs;
  /** #2097: reasons of «Разбор дел» put off by the office until a day, for the whole company (public.attention_snoozes;
   *  absent in old saved data → none). Only the ones still put off; a lifted one is not kept */
  attentionSnoozes?: AttentionSnooze[];
  /** #5646: what was opened for a lead and not yet confirmed (public.lead_opens); absent — none */
  leadOpens?: LeadOpen[];
  docOpens?: DocOpen[];
  /** step 18 P4b: my push switches by group here (absent in old saved data → the defaults) */
  pushPrefs?: PushPrefs;
  /** wave 7б-2: my location consent here (absent in old saved data → off) */
  location?: LocationState;
  /** wave 7б-2: the last point per person on open visits (absent → []) */
  visitPoints?: VisitPoint[];
  /** directions of the business of the company (docs/specs/11-trade.md); archived ones stay for history */
  serviceCategories: ServiceCategory[];
  /** step 14 (docs/specs/08): the company's checklist templates (absent in old saved data → []; a tech reads none) */
  checklistTemplates?: ChecklistTemplate[];
  /** step 19 E3 (docs/specs/07 §11): the company's estimate templates (absent in old saved data → []) */
  estimateTemplates?: EstimateTemplate[];
  /** the server has no estimate_templates yet (before migration 20261108230000): templates are not saved */
  estimateTemplatesMissing?: boolean;
  /** the server has no visit_checklist_items yet (before migration 20261108140000): the store sends the old whole list */
  checklistLegacy?: boolean;
  tasks: Task[];
  activities: Activity[];
  customers: Customer[];
  properties: Property[];
  jobs: Job[];
  visits: Visit[];
  leads: Lead[];
  estimates: Estimate[];
  /** live invoices only (sent; a draft is not loaded): every sum reads these */
  invoices: Invoice[];
  /** spec 82 (#3131): «Доп. работы» of the jobs this person sees (absent in old saved data → []) */
  changeOrders?: ChangeOrder[];
  /** spec 82 §15 (#3867): the credit notes and their live credits — the office side only (absent in old data → []) */
  creditNotes?: CreditNote[];
  creditApplications?: CreditApplication[];
  /** #5161: the refunds of the credit notes */
  creditRefunds?: CreditRefund[];
  /** #5190: this person is not given every credit note (a tech none, a salesman his deals'): a minus without its note may still have one */
  creditNotesPartial?: boolean;
  /** #5146: a technician's copy — which kinds of records were read (or cleaned) without prices, data/techCache.ts TECH_PRICES */
  techPrices?: number;
  /** В1-5 (#1107): voided invoices — apart, so no sum, «к оплате», «собрано» or «Требует внимания» ever counts them;
   *  shown only as «Аннулирован» cards on the job's statement and the client's invoices (absent in old data → []) */
  voidInvoices?: Invoice[];
  expenses: Expense[];
  catalog: CatalogItem[];
  /** spec 36: the company's suppliers (absent in old saved data → []; a tech and sales read none) */
  suppliers?: Supplier[];
  /** spec 36: the history of the items' costs, newest first (only who sees costs; absent → []) */
  costHistory?: CostHistoryEntry[];
  /** РС-10: the newest price / markup changes of the items whose card was opened (catalog_price_history; absent → []) */
  priceHistory?: PriceHistoryEntry[];
  /** spec 37: purchase orders (the office all; a tech those of his jobs, without costs; absent → []) */
  purchaseOrders?: PurchaseOrder[];
  /** the server has no purchase_orders yet (before 20261110090000): orders are not written */
  purchaseOrdersLegacy?: boolean;
  /** #5318 (spec 90): what was decided about the materials of the jobs (the office all; a tech those of his jobs; absent → []) */
  jobMaterials?: JobMaterial[];
  /** the server has no job_materials yet (before 20261226290000): decisions are not written */
  jobMaterialsLegacy?: boolean;
  /** the server has no suppliers table yet (before 20261110000000): suppliers are not written */
  suppliersLegacy?: boolean;
  /**
   * 19 §9: does this person get our costs from the server (app.can_view_costs: owner / admin / office, others with
   * view_costs, never a tech or a subcontractor)? false — the price list comes without cost, supplier tax and markup,
   * so a material's price is edited as it is. undefined — not known (demo, a cache from before): as before.
   */
  costsVisible?: boolean;
  /** #1807: prices a phone sent that the server replaced with the one from the cost (catalog_price_recalc; only who sees
   *  our costs gets rows) — the office's «Требует внимания». Absent / empty: none. */
  priceRecalc?: PriceRecalc[];
  notices: Notice[];
  company: Company | null;
  notes: Note[];
  payments: Payment[];
  /** online payments on their way (ACH «pending», step 20в): NOT money yet — never in payments, sums or balances; only shown
   *  as «ACH processing» on the invoice. Filled by the cloud load; absent in demo and old saved data. */
  pendingPayments?: PendingPayment[];
  /** the clients' advances (payments without an invoice, spec 35 §4г) — filled by the cloud load; absent in old saved data */
  advances?: Advance[];
  /** #5205: payments of invoices given back in full (amountCents 0, refundedCents — all of it) — for the invoice's paper only («came, went
   *  back»), never in `payments` and never in a sum; filled by the cloud load, absent in old saved data */
  refundedPayments?: Payment[];
  /** employees' saved signatures (wave E2a); absent in old saved data */
  memberSignatures?: MemberSignature[];
  /** spec 33 П21: each add-on module's own data by module key (its shape is the module's: ModuleDef.load reads it,
   *  module.op changes it). The core never looks inside. Absent in old saved data → none. */
  moduleData?: Record<string, unknown>;
}
