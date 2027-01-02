/**
 * «Только для вас» under the estimate's totals (#5146 А1): what the office earns — by the engine (`optionProfit`, #5156): after the
 * discount, without tax: revenue − cost = profit (#5516, founder 30.12), the cost by the person's own sections (#5571). Pure: test/ownProfit5146.test.ts. Never in the document: the
 * screen counts it only for who sees costs and not on «Как увидит клиент» (`show`).
 */
import { countedSections, isSubsection, type CustomOption, type CustomSettings, type EstimateSection, type WholeProfit } from "@octo/estimating-engine";
import { optionResult, type ProfitResult } from "../estimateDoc";

export interface OwnProfit {
  whole: WholeProfit;
  /** what stands on the last line (`optionResult`, the estimate's card the same) */
  result: ProfitResult;
  /** what goes on each of the person's sections, by the section's own name and in the estimate's order, $0 too (#5571, the founder 01.01: «по группам потом расписываются…
   *  сколько в услуге себестоимость. Или 0»); a subsection is in its section. Lines of no section — one more row (`id` ""), `title` null when the estimate has no
   *  sections at all. Together they are the cost */
  sections: { id: string; title: string | null; costCents: number }[];
  /** an add-on not taken is out of the figures (`addOnsOut`) — said under them */
  addOns: boolean;
}

export function ownProfit(x: { option: CustomOption; settings: CustomSettings; show: boolean; title: (s: EstimateSection) => string; loose: string }): OwnProfit | null {
  if (!x.show) return null;
  const r = optionResult(x.option, x.settings);
  if (!r) return null;
  const { profit: p, result } = r;
  const all = countedSections(x.option), tops = all.filter((s) => !isSubsection(s));
  const topOf = new Map(all.map((s) => [s.id, isSubsection(s) ? s.parentId! : s.id]));
  const at = new Map(x.option.lines.map((l) => [l.id, topOf.get(l.sectionId ?? "") ?? ""]));
  const sums = new Map<string, number>();
  for (const c of p.whole.costs) sums.set(at.get(c.id) ?? "", (sums.get(at.get(c.id) ?? "") ?? 0) + c.costCents);
  return {
    whole: p.whole,
    result,
    sections: [
      ...tops.map((s) => ({ id: s.id, title: x.title(s), costCents: sums.get(s.id) ?? 0 })),
      ...(p.unsectioned.counted > 0 || !tops.length ? [{ id: "", title: tops.length ? x.loose : null, costCents: sums.get("") ?? 0 }] : []),
    ],
    addOns: addOnsOut(x.option),
  };
}

/** what the figures leave out besides the lines with no cost: an add-on the client has not taken */
export const addOnsOut = (o: Pick<CustomOption, "lines">): boolean => o.lines.some((l) => !!l.optional && !l.selected);
