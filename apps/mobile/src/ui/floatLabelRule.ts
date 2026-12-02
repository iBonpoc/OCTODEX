/**
 * The floating label of a field (#3430; founder 02.12, #3478: «подпись поля уезжает вверх делаем»; sample
 * https://library.aimran.es/blocks/floating-label-input). Pure rules (DS §11 п.5): where the label stands and whether the example
 * (the placeholder) shows. Unit-tested in test/floatLabelRule.test.ts.
 */
import { component } from "@octo/design-tokens";

export type FloatState = { focused: boolean; hasValue: boolean; hasAffix?: boolean };

/** the label is up when the field has the focus, holds a value (typed, pasted, autofilled) or shows a unit «$» / «%» */
export const labelUp = (s: FloatState): boolean => s.focused || s.hasValue || !!s.hasAffix;

/** the example shows only in a focused empty field, under the raised label — at rest it is not there, so it never reads as a value (#3429) */
export const showExample = (s: FloatState): boolean => s.focused && !s.hasValue;

/** the field's height: 52 on a phone, 48 wide (a multi-line one grows with its text) */
export const floatHeight = (wide: boolean): number => (wide ? component.floatField.h : component.floatField.phone);

/**
 * Where the label stands, as a move from its place at rest: at rest it is centred on the first line (`restTop`); up it is
 * `labelTop` from the frame's top at `labelScale` (a transform, not a font change: no layout jump).
 */
export function labelPose(up: boolean, restTop: number): { y: number; scale: number } {
  const f = component.floatField;
  return up ? { y: f.labelTop - restTop, scale: f.labelScale } : { y: 0, scale: 1 };
}

/** the label's top at rest: one line centred in a one-line field, the first line's place in a multi-line one */
export function restTop(height: number, line: number, multi: boolean, padTop: number): number {
  return multi ? padTop : Math.round((height - line) / 2);
}

/** the text's own top padding: under the raised label (its top + its height at scale) and a hair of air */
export function textTop(line: number): number {
  const f = component.floatField;
  return f.labelTop + Math.ceil(line * f.labelScale);
}
