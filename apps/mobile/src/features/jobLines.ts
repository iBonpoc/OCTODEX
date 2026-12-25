/**
 * Lines of a job made without an estimate (docs/specs/17-job.md §11.1, 3b-2). Pure functions over the DB; the store
 * only calls them. The totals are the engine's (jobLinesTotals) — the same numbers the server counts (t90, db T41).
 * Refused before the store: a job from an estimate (its lines are the estimate's, t20), a job that is done, and a change
 * that brings the total below what is already invoiced (engine jobLinesBelowInvoiced, db T69).
 */
import { bpsFromPpm, dec, jobLineQty, jobLinesBelowInvoiced, jobLinesTotals, parsePctToPpm, ppmToPctText, roundCents, taxRatePpm } from "@octo/estimating-engine";
import type { DB, ID, Job, JobLineItem } from "@/data/types";
import { findJob } from "@/data/jobs";
import { contractInvoices, jobCreditCents } from "@/features/contractKind";
import { companyTax, salesTaxOf, taxRowShown } from "@/features/estimateTax";
import { approvedChangeOrdersCents, changeOrderSumHidden } from "@/data/changeOrders";

type D = Pick<DB, "jobs" | "jobLines" | "invoices" | "customers" | "properties"> & Pick<Partial<DB>, "creditNotes">;

export const linesOf = (d: Pick<DB, "jobLines">, jobId: ID): JobLineItem[] =>
  (d.jobLines ?? []).filter((l) => l.jobId === jobId).sort((a, b) => a.position - b.position);

export const nextLinePosition = (d: Pick<DB, "jobLines">, jobId: ID): number => Math.max(-1, ...linesOf(d, jobId).map((l) => l.position)) + 1;

type JobTaxOf = Pick<Job, "taxEnabled" | "taxRateBps" | "taxRatePpm">;
const taxOf = (j: JobTaxOf) => ({ enabled: !!j.taxEnabled, rateBps: j.taxRateBps ?? 0, ratePpm: j.taxRatePpm });
/** #1219: a job's tax as it is set — the rate in ppm beside its rounded basis points (absent ppm: an older writer, the
 *  basis points are the rate) */
export type JobTaxSet = { taxEnabled: boolean; taxRateBps: number; taxRatePpm?: number };
/** the job's rate as people read it: 8.875, 9.5 */
export const jobRateText = (j: JobTaxOf): string => ppmToPctText(taxRatePpm({ rateBps: j.taxRateBps ?? 0, ratePpm: j.taxRatePpm }));

/** «Без налога» client of the job (customers.tax_exempt): the server switches the job's tax off (t18_job_money), so do we */
export function jobClientExempt(d: Pick<DB, "customers" | "properties">, j: Pick<Job, "customerId" | "propertyId">): boolean {
  const cid = j.customerId ?? d.properties.find((p) => p.id === j.propertyId)?.customerId;
  return !!d.customers.find((c) => c.id === cid)?.taxExempt;
}

/** #5146: the server gave the job's lines without prices, or an approved change order (a part of the job's sum) without its sum
 *  (a technician). Then nothing is counted from them and neither the lines nor the tax change on this phone: a hidden price is
 *  not $0. One of them is enough */
export const jobPricesHidden = (d: Pick<DB, "jobLines"> & Pick<Partial<DB>, "changeOrders">, jobId: ID): boolean =>
  (d.jobLines ?? []).some((l) => l.jobId === jobId && !!l.priceHidden) || changeOrderSumHidden(d, jobId);

/** the job's total from these lines and tax (engine) */
export function totalOf(lines: Pick<JobLineItem, "quantity" | "unitPriceCents" | "taxable">[], tax: JobTaxOf) {
  return jobLinesTotals(lines, taxOf(tax));
}

/** the job's own lines can change: no estimate, not done */
export const linesEditable = (j: Pick<Job, "estimateId" | "status">): boolean => !j.estimateId && j.status !== "done";

/** the job with its lines recounted (amountCents = engine total; each line's totalCents) — only a job without an estimate */
function recount(d: D, jobId: ID): D {
  const j = d.jobs.find((x) => x.id === jobId);
  if (!j || j.estimateId || jobPricesHidden(d, jobId)) return d;
  const lines = linesOf(d, jobId);
  // the job's own tax snapshot as it is (server t18): «Без налога» of the client counts only when the tax is set (withJobTax)
  const t = totalOf(lines, j);
  const totals = new Map(lines.map((l, i) => [l.id, t.lineTotals[i] ?? 0]));
  return {
    ...d,
    jobLines: (d.jobLines ?? []).map((l) => (totals.has(l.id) ? { ...l, totalCents: totals.get(l.id)! } : l)),
    // #3131 (spec 82 §4.3, С13): the approved change orders stay in the job's sum whatever its lines do (server t18)
    jobs: d.jobs.map((x) => (x.id === jobId ? { ...x, amountCents: t.total + approvedChangeOrdersCents((d as Partial<DB>).changeOrders, jobId) } : x)),
  };
}

export function withJobLine<T extends D>(d: T, line: Omit<JobLineItem, "totalCents">): T {
  const exists = (d.jobLines ?? []).some((l) => l.id === line.id);
  const next = { ...line, totalCents: 0 };
  const jobLines = exists ? (d.jobLines ?? []).map((l) => (l.id === line.id ? next : l)) : [...(d.jobLines ?? []), next];
  return recount({ ...d, jobLines }, line.jobId) as T;
}

export function withoutJobLine<T extends D>(d: T, id: ID): T {
  const l = (d.jobLines ?? []).find((x) => x.id === id);
  if (!l || jobPricesHidden(d, l.jobId)) return d;
  return recount({ ...d, jobLines: (d.jobLines ?? []).filter((x) => x.id !== id) }, l.jobId) as T;
}

export function withJobTax<T extends D>(d: T, jobId: ID, set: JobTaxSet): T {
  const j = d.jobs.find((x) => x.id === jobId);
  // a rate in basis points only (an older queued change) leaves no ppm behind: the server does the same (t03)
  const tax = { ...set, taxRatePpm: set.taxRatePpm };
  // an exempt client never gets tax on the job (the server does the same, t18_job_money)
  const next = j && jobClientExempt(d, j) ? { ...tax, taxEnabled: false } : tax;
  return recount({ ...d, jobs: d.jobs.map((x) => (x.id === jobId ? { ...x, ...next } : x)) }, jobId) as T;
}

/** «Отменить» of a saved line as its own step (the save may already be on the server): a new line is removed, an
 *  edited one goes back to how it was */
export function lineSaveUndo(before: Pick<DB, "jobLines">, line: Pick<JobLineItem, "id">): { k: "remove"; id: ID } | { k: "save"; line: Omit<JobLineItem, "totalCents"> } {
  const prev = (before.jobLines ?? []).find((l) => l.id === line.id);
  if (!prev) return { k: "remove", id: line.id };
  const { totalCents: _t, ...rest } = prev;
  return { k: "save", line: rest };
}

/** the job's tax before a change, to put back on «Отменить» */
export function taxBefore(before: Pick<DB, "jobs">, jobId: ID): JobTaxSet {
  const j = before.jobs.find((x) => x.id === jobId);
  return { taxEnabled: !!j?.taxEnabled, taxRateBps: j?.taxRateBps ?? 0, ...(j?.taxRatePpm !== undefined ? { taxRatePpm: j.taxRatePpm } : {}) };
}

/** #1219: a tax rate typed as percent ("8.875") → the job's tax rate (ppm and its basis points); null when it is not a
 *  number, has more than four decimals or is above 100 % */
export function percentToRate(s: string): { taxRatePpm: number; taxRateBps: number } | null {
  const p = parsePctToPpm(s.trim());
  return p === null ? null : { taxRatePpm: p, taxRateBps: bpsFromPpm(p) };
}

/** #5147, #5154: the rate the job's tax is switched on with: the job's own saved one, the company's while it has none (0); neither —
 *  0, to be typed. A text left in the rate field without «Сохранить» is not a rate of the job */
export function rateOnSwitch(j: JobTaxOf, company: Parameters<typeof companyTax>[0]): { taxRatePpm: number; taxRateBps: number } {
  const p = taxRatePpm(taxOf(j)) || (salesTaxOf(company?.estimate?.salesTax)?.ratePpm ?? 0);
  return { taxRatePpm: p, taxRateBps: bpsFromPpm(p) };
}
/** #5154: does this job have a tax switch at all (`taxRowShown`) */
export const jobTaxShown = (j: JobTaxOf, company: Parameters<typeof companyTax>[0]): boolean => taxRowShown(company, taxOf(j));

/** a tax rate typed as percent ("8.25") → basis points; null when it is not a number (no throw on "7..5") */
export function percentToBps(s: string): number | null {
  const clean = s.trim().replace(/%$/, "").trim();
  if (!/^\d{0,3}(\.\d{0,4})?$/.test(clean) || clean === "" || clean === ".") return null;
  const bpsVal = roundCents(dec(clean).mul(100));
  return bpsVal >= 0 && bpsVal <= 10_000 ? bpsVal : null;
}

export type LineRefusal = "estimate" | "done" | "belowInvoiced";

/** why a change of the job's lines / tax (the job after it, as withJobLine / withoutJobLine / withJobTax give) is refused */
export function lineChangeRefusal(before: D, after: D, jobId: ID): LineRefusal | null {
  const j = before.jobs.find((x) => x.id === jobId);
  if (!j) return null;
  if (j.estimateId) return "estimate";
  if (j.status === "done") return "done";
  const next = after.jobs.find((x) => x.id === jobId)?.amountCents ?? 0;
  // #1193 п.1: only what the contract billed holds its total up (a standalone invoice is outside it) — as the server's t19
  if (next < j.amountCents && jobLinesBelowInvoiced(next, contractInvoices(before, jobId), jobCreditCents(before, jobId))) return "belowInvoiced";
  return null;
}

/** the quantity as the total counts it (4 places, half up, no trailing zeros: "1.23455" → "1.2346"), like the estimate's
 *  shownQty (#417); a quantity that is not a number is shown as typed */
export function shownLineQty(q: string): string {
  try {
    return jobLineQty(q);
  } catch {
    return String(q);
  }
}
