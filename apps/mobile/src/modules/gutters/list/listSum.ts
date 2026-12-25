/**
 * #4469 (#4461, 16.12: «$0.00» on the Gutters tab): a measurement's row in «Gutters» says its estimate's total by the core's one rule
 * (`totalShown`, #4134, DS §8 «Строки без цены»): no counted line has a price — the quiet word «Без цены», never «$0.00» (it reads «free»);
 * else the sum, whole dollars on an overview (rule 31; `moneyWhole`). Pure — `test/gutterListSum.test.ts`.
 */
import type { Estimate } from "@/data/types";
import { estimateListAmount } from "@/features/estimateDoc";
import { estimateNoPrice, totalShown } from "@/features/estimate/noPrice";

export type ListSum = { kind: "unsummed" } | { kind: "noPrice" } | { kind: "sum"; cents: number };

export function listSum(e: Pick<Estimate, "status" | "doc" | "approval" | "totalCents">): ListSum {
  const amount = estimateListAmount(e);
  if (amount.unsummed) return { kind: "unsummed" }; // #5314
  // the shown option's lines, as the estimate's own card counts them; a signed one is the client's choice — its sum stands
  if (e.doc && (e.status === "draft" || e.status === "sent")) {
    const np = estimateNoPrice(e.doc);
    if (totalShown({ totalCents: amount.cents, noPrice: np.noPrice, lines: np.lines }).kind === "noPrice") return { kind: "noPrice" };
  }
  return { kind: "sum", cents: amount.cents };
}
