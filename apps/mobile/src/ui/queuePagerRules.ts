/**
 * #5124 (DS §12.12 «Очередь дел»): which item the one card shows (where a swipe goes — `pageStep`, arcPickerRule). Pure; test/queuePager.test.ts.
 * The card is pinned to its item: a newly arrived, more urgent one never takes its place under the finger. The pinned item
 * gone (answered) — the one that now stands at its place. No loop, nothing pages by itself.
 */
export function pagerAt(ids: readonly string[], pinned: string | undefined, last: number): number {
  const at = pinned === undefined ? 0 : ids.indexOf(pinned);
  if (at >= 0) return at;
  return Math.max(0, Math.min(last, ids.length - 1));
}
