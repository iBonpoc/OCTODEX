import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import { activeLines, sumCents } from "@octo/estimating-engine";
import { hiddenSpend } from "../estimateRows";

/**
 * The sum by a group's name (#5571, the founder's prototype): what the client pays for its lines; a group that holds nothing but expenses («Другое»:
 * «Реклама», «Амортизация») — what they cost, a minus. `soldCents` — the engine's own subtotal of the group. Who does not see costs, and «Как увидит клиент» — always the
 * client's sum. Pure: test/groupSum.test.ts.
 */
export function groupSum(lines: CustomOption["lines"], soldCents: number, o: { costsVisible: boolean; clientScreen: boolean }): { cents: number; spend: boolean } {
  const act: CustomLine[] = activeLines(lines);
  const spent = act.map((l) => hiddenSpend(l, o));
  const all = act.length > 0 && spent.every((x) => x !== null && x > 0);
  return all ? { cents: -sumCents(spent as number[]), spend: true } : { cents: soldCents, spend: false };
}
