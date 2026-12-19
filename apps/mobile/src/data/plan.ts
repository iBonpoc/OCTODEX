/**
 * #4722 (#3371 PR-D2): the company's plan as the phone keeps it (Company.plan) — from a row of public.company_plans
 * (migration 20261118170000, #4675) and from the phone's own saved copy (normalize). Pure; test/plan.test.ts.
 * Anything not understood is «no plan read»: the company writes as before (the server's own rule: no row = ok) — a broken
 * copy must never make the phone park every change.
 */
import type { Company, CompanyPlan, DB } from "./types";

const STATUSES: ReadonlySet<string> = new Set(["trialing", "active", "past_due", "read_only"]);
const SOURCES: ReadonlySet<string> = new Set(["web", "apple", "manual"]);

const time = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

/** a row of public.company_plans (snake_case) → CompanyPlan; undefined when there is none or its status is unknown */
export function planFromRow(row: Record<string, unknown> | undefined | null): CompanyPlan | undefined {
  if (!row || typeof row.status !== "string" || !STATUSES.has(row.status)) return undefined;
  return {
    status: row.status as CompanyPlan["status"],
    readOnlySince: time(row.read_only_since),
    trialEndsAt: time(row.trial_ends_at),
    paidUntil: time(row.paid_until),
    graceUntil: time(row.grace_until),
    source: typeof row.source === "string" && SOURCES.has(row.source) ? (row.source as CompanyPlan["source"]) : null,
    ...(typeof row.row_version === "number" ? { rowVersion: row.row_version } : {}),
  };
}

/** the phone's saved copy (an older or broken record) → a CompanyPlan, or undefined when it is not one */
export function planOf(v: unknown): CompanyPlan | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  if (typeof p.status !== "string" || !STATUSES.has(p.status)) return undefined;
  return {
    status: p.status as CompanyPlan["status"],
    readOnlySince: time(p.readOnlySince),
    trialEndsAt: time(p.trialEndsAt),
    paidUntil: time(p.paidUntil),
    graceUntil: time(p.graceUntil),
    source: typeof p.source === "string" && SOURCES.has(p.source) ? (p.source as CompanyPlan["source"]) : null,
    ...(typeof p.rowVersion === "number" ? { rowVersion: p.rowVersion } : {}),
  };
}

/**
 * A read while the person's changes wait for the plan (#4722): the phone keeps its own copy — the waiting changes are on it
 * and nobody else could write the company on the server meanwhile (the same rule as a module's, #808 keepModuleData) — and
 * takes from the read what the server does take in an unpaid company and the owner needs to see: the plan itself and the
 * site's new leads (spec 44 §7.1, #4644: «N заявок ждут — оплатите»).
 */
export function keepWhilePlanParked(next: DB, cur: DB): DB {
  const known = new Set(cur.leads.map((l) => l.id));
  const fresh = next.leads.filter((l) => !known.has(l.id));
  const company = cur.company && next.company && cur.company.id === next.company.id
    ? withPlan(cur.company, next.company.plan)
    : next.company;
  return { ...cur, company, ...(fresh.length ? { leads: [...cur.leads, ...fresh] } : {}) };
}

const withPlan = (c: Company, plan: CompanyPlan | undefined): Company => {
  if (plan) return { ...c, plan };
  const { plan: _p, ...rest } = c;
  return rest;
};
