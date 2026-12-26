/**
 * «Обвести по фото» — the math of the underlay (docs/specs/83-gutters-plan-photo-scale.md §5.1, #3557, 83-1). Pure.
 *  1. The sheet straightened (§3 №2): its four corners in the photo → a rectangle — a homography (a projective map, 8 unknowns,
 *     solved exactly from 4 point pairs).
 *  2. The rectangle's proportion is the PAPER's (§3 №6): one photo cannot tell how wide the sheet really is against how tall (the
 *     camera's angle squeezes one way), so the straightened sheet takes the proportion of the standard paper nearest to what was shot
 *     (Letter, Tabloid 11×17, ARCH C / D / E, A-sizes) — the person can pick another.
 *  3. The scale (§5.1 п.3): two points of a known length on the straightened sheet → inches of the house per unit of the sheet.
 * Every function refuses what cannot be (three corners in a line, corners crossed into a «figure eight» or mirrored, a point on the
 * camera's horizon, two points in one, a length of 0): `null`, never a wrong number.
 */
export type Pt = [number, number];
/** a 3×3 projective matrix, row by row, the last element 1 */
export type H = [number, number, number, number, number, number, number, number, number];

const EPS = 1e-9;
/** the least turn at a corner of the sheet (the sine, ≈ 0.6°; #3796): less is three corners on one line, whatever the units of the corners */
export const MIN_TURN = 0.01;

/** solve A·x = b (n×n) by Gaussian elimination with partial pivoting; singular — null */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < EPS) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/** twice the signed area of a triangle: 0 — the three points on one line */
const cross3 = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const finite = (p: Pt) => Number.isFinite(p[0]) && Number.isFinite(p[1]);

/**
 * Which way a quadrilateral goes round: 1 or -1 when it is convex (every turn the same way), 0 when it is not a convex quadrilateral —
 * three corners on a line, two in one place, the corners crossed into a «figure eight» or one corner pushed inside (a sheet of paper
 * is never any of those: the corners were put out of order).
 */
export function quadTurn(q: readonly [Pt, Pt, Pt, Pt]): 1 | -1 | 0 {
  if (!q.every(finite)) return 0;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!, d = q[(i + 2) % 4]!;
    const c = cross3(a, b, d);
    // the turn at b, by its angle and not in pixels (#3796): |a→b × b→d| / (|a→b|·|b→d|) is the sine of the turn — the same for corners
    // in photo pixels and in 0..1; a turn under MIN_TURN is a straight line, two corners in one place have no turn at all
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - b[0], d[1] - b[1]);
    if (!(len > 0) || Math.abs(c) < MIN_TURN * len) return 0;
    const s = c > 0 ? 1 : -1;
    if (sign && s !== sign) return 0;
    sign = s;
  }
  return sign as 1 | -1;
}

/**
 * The homography taking `from[i]` to `to[i]` (4 pairs). Both must be convex quadrilaterals going round the same way: three corners on
 * one line, a «figure eight», a corner pushed inside or the corners mirrored (the sheet would come out turned over) — null.
 */
export function homography(from: readonly [Pt, Pt, Pt, Pt], to: readonly [Pt, Pt, Pt, Pt]): H | null {
  const turn = quadTurn(from);
  if (!turn || quadTurn(to) !== turn) return null;
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!;
    const [u, v] = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? ([...h, 1] as H) : null;
}

/** the projective weight of a point: 0 — the point is on the camera's horizon (it goes to infinity); its sign tells the side */
export const weightAt = (h: H, p: Pt) => h[6] * p[0] + h[7] * p[1] + h[8];

/** a point through the homography; a point on the horizon or not a number — null */
export function apply(h: H, p: Pt): Pt | null {
  const w = weightAt(h, p);
  if (!(Math.abs(w) > EPS)) return null;
  const q: Pt = [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w];
  return finite(q) ? q : null;
}

/** the inverse homography (the straightened sheet back onto the photo, to draw the photo under the canvas); singular — null */
export function invert(h: H): H | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  const det = a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
  if (Math.abs(det) < EPS) return null;
  const m = [e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d].map((x) => x / det);
  // the inverse cannot be scaled to end in 1 (the sheet's corner (0, 0) comes from the photo's horizon) — no inverse, not a wrong one
  if (!(Math.abs(m[8]!) > EPS)) return null;
  const r = m.map((x) => x / m[8]!);
  return r.every(Number.isFinite) ? (r as H) : null;
}

/**
 * Standard sheets, width × height in inches (portrait); a landscape shot is the same sheet turned. Some share one proportion (A4 / A3 /
 * A1 — √2; ARCH C / ARCH E — 4:3): for the underlay that is the same thing — the size comes from the calibration, not from the paper —
 * so the nearest of them is offered and the others are named in `alike`. Coordinates in any unit: photo pixels or 0..1 (the checks are by angle and ratio, #3796).
 */
export const PAPERS = {
  letter: [8.5, 11],
  tabloid: [11, 17],
  archC: [18, 24],
  archD: [24, 36],
  archE: [36, 48],
  a4: [8.27, 11.69],
  a3: [11.69, 16.54],
  a1: [23.39, 33.11],
} as const satisfies Record<string, readonly [number, number]>;
export type Paper = keyof typeof PAPERS;

const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** two proportions closer than this are one proportion (A4 1.4136 / A3 1.4149 / A1 1.4156) */
const SAME_RATIO = 0.005;
const ratioOf = (k: Paper) => PAPERS[k][1] / PAPERS[k][0];

/**
 * The paper OFFERED for the shot sheet (corners in order: top-left, top-right, bottom-right, bottom-left): the ratio of the mean of
 * the opposite sides, compared turned so both are ≥ 1 — and whether the shot LOOKS landscape. Both are only offered: a steep shot lies
 * about the proportion and even about which side is longer (§3 №6, §5.1 п.2), so the person can change the paper and turn the sheet
 * (`straighten` takes both). `alike` — the papers of the same proportion as the one offered.
 */
export function nearestPaper(c: readonly [Pt, Pt, Pt, Pt]): { paper: Paper; landscape: boolean; alike: Paper[] } | null {
  // corners that are not a sheet (crossed, three on a line, two in one place) offer no paper — not «Letter» by default (#3796)
  if (!quadTurn(c)) return null;
  const w = (dist(c[0], c[1]) + dist(c[3], c[2])) / 2;
  const hgt = (dist(c[0], c[3]) + dist(c[1], c[2])) / 2;
  const landscape = w > hgt;
  const r = Math.max(w, hgt) / Math.max(Math.min(w, hgt), EPS);
  let best: Paper = "letter";
  for (const k of Object.keys(PAPERS) as Paper[]) {
    const [pw, ph] = PAPERS[k];
    if (Math.abs(ph / pw - r) < Math.abs(ratioOf(best) - r)) best = k;
  }
  const alike = (Object.keys(PAPERS) as Paper[]).filter((k) => k !== best && Math.abs(ratioOf(k) / ratioOf(best) - 1) < SAME_RATIO);
  return { paper: best, landscape, alike };
}

/**
 * The sheet straightened onto the paper the person chose, the way they chose (`landscape` — the person's, not guessed): the corners
 * (top-left, top-right, bottom-right, bottom-left, on screen — y down) go to a rectangle of the paper's size in inches of PAPER. The
 * photo → the sheet; null when the corners are not a convex quadrilateral in that order (crossed, mirrored, three on a line).
 * `front` — the side of the camera's horizon the sheet is on (the sign of the weight at its middle): a photo point on the other side
 * is not on the sheet's plane (`photoToCanvas` refuses it).
 */
export function straighten(c: readonly [Pt, Pt, Pt, Pt], paper: Paper, landscape: boolean): { h: H; size: Pt; front: 1 | -1 } | null {
  const [pw, ph] = PAPERS[paper];
  const [w, hgt] = landscape ? [ph, pw] : [pw, ph];
  const h = homography(c, [[0, 0], [w, 0], [w, hgt], [0, hgt]]);
  if (!h) return null;
  const mid: Pt = [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4];
  return { h, size: [w, hgt], front: weightAt(h, mid) > 0 ? 1 : -1 };
}

/** the least distance between the two calibration points, inches of paper: closer than that, a slip of the finger is the scale */
export const MIN_CALIBRATION_PAPER_IN = 0.25;

/**
 * The scale from two points on the straightened sheet and the real length between them: inches of the house per inch of paper.
 * Points too close or a length not above 0 — null (the window asks again).
 */
export function calibrate(a: Pt, b: Pt, lengthIn: number): number | null {
  if (!finite(a) || !finite(b)) return null;
  const d = dist(a, b);
  if (!(lengthIn > 0) || !Number.isFinite(lengthIn) || d < MIN_CALIBRATION_PAPER_IN) return null;
  return lengthIn / d;
}

/**
 * A point of the photo → a point of the canvas (inches of the house): straightened, then scaled. A point beyond the camera's horizon
 * (the other side from the sheet — the sky over a steep shot) or on it, or a scale that is not a number above 0 — null.
 */
export function photoToCanvas(s: { h: H; front: 1 | -1 }, scale: number, p: Pt): Pt | null {
  if (!(scale > 0) || !Number.isFinite(scale) || !(weightAt(s.h, p) * s.front > EPS)) return null;
  const q = apply(s.h, p);
  return q ? [q[0] * scale, q[1] * scale] : null;
}

/**
 * The underlay as kept with the measurement (`gutter_measurements.underlay`, spec 83 §5.2, §8 №5): the photo (a file of this
 * measurement), its four corners in the photo (top-left, top-right, bottom-right, bottom-left), the paper and how it lies, the
 * scale — two points on the straightened sheet (inches of paper) and the real length between them, inches — or none yet, how pale
 * (unset — `drawing.underlayOpacity`) and where the sheet's top-left corner lies on the canvas (inches of the house; unset — 0, 0).
 */
export interface Underlay {
  photoId: string;
  corners: [Pt, Pt, Pt, Pt];
  paper: Paper;
  landscape: boolean;
  scale: { a: Pt; b: Pt; lengthIn: number } | null;
  opacity?: number;
  at?: Pt;
  /** keys a newer version added (spec 83 §8 №5: the JSON grows without a migration) — kept and written back as they came (rule 16) */
  [more: string]: unknown;
}

const KNOWN = new Set(["photoId", "corners", "paper", "landscape", "scale", "opacity", "at"]);
/** the photo's id is a file id (the server's trigger casts it to uuid: anything else is refused there) */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the column's size cap (review of #4709): corners, scale and a few numbers are well under it; the keys of a newer version kept as they came are the only thing that can grow */
export const UNDERLAY_MAX_BYTES = 4096;
/** the underlay as the queue would carry it fits the cap (UTF-8 bytes of its JSON) */
export const underlayFits = (u: Underlay): boolean => {
  const json = JSON.stringify(u);
  return json !== undefined && new TextEncoder().encode(json).length <= UNDERLAY_MAX_BYTES;
};

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ptOf = (v: unknown): Pt | null => (Array.isArray(v) && v.length === 2 && finite(v as Pt) ? [v[0] as number, v[1] as number] : null);

/**
 * What was read (the server's column, the phone's copy, an op's payload) → an underlay that can be drawn, or null. The server keeps
 * only what holds the data together (a photo, four corners, a paper of the list); the numbers are checked here (spec 83 §5.2): corners
 * that are no sheet — no underlay; a scale that gives no number — no scale (calibrate again); an opacity or a place that is not
 * one — left out. Never a wrong number. Keys this version does not know are kept as they came (a newer phone's, rule 16).
 */
export function underlayFromJson(v: unknown): Underlay | null {
  if (!isRec(v) || typeof v.photoId !== "string" || !UUID.test(v.photoId)) return null;
  if (typeof v.paper !== "string" || !Object.prototype.hasOwnProperty.call(PAPERS, v.paper)) return null;
  if (!Array.isArray(v.corners) || v.corners.length !== 4) return null;
  const c = v.corners.map(ptOf);
  if (c.some((p) => !p)) return null;
  const corners = c as [Pt, Pt, Pt, Pt];
  if (!quadTurn(corners)) return null;
  const s = isRec(v.scale) ? v.scale : null;
  const a = s && ptOf(s.a);
  const b = s && ptOf(s.b);
  const lengthIn = s && typeof s.lengthIn === "number" ? s.lengthIn : NaN;
  const scale = a && b && calibrate(a, b, lengthIn) ? { a, b, lengthIn } : null;
  const opacity = typeof v.opacity === "number" && v.opacity >= 0 && v.opacity <= 1 ? v.opacity : undefined;
  const at = ptOf(v.at);
  const more = Object.fromEntries(Object.entries(v).filter(([k]) => !KNOWN.has(k)));
  return { ...more, photoId: v.photoId, corners, paper: v.paper as Paper, landscape: v.landscape === true, scale, ...(opacity !== undefined ? { opacity } : {}), ...(at ? { at } : {}) };
}
