/**
 * #4986 PR-3 (founder 20.12, #2116/#2121): a salesman sees another person's estimate and job without money — the server gives them
 * through public.sales_foreign_* and the data marks them `moneyHidden` (repo.ts, #5004). Their sums in the data are not real (0):
 * a screen shows «—», never $0, adds them to no total, builds no PDF of them and offers no change, send or sign
 * (the store refuses those anyway — data/salesForeign.ts). Pure.
 */
import type { DB, Estimate, ID, Job, Lead, Notice, Role } from "@/data/types";

/** what stands for a sum this person does not see */
export const NO_MONEY = "—";

type D = Pick<DB, "estimates" | "jobs"> & Partial<Pick<DB, "cancelledJobs" | "invoices">>;

/** the estimate came without money (another person's deal of this salesman) */
export function foreignEstimate(db: D, id: string | undefined | null): boolean {
  return !!id && db.estimates.some((e) => e.id === id && e.moneyHidden);
}

/** the job came without money — itself, or the estimate it was made from */
export function foreignJob(db: D, id: string | undefined | null): boolean {
  if (!id) return false;
  const j = db.jobs.find((x) => x.id === id) ?? db.cancelledJobs?.find((x) => x.id === id);
  return !!j && (!!j.moneyHidden || foreignEstimate(db, j.estimateId));
}

/** a record of either kind */
export function isForeign(x: Pick<Estimate, "moneyHidden"> | Pick<Job, "moneyHidden"> | undefined | null): boolean {
  return !!x?.moneyHidden;
}

/** the sum as text, or «—» on another person's deal */
export function cashOr(hidden: boolean, cents: number | undefined | null, money: (c: number) => string): string {
  return hidden ? NO_MONEY : money(cents ?? 0);
}

/** a notice about such a deal (its estimate, its job, or its job's invoice) */
export function noticeForeign(db: D, n: Pick<Notice, "estimateId" | "jobId" | "invoiceId">): boolean {
  const invoiceJob = n.invoiceId ? db.invoices?.find((i) => i.id === n.invoiceId)?.jobId : undefined;
  return foreignEstimate(db, n.estimateId) || foreignJob(db, n.jobId) || foreignJob(db, invoiceJob);
}

/**
 * #4994 (the server — «База №3»): a lead of another salesman — its budget is not given to this salesman and his edit of it is dropped.
 * His own lead: assigned to him, or assigned to no one and made by him (as his deal). Only the sales role; the office sees every lead.
 */
export function foreignLead(l: Pick<Lead, "assigneeId" | "createdBy">, me: ID, role: Role): boolean {
  if (role !== "sales") return false;
  return !(l.assigneeId === me || (!l.assigneeId && l.createdBy === me));
}

/** the sum on a notice's card: none on such a deal (its 0 is not real), else the notice's own (review of #5019) */
export function noticeCents(db: D, n: Pick<Notice, "estimateId" | "jobId" | "invoiceId">, cents: number | undefined): number | undefined {
  return cents && !noticeForeign(db, n) ? cents : undefined;
}

/** a job's sum as text, «—» on such a deal (job/schedule — «Назначить» from a notice leads there; review of #5019) */
export function jobSumText(db: D, job: Pick<Job, "id" | "amountCents">, money: (c: number) => string): string {
  return cashOr(foreignJob(db, job.id), job.amountCents, money);
}
