/**
 * The red line between the two points of the photo's ruler and where the loupe stands beside a finger (#3557, DS §19а «Обвести по фото»). Pure.
 * The points themselves are put by the aim that stands still over the photo (#5523, вопрос 50): `draw/RulerAim.tsx`.
 */
import { drawing } from "@octo/design-tokens";
import type { P } from "../geometry";

/** the line between two points, px of the screen, as a path: `ra`, `rb` — how far of each it stops (a sight's ring, a dot), so what is measured stays open; they meet — none */
export function aimLine(a: readonly [number, number], b: readonly [number, number], ra = drawing.sight / 2, rb = drawing.sight / 2): string | null {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(L > ra + rb)) return null;
  const x = (b[0] - a[0]) / L, y = (b[1] - a[1]) / L;
  return `M${a[0] + x * ra} ${a[1] + y * ra}L${b[0] - x * rb} ${b[1] - y * rb}`;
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
