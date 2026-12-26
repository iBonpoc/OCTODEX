/**
 * «Обвести по фото» — where the plan lies on the screen (spec 83 §5.1 п.4, #3557 83-1б-2). Pure; the worklet of the layer calls the same.
 *
 * The photo is drawn stretched into a square box of `UNDERLAY_BOX` layout px, so its corners (kept 0..1 of the photo) are `corner × BOX`.
 * A homography is fixed by its four corner pairs, so the stretch changes nothing: straightening the stretched photo gives the same sheet
 * as straightening the real pixels — the layer never needs the photo's own size.
 * Photo → sheet (inches of paper, y down) is `straighten`; sheet → canvas (inches of the house, y UP, the sheet's top-left corner at `at`):
 * (at.x + u·scale, at.y − v·scale); canvas → screen: (k·x + ox, −k·y + oy). Both together are one scaling and shift of the sheet,
 * so the screen takes the whole photo through ONE 3×3 matrix — drawn by the platform as a perspective transform.
 */
import { drawing } from "@octo/design-tokens";
import { calibrate, straighten, type H, type Paper, type Pt } from "./underlay";

export const UNDERLAY_BOX = 1000;

/** how pale the plan is when the person has not set it: the theme's default (DS §19а — by the contrast of the drawing's colours over it); a photo or a
 *  screenshot of a house (`shot`, #3557) — brighter: its roof has to be seen to be traced, the gutters over it have an edge */
export function underlayOpacityOf(u: { opacity?: number; shot?: unknown }, dark: boolean): number {
  const { opacity } = u;
  if (typeof opacity === "number" && opacity >= 0 && opacity <= 1) return opacity;
  if (u.shot === true) return dark ? drawing.underlayShotDark : drawing.underlayShot;
  return dark ? drawing.underlayOpacityDark : drawing.underlayOpacity;
}

/** the 3×3 photo-box → screen: the straightening `h` (made on the unit-box photo), the house-inches per sheet-inch, the sheet's place, the canvas view */
export function photoToScreen(h: H, scale: number, at: Pt, view: { k: number; ox: number; oy: number }, pad = 0): H {
  "worklet";
  const a = view.k * scale;
  const tx = view.k * at[0] + view.ox + pad;
  const ty = -view.k * at[1] + view.oy + pad;
  // L = [[a, 0, tx], [0, a, ty], [0, 0, 1]];  G = L · h
  return [
    a * h[0] + tx * h[6], a * h[1] + tx * h[7], a * h[2] + tx * h[8],
    a * h[3] + ty * h[6], a * h[4] + ty * h[7], a * h[5] + ty * h[8],
    h[6], h[7], h[8],
  ];
}

/** a 3×3 homography as the 4×4 column-major matrix of a style `transform: [{ matrix }]` (z left alone); the matrix is read with its last element 1 */
export function matrix4(g: H): number[] {
  "worklet";
  const w = g[8] || 1;
  return [g[0] / w, g[3] / w, 0, g[6] / w, g[1] / w, g[4] / w, 0, g[7] / w, 0, 0, 1, 0, g[2] / w, g[5] / w, 0, 1];
}

/** the photo's four corners (0..1) in the layout box, the order the straightening takes */
export const boxCorners = (c: readonly [Pt, Pt, Pt, Pt]): [Pt, Pt, Pt, Pt] => c.map((p) => [p[0] * UNDERLAY_BOX, p[1] * UNDERLAY_BOX] as Pt) as [Pt, Pt, Pt, Pt];

/**
 * The part of the picture that is the plan, inches of paper from the sheet's top-left corner: the sheet itself — or the WHOLE picture for a screenshot
 * (`planCorners.shotSheet`: an ARCH C rectangle in the picture's middle, from edge to edge one way): the house may stand outside that rectangle.
 */
export function planArea(u: { corners: readonly [Pt, Pt, Pt, Pt]; paper: Paper }, size: Pt): { x: number; y: number; w: number; h: number } {
  const [a, b, c, d] = u.corners;
  const same = (p: number, q: number) => Math.abs(p - q) < 1e-6;
  const straight = same(a[0], d[0]) && same(b[0], c[0]) && same(a[1], b[1]) && same(d[1], c[1]);
  const middle = same(a[0], 1 - b[0]) && same(a[1], 1 - d[1]);
  if (u.paper !== "archC" || !straight || !middle || !(same(a[0], 0) || same(a[1], 0))) return { x: 0, y: 0, w: size[0], h: size[1] };
  const w = size[0] / (b[0] - a[0]);
  const h = size[1] / (d[1] - a[1]);
  return { x: -a[0] * w, y: -a[1] * h, w, h };
}

/** the plan's sheet (a screenshot — the whole of it, `planArea`) on the canvas — its four corners, inches of the house (top-left, top-right, bottom-right, bottom-left; the canvas's y runs UP, the sheet hangs
 *  down from `at`) — for the view to take in (the canvas opens on the plan, not on empty ground beside it); none while the sheet or its scale is not there */
export function planBounds(u: { corners: readonly [Pt, Pt, Pt, Pt]; paper: Paper; landscape: boolean; scale: { a: Pt; b: Pt; lengthIn: number } | null; at?: Pt }): Pt[] {
  const sc = u.scale ? calibrate(u.scale.a, u.scale.b, u.scale.lengthIn) : null;
  const sheet = sc ? straighten(boxCorners(u.corners), u.paper, u.landscape) : null;
  if (!sc || !sheet) return [];
  const r = planArea(u, sheet.size);
  const x = (u.at?.[0] ?? 0) + r.x * sc;
  const y = (u.at?.[1] ?? 0) - r.y * sc;
  const w = r.w * sc;
  const h = r.h * sc;
  return [[x, y], [x + w, y], [x + w, y - h], [x, y - h]];
}
