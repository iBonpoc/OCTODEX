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
  const parts = visitParts(sumCents([job.amountCents, -(job.overbilledCents ?? 0)]), invoices.map((i) => ({ ...i, void: i.status === "void", pendingCents: pendingOf(i.id) })), (job.billedBackCents ?? 0) + jobCreditCents(db, job.id));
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
export function withVisitDues<T extends D & Pick<Partial<DB>, "cancelledJobs">>(read: T, rows: readonly VisitDueRow[] | null): T {
  const db = withHiddenSums(read, rows ?? []);
  if (!rows?.length) return db;
  const back = new Map<string, number>();
  const pending: NonNullable<DB["pendingPayments"]> = [];
  for (const r of rows) {
    if (r.invoice_id === null) {
      const job = db.jobs.find((j) => j.id === r.job_id);
      if (!job || job.amountHidden) continue;
      // not by `toInvoice`: it stops at 0, and after a credit note the job may be below what is billed
      const more = r.amount_cents - (job.amountCents - contractStatement(job.amountCents, contractInvoices(db, job.id)).invoiced);
      if (more > 0) back.set(job.id, more);
    } else {
      const inv = db.invoices.find((i) => i.id === r.invoice_id && !i.amountHidden);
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

/**
 * #5146: the jobs and invoices a technician was given without sums (`amountHidden`) take only what is still to take: an invoice — its due
 * (and his own money on its way, which the rule above takes off again), a job — the dues of its contract's invoices and the rest. The one
 * rule above then counts from them as from the real sums: the visit's «К оплате», a payment, an extra signed before the next read.
 */
export function withHiddenSums<T extends D & Pick<Partial<DB>, "cancelledJobs">>(db: T, rows: readonly VisitDueRow[]): T {
  const hidden = (j: Job) => !!j.amountHidden;
  if (!db.jobs.some(hidden) && !(db.cancelledJobs ?? []).some(hidden) && !db.invoices.some((i) => i.amountHidden)) return db;
  const dueOf = new Map(rows.filter((r) => r.invoice_id !== null).map((r) => [r.invoice_id!, r.amount_cents]));
  const restOf = new Map(rows.filter((r) => r.invoice_id === null).map((r) => [r.job_id, r.amount_cents]));
  const onWay = (id: string) => sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === id).map((p) => p.amountCents));
  const invoices = db.invoices.map((i): Invoice => (i.amountHidden ? { ...i, totalCents: sumCents([Math.max(0, dueOf.get(i.id) ?? 0), onWay(i.id)]), paidCents: 0 } : i));
  const sum = (j: Job): Job => {
    if (!j.amountHidden) return j;
    const rest = restOf.get(j.id) ?? 0;
    const { overbilledCents: _o, ...job } = j;
    return { ...job, amountCents: sumCents([Math.max(0, rest), ...contractInvoices({ invoices }, j.id).map((i) => i.totalCents)]), ...(rest < 0 ? { overbilledCents: -rest } : {}) };
  };
  return { ...db, invoices, jobs: db.jobs.map(sum), ...(db.cancelledJobs ? { cancelledJobs: db.cancelledJobs.map(sum) } : {}) };
}

/** what is still not billed of such a job (below 0 — billed above its sum): its sum here without its contract's invoices */
const hiddenRest = (d: Pick<DB, "invoices">, j: Job): number =>
  sumCents([j.amountCents, -(j.overbilledCents ?? 0), ...contractInvoices(d, j.id).map((i) => -i.totalCents)]);

/**
 * #5146: such a job's sum is right only together with the invoices it was read with (rest + their dues). A read laid under the changes that
 * wait here (recordOverlay.ts) may take the job from the phone and its invoices from the read, or the other way round — the sum is put
 * together again from the job's own rest and the invoices as they stand now; else a deposit paid meanwhile would be taken a second time.
 */
export function relinkHiddenSums<T extends D>(merged: T, read: D, phone: D): T {
  if (!merged.jobs.some((j) => j.amountHidden)) return merged;
  const mine = new Map(phone.jobs.map((j) => [j.id, j]));
  const theirs = new Map(read.jobs.map((j) => [j.id, j]));
  return {
    ...merged,
    jobs: merged.jobs.map((j): Job => {
      const fromPhone = mine.get(j.id) === j;
      if (!j.amountHidden || (!fromPhone && theirs.get(j.id) !== j)) return j;
      const rest = hiddenRest(fromPhone ? phone : read, j);
      const { overbilledCents: _o, ...job } = j;
      return { ...job, amountCents: sumCents([Math.max(0, rest), ...contractInvoices(merged, j.id).map((i) => i.totalCents)]), ...(rest < 0 ? { overbilledCents: -rest } : {}) };
    }),
  };
}
