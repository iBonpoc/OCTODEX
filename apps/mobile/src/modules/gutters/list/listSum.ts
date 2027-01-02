/**
 * #4469 (#4461, 16.12: «$0.00» on the Gutters tab): a measurement's row in «Gutters» says its estimate's total by the core's one rule
 * (`totalShown`, #4134, DS §8 «Строки без цены»): no counted line has a price — the quiet word «Без цены», never «$0.00» (it reads «free»);
 * else the sum, whole dollars on an overview (rule 31; `moneyWhole`). Pure — `test/gutterListSum.test.ts`.
 * #5509 (the founder 26.12: «2 одинаковые цифры»): an estimate of several measurements (one estimate for the job, #3054) — each row says its own
 * part: the sum of ITS lines, before the discount and the tax. The «?» of the list says so.
 */
import type { Estimate } from "@/data/types";
import { activeLines } from "@octo/estimating-engine";
import { estimateListAmount, lineMarks, optionTotals, withAddons, zeroQty } from "@/features/estimateDoc";
import { estimateNoPrice, totalShown } from "@/features/estimate/noPrice";
import { hiddenAtZero } from "@/features/estimateRows";
import { KEY, ofMeasurement, sourceOf } from "../deletedLines";

/** `none` — not one counted line of it is in the estimate (all taken out by hand) */
export type ListSum = { kind: "unsummed" } | { kind: "noPrice" } | { kind: "none" } | { kind: "sum"; cents: number };

type Summed = Pick<Estimate, "status" | "doc" | "approval" | "totalCents"> & Partial<Pick<Estimate, "moneyHidden" | "pricesHidden">>;

/** the measurements the estimate is of (one deleted since too: its lines are still in a sent one) */
const measurementsIn = (e: Pick<Estimate, "doc">): Set<string> =>
  new Set((e.doc?.options ?? []).flatMap((o) => o.lines.flatMap((l) => {
    const s = sourceOf(l);
    return s?.module === KEY && s.measurementId ? [s.measurementId, ...Object.keys(s.removal ?? {})] : [];
  })));

export function listSum(e: Summed, measurementId: string): ListSum {
  const amount = estimateListAmount(e);
  if (amount.unsummed) return { kind: "unsummed" }; // #5314
  if (e.doc && !e.moneyHidden && !e.pricesHidden && measurementsIn(e).size > 1) return partSum(e.doc, e, measurementId);
  // the shown option's lines, as the estimate's own card counts them; a signed one is the client's choice — its sum stands
  if (e.doc && (e.status === "draft" || e.status === "sent")) {
    const np = estimateNoPrice(e.doc);
    if (totalShown({ totalCents: amount.cents, noPrice: np.noPrice, lines: np.lines }).kind === "noPrice") return { kind: "noPrice" };
  }
  return { kind: "sum", cents: amount.cents };
}

/**
 * The measurement's lines of the option the estimate's own row counts: what the client signed (his add-ons too), else the cheapest option with
 * lines of it. The option's one «Old gutter system removal» / «Debris haul-away» is a line of ONE measurement (`source.measurementId`): it is in
 * that one's part, the others in `source.removal` do not count it again — the parts of an estimate never add up to more than its lines.
 */
function partSum(doc: NonNullable<Estimate["doc"]>, e: Summed, id: string): ListSum {
  const a = e.status === "awaiting_countersign" || e.status === "approved" ? e.approval : undefined;
  const signed = a ? doc.options.find((o) => o.id === a.optionId) : undefined;
  const o = signed
    ? withAddons(signed, a!.addonIds)
    : doc.options.filter((x) => x.lines.some((l) => ofMeasurement(l, id))).map((x) => ({ x, total: optionTotals(doc, x).total })).sort((p, q) => p.total - q.total)[0]?.x;
  if (!o) return { kind: "none" };
  const totals = optionTotals(doc, o).lineTotals;
  const mine = activeLines(o.lines).map((l, i) => ({ l, cents: totals[i]! })).filter(({ l }) => ofMeasurement(l, id) && (!l.optional || l.selected) && !zeroQty(l) && !(hiddenAtZero(l) && l.unitPriceCents === 0));
  if (!mine.length) return { kind: "none" };
  const cents = mine.reduce((n, x) => n + x.cents, 0);
  const noPrice = signed ? 0 : mine.filter(({ l }) => lineMarks(l).includes("noPrice")).length;
  return totalShown({ totalCents: cents, noPrice, lines: mine.length }).kind === "noPrice" ? { kind: "noPrice" } : { kind: "sum", cents };
}
