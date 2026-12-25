/**
 * «Выпрямить лист» — the four corners of the sheet on the photo (spec 83 §5.1 п.2, DS §19а; #3557 83-1б-2 B). Pure.
 * Corners are kept 0..1 of the photo (top-left, top-right, bottom-right, bottom-left); the screen's handles are in px of the photo's box.
 * A handle cannot leave the photo, stays where the finger took it (no jump to the finger's centre) and the corners must go round:
 * crossed («восьмёркой») or mirrored — the sheet is not straightened and the screen says what to do (rule 33), never a wrong sheet.
 */
import { nearestPaper, PAPERS, quadTurn, type Paper, type Pt } from "./underlay";

export type Corners = [Pt, Pt, Pt, Pt];

/** the corners the screen starts from: a sheet filling most of the photo (before any detection — 83-3 finds them itself later) */
export const DEFAULT_CORNERS: Corners = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
export const defaultCorners = (): Corners => DEFAULT_CORNERS.map((p) => [...p] as Pt) as Corners;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** a corner moved to `p` (0..1), held inside the photo; a number that is not one — nothing moves */
export function moveCorner(c: Corners, i: number, p: Pt): Corners {
  if (!(i >= 0 && i < 4) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return c;
  const out = c.map((q) => [...q] as Pt) as Corners;
  out[i] = [clamp01(p[0]), clamp01(p[1])];
  return out;
}

/**
 * A drag: the handle was taken at `grab` (the finger's place) while it stood at `start`; the finger now at `now` — the handle is at
 * `start + (now − grab)`: no jump at the first move (rule 27a), and held inside the photo. All in px of the photo's box → 0..1 by `box`.
 */
export function dragCorner(c: Corners, i: number, start: Pt, grab: Pt, now: Pt, box: { w: number; h: number }): Corners {
  if (!(box.w > 0) || !(box.h > 0)) return c;
  return moveCorner(c, i, [(start[0] + now[0] - grab[0]) / box.w, (start[1] + now[1] - grab[1]) / box.h]);
}

/** a step of the keys on the web (an arrow) — in 0..1 of the photo: 1 % , with Shift 5 % */
export const nudgeCorner = (c: Corners, i: number, dx: number, dy: number, big = false): Corners => {
  const k = big ? 0.05 : 0.01;
  return moveCorner(c, i, [c[i]![0] + dx * k, c[i]![1] + dy * k]);
};

/** what is wrong with the corners, if anything: they do not go round the sheet (crossed, mirrored, three on a line) */
/** the sheet goes round the way the straightening takes (top-left → top-right → bottom-right → bottom-left, clockwise on the screen): the other way is mirrored */
export const cornersError = (c: Corners): "order" | null => (quadTurn(c) === 1 ? null : "order");

/** the paper and the way it lies offered for these corners (the nearest by proportion; the person can change both) */
export function offered(c: Corners, aspect = 1): { paper: Paper; landscape: boolean } | null {
  // corners are 0..1 of the photo, the photo is `aspect` (w/h) wide: proportions are taken in px of the photo
  const px = c.map((p) => [p[0] * aspect, p[1]] as Pt) as Corners;
  const n = nearestPaper(px);
  return n ? { paper: n.paper, landscape: n.landscape } : null;
}

/** the papers the field offers, in the order of the list (≤ 6 → a menu at the field, more → a sheet-list: DS А2) */
export const PAPER_LIST = Object.keys(PAPERS) as Paper[];

/** what the picture is: `shot` — a screenshot or a crop, straight already (nothing to straighten, its own proportion is right); `sheet` — paper shot by a camera */
export type PlanKind = "shot" | "sheet";
const near = (a: number, b: number, tol = 0.01) => Math.abs(a / b - 1) <= tol;

/** offered by the picture's proportion (`aspect` = w/h): a camera's own 3:4 (either way) — a photo of a sheet; any other — a screenshot. The person can change it */
export const guessKind = (aspect: number): PlanKind => (near(aspect, 3 / 4) || near(aspect, 4 / 3) ? "sheet" : "shot");

/**
 * The «sheet» of a straight picture: the largest 3:4 or 4:3 (ARCH C) rectangle in its middle. The rectangle has the paper's own proportion, so
 * the straightening is one scale the same both ways — the whole picture, outside the rectangle too, comes out undistorted. (A sheet of the picture's
 * own proportion is not kept: the server and older phones know only the papers of the list — no new format, no migration.)
 */
export function shotSheet(aspect: number): { corners: Corners; paper: Paper; landscape: boolean } | null {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return null;
  const fit = (r: number) => { const w = Math.min(aspect, r); return { w: w / aspect, h: w / r }; }; // 0..1 of the picture, the rectangle's own w/h is r
  const [pw, ph] = PAPERS.archC;
  const port = fit(pw / ph);
  const land = fit(ph / pw);
  const landscape = land.w * land.h > port.w * port.h;
  const s = landscape ? land : port;
  const x0 = (1 - s.w) / 2, y0 = (1 - s.h) / 2;
  return { corners: [[x0, y0], [1 - x0, y0], [1 - x0, 1 - y0], [x0, 1 - y0]], paper: "archC", landscape };
}

/** a plan set as a screenshot (its corners are the ones `shotSheet` gives this picture): it opens for a change as it was set */
export function isShot(u: { corners: Corners; paper: Paper; landscape: boolean }, aspect: number): boolean {
  const s = shotSheet(aspect);
  if (!s || u.paper !== s.paper || u.landscape !== s.landscape) return false;
  return s.corners.every((p, i) => Math.abs(p[0] - u.corners[i]![0]) < 0.005 && Math.abs(p[1] - u.corners[i]![1]) < 0.005);
}
