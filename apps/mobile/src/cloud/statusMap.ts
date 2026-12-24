/**
 * Database status → app status (docs/15-story-map.md §5). The database keeps the fuller list from docs/04-domain-model.md;
 * the app shows a shorter one. Pure data — test/storyMap.test.ts checks that every status allowed by the migrations
 * has a translation here, so a new status in the database can't silently fall back to a default.
 */
import { DECLINE_REASONS, LOST_REASONS, type CreditNoteStatus, type CustomerStatus, type EstimateStatus, type JobStatus, type LeadStatus, type MembershipStatus, type PaymentMethod } from "@/data/types";

/** app lead status → public.leads.status (what the app writes) */
export const leadStatusToDb: Record<LeadStatus, string> = {
  new: "new",
  replied: "contacted",
  booked: "inspection_scheduled",
  estimate_sent: "estimate_sent",
  won: "won",
  lost: "lost",
  declined: "declined",
};

/** a job waiting for a date is draft in the database; an inspection is a visit, not a job (docs/specs/03 §4.4).
 *  A cancelled job is not "done" (wave П-1, 13 §5): it has no app status and leaves the list of jobs (jobDbCancelled). */
export const jobStatus: Record<string, JobStatus> = {
  draft: "unscheduled",
  scheduled: "scheduled",
  in_progress: "in_progress",
  // #789: a started job paused — «в работе», not «назначена» (that promises a date it may not have); the server writes none yet
  on_hold: "in_progress",
  completed: "done",
  closed: "done",
};
/** database job statuses that take the job out of the list (cloud/repo.ts → DB.cancelledJobs), like cancelled visits */
export const jobDbCancelled: readonly string[] = ["cancelled"];
/** a visit in the database → the app's status (the step comes from the visit's own fields, cloud/repo.ts) */
export const visitDbStatus: Record<string, "open" | "done" | "cancelled"> = {
  scheduled: "open",
  en_route: "open",
  on_site: "open",
  completed: "done",
  cancelled: "cancelled",
  no_show: "cancelled",
};
export const leadStatus: Record<string, LeadStatus> = {
  new: "new",
  contacted: "replied",
  qualified: "replied",
  inspection_scheduled: "booked",
  estimate_sent: "estimate_sent",
  won: "won",
  lost: "lost",
  declined: "declined",
  // an archived lead is won or lost / declined before it (docs/04); its own one is read from the row — leadStatusFromDb (#2707)
  archived: "lost",
};
/** our refusal's reasons (a lead «declined»), not the client's — what is only in DECLINE_REASONS */
const OUR_REFUSAL: readonly string[] = DECLINE_REASONS.filter((r) => !(LOST_REASONS as readonly string[]).includes(r));
/**
 * #789 / #2707: public.leads.status → the app's, with the row for `archived` (the server writes none today — the archive is
 * archived_at — but a newer server or an import may): won (won_via set) stays won, our refusal stays declined, else lost.
 * An unknown status is new (as before).
 */
export function leadStatusFromDb(status: string, row: { won_via?: unknown; lost_reason?: unknown }): LeadStatus {
  if (status === "archived") {
    if (row.won_via) return "won";
    return typeof row.lost_reason === "string" && OUR_REFUSAL.includes(row.lost_reason) ? "declined" : "lost";
  }
  return leadStatus[status] ?? "new";
}
export const estimateStatus: Record<string, EstimateStatus> = {
  draft: "draft",
  sent: "sent",
  viewed: "sent",
  awaiting_countersign: "awaiting_countersign",
  // #789: the estimate's expiry is a sign of «sent» — «Истекла» by validUntil (spec 65, attention, estimateSign.linkOpen), not a status
  expired: "sent",
  approved: "approved",
  declined: "declined",
  // #789: the client's «no» after signing (CA HIC rescission, docs/04 §9) — for the app the client declined; its own word comes
  // with that step (story map §5 first). The server writes none yet.
  cancelled_by_customer: "declined",
};

/** customers.status: the app keeps the same four (docs/specs/04 §4); unknown → active */
export const customerStatus: Record<string, CustomerStatus> = {
  prospect: "prospect",
  active: "active",
  archived: "archived",
  do_not_service: "do_not_service",
};

/** memberships.status (wave 7а-2b, S22). `invited` is never loaded as a person: an invitation is public.invitations
 *  (cloud/repo.ts), so it leaves the list like a cancelled job. */
export const membershipStatus: Record<string, MembershipStatus> = {
  active: "active",
  disabled: "disabled",
  deleted: "deleted",
};
export const membershipDbOutOfList: readonly string[] = ["invited"];

/** a payment in the database → is it money received, shown in the app's list of payments (docs/15 §5)?
 *  pending (ACH on its way) and failed are not money yet; refunded / returned / voided brought nothing.
 *  A status this version does not know (a newer server) is not shown — never a crash, never counted as money. */
export const paymentStatusShown: Record<string, boolean> = {
  pending: false,
  succeeded: true,
  failed: false,
  partially_refunded: true,
  refunded: false,
  returned: false,
  voided: false,
};
export const paymentShown = (status: string): boolean => paymentStatusShown[status] === true;
/** #5190: a payment whose day counts for «paid in full»: money that came, given back in full later or not (by a credit note the invoice stays
 *  closed; given back otherwise it is not closed, and no day is asked). The server's list: portal_change_order `paid_at` */
export const paymentDated = (status: string): boolean => paymentShown(status) || status === "refunded";

const PAYMENT_METHODS: readonly PaymentMethod[] = ["card", "cash", "check", "zelle", "venmo", "cash_app", "paypal", "ach", "other"];
/** payments.method → the app's method. tap_to_pay is a card; financing and a method this version does not know — «Other»
 *  (#4858: before, a card — a Venmo payment read as «Card») */
export function paymentMethodFromDb(method: string): PaymentMethod {
  if ((PAYMENT_METHODS as readonly string[]).includes(method)) return method as PaymentMethod;
  return method === "tap_to_pay" ? "card" : "other";
}

/** spec 82 §15 (#3867): public.credit_notes.status → the app's (the same two; docs/15-story-map.md §5 CreditNote) */
export const creditNoteStatus: Record<string, CreditNoteStatus> = {
  open: "open",
  closed: "closed",
};
