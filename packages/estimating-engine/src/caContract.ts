/**
 * The lines of a job may not bring its total below what is already invoiced (live, not void): the balance would go negative.
 * The database refuses the same (trigger t19_job_total_floor, db T69). (docs/specs/17-job.md §11.1)
 * The California «written contract over $500» hint was removed (founder 02.12, #3358 / #3381, #4876: no state-law hints in the app).
 */
import type { InvoiceLike } from "./contract.js";

export const invoicedCents = (invoices: Pick<InvoiceLike, "totalCents" | "void">[]): number =>
  invoices.filter((i) => !i.void).reduce((s, i) => s + i.totalCents, 0);

/** true when a new total of the job's lines would be below what is already invoiced — the change is refused */
export function jobLinesBelowInvoiced(newTotalCents: number, invoices: Pick<InvoiceLike, "totalCents" | "void">[]): boolean {
  return newTotalCents < invoicedCents(invoices);
}
