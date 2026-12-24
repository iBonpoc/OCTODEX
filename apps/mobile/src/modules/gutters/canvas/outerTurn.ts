/**
 * The turn of the canvas view by two fingers (#2988, founder 27.11: «должен быть поворот на 360 на чертеже… двумя пальцами… не только
 * приближать-отдалять, но и крутить»; spec 33 П39, stage 1). Only the VIEW turns (founder 19.11): the drawing and every PDF stay as they are.
 *
 * How it is wired (simpler than turning every step of `gestureState.ts`, which stays as tested): the canvas layer — the drawing and the grid
 * — is turned as a whole by θ about the canvas's centre C. Inside it everything is as before (the «inner» frame: the view k, ox, oy and the
 * live scale + shift). A screen point s and an inner point p: s = C + R(θ)(p − C).
 *  - a finger's point on the screen goes into the inner frame first (`toInner`), then `toPlan` as before: drawing and picking work turned;
 *  - the pinch's focal point and the pan's shift come into the inner frame the same way (`toInner`, `innerDelta`);
 *  - a turn by d about the fingers' anchor A is: θ → θ + d, and the inner frame shifted by `turnShift` — the point under the fingers stays
 *    under them, every frame (tested);
 *  - «Север вверх» turns about C itself: θ → 0, no shift at all — the point at the centre stays.
 * The threshold, the right angles and the tick are `rotFrame` of `viewRotate.ts` (stage 0, tested there). Every function is a worklet
 * (the UI thread; #1390). Angles are radians, the screen's y goes down: a positive angle turns clockwise, as RNGH's `rotation`.
 */

/** the live shift of the inner frame */
export interface Shift { Tx: number; Ty: number }
/** a point or a shift on the screen (px) */
export interface XY { x: number; y: number }

/** a screen point of the canvas → the inner (unturned) frame: p = C + R(−θ)(s − C) */
export function toInner(th: number, cx: number, cy: number, x: number, y: number): XY {
  "worklet";
  const c = Math.cos(th);
  const n = Math.sin(th);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + c * dx + n * dy, y: cy - n * dx + c * dy };
}

/** an inner point → the screen: s = C + R(θ)(p − C) (where a chip over the canvas stands for a plan point) */
export function toOuter(th: number, cx: number, cy: number, x: number, y: number): XY {
  "worklet";
  const c = Math.cos(th);
  const n = Math.sin(th);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + c * dx - n * dy, y: cy + n * dx + c * dy };
}

/** a shift on the screen (the pan's change) in the inner frame: R(−θ)·d */
export function innerDelta(th: number, dx: number, dy: number): XY {
  "worklet";
  const c = Math.cos(th);
  const n = Math.sin(th);
  return { x: c * dx + n * dy, y: -n * dx + c * dy };
}

/**
 * The view turns by d about the screen point A (the fingers' anchor): the layer goes θ → θ + d about C, and the inner frame shifts by this —
 * so that A shows the same plan point after the turn as before: shift = R(−(θ + d))·(I − R(d))·(A − C).
 */
export function turnShift(th: number, d: number, ax: number, ay: number, cx: number, cy: number): XY {
  "worklet";
  const c = Math.cos(d);
  const n = Math.sin(d);
  const vx = ax - cx;
  const vy = ay - cy;
  // (I − R(d))·v
  const wx = vx - (c * vx - n * vy);
  const wy = vy - (n * vx + c * vy);
  return innerDelta(th + d, wx, wy);
}

/** the counter-turn of a label (degrees) so its words stay level on the screen: the layer is turned by θ */
export const labelTurnDeg = (th: number): number => (Math.abs(th) < 1e-9 ? 0 : (-th * 180) / Math.PI);

/** the view is turned (the «север вверх» button shows only then) */
export const turned = (th: number): boolean => Math.abs(th) > 1e-6;

/** how far the drawn layers reach past the canvas on each side, so a turned layer still covers the corners: half the diagonal less half the shorter side, rounded up */
export function turnPad(w: number, h: number): number {
  return Math.max(0, Math.ceil(Math.hypot(w, h) / 2 - Math.min(w, h) / 2));
}

/** a pinch frame of RNGH in the inner frame: the focal point turned back (the scale itself does not change with a turn) */
/** the fields of a pinch frame the canvas reads */
export interface PinchE { scaleChange: number; numberOfPointers: number; focalX: number; focalY: number }
/** the fields of a pan frame the canvas reads */
export interface PanE { changeX: number; changeY: number; numberOfPointers: number }

export function pinchIn(th: number, cx: number, cy: number, e: PinchE): PinchE {
  "worklet";
  const f: XY = th === 0 ? { x: e.focalX, y: e.focalY } : toInner(th, cx, cy, e.focalX, e.focalY);
  return { scaleChange: e.scaleChange, numberOfPointers: e.numberOfPointers, focalX: f.x, focalY: f.y };
}

/** a pan frame of RNGH in the inner frame: its change turned back */
export function panIn(th: number, e: PanE): PanE {
  "worklet";
  const d: XY = th === 0 ? { x: e.changeX, y: e.changeY } : innerDelta(th, e.changeX, e.changeY);
  return { changeX: d.x, changeY: d.y, numberOfPointers: e.numberOfPointers };
}

/** one step of the turn: the live shift `st` (the inner frame's Tx, Ty) moved so the anchor A stays; gives the new angle of the layer */
export function turnStep(st: Shift, th: number, d: number, ax: number, ay: number, cx: number, cy: number): number {
  "worklet";
  if (d === 0) return th;
  const s = turnShift(th, d, ax, ay, cx, cy);
  st.Tx += s.x;
  st.Ty += s.y;
  let r = th + d;
  if (r <= -Math.PI) r += 2 * Math.PI;
  else if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** #4243: a label on the canvas, as the fit of a turned view counts it — kept level on the screen, so it is a box of its own, not a point */
export interface FitLabel {
  /** what it stands at: a plan point (a gutter's middle, a downspout, a corner) */
  at: readonly [number, number];
  /** its centre's offset from that point, in the inner frame, px (the labels' layout keeps it in px, whatever the scale) */
  off: readonly [number, number];
  /** its size on the screen, px */
  w: number;
  h: number;
}

/** #5149 (the founder 24.12: «всё читалось нормально»): the labels' room takes at most this much from the drawing. Two storeys with long words on both
 *  sides («№ 8 · 40′ · эт 2») left the house a sixth of its size, its marks one on another; past this the words find their places by the layout
 *  (the house side, shorter), as on any zoomed drawing. A house with a word on each side is below it: its fit is as before */
export const LABELS_LEAVE = 0.6;
/**
 * #4161: the view that fits the whole drawing into the free part of the canvas when the canvas layer is turned by θ about its centre C
 * (the compass turns it by 90°: about C the drawing would leave the screen — both reviewers, 11.12). The points are plan points (y up, as
 * `fitView`); the turned drawing is fitted as a plain one, then its shift is taken back into the inner (unturned) frame:
 * screen = C + R(θ)(o + k·q − C) with q = (x, −y), so with T the fitted shift, o = C + R(−θ)(T − C).
 * #4243: the labels are counted each where it stands (its point, its offset turned with the layer, its level box), not as the widest one on
 * every side (#4211: on 390 north up came out half the size of the opening's fit). The scale is the largest at which the points and the
 * boxes fit — no larger than the points' own fit; then the whole is centred.
 */
export function fitTurned(pts: readonly (readonly [number, number])[], vp: { w: number; h: number }, m: { t: number; r: number; b: number; l: number }, th: number, labels: readonly FitLabel[] = []): { k: number; ox: number; oy: number } {
  const c = Math.cos(th), n = Math.sin(th);
  // the turned points, given back to the fit with y up again
  const up = (x: number, y: number) => [c * x + n * y, -(n * x - c * y)] as const;
  const turned = pts.map(([x, y]) => up(x, y));
  const xs = turned.map((p) => p[0]), ys = turned.map((p) => p[1]);
  const [x0, x1] = pts.length ? [Math.min(...xs), Math.max(...xs)] : [0, 480];
  const [y0, y1] = pts.length ? [Math.min(...ys), Math.max(...ys)] : [0, 480];
  const fw = Math.max(vp.w - m.l - m.r, 1), fh = Math.max(vp.h - m.t - m.b, 1);
  const k0 = Math.min(fw / Math.max(x1 - x0, 1), fh / Math.max(y1 - y0, 1));
  // a label: its point turned (scales with k) and its box about it in px (the offset turns with the layer: screen = R(θ)·off, y up here)
  const ls = pts.length ? labels.map((l) => { const u = up(l.at[0], l.at[1]); const rx = c * l.off[0] - n * l.off[1], ry = -(n * l.off[0] + c * l.off[1]); return { u, x0: rx - l.w / 2, x1: rx + l.w / 2, y0: ry - l.h / 2, y1: ry + l.h / 2 }; }) : [];
  const span = (k: number) => {
    let a = x0 * k, b = x1 * k, p = y0 * k, q = y1 * k;
    for (const l of ls) {
      a = Math.min(a, l.u[0] * k + l.x0); b = Math.max(b, l.u[0] * k + l.x1);
      p = Math.min(p, l.u[1] * k + l.y0); q = Math.max(q, l.u[1] * k + l.y1);
    }
    return { a, b, p, q };
  };
  const fits = (k: number) => { const s = span(k); return s.b - s.a <= fw && s.q - s.p <= fh; };
  let k = k0;
  if (!fits(k0)) {
    // the span grows with k (a max of lines less a min of lines): the largest k that fits, by halving; never less than `LABELS_LEAVE` of the points' fit
    let lo = 0, hi = k0;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    k = Math.max(lo, k0 * LABELS_LEAVE);
  }
  const b = span(k);
  const T = { x: m.l + fw / 2 - (b.a + b.b) / 2, y: m.t + fh / 2 + (b.p + b.q) / 2 };
  const o = toInner(th, vp.w / 2, vp.h / 2, T.x, T.y);
  return { k, ox: o.x, oy: o.y };
}

/** a box on the screen of the canvas, px */
export interface ScreenBox { x0: number; y0: number; x1: number; y1: number }

/**
 * #4244: does anything of the drawing come into the box `z` (the compass's corner with its margin, screen px) — a point of the lines or a
 * label's level box — with the view v and the layer turned by θ about the canvas's centre. The fit is done again below the compass only then:
 * an empty corner costs the drawing nothing.
 */
export function hitsBox(pts: readonly (readonly [number, number])[], labels: readonly FitLabel[], v: { k: number; ox: number; oy: number }, th: number, vp: { w: number; h: number }, z: ScreenBox): boolean {
  const at = (x: number, y: number) => toOuter(th, vp.w / 2, vp.h / 2, v.ox + v.k * x, v.oy - v.k * y);
  for (const [x, y] of pts) {
    const s = at(x, y);
    if (s.x >= z.x0 && s.x <= z.x1 && s.y >= z.y0 && s.y <= z.y1) return true;
  }
  for (const l of labels) {
    const a = at(l.at[0], l.at[1]);
    const o = toOuter(th, 0, 0, l.off[0], l.off[1]);
    const cx = a.x + o.x, cy = a.y + o.y;
    if (cx + l.w / 2 >= z.x0 && cx - l.w / 2 <= z.x1 && cy + l.h / 2 >= z.y0 && cy - l.h / 2 <= z.y1) return true;
  }
  return false;
}

