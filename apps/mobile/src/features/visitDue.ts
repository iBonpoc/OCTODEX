/**
 * What a visit takes now (#757, director's review of #857 №1): one answer for the visit screen, its toast, the visit cards
 * and the store's payVisit — the engine's visitParts over the job's contract and its invoices, the same rule as the server's
 * record_visit_payment. The visit's stored amountDueCents is not read: it was set when the visit was planned and does not see
 * an invoice issued or paid since.
 */
import { contractStatement, invoiceOwes, sumCents, visitParts } from "@octo/estimating-engine";
import type { DB, Invoice, Job, Visit } from "@/data/types";
import { contractInvoices, jobCreditCents } from "@/features/contractKind";

type D = Pick<DB, "jobs" | "invoices"> & Pick<Partial<DB>, "creditNotes" | "pendingPayments">;

/** a part of «К оплате»: an invoice issued, or (none) the rest of the job that a new final bills */
export interface VisitDuePart {
  /** the rest of the contract: the final's balance or what is not billed yet */
  rest: boolean;
  invoice?: Invoice;
  amountCents: number;
}

export function visitDueParts(db: D, v: Pick<Visit, "jobId">): VisitDuePart[] {
  if (!v.jobId) return []; // an inspection takes no payment
  const job = db.jobs.find((j) => j.id === v.jobId);
  if (!job) return [];
  const invoices = db.invoices.filter((i) => i.jobId === job.id);
  const pendingOf = (id: string) => sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === id).map((p) => p.amountCents));
  const parts = visitParts(job.amountCents, invoices.map((i) => ({ ...i, void: i.status === "void", pendingCents: pendingOf(i.id) })), (job.billedBackCents ?? 0) + jobCreditCents(db, job.id));
  // the deposit is read first, whatever order the invoices came in
  return parts
    .map((p): VisitDuePart => ({ rest: p.into !== "invoice", ...(p.index === undefined ? {} : { invoice: invoices[p.index]! }), amountCents: p.amountCents }))
    .sort((a, b) => Number(b.invoice?.kind === "deposit") - Number(a.invoice?.kind === "deposit"));
}

export const visitDueCents = (db: D, v: Pick<Visit, "jobId">): number => sumCents(visitDueParts(db, v).map((p) => p.amountCents));

/** a row of the server's public.visit_dues: what is to take of an invoice, or (invoice_id null) of the rest of the job — below 0 when
 *  more is billed than the job costs (nothing to take) */
export interface VisitDueRow {
  job_id: string;
  invoice_id: string | null;
  amount_cents: number;
}

/**
 * #5095: a tech's phone gets no credit note and no payment taken by others — counted from what it has, «К оплате» was wrong. The
 * server gives the ready sums of his jobs; the difference is kept as the job's `billedBackCents` and as money on its way, so the one
 * rule above still counts (also what changes on the phone before the next load). `null` — an older server, or not a tech.
 */
export function withVisitDues<T extends D>(db: T, rows: readonly VisitDueRow[] | null): T {
  if (!rows?.length) return db;
  const back = new Map<string, number>();
  const pending: NonNullable<DB["pendingPayments"]> = [];
  for (const r of rows) {
    if (r.invoice_id === null) {
      const job = db.jobs.find((j) => j.id === r.job_id);
      if (!job) continue;
      // not by `toInvoice`: it stops at 0, and after a credit note the job may be below what is billed
      const more = r.amount_cents - (job.amountCents - contractStatement(job.amountCents, contractInvoices(db, job.id)).invoiced);
      if (more > 0) back.set(job.id, more);
    } else {
      const inv = db.invoices.find((i) => i.id === r.invoice_id);
      const onWay = inv ? invoiceOwes(inv) - r.amount_cents : 0;
      if (inv && onWay > 0) pending.push({ id: `visit-due-${inv.id}`, invoiceId: inv.id, amountCents: onWay, method: "ach", at: "" });
    }
  }
  if (!back.size && !pending.length) return db;
  const jobs = back.size ? db.jobs.map((j): Job => (back.has(j.id) ? { ...j, billedBackCents: back.get(j.id)! } : j)) : db.jobs;
  // the tech's own rows of the same invoices are inside the server's sum already
  const of = new Set(pending.map((p) => p.invoiceId));
  return { ...db, jobs, pendingPayments: [...(db.pendingPayments ?? []).filter((p) => !of.has(p.invoiceId)), ...pending] };
}
