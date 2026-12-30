/**
 * «Только для вас» under the estimate's totals (#5146 А1): what the office earns — by the engine (`optionProfit`, #5156): after the
 * discount, without tax: revenue − cost = profit (#5516, founder 30.12); a section — only the lines whose cost is known. Pure: test/ownProfit5146.test.ts. Never in the document: the
 * screen counts it only for who sees costs and not on «Как увидит клиент» (`show`).
 */
import { countedSections, isSubsection, optionProfit, wholePct, type CustomOption, type CustomSettings, type EstimateSection, type ProfitPart, type WholeProfit } from "@octo/estimating-engine";
import { lineOpen } from "../estimateDoc";
import { profitFacts } from "./lineProfitWords";

/**
 * The lines as the profit reads them: one that waits for the client's choice (#5314) has no price and no cost yet — whatever stands in
 * it is no expense; a cost typed before the name counts at once (a line with no name and no price is blank to the engine).
 */
const forProfit = (o: CustomOption): CustomOption => ({
  ...o,
  lines: o.lines.map((l) => (l.unitPriceCents !== 0 ? l : lineOpen(l) ? { ...l, unitCostCents: undefined } : l.unitCostCents && !l.name.trim() ? { ...l, name: "—" } : l)),
});

export interface OwnProfit {
  whole: WholeProfit;
  /** what stands on the last line: the profit or the loss; «none» — no cost is written yet; «spend» — nothing is sold here, only spent */
  result: "profit" | "loss" | "none" | "spend";
  /** what the cost is made of: the materials in one sum, every other line by its name (a $0 one is left out) */
  materialCents: number;
  costs: { id: string; name: string; costCents: number }[];
  /** the top sections with lines, then «Без раздела»; empty when one part holds everything */
  sections: { id: string; title: string; part: ProfitPart }[];
  /** an add-on not taken is out of the figures (`addOnsOut`) — said under them */
  addOns: boolean;
}

export function ownProfit(x: { option: CustomOption; settings: CustomSettings; show: boolean; title: (s: EstimateSection) => string; loose: string }): OwnProfit | null {
  if (!x.show) return null;
  // nothing in the estimate yet: no «$0 cost, $0 profit»
  if (!x.option.lines.some((l) => l.unitPriceCents !== 0 || !!l.unitCostCents)) return null;
  const p = optionProfit(forProfit(x.option), x.settings);
  if (!p.total.counted) return null;
  const parts = [
    ...countedSections(x.option).filter((s) => !isSubsection(s)).map((s) => ({ id: s.id, title: x.title(s), part: p.bySection[s.id]! })),
    { id: "", title: x.loose, part: p.unsectioned },
  ].filter((r) => r.part.counted > 0);
  const w = p.whole;
  const name = new Map(x.option.lines.map((l) => [l.id, l.name.trim()]));
  return {
    whole: w,
    result: !p.total.known ? "none" : p.total.expenseOnly && w.revenueCents <= 0 ? "spend" : w.profitCents < 0 ? "loss" : "profit",
    materialCents: w.costs.reduce((n, c) => n + (c.group === "material" ? c.costCents : 0), 0),
    costs: w.costs.filter((c) => c.group !== "material" && c.costCents !== 0).map((c) => ({ id: c.id, name: name.get(c.id) ?? "", costCents: c.costCents })),
    sections: parts.length > 1 ? parts : [], addOns: addOnsOut(x.option),
  };
}

type Words = "est5146.pf.profit" | "est5146.pf.loss" | "est5146.own.of" | "est5146.own.cost" | "est5146.own.missing" | "est5146.own.off" | "est5146.own.spend";
type Tr = (k: Words, p?: Record<string, string | number>) => string;
type Money = (cents: number) => string;

const full = (p: ProfitPart) => p.known === p.counted;
export const ofN = (p: ProfitPart, t: Tr) => t("est5146.own.of", { k: p.known, n: p.counted });

/** what the figures leave out besides the lines with no cost: an add-on the client has not taken */
export const addOnsOut = (o: Pick<CustomOption, "lines">): boolean => o.lines.some((l) => !!l.optional && !l.selected);

/** the facts of a section: «Прибыль $70.00 (50%)», «себестоимость $70.00»; partly known — no percent, «по N из M» */
export function ownPartFacts(p: ProfitPart, t: Tr, money: Money): { facts: string[]; loss: boolean } {
  if (!p.known) return { facts: [t("est5146.own.missing")], loss: false };
  // a section of a discount and lines with no cost yet: the discount is no loss of it
  if (p.discountOnly) return { facts: [t("est5146.own.off", { v: money(-p.netCents) }), ...(full(p) ? [] : [ofN(p, t)])], loss: false };
  // expenses with no price (salaries, ads): what is spent, not a loss
  if (p.expenseOnly) return { facts: [t("est5146.own.spend", { v: money(p.costCents) }), ...(p.netCents < 0 ? [t("est5146.own.off", { v: money(-p.netCents) })] : []), ...(full(p) ? [] : [ofN(p, t)])], loss: false };
  const { facts, loss } = profitFacts({ profit: p.profitCents, pct: full(p) ? wholePct(p.profitCents, p.netCents) : null }, t, money)!;
  return { facts: [...facts, t("est5146.own.cost", { v: money(p.costCents) }), ...(full(p) ? [] : [ofN(p, t)])], loss };
}
