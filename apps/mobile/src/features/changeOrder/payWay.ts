/**
 * #4918 (CA B&P §7159: a change order states its effect on the payment schedule): how the difference of ONE change order is
 * paid — with the final invoice (a minus: taken off it), a separate invoice, back to the client as credit (a minus beyond the
 * final: what the final can take off it, the rest as credit), or a minus taken off what is not billed yet.
 * Approved — what happened, never re-counted by today's invoices (a final paid later does not turn «with the final» into
 * «a separate invoice»): its credit memo; the invoice it made (`billedInvoiceId`); else the invoice paper's own rule
 * (`invoiceChanges`): the final paid in full before the approval — a plus went to a separate invoice (the server's, even while
 * this phone does not know its number), a minus to what is not billed yet; otherwise — the final. Waiting / a draft — what an
 * approval now would do (`approveChangeOrderCredit`, spec 82 §14.3 Ф4, Ф5, §15). Declined, $0, a closed job's waiting one —
 * none. Pure: test/changeOrderCreditNotePdf.test.ts.
 */
import { approveChangeOrderCredit, sumCents } from "@octo/estimating-engine";
import type { ChangeOrder, DB } from "@/data/types";
import { jobCreditCents, missingCredit, type MissingCredit } from "@/features/contractKind";
import { coBillInvoices } from "./changeOrderSheetRule";

export type PayWay = { kind: "final" | "new" | "credit" | "finalCredit" | "rest"; minus: boolean; pending: boolean; number?: string };

/**
 * What an approval of `co` now would do with the job's money — the store's own call (approveChangeOrder in data/store.tsx): a payment
 * on its way is not credited, the earlier credit notes count. #5093: «how it is paid» and «what is left, if approved» read this one
 * answer. No job — null.
 */
export function approvalNow(d: Pick<DB, "jobs" | "invoices" | "creditNotes" | "pendingPayments"> & Pick<Partial<DB>, "changeOrders">, co: ChangeOrder, today?: string) {
  const job = d.jobs.find((j) => j.id === co.jobId);
  // a closed job takes no change order (the store refuses: job_closed) — nothing to promise
  if (!job || job.status === "done") return null;
  // the notes of the minuses approved offline count as the earlier ones, what they pay at once is paid (#5093)
  const before = missingCredit(d, job);
  let left = before.appliedCents;
  const withPending = coBillInvoices(d, job.id, today).map((i) => ({
    ...i,
    pendingCents: sumCents((d.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)),
  })).map((i) => {
    if (left <= 0 || i.kind === "final") return i;
    const cents = Math.min(left, Math.max(0, sumCents([i.totalCents, -i.paidCents, -i.pendingCents])));
    left -= cents;
    return { ...i, paidCents: i.paidCents + cents };
  });
  return { r: approveChangeOrderCredit(job.amountCents, withPending, co.amountCents, sumCents([jobCreditCents(d, job.id), before.noteCents])), before };
}

/**
 * #5093: an approved minus without its credit note — what of the notes on their way is its own and what is the earlier minuses'. Read
 * back from today's sum, so only while nothing but minuses was approved after it.
 */
export function comingNotes(d: Pick<DB, "jobs" | "invoices"> & Pick<Partial<DB>, "creditNotes" | "pendingPayments" | "changeOrders">, co: ChangeOrder): { own: MissingCredit; earlierCents: number } {
  const none = { own: { noteCents: 0, appliedCents: 0 }, earlierCents: 0 };
  const job = d.jobs.find((j) => j.id === co.jobId);
  if (!job) return none;
  const hasNote = (d.creditNotes ?? []).some((n) => n.changeOrderId === co.id);
  if (co.amountCents >= 0 || hasNote) return { ...none, earlierCents: missingCredit(d, job).noteCents };
  const later = (d.changeOrders ?? []).filter((c) => c.jobId === job.id && c.id !== co.id && c.status === "approved" && (c.seq !== undefined && co.seq !== undefined ? c.seq > co.seq : (c.approvedAt ?? "") > (co.approvedAt ?? "")));
  if (later.some((c) => c.amountCents > 0)) return none;
  const after = sumCents([job.amountCents, ...later.map((c) => -c.amountCents)]);
  const now = missingCredit(d, { id: job.id, amountCents: after });
  const was = missingCredit(d, { id: job.id, amountCents: sumCents([after, -co.amountCents]) });
  return { own: { noteCents: sumCents([now.noteCents, -was.noteCents]), appliedCents: sumCents([now.appliedCents, -was.appliedCents]) }, earlierCents: was.noteCents };
}

export function changeOrderPayWay(d: Pick<DB, "jobs" | "invoices" | "creditNotes" | "pendingPayments"> & Pick<Partial<DB>, "changeOrders">, co: ChangeOrder, today?: string): PayWay | null {
  if (co.status === "declined" || co.amountCents === 0) return null;
  const job = d.jobs.find((j) => j.id === co.jobId);
  if (!job) return null;
  const approved = co.status === "approved";
  const invoices = coBillInvoices(d, job.id, today);
  const final = invoices.find((i) => !i.void && i.kind === "final");
  const numberOf = (id: string | undefined) => (id ? d.invoices.find((i) => i.id === id)?.number : undefined);
  const way = (kind: PayWay["kind"], number?: string): PayWay => ({ kind, minus: co.amountCents < 0, pending: !approved, ...(number ? { number } : {}) });
  if (approved) {
    const cn = (d.creditNotes ?? []).find((n) => n.changeOrderId === co.id);
    if (cn) return way("credit", cn.number);
    if (co.billedInvoiceId) return way("new", numberOf(co.billedInvoiceId));
    // #5093: a minus approved offline past what is not paid — its credit note is on the way from the server: as credit, no number yet
    if (comingNotes(d, co).own.noteCents > 0) return way("credit");
    // the final paid in full before the approval never changes (Ф5): a plus — a separate invoice, a minus — the unbilled part
    const fin = final ? d.invoices.find((i) => i.id === final.id) : undefined;
    const paidFirst = !!fin?.paidAt && !!co.approvedAt && Date.parse(fin.paidAt) < Date.parse(co.approvedAt);
    if (paidFirst) return co.amountCents > 0 ? way("new") : way("rest");
    return way("final", fin?.number);
  }
  // waiting: the rule of the approval now (the store reads the same: a payment on its way is not credited, the earlier credit
  // memos count)
  const r = approvalNow(d, co, today)?.r;
  if (!r?.ok) return null;
  // the final takes part of a minus only when its total really goes down (a payment on its way may hold all of it)
  const finalTakes = r.bill.kind === "final" && !!final && r.bill.totalCents < final.totalCents;
  if (r.creditCents > 0) return finalTakes ? way("finalCredit", numberOf(final!.id)) : way("credit");
  if (r.bill.kind === "new") return way("new");
  // a minus with the final paid in full: it lowers only what is not billed yet
  if (co.amountCents < 0 && r.bill.kind === "none" && final) return way("rest");
  return way("final", numberOf(final?.id));
}
