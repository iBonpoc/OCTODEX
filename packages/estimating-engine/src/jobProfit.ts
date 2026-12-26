/**
 * What a job costs and earns (#5475, founder 26.12: «Пусть считаются автоматически хотя бы все, что есть в estimate»): the costs of the
 * signed estimate and of the approved change orders stand in the job at once; the expenses written down never count the same money twice.
 * Integer cents (rule 8); the same rules as an estimate's own profit (profit.ts). Never for who does not see costs.
 */
import { lineCost } from "./estimate.js";
import { jobLineQty } from "./jobLines.js";
import { marginPctOf, type LineGroup } from "./custom.js";
import { costUnknown } from "./profit.js";
import type { DecLike } from "./decimal.js";

/** a line the client agreed to: of the signed option, or of an approved change order */
export interface PlanLine {
  id: string;
  name: string;
  group: LineGroup;
  quantity: DecLike;
  unitPriceCents: number;
  unitCostCents?: number;
  /** an add-on counts only when taken */
  optional?: boolean;
  selected?: boolean;
  /** work taken off the job that can not be told by the lines: how much of the costs goes with it is not known */
  removed?: boolean;
  /** its cost is a sample, not a real one: it counts as not known */
  sample?: boolean;
}

export interface CostPlan {
  /** the known costs, cents */
  material: number;
  labor: number;
  service: number;
  /** the lines that count, and those of them whose cost is not known (they are in no sum: never a silent $0) */
  counted: number;
  missing: CostGap[];
  /** the job has no estimate, only change orders: what the job itself costs is not known, whatever is known of them */
  open?: true;
}
export interface CostGap {
  id: string;
  name: string;
  /** what was taken off, not what was added: the costs are lower than counted, not higher */
  removed?: true;
}

export function costPlan(lines: readonly PlanLine[]): CostPlan {
  const out: CostPlan = { material: 0, labor: 0, service: 0, counted: 0, missing: [] };
  for (const l of lines) {
    if (l.optional && !l.selected) continue;
    // a blank row nobody filled (the estimate skips it too)
    if (l.name.trim() === "" && l.unitPriceCents === 0) continue;
    let qty: string | null = null;
    try {
      qty = jobLineQty(l.quantity);
    } catch {
      // not a number: the line counts, its cost is not known
    }
    if (qty !== null && Number(qty) === 0) continue;
    if (l.removed) {
      out.missing.push({ id: l.id, name: l.name.trim(), removed: true });
      continue;
    }
    out.counted += 1;
    const unknown = costUnknown({ ...l, unit: "" });
    if (qty === null || !Number.isFinite(Number(qty)) || unknown || l.sample) {
      out.missing.push({ id: l.id, name: l.name.trim() });
      continue;
    }
    out[l.group] += lineCost({ name: l.name, quantity: qty, unitPriceCents: 0, unitCostCents: l.unitCostCents ?? 0 });
  }
  return out;
}

/** the expenses written on the job, by what of the estimate they may be the same money as */
export interface JobSpent {
  /** bought materials — the same money as the estimate's materials */
  material: number;
  /** a dump, «other» (a permit, a rented lift, a helper) — the same money as the estimate's services */
  service: number;
  /** fuel, tools: no line of an estimate stands for them — always added */
  extra: number;
}

export type CostFrom = "estimate" | "receipts";
export interface CostPart {
  /** `extra` — fuel and tools beside the estimate's services; by the receipts alone they are in `other` */
  key: "material" | "labor" | "other" | "extra";
  cents: number;
  from: CostFrom;
  /** what the side that was not taken says, when it says another sum («чеков на $320») */
  against?: number;
}

export interface JobProfit {
  /** the client's price without the client's tax */
  revenueCents: number;
  costCents: number;
  profitCents: number;
  /** what `profitCents` is: a cost not known — not more than it; a cost taken off not known — not less; both — about */
  sure: "exact" | "atMost" | "atLeast" | "about";
  /** % of the price, one decimal; null — no price, or a cost is not known */
  marginPct: string | null;
  /** the parts with money in them */
  parts: CostPart[];
  /** false — neither an estimate nor a change order to count by: only what was written down */
  planned: boolean;
  counted: number;
  missing: CostGap[];
  /** what the job itself costs is not known: it has no estimate (`CostPlan.open`, or no plan at all) */
  open: boolean;
  /** nothing at all is known of the costs: no line's cost and no expense — a profit would be the whole price */
  blank: boolean;
}

/**
 * One kind of cost by the estimate and by the receipts: the larger of the two. A receipt under the estimate is a part of what is planned
 * (the rest is still to be bought); over it — it really cost more. What was planned and what was bought is one purchase, never both.
 */
function larger(plan: number, spent: number): Pick<CostPart, "cents" | "from" | "against"> {
  const byPlan = plan >= spent;
  const other = byPlan ? spent : plan;
  return {
    cents: byPlan ? plan : spent,
    from: byPlan ? "estimate" : "receipts",
    ...(other !== 0 && plan !== spent ? { against: other } : {}),
  };
}

/** `plan` null — nothing was agreed line by line: the expenses alone; what the job itself costs is not known, so never exact */
export function jobProfitOf(revenueCents: number, plan: CostPlan | null, spent: JobSpent): JobProfit {
  const parts: CostPart[] = [];
  if (plan) {
    parts.push({ key: "material", ...larger(plan.material, spent.material) });
    parts.push({ key: "labor", cents: plan.labor, from: "estimate" });
    const services = larger(plan.service, spent.service);
    if (services.from === "receipts" || services.cents === 0) parts.push({ key: "other", ...services, from: "receipts", cents: services.cents + spent.extra });
    else parts.push({ key: "other", ...services }, { key: "extra", cents: spent.extra, from: "receipts" });
  } else {
    parts.push({ key: "material", cents: spent.material, from: "receipts" }, { key: "other", cents: spent.service + spent.extra, from: "receipts" });
  }
  const costCents = parts.reduce((s, p) => s + p.cents, 0);
  const missing = plan?.missing ?? [];
  const added = missing.filter((x) => !x.removed).length;
  const known = (plan?.counted ?? 0) - added;
  const open = !plan || !!plan.open;
  return {
    revenueCents,
    costCents,
    profitCents: revenueCents - costCents,
    sure: open ? "atMost" : !missing.length ? "exact" : added === missing.length ? "atMost" : added ? "about" : "atLeast",
    marginPct: missing.length || open ? null : marginPctOf(revenueCents, costCents),
    parts: parts.filter((p) => p.cents !== 0),
    planned: !!plan,
    counted: plan?.counted ?? 0,
    missing,
    open,
    blank: added > 0 && known === 0 && spent.material === 0 && spent.service === 0 && spent.extra === 0,
  };
}
