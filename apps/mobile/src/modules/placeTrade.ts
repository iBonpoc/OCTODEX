/**
 * #3405: the direction of the business of a place's object (docs/specs/11-trade.md) — a module serves only its own directions on a
 * lead and a visit. Pure (no react-native): the registry and its tests share it.
 *
 * The direction is its preset key («roofing», «fencing» — `ServiceCategory.seedKey`); unknown (`undefined`) when the object has none, or
 * the company named the direction itself (by a name nobody can tell what the work is) — then every module's place shows, as before.
 */
import type { DB, ID } from "@/data/types";

type Db = Pick<DB, "leads" | "visits" | "jobs" | "serviceCategories">;

/** the preset key of a direction; its own name or none — unknown */
export function tradeKeyOf(db: Pick<DB, "serviceCategories">, categoryId: ID | undefined): string | undefined {
  if (!categoryId) return undefined;
  return db.serviceCategories.find((c) => c.id === categoryId)?.seedKey || undefined;
}

/** a lead's direction, else (a visit of a job) the job's */
export function placeTrade(db: Db, ctx: { leadId?: string; visitId?: string }): string | undefined {
  const lead = ctx.leadId ? db.leads.find((l) => l.id === ctx.leadId) : undefined;
  if (lead) return tradeKeyOf(db, lead.serviceCategoryId);
  const visit = ctx.visitId ? db.visits.find((v) => v.id === ctx.visitId) : undefined;
  const job = visit?.jobId ? db.jobs.find((j) => j.id === visit.jobId) : undefined;
  return job ? tradeKeyOf(db, job.serviceCategoryId) : undefined;
}

/** the places where the object's direction decides (a lead's and a visit's screen) */
export const TRADE_PLACES = ["lead", "visit"] as const;

/** a module with its own directions shows at a lead or a visit only for one of them, or when the direction is unknown */
export const servesTrade = (moduleTrades: readonly string[] | undefined, trade: string | undefined): boolean =>
  !moduleTrades || trade === undefined || moduleTrades.includes(trade);
