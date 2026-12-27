/**
 * «Только для вас» under the estimate's totals (#5146 А1): what the office earns — by the engine (`optionProfit`, #5156): after the
 * discount, without tax, only the lines whose cost is known (no price — an expense). Pure: test/ownProfit5146.test.ts. Never in the document: the
 * screen counts it only for who sees costs and not on «Как увидит клиент» (`show`).
 */
import { countedSections, isSubsection, optionProfit, type CustomOption, type CustomSettings, type EstimateSection, type ProfitPart } from "@octo/estimating-engine";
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
  total: ProfitPart;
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
  return { total: p.total, sections: parts.length > 1 ? parts : [], addOns: addOnsOut(x.option) };
}

type Words = "est5146.pf.profit" | "est5146.pf.loss" | "est5146.pf.markup" | "est5146.pf.margin" | "est5146.own.of" | "est5146.own.cost" | "est5146.own.missing" | "est5146.own.off" | "est5146.own.spend";
type Tr = (k: Words, p?: Record<string, string | number>) => string;
type Money = (cents: number) => string;

const full = (p: ProfitPart) => p.known === p.counted;
export const ofN = (p: ProfitPart, t: Tr) => t("est5146.own.of", { k: p.known, n: p.counted });

/** the folded line: «Прибыль $85.86 · маржа 25.8%»; some lines not known — «Прибыль $85.86 · по 3 из 6», no margin; none — «—» */
export function ownHead(p: ProfitPart, t: Tr, money: Money): { words: string; loss: boolean } {
  if (!p.known) return { words: `${t("est5146.pf.profit", { v: "—" })} · ${ofN(p, t)}`, loss: false };
  if (p.expenseOnly) return { words: [t("est5146.own.spend", { v: money(p.costCents) }), ...(full(p) ? [] : [ofN(p, t)])].join(" · "), loss: false };
  const { facts, loss } = profitFacts({ profit: p.profitCents, markupPct: null, marginPct: full(p) ? p.marginPct : null }, t, money)!;
  return { words: [...facts, ...(full(p) ? [] : [ofN(p, t)])].join(" · "), loss };
}

/** what the figures leave out besides the lines with no cost: an add-on the client has not taken */
export const addOnsOut = (o: Pick<CustomOption, "lines">): boolean => o.lines.some((l) => !!l.optional && !l.selected);

/** the facts of a section: «Прибыль $70.00», «себестоимость $70.00», «наценка 100%», «маржа 50%»; partly known — «по N из M» in place of the percents */
export function ownPartFacts(p: ProfitPart, t: Tr, money: Money): { facts: string[]; loss: boolean } {
  if (!p.known) return { facts: [t("est5146.own.missing")], loss: false };
  // a section of a discount and lines with no cost yet: the discount is no loss of it
  if (p.discountOnly) return { facts: [t("est5146.own.off", { v: money(-p.netCents) }), ...(full(p) ? [] : [ofN(p, t)])], loss: false };
  // expenses with no price (salaries, ads): what is spent, not a loss
  if (p.expenseOnly) return { facts: [t("est5146.own.spend", { v: money(p.costCents) }), ...(p.netCents < 0 ? [t("est5146.own.off", { v: money(-p.netCents) })] : []), ...(full(p) ? [] : [ofN(p, t)])], loss: false };
  const pct = full(p);
  const { facts, loss } = profitFacts({ profit: p.profitCents, markupPct: pct ? p.markupPct : null, marginPct: pct ? p.marginPct : null }, t, money)!;
  return { facts: [facts[0]!, t("est5146.own.cost", { v: money(p.costCents) }), ...facts.slice(1), ...(pct ? [] : [ofN(p, t)])], loss };
}
