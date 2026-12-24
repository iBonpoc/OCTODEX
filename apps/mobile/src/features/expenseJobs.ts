/**
 * «К какой работе» on a new expense (#1427 053): the choices are the jobs of today's visits, named as a job — its number and
 * title («JOB-0001 · Bathroom remodel») — not by the client, and each job once (two visits of one job are one choice).
 * Pure; tested in test/texts1427.test.ts.
 */
import { realJob } from "@/cloud/inspectionBridge";
import type { DB, ID, Visit } from "@/data/types";
import { isToday } from "@/data/selectors";
import { isAssigned } from "@/features/schedule";

export function expenseJobChoices(db: Pick<DB, "jobs" | "properties" | "customers">, visits: { jobId?: ID | null }[]): { key: ID; label: string }[] {
  const seen = new Set<ID>();
  const out: { key: ID; label: string }[] = [];
  for (const v of visits) {
    if (!v.jobId || seen.has(v.jobId)) continue;
    seen.add(v.jobId);
    const job = db.jobs.find((j) => j.id === v.jobId);
    // a job not on this phone yet: the client's name is still better than nothing
    const client = db.customers.find((c) => c.id === db.properties.find((p) => p.id === job?.propertyId)?.customerId);
    out.push({ key: v.jobId, label: job ? [job.number, job.title].filter(Boolean).join(" · ") : (client?.name ?? v.jobId) });
  }
  return out;
}

/**
 * What a new expense may be tied to (Р-8a, 20261117567000): the office, sales and a tech — today's jobs or none («Общий
 * расход»); a subcontractor — only a job of a visit of his today, never none and never an inspection's in-memory job
 * (`insp-…`, it never reaches the server): the server refuses a subcontractor's expense without a job. Another person's deal of a
 * salesman (`moneyHidden`) is not offered — the store takes no expense on it (data/salesForeign.ts, #5079); `foreignHidden` — one was
 * left out, the form says why. Pure; test/expenseJobs.test.ts.
 */
export function expenseJobOptions(
  db: Pick<DB, "jobs" | "properties" | "customers">,
  todays: { jobId?: ID | null }[],
  sub: boolean,
): { jobs: { key: ID; label: string }[]; allowNone: boolean; foreignHidden: boolean } {
  const foreign = (v: { jobId?: ID | null }) => db.jobs.some((j) => j.id === v.jobId && j.moneyHidden);
  const open = todays.filter((v) => !foreign(v));
  const jobs = expenseJobChoices(db, sub ? open.filter((v) => !!v.jobId && !v.jobId.startsWith("insp-")) : open);
  return { jobs, allowNone: !sub, foreignHidden: open.length < todays.length };
}

/**
 * What stands there at first: the job of the first visit today, when it may be chosen; else «Общий расход» — never the next job by
 * itself (#5079). A subcontractor has no «Общий расход»: the first job of his list. An inspection's in-memory job is never the default.
 */
export function expenseJobDefault(o: ReturnType<typeof expenseJobOptions>, todays: { jobId?: ID | null }[]): ID | "none" {
  if (!o.allowNone) return o.jobs[0]?.key ?? "none";
  const first = realJob(todays[0]?.jobId ?? null);
  return first && o.jobs.some((j) => j.key === first) ? first : "none";
}

/**
 * `?jobId=` — «＋ Расход» of a job's card (#5105): that job stands chosen, in the list though it has no visit today (without it the
 * cost went to another job). Another person's deal and a job not on this phone — as with no `?jobId=`. A subcontractor asking for a
 * job he has no visit on today (or one not on this phone: `refused` is "") is `refused` (#5208): the form says so and no other job
 * stands chosen by itself. So is another salesman's deal (`foreign`) by a direct link.
 */
export function expenseJobAsked(db: Pick<DB, "jobs" | "properties" | "customers">, options: ReturnType<typeof expenseJobOptions>, asked: string | undefined, sub: boolean): { options: ReturnType<typeof expenseJobOptions>; jobId?: ID; refused?: string; foreign?: boolean } {
  const job = db.jobs.find((j) => j.id === asked);
  if (sub && asked && !options.jobs.some((j) => j.key === asked)) return { options, refused: job?.number || job?.title || "" };
  if (job?.moneyHidden) return { options, refused: job.number || job.title, foreign: true };
  if (!job) return { options };
  if (options.jobs.some((j) => j.key === job.id)) return { options, jobId: job.id };
  return { jobId: job.id, options: { ...options, jobs: [...expenseJobChoices(db, [{ jobId: job.id }]), ...options.jobs] } };
}

/** may this person start a new expense at all (a subcontractor: only with a job of his today) */
export const canStartExpense = (o: { jobs: unknown[]; allowNone: boolean }) => o.allowNone || o.jobs.length > 0;

/** the visits of this person today — what a new expense is offered for (the form and the «＋» read the same list) */
export const myVisitsToday = (db: Pick<DB, "visits" | "me">): Visit[] => db.visits.filter((v) => isToday(v.start) && isAssigned(v, db.me));
