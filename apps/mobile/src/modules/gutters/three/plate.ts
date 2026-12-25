/**
 * Where the word of the picked part stands (#5399): beside it on the screen, on no line of the house — not on the gutter it tells of, an edge or
 * another part — while there is such a place near it; else where it lies on the fewest. Pure, px.
 */
export type Pt = readonly [number, number];
export type Seg = readonly [Pt, Pt];
export interface Box { x: number; y: number; w: number; h: number }

/** does the segment go through the box (`x`, `y` — its middle)? */
export function crosses([a, b]: Seg, q: Box): boolean {
  const lo = [q.x - q.w / 2, q.y - q.h / 2], hi = [q.x + q.w / 2, q.y + q.h / 2];
  let t0 = 0, t1 = 1;
  for (const i of [0, 1] as const) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] <= lo[i]! || a[i] >= hi[i]!) return false; continue; }
    const u = (lo[i]! - a[i]) / d, v = (hi[i]! - a[i]) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

/** how far along the part the word may stand, its middle first; how much farther off the part when all near it is taken, px */
const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1, -0.15, 1.15, -0.3, 1.3], OFF = [0, 6, 12, 18, 24, 32, 40, 50, 60, 72, 84, 96];
/** `own` — the picked part; `clear` — px kept off it (its thickness, a guard's ticks); `out` — the way out of the house on the screen; `lines` — the other
 *  parts, `edges` — the thin lines of the house, worse to cover than to go far, better than a part; `size` — the picture. */
export function plateAt({ own, w, h, clear, out, lines, edges = [], size }: { own: Seg; w: number; h: number; clear: number; out: Pt; lines: readonly Seg[]; edges?: readonly Seg[]; size: { w: number; h: number } }): Box {
  const [a, b] = own, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  let n: Pt = [-dy / L, dx / L];
  if (n[0] * out[0] + n[1] * out[1] < 0) n = [-n[0], -n[1]];
  // the box's own half across the part: beside a steep line it needs its width, over a level one — its height
  const half = (Math.abs(n[0]) * w + Math.abs(n[1]) * h) / 2;
  let best: Box | null = null, least = Infinity;
  OFF.forEach((off, k) => [1, -1].forEach((side) => ALONG.forEach((t, j) => {
    const d = side * (clear + half + off), q = { x: a[0] + dx * t + n[0] * d, y: a[1] + dy * t + n[1] * d, w, h };
    if (q.x - w / 2 < 0 || q.x + w / 2 > size.w || q.y - h / 2 < 0 || q.y + h / 2 > size.h) return;
    // a line under the word is the worst; then: near the part, outside the house, by its middle
    const cost = lines.filter((l) => crosses(l, q)).length * 1000 + edges.filter((l) => crosses(l, q)).length * 300 + (crosses(own, q) ? 5000 : 0) + k * 10 + (side < 0 ? 15 : 0) + j;
    if (cost < least) { least = cost; best = q; }
  })));
  const keep = (v: number, half_: number, all: number) => Math.min(all - half_, Math.max(half_, v));
  return best ?? { x: keep((a[0] + b[0]) / 2, w / 2, size.w), y: keep((a[1] + b[1]) / 2 - clear - h / 2, h / 2, size.h), w, h };
}
