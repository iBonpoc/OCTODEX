/**
 * The side whose length is asked, in sight under the window (#3557, DS §19а «Снимок сразу на холсте»): the view moved — and only when the side
 * does not fit the free band, made smaller — so that the whole side lies between the window and the keyboard. No more than is needed: a side
 * already in the band moves nothing. `near` — a map's scale bar found by the program: made bigger to fill the band, so that the number beside it is read
 * and the aims on its ends do not cover it. The canvas turned by `turn` about its middle is looked at as the person sees it. Pure.
 */
import type { P } from "../geometry";
import { toOuter } from "./outerTurn";
import { toScreen, type View } from "./scene";

export interface Band { x: number; y: number; w: number; h: number }

/** no nearer than this many times: a photo has no more to show */
const NEAREST = 4;

export function peekView(v: View, side: { a: P; b: P }, band: Band, size: { w: number; h: number }, turn = 0, near = false): View {
  if (!(band.w > 0) || !(band.h > 0)) return v;
  const cx = size.w / 2, cy = size.h / 2;
  const seen = (w: View) => [side.a, side.b].map((p) => { const s = toScreen(w, p); return toOuter(turn, cx, cy, s[0], s[1]); });
  const box = (w: View) => { const [p, q] = seen(w); return { x0: Math.min(p!.x, q!.x), x1: Math.max(p!.x, q!.x), y0: Math.min(p!.y, q!.y), y1: Math.max(p!.y, q!.y) }; };
  const b0 = box(v);
  const s = Math.min(near ? NEAREST : 1, band.w / Math.max(b0.x1 - b0.x0, 1e-6), band.h / Math.max(b0.y1 - b0.y0, 1e-6));
  // about the canvas's middle
  const z: View = s !== 1 ? { k: v.k * s, ox: cx + (v.ox - cx) * s, oy: cy + (v.oy - cy) * s } : v;
  const b = box(z);
  const shift = (lo: number, hi: number, from: number, len: number) => (lo < from ? from - lo : hi > from + len ? from + len - hi : 0);
  const dx = shift(b.x0, b.x1, band.x, band.w), dy = shift(b.y0, b.y1, band.y, band.h);
  if (!dx && !dy) return z;
  const d = toOuter(-turn, 0, 0, dx, dy);
  return { k: z.k, ox: z.ox + d.x, oy: z.oy + d.y };
}
