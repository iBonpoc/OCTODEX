/**
 * «Чертёж по фото» — the math of the underlay (docs/specs/83-gutters-plan-photo-scale.md §5.1, #3557, 83-1). Pure.
 *  1. The sheet straightened (§3 №2): its four corners in the photo → a rectangle — a homography (a projective map, 8 unknowns,
 *     solved exactly from 4 point pairs).
 *  2. The rectangle's proportion is the PAPER's (§3 №6): one photo cannot tell how wide the sheet really is against how tall (the
 *     camera's angle squeezes one way), so the straightened sheet takes the proportion of the standard paper nearest to what was shot
 *     (Letter, Tabloid 11×17, ARCH C / D / E, A-sizes) — the person can pick another.
 *  3. The scale (§5.1 п.3): two points of a known length on the straightened sheet → inches of the house per unit of the sheet.
 * Every function refuses what cannot be (three corners in a line, two points in one, a length of 0): `null`, never a wrong number.
 */
export type Pt = [number, number];
/** a 3×3 projective matrix, row by row, the last element 1 */
export type H = [number, number, number, number, number, number, number, number, number];

const EPS = 1e-9;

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

/**
 * The homography taking `from[i]` to `to[i]` (4 pairs). Corners that do not make a quadrilateral (any three on one line) — null.
 */
export function homography(from: readonly [Pt, Pt, Pt, Pt], to: readonly [Pt, Pt, Pt, Pt]): H | null {
  for (const q of [from, to]) {
    for (let i = 0; i < 4; i++) if (Math.abs(cross3(q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!)) < EPS) return null;
  }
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

/** a point through the homography */
export function apply(h: H, p: Pt): Pt {
  const w = h[6] * p[0] + h[7] * p[1] + h[8];
  return [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w];
}

/** the inverse homography (the straightened sheet back onto the photo, to draw the photo under the canvas); singular — null */
export function invert(h: H): H | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  const det = a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
  if (Math.abs(det) < EPS) return null;
  const m = [e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d].map((x) => x / det);
  return m.map((x) => x / m[8]!) as H;
}

/** standard sheets, width × height in inches (portrait); a landscape shot is the same sheet turned */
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

/**
 * The paper nearest to the shot sheet (corners in order: top-left, top-right, bottom-right, bottom-left): the ratio of the mean
 * of the opposite sides, compared turned so both are ≥ 1 — and whether the shot is landscape.
 */
export function nearestPaper(c: readonly [Pt, Pt, Pt, Pt]): { paper: Paper; landscape: boolean } {
  const w = (dist(c[0], c[1]) + dist(c[3], c[2])) / 2;
  const hgt = (dist(c[0], c[3]) + dist(c[1], c[2])) / 2;
  const landscape = w > hgt;
  const r = Math.max(w, hgt) / Math.max(Math.min(w, hgt), EPS);
  let best: Paper = "letter";
  for (const k of Object.keys(PAPERS) as Paper[]) {
    const [pw, ph] = PAPERS[k];
    if (Math.abs(ph / pw - r) < Math.abs(PAPERS[best][1] / PAPERS[best][0] - r)) best = k;
  }
  return { paper: best, landscape };
}

/**
 * The sheet straightened onto its paper: the corners (top-left, top-right, bottom-right, bottom-left) go to a rectangle of the
 * paper's size in inches of PAPER (landscape — turned). The photo → the sheet; null when the corners are not a quadrilateral.
 */
export function straighten(c: readonly [Pt, Pt, Pt, Pt], paper: Paper, landscape: boolean): { h: H; size: Pt } | null {
  const [pw, ph] = PAPERS[paper];
  const [w, hgt] = landscape ? [ph, pw] : [pw, ph];
  const h = homography(c, [[0, 0], [w, 0], [w, hgt], [0, hgt]]);
  return h ? { h, size: [w, hgt] } : null;
}

/** the least distance between the two calibration points, inches of paper: closer than that, a slip of the finger is the scale */
export const MIN_CALIBRATION_PAPER_IN = 0.25;

/**
 * The scale from two points on the straightened sheet and the real length between them: inches of the house per inch of paper.
 * Points too close or a length not above 0 — null (the window asks again).
 */
export function calibrate(a: Pt, b: Pt, lengthIn: number): number | null {
  const d = dist(a, b);
  if (!(lengthIn > 0) || !Number.isFinite(lengthIn) || d < MIN_CALIBRATION_PAPER_IN) return null;
  return lengthIn / d;
}

/** a point of the photo → a point of the canvas (inches of the house): straightened, then scaled */
export const photoToCanvas = (h: H, scale: number, p: Pt): Pt => {
  const q = apply(h, p);
  return [q[0] * scale, q[1] * scale];
};
