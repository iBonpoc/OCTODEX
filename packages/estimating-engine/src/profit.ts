/**
 * Profit, margin and markup of an estimate option and of its sections (#5147, the editor's «Только для вас» of #5146).
 * Counted only from the lines whose cost is known — «посчитано known из counted» — after the discount, without tax.
 * Only for who sees costs: never on /p/ or the PDF.
 */
import { D, dec } from "./decimal.js";
import { DEFAULT_TAX, activeLines, computeCustomOption, countedSections, isSubsection, sectionIdOk, type CustomLine, type CustomOption, type CustomSettings } from "./custom.js";
import { jobLineQty } from "./jobLines.js";

export interface ProfitPart {
  /** the known lines only: their price after the discount, their cost, the difference */
  netCents: number;
  costCents: number;
  profitCents: number;
  /** % of the price after the discount, one decimal; null when that price is not above 0 */
  marginPct: string | null;
  /** % of the cost, one decimal; null when the cost is not above 0 */
  markupPct: string | null;
  /** lines the figures are made of, out of the lines that count */
  known: number;
  counted: number;
  /** all that is known here is discount rows: `netCents` is the discount itself, not a profit nor a loss (a section with a discount and no cost) */
  discountOnly?: true;
  /** all that is known here is what the company spends (a cost, no price), a discount row beside it or not (`netCents` below zero — the
   *  discount): `costCents` is an expense, not a loss of a sale — no percents */
  expenseOnly?: true;
}

/** The estimate as «Только для вас» says it (#5516, founder 30.12: «выручка минус себестоимость, получается прибыль», the percent of the
 *  revenue): EVERY line that counts is in the revenue, so revenue − cost = profit to the cent. */
export interface WholeProfit {
  /** what the client pays after the discount, without tax */
  revenueCents: number;
  /** the costs that are written */
  costCents: number;
  profitCents: number;
  /** `wholePct` of the profit in the revenue; null while a cost is not written (the profit is above the real one) or a quantity is being typed */
  pct: string | null;
  /** ids of the counted lines with no cost written, in the order of the estimate */
  missing: string[];
  /** the cost of every line that has one, in the order of the estimate */
  costs: { id: string; group: CustomLine["group"]; costCents: number }[];
}

export interface OptionProfit {
  whole: WholeProfit;
  total: ProfitPart;
  /** every section that counts, a subsection too; a section holds its subsections' lines */
  bySection: Record<string, ProfitPart>;
  unsectioned: ProfitPart;
}

/** the stored quantity (4 decimals); null while it is not a number — being typed ("", "abc") */
function qtyOf(l: CustomLine): string | null {
  try {
    const q = dec(jobLineQty(l.quantity));
    return Number.isFinite(q.toNumber()) ? q.toString() : null;
  } catch {
    return null;
  }
}

/** A known line: a cost is set ($0 too). With no price it is an expense and counts at once, hidden from the client or not (founder
 *  26.12: «если я вписал себестоимость… оно сразу уже должно пересчитывать всю смету»); «Нет цены» still stands by a visible one. */
const isKnown = (l: CustomLine): boolean => Number.isFinite(l.unitCostCents);

/** A discount row: a price below zero with no cost of its own — it takes from the price and costs $0 (the decision of #5156) */
const isDiscountRow = (l: CustomLine): boolean => l.unitCostCents === undefined && l.unitPriceCents < 0;

/** The one rule «the cost is unknown» (#5146): nothing written as the cost, and the line is not a discount row. $0 written is a cost. */
export const costUnknown = (l: CustomLine): boolean => l.unitCostCents === undefined && !isDiscountRow(l);

/** What a variant says beside the first one — «на $90.00 дороже Good» (#5146): integer cents; null — the same sum. */
export function priceGap(totalCents: number, baseCents: number): { dearer: boolean; cents: number } | null {
  const d = totalCents - baseCents;
  return d === 0 ? null : { dearer: d > 0, cents: Math.abs(d) };
}

/** The discount over the lines by their totals, in whole cents: the leftover cents go by the largest remainder, in order when equal. */
function shareDiscount(discount: number, totals: number[], subtotal: number): number[] {
  if (discount === 0 || subtotal === 0) return totals.map(() => 0);
  // whole numbers all the way: a remainder cut to 40 digits would tell two equal ones apart
  const sign = subtotal < 0 ? -1 : 1;
  const whole = dec(subtotal).mul(sign);
  const parts = totals.map((t, i) => {
    const num = dec(discount).mul(t).mul(sign);
    const share = num.div(whole).floor();
    return { i, share: share.toNumber(), rest: num.minus(share.mul(whole)) };
  });
  const shares = parts.map((x) => x.share);
  let left = discount - shares.reduce((s, x) => s + x, 0);
  const order = [...parts].sort((a, b) => b.rest.cmp(a.rest) || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i]! += 1;
    left -= 1;
  }
  return shares;
}

const pctOf = (part: number, whole: number): string | null =>
  whole <= 0 ? null : dec(part).mul(100).div(whole).toDecimalPlaces(1, D.ROUND_HALF_UP).toFixed(1);

/** A share in whole percents, half up from zero: «48», «-6»; «<1» — there is a share, less than half a percent; null — nothing to take it of. */
export function wholePct(part: number, whole: number): string | null {
  if (whole <= 0) return null;
  const x = dec(part).mul(100).div(whole);
  return part !== 0 && x.abs().lt(0.5) ? "<1" : x.toDecimalPlaces(0, D.ROUND_HALF_UP).toFixed(0);
}

interface Sum { net: number; cost: number; known: number; counted: number; off: number; spend: number }
const zero = (): Sum => ({ net: 0, cost: 0, known: 0, counted: 0, off: 0, spend: 0 });
const spendOnly = (s: Sum): boolean => s.spend > 0 && s.spend + s.off === s.known;
const part = (s: Sum): ProfitPart => ({
  netCents: s.net,
  costCents: s.cost,
  profitCents: s.net - s.cost,
  marginPct: pctOf(s.net - s.cost, s.net),
  markupPct: spendOnly(s) ? null : pctOf(s.net - s.cost, s.cost),
  known: s.known,
  counted: s.counted,
  ...(s.known > 0 && s.off === s.known ? { discountOnly: true as const } : {}),
  ...(spendOnly(s) ? { expenseOnly: true as const } : {}),
});

/**
 * `counted` — the lines that count: not blank, not an unchosen add-on, not quantity 0. `known` — those of them the figures
 * are made of. The discount is shared over every counted line, so the part of a line with no known cost stays out.
 * The top sections + `unsectioned` = `total`, to the cent; with every line known `total` is the estimate's own margin.
 * Never throws on a quantity still being typed: that line is counted, not known. The option is never changed.
 */
export function optionProfit(o: CustomOption, s: CustomSettings): OptionProfit {
  const counted = activeLines(o.lines)
    .filter((l) => !l.optional || l.selected)
    .map((line) => ({ line, qty: qtyOf(line) }))
    .filter((x) => x.qty === null || !dec(x.qty).isZero());
  const typed = counted.filter((x) => x.qty !== null).map((x) => x.line);
  const t = computeCustomOption({ ...o, lines: typed }, s);
  const discounts = shareDiscount(t.discount, t.lineTotals, t.subtotal);

  // discount rows count beside a priced line whose cost is known; alone, or beside expenses only, they would show a loss made of the
  // discount itself while the priced lines wait for a cost. Nothing priced waits — the expenses and the discount are all there is.
  const some = typed.some((l) => isKnown(l) && l.unitPriceCents !== 0) || (typed.some(isKnown) && !typed.some(costUnknown));
  const secs = new Map(countedSections(o).map((x) => [x.id, x]));
  const sums = new Map([...secs.keys()].map((id) => [id, zero()]));
  const total = zero();
  const unsectioned = zero();
  const costs: WholeProfit["costs"] = [];
  let i = 0; // the place among `typed`, the order of t.lineTotals
  for (const { line, qty } of counted) {
    const at = qty === null ? -1 : i++;
    const known = at >= 0 && (isKnown(line) || (some && isDiscountRow(line)));
    const sec = sectionIdOk(line.sectionId) ? secs.get(line.sectionId) : undefined;
    const into = [total, sec ? sums.get(sec.id)! : unsectioned];
    if (sec && isSubsection(sec)) into.push(sums.get(sec.parentId!)!);
    if (known && isKnown(line)) costs.push({ id: line.id, group: line.group, costCents: t.lineCosts[at]! });
    for (const x of into) {
      x.counted += 1;
      if (!known) continue;
      x.known += 1;
      if (isDiscountRow(line)) x.off += 1;
      if (line.unitPriceCents === 0) x.spend += 1;
      x.net += t.lineTotals[at]! - discounts[at]!;
      x.cost += t.lineCosts[at]!;
    }
  }
  const revenueCents = t.subtotal - t.discount;
  const missing = counted.filter((x) => costUnknown(x.line)).map((x) => x.line.id);
  const profitCents = revenueCents - total.cost;
  return {
    whole: { revenueCents, costCents: total.cost, profitCents, pct: missing.length || typed.length < counted.length ? null : wholePct(profitCents, revenueCents), missing, costs },
    total: part(total),
    bySection: Object.fromEntries([...sums].map(([id, x]) => [id, part(x)])),
    unsectioned: part(unsectioned),
  };
}

/**
 * One line's own figures (#5146, founder 23.12: «внизу каждой позиции… какая маржинальность, наценка»): the same rules as the
 * option's — the quantity counts, the cost is with the supplier's tax (`unitCostCents`), before the estimate's discount. An add-on
 * counts as if taken: it is about the line, not the total. null — nothing to say: no price, no cost, or no quantity yet.
 */
export function lineFigures(l: CustomLine): ProfitPart | null {
  // a line the client sees with no price yet: no profit of its own to show (the estimate counts its cost)
  if (l.unitPriceCents === 0 && l.clientVisible !== false) return null;
  const one: CustomOption = { id: "line", name: "", lines: [{ ...l, optional: false }] };
  const { total } = optionProfit(one, { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } });
  return total.known === 1 ? total : null;
}
