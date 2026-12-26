/**
 * The invoices of a contract on the phone (#865): never more than the contract, the tax split inside — the engine's
 * canIssue / invoiceTaxShare; the server splits the tax the same (trigger t41_invoice_contract, db T196) and refuses above
 * the contract with voiding (В1-4б, #1107). Pure: the store calls
 * it (issueInvoice), test/contractInvoice.test.ts checks it. The server's numbers win once they are loaded.
 */
import { canIssue, invoiceTaxShare, sumCents } from "@octo/estimating-engine";
import type { CreditApplication, DB, ID, Invoice, Job, Role } from "@/data/types";
import type { DictKey } from "@/i18n";
import { optionTotals, withAddons } from "@/features/estimateDoc";
import { jobPricesHidden, linesOf, totalOf } from "@/features/jobLines";

type D = Pick<DB, "estimates" | "jobLines" | "invoices"> & Pick<Partial<DB>, "changeOrders" | "creditNotes">;
type ContractJob = Pick<Job, "id" | "estimateId" | "amountCents" | "amountHidden" | "taxEnabled" | "taxRateBps" | "contractTaxCents">;

/**
 * #3851: the contract's tax with the approved change orders (server app.job_contract_tax: the base's tax + co_tax_cents)
 * and the base without them — «before the split» is told by the estimate itself (engine invoiceTaxShare's `base`);
 * null — the tax is not known on this phone (contractTaxOf)
 */
export function contractTaxParts(d: D, job: ContractJob): { tax: number; base: { contractCents: number; taxCents: number } } | null {
  const cos = (d.changeOrders ?? []).filter((c) => c.jobId === job.id && c.status === "approved");
  // #5146: a technician's change orders come without their tax: unknown, not 0
  if (cos.some((c) => c.priceHidden)) return null;
  const coCents = cos.reduce((s, c) => s + c.amountCents, 0);
  const coTax = cos.reduce((s, c) => s + c.taxCents, 0);
  const baseTax = contractTaxOf(d, job);
  if (baseTax === null) return null;
  return {
    tax: Math.max(0, Math.min(baseTax + coTax, job.amountCents)),
    base: { contractCents: job.amountCents - coCents, taxCents: baseTax },
  };
}

/** the contract's tax: the client's signed choice (as the server's app.job_contract_tax), else the job's own lines; null —
 *  the lines came without prices (#5146, a technician): unknown, not 0 */
export function contractTaxOf(d: D, job: ContractJob): number | null {
  if (job.amountHidden) return null; // #5146: a technician — neither the sum nor its tax came
  let tax = 0;
  // the server's own reading of the signed tax (repo: the approval of the job's approved version, party customer)
  if (job.contractTaxCents != null) tax = job.contractTaxCents;
  else if (job.estimateId) {
    const e = d.estimates.find((x) => x.id === job.estimateId);
    const doc = e?.doc;
    const base = doc && e?.approval ? doc.options.find((o) => o.id === e.approval!.optionId) : undefined;
    if (e?.approval?.taxCents != null) tax = e.approval.taxCents;
    else if (e?.pricesHidden) return null; // #5146: the estimate came without its sums
    else if (doc && base && e?.approval) tax = optionTotals(doc, withAddons(base, e.approval.addonIds)).tax;
  } else if (jobPricesHidden(d, job.id)) {
    if (job.taxEnabled) return null;
  } else {
    const lines = linesOf(d, job.id);
    if (lines.length) tax = totalOf(lines, job).tax;
  }
  return Math.max(0, Math.min(tax, job.amountCents));
}

export { contractInvoices, isContractKind } from "@/features/contractKind";
import { contractInvoices, jobCreditCents, jobCreditTaxCents } from "@/features/contractKind";

/**
 * #2061 (the lead 18.11): a job has at most one live final invoice — the server's unique index
 * invoices_one_deposit_final_idx (job_id, kind) where kind = 'final' and not void. A second final is refused on the phone
 * too, so it never sits in the queue to be refused there.
 */
export const secondFinal = (d: Pick<DB, "invoices">, jobId: ID, kind: "progress" | "final"): boolean =>
  kind === "final" && d.invoices.some((i) => i.jobId === jobId && i.kind === "final");

/** #5074: the job's credit notes as the tax split counts them */
const creditedOf = (d: D, jobId: ID) => ({ cents: jobCreditCents(d, jobId), taxCents: jobCreditTaxCents(d, jobId) });

/** a new invoice of `amountCents` on the job: refused (null) above the contract; else its subtotal and tax ({} — unknown
 *  here, the server's split comes back with the invoice) */
export function contractInvoice(d: D, job: ContractJob, amountCents: number): { subtotalCents?: number; taxCents?: number } | null {
  const live = contractInvoices(d, job.id).map((i) => ({ totalCents: i.totalCents, paidCents: i.paidCents, taxCents: i.taxCents }));
  if (!canIssue(job.amountCents, live, amountCents, jobCreditCents(d, job.id))) return null;
  const parts = contractTaxParts(d, job);
  if (!parts) return {};
  const { tax, base } = parts;
  const taxCents = invoiceTaxShare(job.amountCents, tax, live, amountCents, base, creditedOf(d, job.id));
  return { subtotalCents: amountCents - taxCents, taxCents };
}

/**
 * an invoice the phone just made of a contract (the deposit at the signature, the final of a visit payment): its tax
 * split as the server splits it when it gets it (t41_invoice_contract) — so the reports and a refund count it the same
 * before the server's copy comes back (review of #865 №3). Another invoice or an unknown one — the DB as it is.
 */
export function withTaxSplit<T extends D & Pick<DB, "jobs">>(d: T, invoiceId: ID | undefined): T {
  const inv = invoiceId ? d.invoices.find((i) => i.id === invoiceId) : undefined;
  const job = inv ? d.jobs.find((j) => j.id === inv.jobId) : undefined;
  if (!inv || !job || inv.taxCents !== undefined || !(inv.kind === "deposit" || inv.kind === "progress" || inv.kind === "final")) return d;
  const others = contractInvoices(d, job.id).filter((i) => i.id !== inv.id).map((i) => ({ totalCents: i.totalCents, paidCents: i.paidCents, taxCents: i.taxCents }));
  const parts = contractTaxParts(d, job);
  if (!parts) return d;
  const { tax, base } = parts;
  const taxCents = invoiceTaxShare(job.amountCents, tax, others, inv.totalCents, base, creditedOf(d, job.id));
  return { ...d, invoices: d.invoices.map((i) => (i.id === inv.id ? { ...i, subtotalCents: inv.totalCents - taxCents, taxCents } : i)) };
}

/** why an invoice may not be voided (В1-5, #1107) — the same the server checks (tg_invoice_guard): only the director
 *  (owner / admin), only a live invoice with no money on it, the reason written. #5161 part 4: a credit is no money — voided, it goes back to
 *  its note; `credit` — but not the credit that is the reduction of this very invoice (it was sent before the change order, or the approval put it) */
export type VoidRefusal = "role" | "gone" | "paid" | "credit" | "reason" | "long";
/** the words of a refusal (rule 33: what is wrong and what to do) */
export const voidWhy = (r: VoidRefusal): DictKey => (r === "credit" ? "c5161.next.voidWhy" : `inv.void.why.${r}`);
/** the longest reason the server takes (invoices_void_reason_text) */
export const VOID_REASON_MAX = 500;
export function voidRefusal(d: Pick<DB, "invoices" | "payments" | "pendingPayments"> & Pick<Partial<DB>, "creditNotes" | "creditApplications">, id: ID, reason: string, role: Role): VoidRefusal | null {
  if (role !== "director") return "role";
  const inv = d.invoices.find((i) => i.id === id);
  if (!inv) return "gone";
  // a payment on its way (ACH processing) counts as a payment, as on the server (pending — review of #1203 №2)
  if (sumCents([inv.paidCents, -(inv.creditedCents ?? 0)]) > 0 || (d.payments ?? []).some((p) => p.invoiceId === id && p.amountCents > 0) || (d.pendingPayments ?? []).some((p) => p.invoiceId === id)) return "paid";
  const at = (x: string) => Date.parse(x);
  const isReduction = (a: CreditApplication) => {
    const n = (d.creditNotes ?? []).find((x) => x.id === a.creditNoteId);
    return !!n && n.jobId === inv.jobId && (!inv.sentAt || at(inv.sentAt) <= at(n.createdAt) || at(a.createdAt) === at(n.createdAt));
  };
  if ((d.creditApplications ?? []).some((a) => a.invoiceId === id && isReduction(a))) return "credit";
  if (!reason.trim()) return "reason";
  if (reason.trim().length > VOID_REASON_MAX) return "long";
  return null;
}
