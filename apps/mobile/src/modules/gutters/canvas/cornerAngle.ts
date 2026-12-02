/**
 * The corner's angle measured on site (spec 77 §4.1–4.2, #3429, founder 02.12: «как я его могу на объекте высчитать»).
 * The angle between the walls θ: by an angle finder (as typed), by marks on the walls (one length L from the corner along each
 * wall and the distance c between the marks: θ = 2·arcsin(c / 2L)), or by three sides (`angleFromTriangle`). An outside corner is
 * measured from the extension of one wall — the marks then give the turn φ, and θ = 180° − φ. Each piece is cut at φ / 2.
 * Degrees to 0.1° — the measure is kept as taken (`cornerDeg`), never rounded by the drawing.
 */

/** a measured angle is trusted while the drawing's own angle is within this many degrees of it — plus what rounding the drawing's
 *  points to whole inches can do to the shorter gutter (`cornerTolDeg`); further off — the corner was redrawn by hand, the drawing wins */
export const CORNER_DEG_TOL = 2;
/** the drawing's rounding: the far end moves up to ~0.71″ (half an inch each way) — atan(0.71 / length) — on a 12″ gutter ~3.4° (review PR-1 №1) */
export const cornerTolDeg = (shorterIn: number) => CORNER_DEG_TOL + (Math.atan(0.75 / Math.max(shorterIn, 1)) * 180) / Math.PI;

/** to 0.1° */
export const deg1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The angle between the walls from marks: `legIn` along each wall from the corner, `chordIn` between the marks. `outside` — the
 * marks were on the extension of one wall and on the other wall (an outside corner): they give the turn, the angle is 180° − it.
 * A triangle that does not close (chord ≥ 2·leg, nothing typed) — null.
 */
export function angleFromMarks(legIn: number, chordIn: number, outside = false): number | null {
  if (!(legIn > 0 && chordIn > 0) || chordIn >= 2 * legIn) return null;
  const a = (2 * Math.asin(chordIn / (2 * legIn)) * 180) / Math.PI;
  const theta = outside ? 180 - a : a;
  return theta >= 20 && theta <= 180 ? deg1(theta) : null;
}

/** the cut of each piece (the saw, the gutter's back against the fence): half the turn, 180° − θ over 2, to 0.1° */
export const cutDeg = (angleDeg: number): number => deg1((180 - angleDeg) / 2);
