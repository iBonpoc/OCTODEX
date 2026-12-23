/**
 * The credit note — «Кредит-нота» (spec 82 §15, #3867): the pure part of the office's choice — what is left, how much may go
 * back by a payment of the job or be credited to an invoice, who may, and our words for the server's refusals. The server
 * decides (public.credit_note_refund / credit_note_apply / credit_note_auto, migration 20261118020000; online only, never
 * queued); the demo's own notes follow the same rules here (the engine's creditRefundLimit / creditApplyLimit).
 */
import { creditApplyLimit, creditNoteRemaining, creditRefundLimit, invoiceOwes, sumCents } from "@octo/estimating-engine";
import type { CreditApplication, CreditNote, Invoice, Payment } from "@/data/types";
import type { DictKey } from "@/i18n";
import { mayRefund, refundable } from "./refund";

export type CreditNoteError =
  | "credit_note_closed" | "credit_note_above_remaining" | "credit_note_other_client" | "credit_note_other_job"
  | "credit_note_invoice_not_open" | "refund_above_available" | "refund_through_stripe" | "not_allowed" | "company_closed"
  | "retry_later" | "offline" | "failed"
  /** review К1 п.4: a refund's own refusals on the way (the payment's dispute, Stripe's no, another refund on its way) and a
   *  key already used by another refund (the next try is a new key) */
  | "refund_disputed" | "refund_not_refundable" | "refund_in_progress" | "stripe_refused" | "not_configured" | "live_refused" | "key_used";
const KNOWN: CreditNoteError[] = [
  "credit_note_closed", "credit_note_above_remaining", "credit_note_other_client", "credit_note_other_job",
  "credit_note_invoice_not_open", "refund_above_available", "refund_through_stripe",
  "refund_disputed", "refund_not_refundable", "refund_in_progress", "stripe_refused", "not_configured", "live_refused",
  "retry_later", "not_allowed", "company_closed", "offline",
];
/** the server's word → ours (cn.err.*); anything else — «failed» */
export const creditNoteError = (word: unknown): CreditNoteError =>
  typeof word === "string" ? (/key used/.test(word) ? "key_used" : (KNOWN.find((k) => word.includes(k)) ?? "failed")) : "failed";
/** a final «no»: nothing was refunded or credited under this key — the next try is a new key; anything else may have been
 *  kept: the same key again (never twice) */
export const CREDIT_FINAL: CreditNoteError[] = [
  "credit_note_closed", "credit_note_above_remaining", "credit_note_other_client", "credit_note_other_job",
  "credit_note_invoice_not_open", "refund_above_available", "refund_through_stripe", "refund_disputed", "refund_not_refundable",
  "stripe_refused", "not_configured", "live_refused", "not_allowed", "company_closed", "key_used", "offline",
];

/** «Зачесть» — owner, admin, office (spec 82 §15.4; the demo's «director» and «office»); «Вернуть» — as every refund */
export const mayCredit = (serverRole: string | null | undefined, mode: "cloud" | "demo", appRole?: string): boolean =>
  mode === "demo" ? appRole === "director" || appRole === "office" : serverRole === "owner" || serverRole === "admin" || serverRole === "office";
export const mayRefundCredit = mayRefund;

/** #5144: a note's refund as its lines — what has come back to the client and what is on its way; not known which (an older server) — the
 *  one neutral word. One rule of the note's card, its document, the message and the client's page */
export function refundLines(n: Pick<CreditNote, "refundedCents" | "refundPendingCents">): { word: DictKey; cents: number }[] {
  if (n.refundedCents <= 0) return [];
  if (n.refundPendingCents === undefined) return [{ word: "cn.doc.refunded", cents: n.refundedCents }];
  const way = Math.min(n.refundedCents, Math.max(0, n.refundPendingCents));
  const done = sumCents([n.refundedCents, -way]);
  return [...(done > 0 ? [{ word: "mny.refund.refundedLabel" as const, cents: done }] : []), ...(way > 0 ? [{ word: "mny.refund.inTransit" as const, cents: way }] : [])];
}

/** the note's status in words, one rule of its card, the job and the client: nothing is left but a refund is still on its way — «Возврат в
 *  пути», not «Закрыта» (the status in the database is `closed` all the same) */
export const creditNoteChip = (n: Pick<CreditNote, "status" | "refundPendingCents">): { status: "warn" | "info" | "ok"; label: DictKey } =>
  n.status === "open" ? { status: "warn", label: "cn.st.waiting" } : (n.refundPendingCents ?? 0) > 0 ? { status: "info", label: "mny.refund.inTransit" } : { status: "ok", label: "cn.st.closed" };

/** what is left of a credit note to refund or credit */
export const creditLeft = (n: Pick<CreditNote, "amountCents" | "refundedCents" | "appliedCents">): number => creditNoteRemaining(n).remainingCents;

/** the payments of the credit note's job a refund may go back by (its invoices'), with the most each may give back */
export function creditRefundSources(
  db: { payments: Payment[]; invoices: Invoice[]; jobs?: { id: string; amountCents: number }[] },
  n: CreditNote,
): { payment: Payment; maxCents: number }[] {
  const jobInvoices = new Set(db.invoices.filter((i) => i.jobId === n.jobId).map((i) => i.id));
  const pays = db.payments.filter((p) => p.invoiceId !== null && jobInvoices.has(p.invoiceId));
  // what the job received net above its sum now (the server's credit_refund_check: never more than the overpayment)
  const job = db.jobs?.find((j) => j.id === n.jobId);
  const received = sumCents(pays.map((p) => p.amountCents));
  const jobNet = job ? Math.max(0, received - job.amountCents) : received;
  return pays
    .map((payment) => ({ payment, maxCents: creditRefundLimit(creditLeft(n), refundable(payment), jobNet) }))
    .filter((x) => x.maxCents > 0);
}

/** the client's invoices a credit may pay: sent, of the same client, owing — with the most each may take */
export function creditApplyTargets(
  db: { invoices: Invoice[]; pendingPayments?: { invoiceId: string | null; amountCents: number }[] },
  n: CreditNote,
): { invoice: Invoice; maxCents: number }[] {
  // review К1 п.4: a payment on its way already covers its part (the server's credit_note_apply the same)
  const pending = (id: string) => sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === id).map((p) => p.amountCents));
  return db.invoices
    .filter((i) => i.customerId === n.customerId && i.status !== "void")
    .map((invoice) => ({ invoice, maxCents: creditApplyLimit(creditLeft(n), Math.max(0, invoiceOwes(invoice) - pending(invoice.id))) }))
    .filter((x) => x.maxCents > 0);
}

const sync = (n: CreditNote, refunded: number, applied: number): CreditNote => {
  const next = { ...n, refundedCents: refunded, appliedCents: applied };
  return { ...next, status: creditNoteRemaining(next).status };
};

/** The demo's «Вернуть» by a credit note — the server's rules: the payment's money goes back, the invoice stays paid. */
export function applyCreditRefund(
  db: { payments: Payment[]; invoices: Invoice[]; creditNotes?: CreditNote[] },
  creditNoteId: string,
  paymentId: string,
  amountCents: number,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
): { ok: true; payments: Payment[]; creditNotes: CreditNote[] } | { ok: false; error: CreditNoteError } {
  if (who.mode !== "demo" || !mayRefund(who.serverRole, who.mode, who.appRole)) return { ok: false, error: "not_allowed" };
  const n = (db.creditNotes ?? []).find((x) => x.id === creditNoteId);
  if (!n) return { ok: false, error: "not_allowed" };
  if (n.status !== "open") return { ok: false, error: "credit_note_closed" };
  const src = creditRefundSources(db, n).find((x) => x.payment.id === paymentId);
  if (!db.payments.some((p) => p.id === paymentId)) return { ok: false, error: "credit_note_other_job" };
  if (!src) {
    const p = db.payments.find((x) => x.id === paymentId)!;
    const sameJob = db.invoices.some((i) => i.id === p.invoiceId && i.jobId === n.jobId);
    return { ok: false, error: sameJob ? "refund_above_available" : "credit_note_other_job" };
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return { ok: false, error: "credit_note_above_remaining" };
  if (amountCents > creditLeft(n)) return { ok: false, error: "credit_note_above_remaining" };
  if (amountCents > src.maxCents) return { ok: false, error: "refund_above_available" };
  const p = src.payment;
  const net = sumCents([p.amountCents, -amountCents]);
  const payments = net > 0
    ? db.payments.map((x) => (x.id === p.id ? { ...x, amountCents: net, refundedCents: sumCents([x.refundedCents ?? 0, amountCents]) } : x))
    : db.payments.filter((x) => x.id !== p.id);
  return {
    ok: true,
    payments,
    creditNotes: (db.creditNotes ?? []).map((x) => (x.id === n.id ? sync(x, sumCents([x.refundedCents, amountCents]), x.appliedCents) : x)),
  };
}

/** The demo's «Зачесть»: a sent invoice of the same client takes the credit (it pays like a payment), in parts. */
export function applyCreditToInvoice(
  db: { invoices: Invoice[]; creditNotes?: CreditNote[]; creditApplications?: CreditApplication[] },
  creditNoteId: string,
  invoiceId: string,
  amountCents: number,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
  id: string,
  at: string,
): { ok: true; invoices: Invoice[]; creditNotes: CreditNote[]; creditApplications: CreditApplication[] } | { ok: false; error: CreditNoteError } {
  if (who.mode !== "demo" || !mayCredit(who.serverRole, who.mode, who.appRole)) return { ok: false, error: "not_allowed" };
  const n = (db.creditNotes ?? []).find((x) => x.id === creditNoteId);
  const inv = db.invoices.find((i) => i.id === invoiceId);
  if (!n) return { ok: false, error: "not_allowed" };
  if (!inv || inv.customerId !== n.customerId) return { ok: false, error: "credit_note_other_client" };
  if (inv.status === "void") return { ok: false, error: "credit_note_invoice_not_open" };
  if (n.status !== "open") return { ok: false, error: "credit_note_closed" };
  const max = creditApplyLimit(creditLeft(n), invoiceOwes(inv));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > max) return { ok: false, error: "credit_note_above_remaining" };
  return {
    ok: true,
    invoices: db.invoices.map((i) => (i.id === inv.id ? { ...i, paidCents: i.paidCents + amountCents, creditedCents: (i.creditedCents ?? 0) + amountCents } : i)),
    creditNotes: (db.creditNotes ?? []).map((x) => (x.id === n.id ? sync(x, x.refundedCents, sumCents([x.appliedCents, amountCents])) : x)),
    creditApplications: [...(db.creditApplications ?? []), { id, creditNoteId: n.id, invoiceId: inv.id, amountCents, createdAt: at }],
  };
}
