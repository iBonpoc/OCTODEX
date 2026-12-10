/**
 * #4143 (design- and crm-reviewer 11.12, variant B — lead of shift 33): what «Итого по замеру» says.
 *  - no line of the estimate has a price — the quiet word «Без цены» (DS §12 #3072 «„Без цены“ вместо $0»): $0.00 read as «free»,
 *    «—» as «fold»;
 *  - some lines have no price — the sum of the priced ones (the engine's, rule 8) in whole dollars (rule 31: an overview) and under it
 *    «без цены: N»: a bare sum would look like the whole estimate;
 *  - all priced — the sum alone.
 * Pure: `measurementTotal` in, the shown thing out.
 */
export type TotalShown = { kind: "noPrice" } | { kind: "sum"; cents: number; noPrice: number };

export function totalShown(t: { totalCents: number; noPrice: number; lines: number }): TotalShown {
  if (t.lines > 0 && t.noPrice >= t.lines) return { kind: "noPrice" };
  return { kind: "sum", cents: t.totalCents, noPrice: t.noPrice };
}
