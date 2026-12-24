/**
 * «Один документ — две части» (spec 82 §5, spec 75 §5): the contract of a job as its parts — the main work (the signed estimate,
 * never changed) and each approved change order — for the job's statement, the invoice PDF and /p/. The job's sum
 * (`Job.amountCents`, the server's contract_total_cents) already holds the approved change orders: the main part is what is
 * left of it, so the parts always add up to the job's sum (money through the engine, rule 8). Pure: test/contractParts.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import { changeOrderSumHidden } from "@/data/changeOrders";
import type { ChangeOrder, DB, ID, Invoice } from "@/data/types";

export type ContractPart =
  | { kind: "base"; estimateNumber?: string; cents: number }
  | { kind: "co"; id: ID; seq?: number; number?: string; method?: ChangeOrder["approvalMethod"]; approvedAt?: string; cents: number };

export function contractParts(d: Pick<DB, "jobs" | "estimates" | "changeOrders">, jobId: ID): ContractPart[] {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return [];
  // #5146: one of the sums did not come (a technician) — the job's sum as one part, as without change orders: never «+$0», never
  // a hidden sum put on the estimate
  const cos = (changeOrderSumHidden(d, jobId) ? [] : (d.changeOrders ?? []))
    .filter((c) => c.jobId === jobId && c.status === "approved")
    .sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || a.id.localeCompare(b.id));
  const est = job.estimateId ? d.estimates.find((e) => e.id === job.estimateId) : undefined;
  const base: ContractPart = { kind: "base", ...(est?.number ? { estimateNumber: est.number } : {}), cents: sumCents([job.amountCents, -sumCents(cos.map((c) => c.amountCents))]) };
  return [base, ...cos.map((c): ContractPart => ({ kind: "co", id: c.id, seq: c.seq, number: c.number, method: c.approvalMethod, approvedAt: c.approvedAt, cents: c.amountCents }))];
}

/** a job with no approved change order is one part: the statement and the PDF stay as they were */
export const hasChangeOrderParts = (parts: readonly ContractPart[]) => parts.some((p) => p.kind === "co");

/** the parts are shown on an invoice counted from the job's sum (a final or a stage — never a deposit, a standalone or a
 *  recurring one: they are not «из чего сумма работы»), and only when the job has an approved change order (spec 82 §14.4) */
export const showsContractParts = (d: Pick<DB, "changeOrders">, inv: Pick<Invoice, "id" | "kind">) =>
  (inv.kind === undefined || inv.kind === "final" || inv.kind === "progress") &&
  // the invoice a change order made for itself (Ф4/Ф5, a `progress` on the server) is that change order's, not the job's sum
  // — never the final it grew, which the server names the same way (#5190)
  !(inv.kind === "progress" && (d.changeOrders ?? []).some((c) => c.billedInvoiceId === inv.id));

export type InvoiceChange = { id: ID; seq?: number; number?: string; cents: number; approvedAt: string };

/**
 * #3852 (spec 82 §14.3 Ф3): the change orders that changed THIS invoice after it went to the client — an unpaid final grows
 * (or shrinks) by an approved change order under the same number. Not a change: a change order approved before the invoice
 * was sent (its sum was already in it), one billed by another invoice (`billedInvoiceId` — Ф4/Ф5), an invoice not counted
 * from the job's sum. What of a minus went to its credit note did not change the invoice (#5190). Oldest first. Pure: test/contractParts.test.ts.
 */
export function invoiceChanges(d: Pick<DB, "changeOrders"> & Pick<Partial<DB>, "creditNotes" | "creditNotesPartial">, inv: Pick<Invoice, "id" | "jobId" | "kind" | "sentAt" | "paidAt">): InvoiceChange[] {
  if (!inv.jobId || !inv.sentAt || !(inv.kind === undefined || inv.kind === "final")) return [];
  const sent = Date.parse(inv.sentAt);
  // paid in full before the approval: «оплаченные не меняются никогда» (§14.3) — the money went to a new invoice, even while
  // the phone does not know it yet (an approval on this phone: `billedInvoiceId` is the server's)
  const paid = inv.paidAt ? Date.parse(inv.paidAt) : Infinity;
  // the part of a minus the final could not take is its credit note: the final itself moved by the rest
  // (not said to who cannot know that part: nothing rather than a wrong sum)
  const unknown = (c: ChangeOrder) => !!d.creditNotesPartial && c.amountCents < 0 && !!c.billedInvoiceId && !(d.creditNotes ?? []).some((n) => n.changeOrderId === c.id);
  const moved = (c: ChangeOrder) => sumCents([c.amountCents, ...(d.creditNotes ?? []).filter((n) => n.changeOrderId === c.id).map((n) => n.amountCents)]);
  return (d.changeOrders ?? [])
    .filter((c) => c.jobId === inv.jobId && c.status === "approved" && !c.amountHidden && !!c.approvedAt && Date.parse(c.approvedAt) > sent && (c.billedInvoiceId ? c.billedInvoiceId === inv.id : Date.parse(c.approvedAt) < paid) && !unknown(c) && moved(c) !== 0)
    .sort((a, b) => a.approvedAt!.localeCompare(b.approvedAt!) || (a.seq ?? Infinity) - (b.seq ?? Infinity))
    .map((c) => ({ id: c.id, seq: c.seq, number: c.number, cents: moved(c), approvedAt: c.approvedAt! }));
}

/**
 * «Отправить заново» (#3852, spec 82 §14.3): the invoice changed after the client was last told about it — after it was sent
 * and after the last message about it (a reminder or a resend, both logged in the client's feed with meta.invoiceId) — and is
 * still owed. `lastToldAt` — the newest of those; the changes after it are what the client has not heard of.
 */
export function needsResend(changes: readonly InvoiceChange[], owesCents: number, lastToldAt: string | undefined): boolean {
  if (owesCents <= 0 || !changes.length) return false;
  const told = lastToldAt ? Date.parse(lastToldAt) : 0;
  return changes.some((c) => Date.parse(c.approvedAt) > told);
}

export type ChangeOrderTotal = { before: ContractPart[]; cents: number; total: number; latest: boolean };

/**
 * #4918 (CA B&P §7159: a change order states the change in price): the job's sum around ONE change order — the parts before it
 * (the estimate and the approved change orders before it, by their order), this one, and the new sum through it. Approved —
 * the later approved ones are not counted (the paper is as of its approval); waiting or a draft — every approved part and this
 * one («if you approve»); declined — none (it changes nothing). Money through the engine: `total` = Σ before + this, to the cent.
 */
export function changeOrderTotal(d: Pick<DB, "jobs" | "estimates" | "changeOrders">, co: ChangeOrder): ChangeOrderTotal | null {
  if (co.status === "declined") return null;
  const parts = contractParts(d, co.jobId);
  if (!parts.length) return null;
  const others = parts.filter((p) => !(p.kind === "co" && p.id === co.id));
  // approved: only the change orders before this one (by number, else by the approval's time) — read from THIS change order,
  // not from the store's copy (a stale «sent» copy must not count the later ones); waiting / a draft — every approved one
  const earlier = (p: ContractPart) =>
    p.kind === "base" || (p.seq !== undefined && co.seq !== undefined ? p.seq < co.seq : (p.approvedAt ?? "") < (co.approvedAt ?? ""));
  const before = co.status === "approved" ? others.filter(earlier) : others;
  return {
    before,
    cents: co.amountCents,
    total: sumCents([...before.map((p) => p.cents), co.amountCents]),
    // nothing approved after it: its new total is the job's sum today (the payments of today can stand beside it)
    latest: before.length === others.length,
  };
}
