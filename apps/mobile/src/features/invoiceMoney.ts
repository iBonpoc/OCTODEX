/** #5205: what came of an invoice — one shape for the client's page (the server's answer, cloud/portal.ts), the demo and the paper (docPdf.ts). Pure. */
import { sumCents } from "@octo/estimating-engine";
import type { CreditNote, DB, Invoice, Payment, PaymentMethod, RefundDay } from "@/data/types";
import { isContractKind, jobCreditBalance, missingCredit } from "@/features/contractKind";
import { paidAtIn } from "@/features/invoicePaidAt";

/**
 * #5205: what came of an invoice, for the client (app.client_invoice_money): paidCents = Σ payments' amountCents + refundedNoteCents +
 * creditedCents (+ what was marked paid by hand). None — an older server, not signed, another client's: no invoice PDF is offered then.
 */
export interface InvoiceMoney {
  sentAt?: string;
  /** the day the last cent closed it; none — it is not closed, or not known */
  closedAt?: string;
  /** of paidCents — a refund credited: nobody paid it as money */
  creditedCents: number;
  /** given back through a credit note: the invoice stays closed by it, though the payment's row is net */
  refundedNoteCents: number;
  /** the money that came, the oldest first; amountCents — net of refundedCents (0 — all of it given back) */
  payments: { at: string; method: PaymentMethod; methodLabel?: string; receiptNumber?: string; amountCents: number; refundedCents: number;
    /** the refunds by their day, oldest first; less than refundedCents — an old one has no day */ refunds: RefundDay[];
    /** of refundedCents — Stripe took it, the bank has not settled it yet (may overlap refundedNoteCents: never add the two) */ refundOnWayCents: number;
    /** the simulated card of a demo company: no money moved (#885) */ demo: boolean }[];
  /** `coSeq`, `jobTitle` — the change order the money comes from and its job, when it is another one */
  credits: { at: string; amountCents: number; coSeq?: number; jobTitle?: string }[];
  /** what the client has not got yet of the job's reductions: goes back as money, comes off the next invoice, not decided. None — not known
   *  (an older server, a role that does not read the memos), or an invoice outside the job's price */
  creditLeft?: { refundCents: number; nextCents: number; openCents: number };
}

type MoneyDb = Pick<DB, "payments"> & Pick<Partial<DB>, "invoices" | "creditApplications" | "creditNotes" | "creditNotesPartial" | "creditRefunds" | "refundedPayments" | "changeOrders" | "jobs" | "cancelledJobs">;
/** the invoice's payments, the oldest first — the ones given back in full too */
export const paymentsOf = (db: MoneyDb, inv: Pick<Invoice, "id">): Payment[] =>
  [...db.payments.filter((p) => !(db.refundedPayments ?? []).some((x) => x.id === p.id)), ...(db.refundedPayments ?? [])]
    .filter((p) => p.invoiceId === inv.id)
    .sort((a, b) => a.at.localeCompare(b.at));
/** where a credit comes from (the server's client_invoice_money: credits[].co_seq, job) */
function creditFrom(db: MoneyDb, inv: Pick<Invoice, "jobId">, noteId: string): { coSeq?: number; jobTitle?: string } {
  const n = (db.creditNotes ?? []).find((x) => x.id === noteId);
  if (!n) return {};
  const seq = (db.changeOrders ?? []).find((c) => c.id === n.changeOrderId)?.seq;
  const job = n.jobId === inv.jobId ? undefined : [...(db.jobs ?? []), ...(db.cancelledJobs ?? [])].find((j) => j.id === n.jobId)?.title;
  return { ...(seq ? { coSeq: seq } : {}), ...(job ? { jobTitle: job } : {}) };
}
/** what is left of the memos of the invoice's job (the server's credit_left). Not known — a reduction the server has not answered, or more than the
 *  money received above the job's price (given back past the memo, a payment that failed): nothing is promised then */
function creditLeftOf(db: MoneyDb, inv: Invoice): InvoiceMoney["creditLeft"] {
  const job = db.jobs?.find((j) => j.id === inv.jobId);
  if (!job || !isContractKind(inv.kind) || db.creditNotesPartial || missingCredit({ ...db, invoices: db.invoices ?? [] }, job).noteCents > 0) return undefined;
  const open = (db.creditNotes ?? []).filter((n) => n.jobId === job.id).map((n) => ({ n, cents: Math.max(0, sumCents([n.amountCents, -n.refundedCents, -n.appliedCents])) }));
  const of = (pick: (n: CreditNote) => boolean) => sumCents(open.filter((x) => pick(x.n)).map((x) => x.cents));
  const left = sumCents(open.map((x) => x.cents));
  // a refund Stripe has not taken: the memo is less by it already, the payment is not — which of the memos is not told here
  const own = new Set((db.invoices ?? []).filter((i) => i.jobId === job.id).map((i) => i.id));
  if (open.length && db.payments.some((p) => own.has(p.invoiceId) && (p.refundPendingCents ?? 0) > 0)) return undefined;
  if (left > 0 && left > jobCreditBalance({ ...db, invoices: db.invoices ?? [] }, job.id) - job.amountCents) return undefined;
  return { refundCents: of((n) => !!n.payBack), nextCents: of((n) => !n.payBack && n.autoCredit), openCents: of((n) => !n.payBack && !n.autoCredit) };
}
/** #5205: the same of what this device holds (the office's paper, the demo's page, «open as client») */
export function invoiceMoneyLocal(db: MoneyDb, inv: Invoice): InvoiceMoney {
  const pays = paymentsOf(db, inv);
  const credited = inv.creditedCents ?? 0;
  const beyond = inv.paidCents - credited - sumCents(pays.map((p) => p.amountCents));
  // a refund by hand lowers «paid» with it, one through a credit note does not (app.recalc_invoice_payment): what «paid» still counts of the
  // money given back is the note's. Read off this invoice alone — a salesman gets no refund rows, a note of the job may answer another invoice
  const given = (list: readonly Payment[]) => sumCents(list.map((p) => p.refundedCents ?? 0));
  // the demo and a cache of before drop a payment given back in full: what the job's notes gave back beyond every payment the phone still has
  const notes = new Set((db.creditNotes ?? []).filter((x) => x.jobId === inv.jobId).map((x) => x.id));
  const job = (db.invoices ?? []).filter((i) => i.jobId === inv.jobId).flatMap((i) => paymentsOf(db, i));
  const lost = Math.max(0, sumCents((db.creditRefunds ?? []).filter((r) => notes.has(r.creditNoteId)).map((r) => r.amountCents)) - given(job));
  const byNote = Math.max(0, Math.min(beyond, given(pays) + lost));
  return {
    sentAt: inv.sentAt,
    closedAt: inv.totalCents > 0 && inv.paidCents >= inv.totalCents ? (inv.paidAt ?? (beyond <= byNote ? paidAtIn(db, inv) : undefined)) : undefined,
    creditedCents: credited,
    refundedNoteCents: byNote,
    payments: pays.map((p) => ({ at: p.at, method: p.method, methodLabel: p.methodLabel, receiptNumber: p.receiptNumber, amountCents: p.amountCents, refundedCents: p.refundedCents ?? 0, refundOnWayCents: p.refundOnWayCents ?? 0, refunds: p.refunds ?? [], demo: p.reference === "stripe-simulated" })),
    credits: (db.creditApplications ?? []).filter((a) => a.invoiceId === inv.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((a) => ({ at: a.createdAt, amountCents: a.amountCents, ...creditFrom(db, inv, a.creditNoteId) })),
    creditLeft: creditLeftOf(db, inv),
  };
}
