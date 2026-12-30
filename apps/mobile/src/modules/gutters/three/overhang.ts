/**
 * The roof goes out over the wall (#5536, the founder 30.12: «крыша относительно стены выступает на 12 инчей»). The gutter hangs where it is drawn — on the
 * roof's edge; the WALL stands in from it. A side too short for the whole overhang has less, and so have the sides at its ends: a wall never turns
 * inside out. Only the look: no length and no count of the drawing is changed. Pure, plan inches.
 */
import type { P } from "../geometry";

/** the roof out over the wall; the board at its edge, where the gutter hangs */
export const OVERHANG_IN = 12, FASCIA_IN = 6;

/** a side of the roof's edge: `out` — away from the house; `w` — how far in its wall stands, OVERHANG_IN unless said; such a one is not made less */
export interface Eave { a: P; b: P; out: P; w?: number }
/** the wall under it, and how far in it came */
export interface Under { a: P; b: P; w: number }

const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1;
const crossing = (a: P, b: P, c: P, d: P) => {
  const s = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < -1e-6 && s(c, d, a) * s(c, d, b) < -1e-6;
};

export function wallsUnder(eaves: readonly Eave[]): Under[] {
  // the one side that goes on from each end; none, or two — no one corner there
  const next = eaves.map((x, i) => ([x.a, x.b] as const).map((p) => { const at = eaves.flatMap((y, j) => (j !== i && (near(y.a, p) || near(y.b, p)) ? [j] : [])); return at.length === 1 ? at[0]! : null; }));
  const w = eaves.map((x) => x.w ?? OVERHANG_IN);
  const end = (i: number, e: 0 | 1): P => {
    const x = eaves[i]!, p = e ? x.b : x.a, o = x.out, j = next[i]![e]!, f = w[i]!;
    const own: P = [p[0] - o[0] * f, p[1] - o[1] * f];
    if (j === null) return own;
    const n = eaves[j]!.out, g = w[j]!, det = o[0] * n[1] - o[1] * n[0], along = o[0] * n[0] + o[1] * n[1];
    if (Math.abs(det) >= 0.2) return [p[0] - (f * n[1] - g * o[1]) / det, p[1] - (g * o[0] - f * n[0]) / det];
    return along > 0 ? [p[0] - ((o[0] + n[0]) * f) / (1 + along), p[1] - ((o[1] + n[1]) * f) / (1 + along)] : own; // nearly one line
  };
  const walls = () => eaves.map((_, i): Under => ({ a: end(i, 0), b: end(i, 1), w: w[i]! }));
  const less = (is: Iterable<number>) => { for (const i of is) if (eaves[i]!.w === undefined) w[i] = w[i]! * 0.7; };
  for (let step = 0; step < 16; step++) {
    // two in nearly one line go in by as much
    for (let i = 0; i < eaves.length; i++) for (const j of next[i]!) {
      if (j === null || eaves[i]!.w !== undefined || eaves[j]!.w !== undefined) continue;
      const o = eaves[i]!.out, n = eaves[j]!.out;
      if (Math.abs(o[0] * n[1] - o[1] * n[0]) < 0.2 && o[0] * n[0] + o[1] * n[1] > 0) w[i] = w[j] = Math.min(w[i]!, w[j]!);
    }
    const now = walls();
    // at least half of each side is left, the way it went
    const short = new Set<number>();
    eaves.forEach((x, i) => {
      const dx = x.b[0] - x.a[0], dy = x.b[1] - x.a[1], L = Math.hypot(dx, dy), y = now[i]!;
      if (L > 1 && ((y.b[0] - y.a[0]) * dx + (y.b[1] - y.a[1]) * dy) / L < L / 2) for (const k of [i, ...next[i]!]) if (k !== null) short.add(k);
    });
    if (short.size) { less(short); continue; }
    const hit = new Set<number>();
    for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
      const x = eaves[i]!, y = eaves[j]!;
      if (!next[i]!.includes(j) && crossing(now[i]!.a, now[i]!.b, now[j]!.a, now[j]!.b) && !crossing(x.a, x.b, y.a, y.b)) hit.add(i).add(j);
    }
    if (!hit.size) return now;
    less(hit);
  }
  return eaves.map((x) => ({ a: x.a, b: x.b, w: 0 }));
}

/** the place on the wall under a point of the roof's edge; `keep` — off the wall's corners */
export function onWall(u: Under, out: P, p: P, keep = 0): P {
  const L = Math.hypot(u.b[0] - u.a[0], u.b[1] - u.a[1]), q: P = [p[0] - out[0] * u.w, p[1] - out[1] * u.w];
  if (L <= 2 * keep) return [(u.a[0] + u.b[0]) / 2, (u.a[1] + u.b[1]) / 2];
  const v: P = [(u.b[0] - u.a[0]) / L, (u.b[1] - u.a[1]) / L], t = Math.min(L - keep, Math.max(keep, (q[0] - u.a[0]) * v[0] + (q[1] - u.a[1]) * v[1]));
  return [u.a[0] + v[0] * t, u.a[1] + v[1] * t];
}
