import type { CustomLine } from "@octo/estimating-engine";
import { hiddenAtZero, rowFigures } from "../estimateRows";
import { lineProblems, type LineProblem, type ProblemOpts } from "./lineProblems";
import { lineOpen, type ProfitView } from "../estimateDoc";
import { docMoney } from "./rowLine";

/** The words of a line's profit (#5146); the figures are the engine's (`rowFigures` → `lineFigures`). Pure: test/lineProfit.test.ts. */

/** «30.0» → «30», «-23.1» → «−23.1» */
export const pct = (x: string): string => x.replace(/\.0$/, "").replace(/^-/, "−");

/** «$886.00 (48%)», «−$114.00 (−6%)» */
export const profitValue = (f: { profit: number; pct: string | null }, money: (cents: number) => string): string => `${f.profit < 0 ? "−" : ""}${money(Math.abs(f.profit))}${pctIn(f.pct)}`;

/** « (48%)» after the sum (#5516): the share of the price that is kept; null — no number, nothing in brackets */
export const pctIn = (x: string | null): string => (x === null ? "" : ` (${pct(x)}%)`);

/** «Прибыль $30.00 (23%)», «Убыток −$30.00 (−19%)» (#5516); null — no figures */
export function profitFacts(
  f: { profit: number | null; pct: string | null },
  t: (k: "est5146.pf.profit" | "est5146.pf.loss", p: Record<string, string>) => string,
  money: (cents: number) => string,
): { facts: string[]; loss: boolean } | null {
  if (f.profit === null) return null;
  const loss = f.profit < 0;
  return { facts: [t(loss ? "est5146.pf.loss" : "est5146.pf.profit", { v: profitValue({ profit: f.profit, pct: f.pct }, money) })], loss };
}

/** the estimate's card (#5516): «Прибыль $886 (48%)», «Убыток −$114 (−6%)»; the server gave the share alone — «Прибыль 48%»; nothing priced — «Расходы $60» */
export function profitWords(v: Exclude<ProfitView, { kind: "missing" }>, t: (k: "est5146.pf.profit" | "est5146.pf.loss" | "est5146.own.spend", p: Record<string, string>) => string, money: (cents: number) => string): string {
  if (v.kind === "spend") return t("est5146.own.spend", { v: money(v.cents) });
  if (v.cents !== null) return profitFacts({ profit: v.cents, pct: v.pct }, t, money)!.facts[0]!;
  const p = v.pct ?? "0";
  return t(v.loss ? "est5146.pf.loss" : "est5146.pf.profit", { v: `${pct(p)}%` });
}

/**
 * What the bottom of a line says — drawn by `LineProfit`, read aloud with the folded line: the profit (`probs` empty), or what is missing.
 * Only for who sees costs and never on «Экран для клиента» (the rule of `lineProblems` for the cost); a line hidden at $0 has no profit here.
 */
export function bottomFacts(
  l: CustomLine,
  o: ProblemOpts,
  t: (k: Parameters<Parameters<typeof profitFacts>[1]>[0] | "est2.row.noPrice" | "est.prob.chipNoCost", p?: Record<string, string>) => string,
): { facts: string[]; loss: boolean; probs: LineProblem[] } | null {
  if (lineOpen(l)) return null; // #5314: not chosen — no profit of a price that is not there
  const words = o.costsVisible && !o.clientScreen && !hiddenAtZero(l) ? profitFacts(rowFigures(l, true), t, docMoney) : null;
  if (words) return { ...words, probs: [] };
  const probs = lineProblems(l, o);
  return probs.length ? { facts: probs.map((k) => t(k === "noPrice" ? "est2.row.noPrice" : "est.prob.chipNoCost")), loss: false, probs } : null;
}
