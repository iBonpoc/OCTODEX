/**
 * #1832 (founder 02.12.2026: «Нет, запрещать не надо, но нужно предупреждать. И, может быть, при сохранении диалоговое окно еще
 * показывать»): what «Готово» / «Отправить» warn of before an estimate in the red is saved — never a ban. Pure: test/lossCheck.test.ts;
 * the screen (app/estimate/new.tsx) only asks the window (ConfirmDialog) and goes on either way the person chooses.
 *
 * In the red: a line priced below its cost (the same as the row's own «в минус», LineRow `est-loss-*`: a hidden line is not counted —
 * the client pays $0 for it, its spend is shown apart), or an option whose profit AFTER the discount is below zero (the discount at
 * the bottom can take a priced-right estimate below its cost — the totals' «Прибыль · в минус»). Only for who sees costs: the tech
 * has no cost figures, so nothing to warn of (spec 19 §9). The minimum markup of the company — #3369, not here.
 */
import { activeLines, lineProfit, type CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { costComplete, optionTotals } from "@/features/estimateDoc";
import { isBlank, isHidden } from "@/features/estimateRows";

export interface Loss {
  /** lines below their cost, over all options */
  lines: number;
  /** the deepest profit below zero of an option (after the discount), cents; null — no option's total is in the red */
  profit: number | null;
}

const lineInRed = (l: CustomLine): boolean => {
  if (isHidden(l) || isBlank(l) || l.unitCostCents === undefined) return false;
  try {
    const p = lineProfit(l) as number | null;
    return p !== null && p < 0;
  } catch {
    return false; // a quantity that is not a number: no figure, no warning (the row says what is wrong)
  }
};

/** null — nothing to warn of */
export function lossCheck(doc: EstimateDoc, seeCosts: boolean): Loss | null {
  if (!seeCosts) return null;
  let lines = 0;
  let profit: number | null = null;
  for (const o of doc.options) {
    lines += activeLines(o.lines).filter(lineInRed).length;
    if (!costComplete(o)) continue; // a cost unknown: the profit is «—», not a loss
    let margin: number;
    try {
      margin = optionTotals(doc, o).margin;
    } catch {
      continue;
    }
    if (margin < 0 && (profit === null || margin < profit)) profit = margin;
  }
  return lines || profit !== null ? { lines, profit } : null;
}
