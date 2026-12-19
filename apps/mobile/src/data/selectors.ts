import type { CompanyPlan, DB, Lead, Visit } from "./types";
import { dayKeyIn, daysBetween, dueDayKey, getZone } from "@/features/zone";
import { invoicesOwe } from "@octo/estimating-engine";

/* ---------- selectors ---------- */
/** the same calendar day as now, of the company (or of the zone given) — QuickActions, a new expense (П4b) */
export function isToday(iso: string, now: number = Date.now(), tz: string = getZone()): boolean {
  return dayKeyIn(iso, tz) === dayKeyIn(now, tz);
}

/** The property of a visit: its own (an inspection has no job, docs/specs/03 §3.1), else its job's. */
export function visitPropertyId(db: Pick<DB, "jobs">, v: Pick<Visit, "propertyId" | "jobId">): string | undefined {
  return v.propertyId ?? (v.jobId ? db.jobs.find((j) => j.id === v.jobId)?.propertyId : undefined);
}

export function visitContext(db: DB, v: Visit) {
  const job = v.jobId ? db.jobs.find((j) => j.id === v.jobId) : undefined;
  const pid = visitPropertyId(db, v);
  const property = db.properties.find((p) => p.id === pid);
  const customer = db.customers.find((c) => c.id === property?.customerId);
  const tech = db.members.find((m) => m.id === v.techId) ?? null;
  return { job, property, customer, tech };
}

export function minutesSince(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
}
export function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

/** What the customer owes now = unpaid part of their invoices (balance is derived, never stored). */
export function customerBalance(db: DB, customerId: string): number {
  return invoicesOwe(db.invoices.filter((i) => i.customerId === customerId));
}

/** Job profit = revenue (job amount) − expenses linked to the job. Labor cost arrives with time tracking. */
export function jobProfit(db: DB, jobId: string) {
  const job = db.jobs.find((j) => j.id === jobId);
  const expenses = (db.expenses ?? []).filter((e) => e.jobId === jobId).reduce((s, e) => s + e.amountCents, 0);
  const revenue = job?.amountCents ?? 0;
  return { revenue, expenses, profit: revenue - expenses, marginPct: revenue ? Math.round(((revenue - expenses) / revenue) * 1000) / 10 : null };
}

/** An invoice is overdue only after its due day has ended (due "today" is not overdue yet). The due day is a calendar
 *  day of the company, as on the server (companies.timezone): «YYYY-MM-DD» from the cloud is not read as UTC midnight. */
export function isOverdue(dueDate: string, now = Date.now(), tz: string = getZone()): boolean {
  return dueDayKey(dueDate, tz) < dayKeyIn(now, tz);
}
/** whole calendar days of the company past the due day (0 on the due day and before) */
export function daysOverdue(dueDate: string, now = Date.now(), tz: string = getZone()): number {
  return Math.max(0, daysBetween(dueDayKey(dueDate, tz), dayKeyIn(now, tz)));
}

/**
 * #3371 PR-D1 (spec 44 §7.1; the founder 18.12, #4644): the site's leads that came while the company plan is not paid —
 * the owner's banner «N leads wait — pay». A lead from the form (no author) received since the company stopped writing and
 * still new. A plan that writes (or none read) — 0.
 */
export function leadsWaitingPlan(leads: readonly Pick<Lead, "receivedAt" | "status" | "createdBy">[], plan: CompanyPlan | undefined): number {
  if (!plan || plan.status !== "read_only" || !plan.readOnlySince) return 0;
  const since = Date.parse(plan.readOnlySince);
  if (Number.isNaN(since)) return 0;
  return leads.filter((l) => !l.createdBy && l.status === "new" && Date.parse(l.receivedAt) >= since).length;
}
