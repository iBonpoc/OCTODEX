import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import { activeLines, sumCents } from "@octo/estimating-engine";
import { hiddenSpend } from "../estimateRows";

/**
 * The figures by a group's name (#5571) — one rule for every group: what the client pays for its lines (`soldCents`, the engine's own subtotal) and, by
 * itself, what its expenses cost (lines with a cost and no price: «Зарплата», «Реклама»); never one taken from the other. Nothing sold and something spent — the spent alone
 * (`soldCents` null). Who does not see costs, and «Как увидит клиент» — no expenses. Pure: test/groupSum.test.ts.
 */
export function groupSum(lines: CustomOption["lines"], soldCents: number, o: { costsVisible: boolean; clientScreen: boolean }): { soldCents: number | null; spentCents: number } {
  // (an add-on the client has not taken is in neither figure, as in the estimate's own)
  const act: CustomLine[] = activeLines(lines).filter((l) => !l.optional || l.selected);
  const spentCents = sumCents(act.map((l) => hiddenSpend(l, o) ?? 0));
  const onlySpent = spentCents > 0 && soldCents === 0 && act.every((l) => l.unitPriceCents === 0);
  return { soldCents: onlySpent ? null : soldCents, spentCents };
}
