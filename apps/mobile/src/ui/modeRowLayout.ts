import { component, space } from "@octo/design-tokens";

/**
 * DS §8.7а (#2954, founder 26.11: «депозит, маленький переключатель… текстовое поле 10% и итоговая сумма» — one line): how a totals
 * row (`ModeRow`) stands, by the row's width and the toggle's:
 * - `wide` — one line, the word a column `titleW` (the toggles of the rows stand one under another), the field `fieldW`, the sum `sumW`;
 * - `line` — one line on a phone: the word takes what is left (≥ `titleMinW`, two lines at most), the field `fieldNarrowW`;
 * - `two` — nothing fits (a large font): «word · sum», under it the toggle and the field.
 * Not measured yet (0) — `line` (a phone never jumps).
 */
export type ModeRowShape = "wide" | "line" | "two";
/** #5154: the value field grows with the phone's text size — a number is seen whole («10.875»); up to twice (a row of 390 holds no more) */
export const modeFieldScale = (fontScale: number): number => Math.min(2, Math.max(1, fontScale));
export function modeRowShape(rowW: number, toggleW: number, fontScale = 1): ModeRowShape {
  const k = modeFieldScale(fontScale);
  const g = 3 * space[2];
  const { titleW, fieldW, sumW } = component.modeRow;
  const { titleMinW, fieldNarrowW, sumMinW } = component.modeToggle;
  if (rowW <= 0 || toggleW <= 0) return "line";
  if (rowW >= titleW + toggleW + fieldW * k + sumW + g) return "wide";
  if (rowW >= titleMinW + toggleW + fieldNarrowW * k + sumMinW + g) return "line";
  return "two";
}
