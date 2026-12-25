import type { CustomLine } from "@octo/estimating-engine";
import { isHidden, rowFigures } from "../estimateRows";
import { lineProblems, type LineProblem, type ProblemOpts } from "./lineProblems";
import { lineOpen } from "../estimateDoc";
import { docMoney } from "./rowLine";

/** The words of a line's profit (#5146); the figures are the engine's (`rowFigures` → `lineFigures`). Pure: test/lineProfit.test.ts. */

/** «30.0» → «30», «-23.1» → «−23.1» */
export const pct = (x: string): string => x.replace(/\.0$/, "").replace(/^-/, "−");

/** null — no figures. The markup of a $0 cost and the margin of a $0 price have no number — left out, never «0 %». */
export function profitFacts(
  f: { profit: number | null; markupPct: string | null; marginPct: string | null },
  t: (k: "est5146.pf.profit" | "est5146.pf.loss" | "est5146.pf.markup" | "est5146.pf.margin", p: Record<string, string>) => string,
  money: (cents: number) => string,
): { facts: string[]; loss: boolean } | null {
  if (f.profit === null) return null;
  const loss = f.profit < 0;
  const facts = [
    loss ? t("est5146.pf.loss", { v: money(-f.profit) }) : t("est5146.pf.profit", { v: money(f.profit) }),
    ...(f.markupPct !== null ? [t("est5146.pf.markup", { p: pct(f.markupPct) })] : []),
    ...(f.marginPct !== null ? [t("est5146.pf.margin", { p: pct(f.marginPct) })] : []),
  ];
  return { facts, loss };
}

/**
 * What the bottom of a line says — drawn by `LineProfit`, read aloud with the folded line: the profit (`probs` empty), or what is missing.
 * Only for who sees costs and never on «Экран для клиента» (the rule of `lineProblems` for the cost); a hidden line has no profit here.
 */
export function bottomFacts(
  l: CustomLine,
  o: ProblemOpts,
  t: (k: Parameters<Parameters<typeof profitFacts>[1]>[0] | "est2.row.noPrice" | "est.prob.chipNoCost", p?: Record<string, string>) => string,
): { facts: string[]; loss: boolean; probs: LineProblem[] } | null {
  if (lineOpen(l)) return null; // #5314: not chosen — no profit of a price that is not there
  const words = o.costsVisible && !o.clientScreen && !isHidden(l) ? profitFacts(rowFigures(l, true), t, docMoney) : null;
  if (words) return { ...words, probs: [] };
  const probs = lineProblems(l, o);
  return probs.length ? { facts: probs.map((k) => t(k === "noPrice" ? "est2.row.noPrice" : "est.prob.chipNoCost")), loss: false, probs } : null;
}
