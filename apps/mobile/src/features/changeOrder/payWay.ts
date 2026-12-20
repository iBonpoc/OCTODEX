/**
 * #4918 (CA B&P §7159: a change order states its effect on the payment schedule): how the difference of ONE change order is
 * paid — with the final invoice (a minus: taken off it), a separate invoice, or back to the client as credit (a minus beyond
 * the final: what the final can take off it, the rest as credit). Approved — what happened: its credit memo, the invoice it
 * made (`billedInvoiceId`); with neither (the usual «the final grew», or the server's answer not loaded yet after an approval
 * in the cloud) — the same money rule as the approval, counted from the job's sum before it, so the paper never promises the
 * final while the server makes a separate invoice. Waiting / a draft — what an approval now would do (`approveChangeOrderCredit`,
 * spec 82 §14.3 Ф4, §15). Declined, $0, a closed job's waiting one — none. Pure: test/changeOrderCreditNotePdf.test.ts.
 */
import { approveChangeOrderCredit, sumCents } from "@octo/estimating-engine";
import type { ChangeOrder, DB } from "@/data/types";
import { coBillInvoices } from "./changeOrderSheetRule";

export type PayWay = { kind: "final" | "new" | "credit" | "finalCredit"; minus: boolean; pending: boolean; number?: string };

export function changeOrderPayWay(d: Pick<DB, "jobs" | "invoices" | "creditNotes" | "pendingPayments">, co: ChangeOrder, today?: string): PayWay | null {
  if (co.status === "declined" || co.amountCents === 0) return null;
  const job = d.jobs.find((j) => j.id === co.jobId);
  if (!job) return null;
  const approved = co.status === "approved";
  // a closed job takes no change order (the store refuses: job_closed) — nothing to promise
  if (!approved && job.status === "done") return null;
  const invoices = coBillInvoices(d, job.id, today);
  const final = invoices.find((i) => !i.void && i.kind === "final");
  const numberOf = (id: string | undefined) => (id ? d.invoices.find((i) => i.id === id)?.number : undefined);
  const way = (kind: PayWay["kind"], number?: string): PayWay => ({ kind, minus: co.amountCents < 0, pending: !approved, ...(number ? { number } : {}) });
  if (approved) {
    const cn = (d.creditNotes ?? []).find((n) => n.changeOrderId === co.id);
    if (cn) return way("credit", cn.number);
    if (co.billedInvoiceId) return way("new", numberOf(co.billedInvoiceId));
  }
  // the rule of the approval (the store reads the same: a payment on its way is not credited, the earlier credit memos count);
  // an approved one — from the job's sum before it (the job's sum already holds it)
  const priorCredit = sumCents((d.creditNotes ?? []).filter((n) => n.jobId === job.id && n.changeOrderId !== co.id).map((n) => n.amountCents));
  const withPending = invoices.map((i) => ({
    ...i,
    pendingCents: sumCents((d.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)),
  }));
  const from = approved ? sumCents([job.amountCents, -co.amountCents]) : job.amountCents;
  const r = approveChangeOrderCredit(from, withPending, co.amountCents, priorCredit);
  if (!r.ok) return null;
  if (r.creditCents > 0) return r.bill.kind === "final" && final ? way("finalCredit", numberOf(final.id)) : way("credit");
  if (r.bill.kind === "new") return way("new");
  return way("final", numberOf(final?.id));
}
