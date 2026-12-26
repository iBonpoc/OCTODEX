/**
 * The two points of the photo's ruler (#3557, founder 25.12: «поставьте первую точку»; DS §19а «Обвести по фото»). Pure.
 * One gesture: the finger's touch puts a point, a pull moves it, the lift leaves it there. A stroke drawn in one go is the same — its start
 * is the first point, its lift the second. What a touch does:
 *  - no point yet: a point under the finger; pulled farther than `STROKE_PX` without holding first — the line from where it touched;
 *  - the first point stands: touched on it — it is moved; anywhere else — the second point under the finger; a stroke that ends ON the first
 *    point is the line between it and the stroke's start.
 */
import { drawing, size } from "@octo/design-tokens";
import type { P } from "../geometry";

/** the way after which a touch is a stroke, not a point being put right: two fingers' widths */
export const STROKE_PX = 2 * size.hitMin;
/** what is shown (and kept at the lift): one point, or both */
export interface Aim { a: P; b: P | null }

const far = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** the line between two aims, px of the screen, as a path: from ring to ring — the measured points and their dots stay open; the rings meet — none */
export function aimLine(a: readonly [number, number], b: readonly [number, number]): string | null {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), R = drawing.aim / 2;
  if (!(L > 2 * R)) return null;
  const x = ((b[0] - a[0]) / L) * R, y = ((b[1] - a[1]) / L) * R;
  return `M${a[0] + x} ${a[1] + y}L${b[0] - x} ${b[1] - y}`;
}

/** `down` → `now` — the touch, `held` — it stood still first (a long press); `px` — how many units of the points are one pixel */
export function aimAt(first: P | null, down: P, now: P, held: boolean, px: number): Aim {
  const near = (size.hitMin / 2) * px;
  if (!first) return !held && far(down, now) > STROKE_PX * px ? { a: down, b: now } : { a: now, b: null };
  if (far(first, down) <= near) return { a: now, b: null };
  return far(first, now) <= near ? { a: first, b: down } : { a: first, b: now };
}

/**
 * Where the loupe stands while a finger is on the photo: a circle of `r`, `gap` beyond the edge of the finger's zone (`zone` across), up and
 * to the left — the finger does not cover it; at the screen's edge — to the other side. Its centre, px.
 */
export function loupeAt(finger: P, frame: { w: number; h: number; top?: number }, zone: number, gap: number, r: number): P {
  const off = zone / 2 + gap + r;
  const top = frame.top ?? 0;
  const x = finger[0] - off >= r ? finger[0] - off : finger[0] + off;
  const y = finger[1] - off >= top + r ? finger[1] - off : finger[1] + off;
  return [Math.min(Math.max(x, r), Math.max(r, frame.w - r)), Math.min(Math.max(y, top + r), Math.max(top + r, frame.h - r))];
}
