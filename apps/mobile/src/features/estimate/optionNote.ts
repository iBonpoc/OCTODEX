/**
 * #5146 (decisions 23.12): what a variant says beside the first one — «на $90.00 дороже Good». The sums are the engine's
 * (`optionTotals`); this only takes one from the other. Nothing for the first itself or for the same sum.
 */
export function priceGap(totalCents: number, baseCents: number): { dearer: boolean; cents: number } | null {
  const d = totalCents - baseCents;
  return d === 0 ? null : { dearer: d > 0, cents: Math.abs(d) };
}
