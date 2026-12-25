/**
 * «Масштаб» — two points of a known length on the straightened sheet (spec 83 §5.1 п.3, §7 С2; DS §19а; #3557 83-1б-2 C). Pure.
 * The points are kept in inches of PAPER on the straightened sheet (`underlay.scale.a / b`); the screen's px are `k` per inch. A point cannot
 * leave the plan (the sheet; the whole picture of a screenshot — `from`, below 0 there); the length is the person's (the window of the length — the same as a run's), the scale is `calibrate`'s: two points closer than
 * `MIN_CALIBRATION_PAPER_IN` are no scale — a slip of the finger (the screen says «Точки слишком близко», rule 33, never a wrong number).
 */
import { calibrate, MIN_CALIBRATION_PAPER_IN, type Pt } from "./underlay";

/** where the two points start: on the sheet's middle line, a third from each side — apart enough to see and take */
export const defaultScalePoints = (size: Pt): [Pt, Pt] => [[size[0] / 3, size[1] / 2], [(2 * size[0]) / 3, size[1] / 2]];

/** a point moved to `p`, held on the plan (its top-left `from`, its `size`); a number that is not one — nothing moves */
export function moveScalePoint(pts: [Pt, Pt], i: 0 | 1, p: Pt, size: Pt, from: Pt = [0, 0]): [Pt, Pt] {
  if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return pts;
  const q: Pt = [Math.min(Math.max(p[0], from[0]), from[0] + size[0]), Math.min(Math.max(p[1], from[1]), from[1] + size[1])];
  return i === 0 ? [q, pts[1]] : [pts[0], q];
}

/** a drag by the finger's travel (px) from where the handle stood when it was taken: no jump to the finger's centre (rule 27a) */
export const dragScalePoint = (pts: [Pt, Pt], i: 0 | 1, start: Pt, dxPx: number, dyPx: number, k: number, size: Pt, from: Pt = [0, 0]): [Pt, Pt] =>
  k > 0 ? moveScalePoint(pts, i, [start[0] + dxPx / k, start[1] + dyPx / k], size, from) : pts;

/** the two points are too close to be a scale (the paper inches between them) */
export const pointsTooClose = (pts: [Pt, Pt]): boolean => Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) < MIN_CALIBRATION_PAPER_IN;

/** the scale to keep from the points and the typed length (the house's inches), or null (no length, points too close) */
export const scaleFrom = (pts: [Pt, Pt], lengthIn: number): { a: Pt; b: Pt; lengthIn: number } | null =>
  calibrate(pts[0], pts[1], lengthIn) ? { a: pts[0], b: pts[1], lengthIn } : null;

/**
 * Where the loupe stands while a finger holds a handle (DS §19а «Лупа»): a circle of `r` radius, `gap` beyond the edge of the handle's touch zone
 * (`zone` across), up and to the left — the finger does not cover it; at the frame's edge — to the other side. Centre, px of the frame.
 */
export function loupeAt(handle: Pt, frame: { w: number; h: number }, zone: number, gap: number, r: number): Pt {
  const off = zone / 2 + gap + r;
  const x = handle[0] - off >= r ? handle[0] - off : handle[0] + off;
  const y = handle[1] - off >= r ? handle[1] - off : handle[1] + off;
  return [Math.min(Math.max(x, r), Math.max(r, frame.w - r)), Math.min(Math.max(y, r), Math.max(r, frame.h - r))];
}
