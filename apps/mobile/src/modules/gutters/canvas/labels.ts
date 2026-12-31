/** Boxes, segments and the width of words, screen pixels: what the layout of the drawing's words stands on (signLabels.ts, #5521). Pure. */
export interface Box { x0: number; y0: number; x1: number; y1: number }

/** how many times the words were laid out, for the speed tests (a count does not depend on the machine): a frame of a drag is one (#5149) */
export const work = { layouts: 0, /** the places tried for the words (signLabels.ts) */ tries: 0 };
export const overlaps = (p: Box, q: Box) => p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;

/** the part of the segment a–b inside the box (Liang–Barsky, as `segmentHitsBox`); none — null (a broken point too) */
export function clipSegment(a: [number, number], b: [number, number], q: Box): [[number, number], [number, number]] | null {
  if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) return null;
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, d] of [[a[0] - q.x0, -dx], [q.x1 - a[0], dx], [a[1] - q.y0, -dy], [q.y1 - a[1], dy]] as const) {
    if (d === 0) {
      if (p < 0) return null;
    } else {
      const r = p / d;
      if (d < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  if (t0 > t1) return null;
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

/** does the segment a–b cross the box (Liang–Barsky)? */
export function segmentHitsBox(a: readonly [number, number], b: readonly [number, number], q: Box): boolean {
  // (most of what is asked is far off: a sheet of 40 gutters asks a million times)
  if ((a[0] < q.x0 && b[0] < q.x0) || (a[0] > q.x1 && b[0] > q.x1) || (a[1] < q.y0 && b[1] < q.y0) || (a[1] > q.y1 && b[1] > q.y1)) return false;
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, d] of [[a[0] - q.x0, -dx], [q.x1 - a[0], dx], [a[1] - q.y0, -dy], [q.y1 - a[1], dy]] as const) {
    if (d === 0) {
      if (p < 0) return false;
    } else {
      const r = p / d;
      if (d < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

/** do two segments cross? */
export function crosses(p: readonly [number, number], q: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): boolean {
  if (Math.max(p[0], q[0]) < Math.min(a[0], b[0]) || Math.max(a[0], b[0]) < Math.min(p[0], q[0]) || Math.max(p[1], q[1]) < Math.min(a[1], b[1]) || Math.max(a[1], b[1]) < Math.min(p[1], q[1])) return false;
  const o = (u: readonly [number, number], v: readonly [number, number], w: readonly [number, number]) => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]));
  return o(p, q, a) * o(p, q, b) <= 0 && o(a, b, p) * o(a, b, q) <= 0 && (o(p, q, a) !== 0 || o(p, q, b) !== 0);
}

/** an estimate of a label's width without measuring text: tabular digits of the app font ≈ 0.6 em */
export const labelWidth = (text: string, fontSize: number, padX: number) => Math.ceil(text.length * fontSize * 0.6) + padX * 2;


/** the same by the letters (Inter): a figure, a capital, a small letter, a thin sign — a label is as wide as what it says, so it finds room beside its
 *  own line (#5149); a little over the drawn width, never under (e2e 5149 measures it) */
const EM: readonly [RegExp, number][] = [[/[\s·.,:′'’°]/, 0.34], [/[″"]/, 0.5], [/[№MWШЩЖЮ]/, 1.04], [/[A-ZА-Я#]/, 0.76], [/[шщжюmw]/, 0.92]];
export const textWidth = (text: string, fontSize: number, padX: number) => Math.ceil([...text].reduce((n, ch) => n + (EM.find(([r]) => r.test(ch))?.[1] ?? 0.65), 0) * fontSize) + padX * 2;
