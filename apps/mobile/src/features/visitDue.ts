/**
 * What a visit takes now (#757, director's review of #857 №1): one answer for the visit screen, its toast, the visit cards
 * and the store's payVisit — the engine's visitParts over the job's contract and its invoices, the same rule as the server's
 * record_visit_payment. The visit's stored amountDueCents is not read: it was set when the visit was planned and does not see
 * an invoice issued or paid since.
 */
import { contractStatement, invoiceOwes, sumCents, visitParts } from "@octo/estimating-engine";
import { findJob } from "@/data/jobs";
import type { DB, Invoice, Job, Visit } from "@/data/types";
import { contractInvoices, jobCreditCents, type CreditsDb } from "@/features/contractKind";
import { nextInvoiceCredit } from "@/features/payments/creditNote";
import { isAssigned } from "@/features/schedule";

type D = Pick<DB, "jobs" | "invoices"> & Pick<Partial<DB>, "pendingPayments" | "properties"> & CreditsDb;

/** a part of «К оплате»: an invoice issued, or (none) the rest of the job that a new final bills */
export interface VisitDuePart {
  /** the rest of the contract: the final's balance or what is not billed yet */
  rest: boolean;
  invoice?: Invoice;
  amountCents: number;
  /** #5161 part 4: the refund the new final takes off itself — its total is `amountCents` + this */
  creditCents?: number;
}

export function visitDueParts(db: D, v: Pick<Visit, "jobId">): VisitDuePart[] {
  if (!v.jobId) return []; // an inspection takes no payment
  const job = db.jobs.find((j) => j.id === v.jobId);
  if (!job) return [];
  const invoices = db.invoices.filter((i) => i.jobId === job.id);
  const pendingOf = (id: string) => sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === id).map((p) => p.amountCents));
  const parts = visitParts(sumCents([job.amountCents, -(job.overbilledCents ?? 0)]), invoices.map((i) => ({ ...i, void: i.status === "void", pendingCents: pendingOf(i.id) })), (job.billedBackCents ?? 0) + jobCreditCents(db, job.id));
  // #5161 part 4: the final this payment makes takes the refund not given back yet (a tech has no notes here: his sum comes ready, visit_dues)
  const customerId = job.customerId ?? db.properties?.find((p) => p.id === job.propertyId)?.customerId;
  const part = (p: (typeof parts)[number]): VisitDuePart => {
    const credit = p.into === "new" && customerId ? nextInvoiceCredit(db, { customerId, jobId: job.id }, p.amountCents).cents : 0;
    return { rest: p.into !== "invoice", ...(p.index === undefined ? {} : { invoice: invoices[p.index]! }), amountCents: sumCents([p.amountCents, -credit]), ...(credit > 0 ? { creditCents: credit } : {}) };
  };
  // the deposit is read first, whatever order the invoices came in
  return parts
    .map(part)
    .filter((p) => p.amountCents > 0)
    .sort((a, b) => Number(b.invoice?.kind === "deposit") - Number(a.invoice?.kind === "deposit"));
}

export const visitDueCents = (db: D, v: Pick<Visit, "jobId">): number => sumCents(visitDueParts(db, v).map((p) => p.amountCents));

/**
 * #5303: the visit a technician's payment into an invoice goes with — his own, on site or done, on the invoice's job, the newest one (the
 * server's app.tech_can_record_payment: a payment with no visit, before he is on site, or into a recurring invoice is refused). None — no
 * payment from the invoice's card; an invoice of another client than the job's — neither. A cancelled or no-show visit is not in `visits`.
 */
export function techPayVisit(db: Pick<DB, "visits" | "me" | "jobs"> & Pick<Partial<DB>, "cancelledJobs">, inv: Pick<Invoice, "jobId" | "kind" | "customerId">): Visit | undefined {
  if (inv.kind === "recurring" || findJob(db, inv.jobId)?.customerId !== inv.customerId) return undefined;
  return db.visits
    .filter((v) => v.jobId === inv.jobId && isAssigned(v, db.me) && v.step !== "scheduled" && v.step !== "en_route")
    .sort((a, b) => b.start.localeCompare(a.start))[0];
}
/** #5303: no such visit yet — his nearest one of the job still ahead: the way to take the payment */
export function techNextVisit(db: Pick<DB, "visits" | "me">, inv: Pick<Invoice, "jobId">): Visit | undefined {
  return db.visits.filter((v) => v.jobId === inv.jobId && isAssigned(v, db.me) && (v.step === "scheduled" || v.step === "en_route")).sort((a, b) => a.start.localeCompare(b.start))[0];
}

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
  const over = new Map<string, number>();
  const pending: NonNullable<DB["pendingPayments"]> = [];
  for (const r of rows) {
    if (r.invoice_id === null) {
      const job = db.jobs.find((j) => j.id === r.job_id);
      if (!job || job.amountHidden) continue;
      // not by `toInvoice`: it stops at 0, and after a credit note the job may be below what is billed
      const more = r.amount_cents - (job.amountCents - contractStatement(job.amountCents, contractInvoices(db, job.id)).invoiced);
      if (more > 0) back.set(job.id, more);
      // #5161 part 4: less than is not billed — a refund (of another job too) comes off the final he makes
      else if (more < 0) over.set(job.id, -more);
    } else {
      const inv = db.invoices.find((i) => i.id === r.invoice_id && !i.amountHidden);
      const onWay = inv ? invoiceOwes(inv) - r.amount_cents : 0;
      if (inv && onWay > 0) pending.push({ id: `visit-due-${inv.id}`, invoiceId: inv.id, amountCents: onWay, method: "ach", at: "" });
    }
  }
  if (!back.size && !over.size && !pending.length) return db;
  const jobs = back.size || over.size
    ? db.jobs.map((j): Job => (back.has(j.id) ? { ...j, billedBackCents: back.get(j.id)! } : over.has(j.id) ? { ...j, overbilledCents: over.get(j.id)! } : j))
    : db.jobs;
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

/**
 * #5146: such a job's sum is right only together with the invoices it was read with (rest + their dues). A read laid under the changes that
 * wait here (recordOverlay.ts) may leave the job of the phone beside the invoices of the read, or the other way round — the sum is put
 * together again; else a deposit paid meanwhile would be taken a second time, or a stage billed meanwhile twice. What is not billed yet is
 * the server's (the read), changed only by what waits here: an extra approved here and not there yet; less an invoice made here.
 */
export function relinkHiddenSums<T extends D & Pick<Partial<DB>, "changeOrders">>(merged: T, read: D & Pick<Partial<DB>, "changeOrders">): T {
  if (!merged.jobs.some((j) => j.amountHidden)) return merged;
  const theirs = new Map(read.jobs.filter((j) => j.amountHidden).map((j) => [j.id, j]));
  const billedThere = new Set(read.invoices.map((i) => i.id));
  const approvedThere = new Set((read.changeOrders ?? []).filter((c) => c.status === "approved").map((c) => c.id));
  return {
    ...merged,
    jobs: merged.jobs.map((j): Job => {
      const there = theirs.get(j.id);
      if (!j.amountHidden || !there) return j; // made here: nothing of it there yet
      const now = contractInvoices(merged, j.id);
      const rest = sumCents([
        there.amountCents, -(there.overbilledCents ?? 0), ...contractInvoices(read, j.id).map((i) => -i.totalCents),
        ...(merged.changeOrders ?? []).filter((c) => c.jobId === j.id && c.status === "approved" && !c.amountHidden && !approvedThere.has(c.id)).map((c) => c.amountCents),
        ...now.filter((i) => !billedThere.has(i.id)).map((i) => -i.totalCents),
      ]);
      const { overbilledCents: _o, ...job } = j;
      return { ...job, amountCents: sumCents([Math.max(0, rest), ...now.map((i) => i.totalCents)]), ...(rest < 0 ? { overbilledCents: -rest } : {}) };
    }),
  };
}
