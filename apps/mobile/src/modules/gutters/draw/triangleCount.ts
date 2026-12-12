/**
 * «Посчитать угол» from the first tap (founder 09.11, #696: «с первого раза не считает, окно сворачивается… надо два
 * раза нажимать»). On an iPhone the first tap after typing C may only put the number keyboard away (the sheet drops,
 * the tap misses the button) — so the triangle also counts itself when the keyboard goes, once C is typed and these
 * three lengths were not counted yet. Pure: what to count, and whether the keyboard's going should count.
 */
export interface Len { ft: string; inch: string; /** the fraction of the inch in sixteenths (#3071: a fraction, as the length window has it — not «0.125») */ e16?: number }

/** the three lengths as one key — the same lengths are counted once */
export const triKey = (a: Len, b: Len, c: Len) => [a, b, c].map((x) => `${x.ft.trim()}'${x.inch.trim()}+${x.e16 ?? 0}`).join("|");

/** a length in inches as the triangle's fields: whole feet, whole inches and sixteenths (11.97″ is a foot, never «12″») */
export function lenFields(n: number): Required<Len> {
  const q = Math.round(n * 16);
  const rest = q % (12 * 16);
  return { ft: String(Math.floor(q / (12 * 16))), inch: String(Math.floor(rest / 16)), e16: rest % 16 };
}

/** the keyboard went: count when C has a number and these lengths are new (a bad triangle says so, like the button) */
export function countOnKeyboardHide(a: Len, b: Len, c: Len, lastKey: string | null): boolean {
  if (!/\d/.test(c.ft + c.inch)) return false;
  return triKey(a, b, c) !== lastKey;
}

/**
 * «Как мерили» (spec 77 §4.1, #3442): the three ways to measure the corner on site, one result — the angle between the walls θ.
 * - `marks` (default): one length L from the corner along each wall (3 ft by default), `c` between the marks — θ = 2·arcsin(c / 2L);
 * - `tri`: a and b along the walls (3 ft by default, not the whole gutter) and `c` between their ends — the law of cosines;
 * - `finder`: θ as an angle finder reads it, to 0.1°.
 * An outside corner is measured from the extension of wall A (marks and triangle alike): what they give is the turn, θ = 180° − it.
 * null — the lengths make no triangle, or θ is out of 20°…180° (the window says so; the angle does not change).
 */
export type Way = "marks" | "tri" | "finder";
export const WAYS: readonly Way[] = ["marks", "tri", "finder"];
/** the marks' and the legs' length by default, inches (spec 77 §4.1: «по умолчанию 3 ft»; the example L = 36″) */
export const MARK_IN = 36;

export function measuredAngle(m: { way: Way; outside: boolean; a?: number | null; b?: number | null; c?: number | null; deg?: number | null }): number | null {
  const ok = (th: number | null) => (th !== null && th >= 20 && th <= 180 ? Math.round(th * 10) / 10 : null);
  if (m.way === "finder") return m.deg != null && Number.isFinite(m.deg) ? ok(m.deg) : null;
  const a = m.a ?? 0, c = m.c ?? 0, b = m.way === "marks" ? a : (m.b ?? 0);
  if (!(a > 0 && b > 0 && c > 0)) return null;
  const cos = (a * a + b * b - c * c) / (2 * a * b);
  if (!(cos > -1 && cos < 1)) return null;
  const legs = (Math.acos(cos) * 180) / Math.PI;
  return ok(m.outside ? 180 - legs : legs);
}

/** an angle as typed («87.3», «87,3», «87°») — degrees, or null */
export function degIn(s: string): number | null {
  const v = Number(s.replace(",", ".").replace(/[°\s]/g, ""));
  return s.trim() && Number.isFinite(v) ? v : null;
}
