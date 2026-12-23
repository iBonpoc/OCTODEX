/** The words of a line's profit (#5146); the figures are the engine's (`rowFigures` → `lineFigures`). Pure: test/lineProfit.test.ts. */

/** «30.0» → «30», «-23.1» → «−23.1» */
const pct = (x: string): string => x.replace(/\.0$/, "").replace(/^-/, "−");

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
