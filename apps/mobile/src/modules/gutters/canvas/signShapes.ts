/**
 * The shapes of the drawing's signs (#5521, DS §19а «Знаки чертежа»): pure geometry in px, one for the canvas (canvas/signs.ts) and the paper (view/blueprint.ts).
 * Sizes are px on the SCREEN (`drawSign`): a sign flows from its far size to its near one while the drawing comes nearer, it never grows with the plan.
 */
import { drawSign as S } from "@octo/design-tokens";

export type Pt = readonly [number, number];
export interface SignBox { x0: number; y0: number; x1: number; y1: number }

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (v: number, [a, b]: Pt) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** a pair «far → near» at `t` 0…1 */
export const mix = ([a, b]: Pt, t: number) => a + (b - a) * t;
export const along = (p: Pt, v: Pt, s = 1): [number, number] => [p[0] + v[0] * s, p[1] + v[1] * s];
export const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const unit = (v: Pt): [number, number] => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
export function boxOf(pts: readonly Pt[], g = 0): SignBox {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0: x0 - g, x1: x1 + g, y0: y0 - g, y1: y1 + g };
}
export const boxAt = (p: Pt, w: number, h: number): SignBox => ({ x0: p[0] - w / 2, x1: p[0] + w / 2, y0: p[1] - h / 2, y1: p[1] + h / 2 });
export const boxesMeet = (p: SignBox, q: SignBox, g = 0) => p.x0 < q.x1 + g && q.x0 < p.x1 + g && p.y0 < q.y1 + g && q.y0 < p.y1 + g;
/** a convex shape and a box have a common point */
export function polyMeetsBox(q: readonly Pt[], b: SignBox): boolean {
  const ps: Pt[] = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  // separating axes: the box's own two and the shape's edges
  const axes: Pt[] = [[1, 0], [0, 1], ...q.map((p, i): Pt => { const e = q[(i + 1) % q.length]!; return [p[1] - e[1], e[0] - p[0]]; })];
  return axes.every((n) => {
    if (!n[0] && !n[1]) return true;
    const on = (l: readonly Pt[]) => { const v = l.map((p) => p[0] * n[0] + p[1] * n[1]); return [Math.min(...v), Math.max(...v)] as const; };
    const [a, c] = [on(q), on(ps)];
    return a[0] < c[1] && c[0] < a[1];
  });
}

const n1 = (v: number) => Math.round(v * 10) / 10 || 0;
/** straight pieces as one SVG path */
export const pathOf = (segs: readonly (readonly Pt[])[]) => segs.map((q) => q.map((p, i) => `${i ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`).join("")).join("");

/** one gutter on the screen: its ends, the way along it, the normal to its face, and how its two faces meet at each end (`oa`, `ob`: a corner is mitred) */
export interface SignLine { a: Pt; b: Pt; L: number; u: Pt; n: Pt; oa: Pt; ob: Pt }
export function signLine(a: Pt, b: Pt, toFace: Pt): SignLine {
  const L = dist(a, b), u: Pt = L > 0 ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0];
  const n0: Pt = [-u[1], u[0]], n: Pt = n0[0] * toFace[0] + n0[1] * toFace[1] < 0 ? [u[1], -u[0]] : n0;
  return { a, b, L, u, n, oa: n, ob: n };
}
/** the way out of a corner of two gutters whose faces look along `p` and `q`: one step of it is one px off BOTH lines; a sharp corner's point is cut */
export const mitre = (p: Pt, q: Pt): Pt => { const k = Math.max(1 + p[0] * q[0] + p[1] * q[1], 0.35); return [(p[0] + q[0]) / k, (p[1] + q[1]) / k]; };

/** the band on the house's side of a gutter, from `from` px off its line, `w` wide; it meets its neighbour's in a corner */
export const shadeBand = (l: SignLine, from: number, w: number): [Pt, Pt, Pt, Pt] => [along(l.a, l.oa, -from), along(l.b, l.ob, -from), along(l.b, l.ob, -from - w), along(l.a, l.oa, -from - w)];
/** the same side on paper: short slant strokes, every `step` */
export function hatch(l: SignLine, from: number, w: number, step: number): Pt[][] {
  const out: Pt[][] = [];
  for (let t = step / 2; t < l.L - 2; t += step) { const p = along(along(l.a, l.u, t), l.n, -from); out.push([p, along(along(p, l.n, -w * 0.75), l.u, -w * 0.5)]); }
  return out;
}

/** the part of a line that is drawn, px along it from its start: `seen` of `mesh` and `gone` — a near canvas has miles of a gutter past the screen, no strokes are made there */
const ALL: Pt = [0, Infinity];

/** a guard along the face: an outer line and ties to the gutter — a mesh, never strokes across the line (they read as «crossed out», the founder 28.12). It keeps
 *  off a corner and is broken round a downspout (`busy`: where along the gutter, half its size). `end` — how far along it is guarded; `rare` — ties so many times rarer (a paper of a very long drawing) */
export function mesh(l: SignLine, near: number, from: number, end: number, corner: readonly [boolean, boolean], busy: readonly (readonly [number, number])[], rare = 1, seen: Pt = ALL): { ties: Pt[][]; mid: Pt[][] } {
  const h = mix(S.mesh, near), step = mix(S.meshStep, near) * rare, off = mix(S.oldOffMesh, near);
  let parts: [number, number][] = [[corner[0] ? off : 5, Math.min(end, l.L - (corner[1] ? off : 5))]];
  for (const [t, r] of busy) parts = parts.flatMap(([a, b]): [number, number][] => (t + r <= a || t - r >= b ? [[a, b]] : [[a, t - r], [t + r, b]]));
  const at = (t: number, k: number) => along(along(l.a, l.u, t), l.n, from + k * h), ties: Pt[][] = [], mid: Pt[][] = [];
  for (const [a, b] of parts) if (b - a > 5) {
    const n = Math.max(1, Math.round((b - a) / step));
    ties.push([at(a, 1), at(b, 1)]);
    for (let i = Math.max(0, Math.floor(((seen[0] - a) * n) / (b - a))); i <= Math.min(n, Math.ceil(((seen[1] - a) * n) / (b - a))); i++) { const t = a + ((b - a) * i) / n; ties.push([at(t, 0), at(t, 1)]); }
    mid.push([at(a, 0.5), at(b, 0.5)]);
  }
  return { ties, mid };
}

/** what comes off: a thin line `off` px from the gutter's own, on its face's side, with a «×» every `crossStep` */
export function gone(l: SignLine, near: number, off: number, rare = 1, seen: Pt = ALL): { line: [Pt, Pt]; crosses: Pt[][] } {
  const A = along(l.a, l.n, off), B = along(l.b, l.n, off), n = Math.max(1, Math.round(l.L / (mix(S.crossStep, near) * rare))), h = mix(S.cross, near), crosses: Pt[][] = [];
  for (let i = Math.max(0, Math.floor((seen[0] * n) / l.L) - 1); i < Math.min(n, Math.ceil((seen[1] * n) / l.L) + 1); i++) { const [x, y] = along(A, l.u, ((i + 0.5) * l.L) / n); crosses.push([[x - h, y - h], [x + h, y + h]], [[x + h, y - h], [x - h, y + h]]); }
  return { line: [A, B], crosses };
}

/** an inside corner — a filled angle in the corner itself; `d1`, `d2` — the ways along its gutters */
export const insideCorner = (at: Pt, d1: Pt, d2: Pt, leg: number): [Pt, Pt, Pt] => [at, along(at, d1, leg), along(at, d2, leg)];
/** an outside corner — a bracket round it, off the lines by `gap` */
export const outsideCorner = (at: Pt, out: Pt, d1: Pt, d2: Pt, gap: number, leg: number): [Pt, Pt, Pt] => { const K = along(at, out, gap); return [along(K, d1, leg), K, along(K, d2, leg)]; };
/** a splash guard: a shield across the bisector of an inside corner (`into` — the way into the corner's angle), `m` px from it, 2·l long, `h` thick; the corners of the
 *  shield, and three ribs across it */
export function shield(at: Pt, into: Pt, m: number, l: number, h: number): { q: [Pt, Pt, Pt, Pt]; ribs: Pt[][]; c: Pt } {
  const n: Pt = [-into[1], into[0]], c = along(at, into, m), p = (x: number, y: number) => along(along(c, n, x), into, y);
  return { c, q: [p(-l, -h / 2), p(l, -h / 2), p(l, h / 2), p(-l, h / 2)], ribs: [-0.5, 0, 0.5].map((x) => [p(x * l, -h / 2), p(x * l, h / 2)]) };
}
