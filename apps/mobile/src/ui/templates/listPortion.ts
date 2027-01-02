/**
 * #5693: a long list is drawn in portions on the web — 300 leads were 9300 nodes and a second of a dead phone on every step into
 * them. Pure: what of the groups is drawn at a limit. The groups keep their order, titles and counts; a group past the limit
 * waits whole. The next portion comes as the end of the drawn one nears (listMore).
 */
export const PORTION = 50;

export function portion<R, G extends { rows: readonly R[] }>(groups: readonly G[], limit: number): { groups: G[]; more: boolean } {
  const out: G[] = [];
  let left = limit;
  let more = false;
  for (const g of groups) {
    if (left <= 0) {
      more = more || g.rows.length > 0;
      continue;
    }
    if (g.rows.length > left) more = true;
    out.push(g.rows.length > left ? { ...g, rows: g.rows.slice(0, left) } : g);
    left -= g.rows.length;
  }
  return { groups: out, more };
}

/** how much must be drawn for the row at `at` (0-based, across the groups) to be there: whole portions */
export const upTo = (at: number): number => (at < 0 ? 0 : Math.ceil((at + 1) / PORTION) * PORTION);

/** how far each list was drawn, for its way back to a kept place (#5172): a place far down needs the rows above it */
const kept = new Map<string, { view: string; limit: number }>();
export const keepDrawn = (list: string, view: string, limit: number): void => void kept.set(list, { view, limit });
export const drawnBefore = (list: string, view: string): number => (kept.get(list)?.view === view ? kept.get(list)!.limit : PORTION);
