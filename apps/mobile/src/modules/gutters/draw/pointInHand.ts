/**
 * The point in the hand (#5546, the founder 30.12.2026: «когда оно появляется… не во всех случаях нужно»; «по центру получается прицел, гаттерс… сбоку торчит. Почему он
 * не доходит прям до точки?»): which point is being put — a new gutter's end, a free end, a corner, a joint — and where it WILL STAND, after the magnets. The end goes by
 * the finger's move from where it was taken, so it is never the finger's own place. A whole gutter, a downspout, an outlet put no point: null. Where the loupe and the word
 * of the angle stand by it. Pure.
 */
import type { Lift } from "../canvas/edit";
import { findCorners, type Drawing, type P } from "../geometry";
import { meets, type FlagBox, type Pt } from "./flagAt";

const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.5;

/** `now` — the drawing of this frame; `before` — as it was when the thing was taken (a joint is found by where it stood) */
export function pointInHand(now: Drawing, before: Drawing, lift: Lift | null, ghost: { b: P } | null): P | null {
  if (ghost) return ghost.b;
  if (!lift || lift.kind === "ds" || lift.kind === "run") return null;
  if (lift.kind === "corner") return findCorners(now).find((c) => c.id === lift.cornerId)?.at ?? null;
  const r = now.runs.find((x) => x.id === lift.id), was = before.runs.find((x) => x.id === lift.id);
  if (!r || !was) return null;
  return (lift.kind === "end" ? lift.end === 0 : near(was.a, lift.at)) ? r.a : r.b;
}

/** the angle a line from `a` to `b` makes with the gutter it starts from, 0–180; alone — with the sheet's lines, 0–90 */
export function lineDeg(d: Drawing, a: P, b: P): number {
  const from = d.runs.find((r) => near(r.a, a) || near(r.b, a)), of = (q: P) => Math.atan2(q[1] - a[1], q[0] - a[0]);
  const turn = Math.abs(((of(b) - (from ? of(near(from.a, a) ? from.b : from.a) : 0)) * 180) / Math.PI) % 360, deg = Math.round(turn > 180 ? 360 - turn : turn);
  return !from && deg > 90 ? 180 - deg : deg;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
const boxOf = (x: number, y: number, w: number, h: number): FlagBox => ({ l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 });
const inside = (b: FlagBox, free: FlagBox) => b.l >= free.l && b.r <= free.r && b.t >= free.t && b.b <= free.b;

/** the loupe's middle: over the point and the finger, `off` past both; no room above — beside them, the roomier side; none there — below. `r` — its half, `free` — less what lies over the canvas, `not` — the compass */
export function loupeBy(at: Pt, finger: Pt, r: number, off: number, free: FlagBox, not?: FlagBox | null): Pt {
  const ok = (q: Pt) => { const b = boxOf(q[0], q[1], 2 * r, 2 * r); return inside(b, free) && !(not && meets(b, not)); };
  const x = clamp(at[0], free.l + r, free.r - r), y = clamp(at[1] - off - r, free.t + r, free.b - r);
  const up = Math.min(at[1], finger[1]) - off - r, left0 = Math.min(at[0], finger[0]) - off - r, left = not && left0 + r > not.l && y - r < not.b ? Math.min(left0, not.l - r - 1) : left0, right = Math.max(at[0], finger[0]) + off + r;
  const sides: Pt[] = free.r - at[0] >= at[0] - free.l ? [[right, y], [left, y]] : [[left, y], [right, y]];
  const down: Pt = [x, clamp(Math.max(Math.max(at[1], finger[1]) + off, not && x + r > not.l ? not.b + 1 : 0) + r, free.t + r, free.b - r)];
  // (over the point but beside the compass: moved off it sideways)
  const past: Pt[] = not ? [[not.l - r - 1, up]] : [];
  return [[x, up] as Pt, ...past, ...sides].find(ok) ?? down;
}

/** the word of the magnet by the point (its middle), never on a word of the drawing, the finger or the loupe (`taken`): on past the end, then off to a side, nearest first */
export function wordBy(from: Pt, at: Pt, word: { w: number; h: number }, gap: number, free: FlagBox, taken: readonly FlagBox[]): Pt {
  const L = Math.hypot(at[0] - from[0], at[1] - from[1]) || 1, u: Pt = [(at[0] - from[0]) / L, (at[1] - from[1]) / L], n: Pt = u[0] > 0 ? [u[1], -u[0]] : [-u[1], u[0]]; // `n` — up
  const s = Math.SQRT1_2, ways: Pt[] = [u, [(u[0] + n[0]) * s, (u[1] + n[1]) * s], [(u[0] - n[0]) * s, (u[1] - n[1]) * s], n, [-n[0], -n[1]]];
  let first: Pt | null = null;
  for (let k = 1; k <= 6; k++) for (const w of ways) {
    const d = (Math.abs(w[0]) * word.w + Math.abs(w[1]) * word.h) / 2 + gap * k, q: Pt = [at[0] + w[0] * d, at[1] + w[1] * d], b = boxOf(q[0], q[1], word.w, word.h);
    if (!inside(b, free)) continue;
    first ??= q;
    if (!taken.some((t) => meets(b, t))) return q;
  }
  return first ?? [clamp(at[0], free.l + word.w / 2, free.r - word.w / 2), clamp(at[1] - gap - word.h, free.t + word.h / 2, free.b - word.h / 2)];
}
