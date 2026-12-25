/**
 * A refund of one payment (step 20д, docs/specs/35-stripe.md §4в) — the pure part of the sheet: who may, how much, how it
 * goes (Stripe or a record), what part is tax, and our words for the server's refusals. The server decides; this only
 * shows the same numbers before the person confirms (the database keeps them: app.refund_tax_part, T133).
 */
import { refundAllocation, sumCents, type TaxMode } from "@octo/estimating-engine";
import type { Advance, AnyPayment, CreditNote, Invoice, Payment } from "@/data/types";
import { creditsAhead, isContractKind, jobCreditMoney, type CreditsDb } from "@/features/contractKind";

export type RefundKind = "rescission" | "cancellation" | "goodwill" | "other";
export const REFUND_KINDS: RefundKind[] = ["goodwill", "cancellation", "rescission", "other"];

/** the server's word → the key of our text (mny.refund.err.*) */
export type RefundError =
  | "refund_above_available" | "refund_disputed" | "refund_in_progress" | "refund_not_refundable" | "refund_not_stripe"
  | "refund_through_stripe" | "stripe_refused" | "retry_later" | "not_allowed" | "company_closed" | "not_configured" | "live_refused"
  | "offline" | "failed"
  /** #3867: the job has an open credit note — the money goes back through it (never twice; app.refund_guard) */
  | "refund_credit_note_open"
  /** #5161: the job's credit already paid another invoice with this money (the server: «refund_credited_elsewhere (refund_above_available)») */
  | "refund_credited_elsewhere";
const KNOWN: RefundError[] = [
  "refund_credited_elsewhere", // before the word it carries in brackets
  "refund_above_available", "refund_disputed", "refund_in_progress", "refund_not_refundable", "refund_not_stripe",
  "refund_through_stripe", "stripe_refused", "retry_later", "not_allowed", "company_closed", "not_configured", "live_refused", "offline",
  "refund_credit_note_open",
];
/** a final «no» from the server: nothing was refunded under this key, a next try is a new refund (a new key). Anything
 *  else (no answer, «later», an unknown error) may have been kept: the next try sends the SAME key — never twice. */
export const FINAL_REFUSALS: RefundError[] = [
  "refund_above_available", "refund_disputed", "refund_not_refundable", "refund_through_stripe", "refund_not_stripe",
  "stripe_refused", "not_allowed", "company_closed", "not_configured", "live_refused", "refund_credit_note_open", "refund_credited_elsewhere",
];
export const refundError = (word: unknown): RefundError =>
  typeof word === "string" ? (KNOWN.find((k) => word.includes(k)) ?? "failed") : "failed";

/** only an owner or an admin of the company refunds (the server checks it again); in the demo — the «director» role */
export const mayRefund = (serverRole: string | null | undefined, mode: "cloud" | "demo", appRole?: string): boolean =>
  mode === "demo" ? appRole === "director" : serverRole === "owner" || serverRole === "admin";

/** a payment Stripe took (its reference is the PaymentIntent) goes back through Stripe; everything else is a record */
export const viaStripe = (p: Pick<AnyPayment, "method" | "reference">): boolean =>
  (p.method === "card" || p.method === "ach") && /^pi_[A-Za-z0-9]+$/.test(p.reference ?? "");

/** the words of the confirmation: only Stripe moves the money by itself — anything else is a record, the person hands it over */
export const refundConfirmKey = (p: Pick<AnyPayment, "method" | "reference" | "invoiceId">) => {
  const advance = p.invoiceId === null; // an advance has no invoice that would owe it again (spec 35 §4г)
  if (viaStripe(p)) return advance ? "mny.refund.irreversibleAdvance" : "mny.refund.irreversible";
  return advance ? "mny.refund.irreversibleAdvanceRecord" : "mny.refund.irreversibleRecord";
};

/** what may still go back: what the payment brings now (amountCents is already net of refunds) minus refunds on their way
 *  that the server already holds back (app.refund_available, spec 35 §4г) */
export const refundable = (p: Pick<Payment, "amountCents" | "refundPendingCents">): number =>
  Math.max(0, p.amountCents - (p.refundPendingCents ?? 0));

/** #5406: the most an ordinary refund of this payment may give back — as the server's refund_guard: nothing of one in dispute; of the job's
 *  own bill — not what the job's notes have already paid elsewhere (`jobCreditMoney`), what waits on this phone counted */
export function refundLimit(db: CreditsDb, p: AnyPayment): number {
  if (p.disputed) return 0;
  const inv = p.invoiceId === null ? undefined : db.invoices.find((i) => i.id === p.invoiceId);
  return inv && isContractKind(inv.kind) ? Math.min(refundable(p), jobCreditMoney({ ...db, creditNotes: creditsAhead(db).creditNotes }, inv.jobId)) : refundable(p);
}

type JobSums = { jobs?: { id: string; amountCents: number }[]; cancelledJobs?: { id: string; amountCents: number }[] };
/** the job's sum, a cancelled one's too (it is not in `jobs`); undefined — no such job here */
export const jobSum = (db: JobSums, jobId: string): number | undefined => (db.jobs?.find((j) => j.id === jobId) ?? db.cancelledJobs?.find((j) => j.id === jobId))?.amountCents;

/** tax and revenue of the refund by the invoice's mode (19 §7.9); no invoice or no tax — all revenue */
export function refundSplit(amountCents: number, inv: Pick<Invoice, "totalCents" | "taxCents" | "taxMode"> | undefined) {
  if (!inv || !inv.taxCents || amountCents <= 0) return { tax: 0, revenue: Math.max(0, amountCents) };
  return refundAllocation(amountCents, inv.totalCents, inv.taxCents, (inv.taxMode ?? "added_on_top") as TaxMode);
}

/** a fresh key per confirmed refund: a double tap or a retry of the same refund sends the same key */
export const newRefundKey = (): string =>
  `rf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * The demo's refund — the same rules as the database (public.refund_record, T133): owner/admin only, 1 … what the payment
 * still brings, the invoice owes it again. The payment keeps the cloud's shape (repo.ts): amountCents is NET of refunds,
 * refundedCents is the total refunded; a fully refunded payment brings nothing and leaves the list, as in the cloud.
 * Never in the cloud: there the server decides (a refund is never queued offline, PRD 16 §105).
 */
export function applyRefund(
  db: { payments: Payment[]; invoices: Invoice[]; advances?: Advance[]; creditNotes?: CreditNote[] } & JobSums,
  paymentId: string,
  amountCents: number,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
): { ok: true; payments: Payment[]; invoices: Invoice[]; advances: Advance[] } | { ok: false; error: RefundError } {
  if (who.mode !== "demo") return { ok: false, error: "not_allowed" };
  if (!mayRefund(who.serverRole, who.mode, who.appRole)) return { ok: false, error: "not_allowed" };
  const advances = db.advances ?? [];
  const p: AnyPayment | undefined = db.payments.find((x) => x.id === paymentId) ?? advances.find((x) => x.id === paymentId);
  if (!p) return { ok: false, error: "refund_not_refundable" };
  // #3867: a payment of a job with an open credit note goes back through the credit note only (the server's refund_guard)
  const job = p.invoiceId ? db.invoices.find((i) => i.id === p.invoiceId)?.jobId : undefined;
  if (job && creditNoteHolds(db, job)) return { ok: false, error: "refund_credit_note_open" };
  if (p.disputed) return { ok: false, error: "refund_disputed" };
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > refundable(p)) return { ok: false, error: "refund_above_available" };
  if (amountCents > refundLimit(db, p)) return { ok: false, error: "refund_credited_elsewhere" };
  const net = sumCents([p.amountCents, -amountCents]);
  const refunded = sumCents([p.refundedCents ?? 0, amountCents]);
  const after = <T extends AnyPayment>(list: T[]): T[] =>
    net > 0 ? list.map((x) => (x.id === p.id ? { ...x, amountCents: net, refundedCents: refunded } : x)) : list.filter((x) => x.id !== p.id);
  // an advance has no invoice: only the advance changes (spec 35 §4г)
  const invoices = p.invoiceId === null ? db.invoices : db.invoices.map((i) =>
    i.id === p.invoiceId ? { ...i, paidCents: Math.max(0, sumCents([i.paidCents, -amountCents])), paidAt: undefined } : i,
  );
  return { ok: true, payments: after(db.payments), invoices, advances: after(advances) };
}

/** #3867 (code review К1 Б1): an open credit note holds an ordinary refund of its job only while the job is overpaid — while
 *  the note itself can give the money back (the server's refund_guard); not overpaid, the note gives nothing: never stuck */
export function creditNoteHolds(db: { payments: Payment[]; invoices: Invoice[]; creditNotes?: CreditNote[] } & JobSums, jobId: string): boolean {
  if (!(db.creditNotes ?? []).some((n) => n.jobId === jobId && n.status === "open")) return false;
  const ids = new Set(db.invoices.filter((i) => i.jobId === jobId).map((i) => i.id));
  const received = sumCents(db.payments.filter((p) => p.invoiceId !== null && ids.has(p.invoiceId)).map((p) => p.amountCents));
  const sum = jobSum(db, jobId);
  return sum === undefined || received > sum;
}
