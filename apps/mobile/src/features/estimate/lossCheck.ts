/**
 * #1832 (founder 02.12.2026: «Нет, запрещать не надо, но нужно предупреждать. И, может быть, при сохранении диалоговое окно еще
 * показывать»): what «Готово» / «Отправить» warn of before an estimate in the red is saved — never a ban. Pure: test/lossCheck.test.ts;
 * the editor (features/estimate/EstimateBuilder.tsx) asks at «Готово» (ConfirmDialog) when the loss is new or deeper, and goes on either way the person
 * chooses; «Отправить» never asks (DS Б3: the send has no dialog) — the send sheet (EstimateCard SendSheet) says it in a `warn` line.
 *
 * In the red: a line priced below its cost (the same as the row's own «в минус», LineRow `est-loss-*`: a hidden line is not counted —
 * the client pays $0 for it, its spend is shown apart), or an option whose profit AFTER the discount is below zero (the discount at
 * the bottom can take a priced-right estimate below its cost — the totals' «Прибыль · в минус»). Only for who sees costs: the tech
 * has no cost figures, so nothing to warn of (spec 19 §9). The minimum markup of the company — #3369, not here.
 */
import { activeLines, lineProfit, type CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { costComplete, optionTotals } from "@/features/estimateDoc";
import { hiddenAtZero, isBlank } from "@/features/estimateRows";

export interface Loss {
  /** lines below their cost, over all options */
  lines: number;
  /** the deepest profit below zero of an option (after the discount), cents; null — no option's total is in the red */
  profit: number | null;
  /** that option's name when the estimate has more than one (the words say which one), else null */
  option: string | null;
}

const lineInRed = (l: CustomLine): boolean => {
  // #5146 (founder 26.12): no price — an expense or a price to fill («Нет цены»), not a sale below the cost; the option's total still counts it
  if (hiddenAtZero(l) || isBlank(l) || l.unitCostCents === undefined || l.unitPriceCents === 0) return false;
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
  let option: string | null = null;
  for (const o of doc.options) {
    lines += activeLines(o.lines).filter(lineInRed).length;
    if (!costComplete(o)) continue; // a cost unknown: the profit is «—», not a loss
    let margin: number;
    try {
      margin = optionTotals(doc, o).margin;
    } catch {
      continue;
    }
    if (margin < 0 && (profit === null || margin < profit)) {
      profit = margin;
      option = doc.options.length > 1 ? o.name : null;
    }
  }
  return lines || profit !== null ? { lines, profit, option } : null;
}

/**
 * «Готово» asks only when the loss is new or deeper than in the saved version (design-reviewer and crm-reviewer 02.12: a window on
 * every «Готово» of an estimate priced low on purpose is clicked through unread — HIG «avoid alerts for common actions»): `saved` —
 * the loss of the saved document (null — not saved yet, or saved in profit).
 */
export function lossGrew(saved: Loss | null, now: Loss | null): boolean {
  if (!now) return false;
  if (!saved) return true;
  return now.lines > saved.lines || (now.profit !== null && (saved.profit === null || now.profit < saved.profit));
}

/** the words of the loss: «Прибыль −$200.00. Строк ниже закупки: 1.» (the option named when there are several) */
export function lossWords(loss: Loss, t: (k: "est.loss.profit" | "est.loss.optProfit" | "est.loss.lines", p: Record<string, string>) => string, money: (c: number) => string): string {
  const profit = loss.profit === null ? "" : loss.option !== null ? t("est.loss.optProfit", { name: loss.option, sum: money(-loss.profit) }) : t("est.loss.profit", { sum: money(-loss.profit) });
  return [profit, loss.lines ? t("est.loss.lines", { n: String(loss.lines) }) : ""].filter(Boolean).join(" ");
}
