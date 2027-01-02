import { component, space } from "@octo/design-tokens";

/**
 * DS §8.7а (#2954: one line; #5571: two squares): how a totals
 * row (`ModeRow`) stands, by the row's width and that of its squares:
 * - `wide` — one line, the word a column `titleW` (the squares of the rows stand one under another), the field `fieldW`, the sum `sumW`;
 * - `line` — one line on a phone: the word takes what is left (≥ `titleMinW`, two lines at most), the field `fieldNarrowW`;
 * - `two` — nothing fits (a large font): «word · sum», under it the squares and the field.
 * Not measured yet (0) — `line` (a phone never jumps).
 */
export type ModeRowShape = "wide" | "line" | "two";
/** #5154: the value field grows with the phone's text size — a number is seen whole («10.875»); up to twice (a row of 390 holds no more) */
export const modeFieldScale = (fontScale: number): number => Math.min(2, Math.max(1, fontScale));
export function modeRowShape(rowW: number, pairW: number, fontScale = 1, /** the sum as it is drawn: a long one is never cut, the field gives way to it down to `fieldMinW` */ sumNow = 0): ModeRowShape {
  const k = modeFieldScale(fontScale);
  const g = 3 * space[2];
  const { titleW, fieldW, sumW, titleMinW, fieldNarrowW, fieldMinW, sumMinW } = component.modeRow;
  if (rowW <= 0 || pairW <= 0) return "line";
  if (rowW >= titleW + pairW + fieldW * k + Math.max(sumW, sumNow) + g) return "wide";
  if (rowW >= titleMinW + pairW + Math.max(fieldNarrowW * k + sumMinW, fieldMinW * k + sumNow) + g) return "line";
  return "two";
}
