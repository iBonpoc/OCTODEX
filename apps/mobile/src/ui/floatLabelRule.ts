/**
 * The floating label of a field (#3430; founder 02.12, #3478: «подпись поля уезжает вверх делаем»; «делаем 44», «смещение должно
 * уходить за поле»; sample https://library.aimran.es/blocks/floating-label-input). At rest the label is inside the field; on focus or
 * with a value it goes onto the frame's top line, smaller, and the frame is cut under it (an «outlined» field). Pure rules (DS §11 п.5),
 * unit-tested in test/floatLabelRule.test.ts.
 */
import { component, type ThemeColors } from "@octo/design-tokens";

/**
 * The frame of a field (#5562, founder 31.12, question 73): with the cursor in it (or opened by a press) — the theme colour `focus`,
 * `focusW` wide; an error or an attention frame (`toned`) wins and stays as it is.
 */
export function fieldFrame(c: ThemeColors, here: boolean, toned?: string): { color: string; width: number } {
  if (toned) return { color: toned, width: component.hairline };
  return here ? { color: c.focus, width: component.floatField.focusW } : { color: c.bdField, width: component.hairline };
}

export type FloatState = { focused: boolean; hasValue: boolean; hasAffix?: boolean };

/** the label is up when the field has the focus, holds a value (typed, pasted, autofilled) or shows a unit «$» / «%» */
export const labelUp = (s: FloatState): boolean => s.focused || s.hasValue || !!s.hasAffix;

/**
 * The example (the placeholder) of a field with a floating label shows only while the field is empty AND has the focus — the label has
 * moved onto the frame and the example says what to type (founder 26.12, #5481: «пусть переезжает… мы в текстовом поле тогда сможем
 * сделать больше описания, что туда вписать»). Without the focus an empty field holds its label only, a «$» / «%» field too: a grey
 * example at rest reads as a value typed in (#3429). An example that only repeats the label is not shown.
 */
export const showExample = (s: FloatState, example?: string, label?: string): boolean => {
  const same = (x?: string) => (x ?? "").trim().toLocaleLowerCase();
  return s.focused && !s.hasValue && !!same(example) && same(example) !== same(label);
};

/** the label's top at rest: one line centred in a one-line field, the first line's place in a multi-line one */
export function restTop(height: number, line: number, multi: boolean, padTop: number): number {
  return multi ? padTop : Math.round((height - line) / 2);
}

/**
 * Up: the label (scaled from its left top corner) is centred on the frame's top line (y = 0) and starts at the frame's left padding
 * (an icon at its left stays inside: `iconShift` is how far right of the padding the label rests).
 */
export function labelPose(up: boolean, rest: number, line: number, iconShift = 0): { x: number; y: number; scale: number } {
  if (!up) return { x: 0, y: 0, scale: 1 };
  const s = component.floatField.labelScale;
  return { x: -iconShift, y: -rest - (line * s) / 2, scale: s };
}

/** #3760: how far a raised label stands above the frame (half its scaled line) — the room a float field keeps above itself */
export function labelOverhang(line: number): number {
  return Math.ceil((line * component.floatField.labelScale) / 2);
}

/** the cut in the top line under a raised label: from `x` (the label's left) for its scaled width, `notchPad` of air each side */
export function notch(x: number, labelW: number): { from: number; to: number } {
  const f = component.floatField;
  return { from: x - f.notchPad, to: x + labelW * f.labelScale + f.notchPad };
}

/**
 * The frame as one path: a rounded rectangle `w × h` of corner `r` drawn with a stroke `sw` (inset by half of it), with the top line
 * cut from `gap.from` to `gap.to` (no gap — a closed frame).
 */
export function framePath(w: number, h: number, r: number, sw: number, gap?: { from: number; to: number }): string {
  const i = sw / 2;
  const L = i, T = i, R = w - i, B = h - i;
  const rr = Math.max(0, Math.min(r - i, (R - L) / 2, (B - T) / 2));
  const f = (n: number) => Math.round(n * 100) / 100;
  const g = gap && gap.to > gap.from ? { from: Math.max(L + rr, gap.from), to: Math.min(R - rr, gap.to) } : null;
  const start = g ? g.to : L + rr;
  const parts = [
    `M${f(start)} ${f(T)}`,
    `H${f(R - rr)}`,
    `A${f(rr)} ${f(rr)} 0 0 1 ${f(R)} ${f(T + rr)}`,
    `V${f(B - rr)}`,
    `A${f(rr)} ${f(rr)} 0 0 1 ${f(R - rr)} ${f(B)}`,
    `H${f(L + rr)}`,
    `A${f(rr)} ${f(rr)} 0 0 1 ${f(L)} ${f(B - rr)}`,
    `V${f(T + rr)}`,
    `A${f(rr)} ${f(rr)} 0 0 1 ${f(L + rr)} ${f(T)}`,
  ];
  parts.push(g ? `H${f(g.from)}` : "Z");
  return parts.join(" ");
}

/**
 * #3760 wave 1 (DS §11 п.5): does a caption over a field go INSIDE it? Yes when the caption holds one element, and that element is a
 * text field that can float (`TextField`, or a field built on it — `MoneyField`, `PctField`, registered by `registerFloatField`), and
 * it is not the one big value of a sheet (`big`). Anything else — chips, a select, a date,
 * a stepper, a row, a field wrapped in a `View`, several children — keeps the caption above it.
 */
export function floatsInside(children: unknown, floatTypes: ReadonlySet<unknown>): boolean {
  if (children === null || typeof children !== "object" || Array.isArray(children)) return false;
  const el = children as { type?: unknown; props?: Record<string, unknown> };
  if (!floatTypes.has(el.type)) return false;
  const p = el.props ?? {};
  return !p.big;
}

export const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1);

/** #5065: narrow fields side by side say what is wrong under the whole row — the words name their field: «Депозит: не больше 100 %» */
export const namedError = (label: string, words: string) => `${label}: ${lowerFirst(words)}`;
