import { component, font, layout, space } from "@octo/design-tokens";

/**
 * Two side by side when they fit (founder 21.11.2026, #2350: «в стиле компакт… если две кнопки в столбик — я бы сделал две кнопки
 * в ряд. Также и селекторы… дата, время… горизонтально в ряд, если помещаются»; DS §7.4). Pure: the components (`ButtonPair`,
 * `FieldRow`) only measure their width and ask here.
 */

/** `words` — a wide column (≥ `layout.formMax`, 820/1280): the buttons stand in one row, each as wide as its words, from the left
 *  (#2995, layout review 27.11: «Напомнить про смету» / «Начать выезд | В пути» were stretched to 1144 / 568) */
export type PairLayout = "row" | "column" | "words";

/** the width a button label takes in one line: the padding, the icon with its gap, the characters (`component.pair.charEm` of the font) */
export function buttonNeed(label: string, icon: boolean): number {
  return space[4] * 2 + (icon ? component.button.glyph + space[2] : 0) + Math.ceil(label.length * font.size.button * component.pair.charEm);
}

/**
 * Two buttons stand in a row (halves, `space[2]` apart) when there are exactly two, each label is short (≤ `pair.labelMax`
 * characters) and, once the width is known, each fits its half in one line. Otherwise (three, a long label, a narrow screen) — a column.
 * `width` 0 / undefined — not measured yet: the labels alone decide (the measure corrects it right after the first layout).
 */
export function buttonPairLayout(buttons: readonly { label: string; icon?: boolean }[], width?: number, opts?: { fill?: boolean }): PairLayout {
  // `fill` (DS §12.13.0 п.4, #4020): a pair that is the whole width on every width — the summary's steps; never «by words»
  if (!opts?.fill && width && width >= layout.formMax && buttons.length <= 2 && buttons.reduce((n, b) => n + buttonNeed(b.label, !!b.icon), 0) + space[2] * (buttons.length - 1) <= width) return "words";
  if (buttons.length !== 2) return "column";
  if (buttons.some((b) => b.label.length > component.pair.labelMax)) return "column";
  if (!width) return "row";
  const half = (width - space[2]) / 2;
  return buttons.every((b) => buttonNeed(b.label, !!b.icon) <= half) ? "row" : "column";
}

/**
 * #5372, `ButtonPair keepRow` — never a column, decided by the WIDTH alone (`buttonNeed`), not by `labelMax`: a wide column
 * (≥ `layout.formMax`) where both fit — by their words (#2995); both fit their halves — a row with the icons; else `wrap`: halves,
 * the words in two lines. Not measured yet — a row.
 */
export function keptPairLayout(buttons: readonly { label: string; icon?: boolean }[], width?: number): "row" | "words" | "wrap" {
  if (!width) return "row";
  const need = buttons.map((b) => buttonNeed(b.label, !!b.icon));
  if (width >= layout.formMax && need.reduce((a, b) => a + b, 0) + space[2] * (need.length - 1) <= width) return "words";
  // two or three equal shares (`ButtonPair first`, #5374)
  return need.every((n) => n <= (width - space[2] * (need.length - 1)) / need.length) ? "row" : "wrap";
}

/**
 * #5562 (founder 31.12, DS Б9): the words of a `Banner` — always the two equal halves across the whole card, never «by words»
 * on a wide column. A bigger system text (≥ `buttonRow.twoRowsFromScale`, DS §4.3) — a column; a label longer than its half at
 * the usual text — `wrap` (two lines, as `keepRow`). Not measured yet — a row.
 */
export function halvesLayout(buttons: readonly { label: string; icon?: boolean }[], width?: number, fontScale = 1): "row" | "column" | "wrap" {
  if (buttons.length < 2 || fontScale >= component.buttonRow.twoRowsFromScale) return "column";
  if (!width) return "row";
  const half = (width - space[2] * (buttons.length - 1)) / buttons.length;
  // the halves have the small side padding (`space[2]`, not the lone button's `space[4]`)
  return buttons.every((b) => buttonNeed(b.label, !!b.icon) - (space[4] - space[2]) * 2 <= half) ? "row" : "wrap";
}

/**
 * #4015 PR 5: the labels a pair is laid out by — the second's own, or the longest of the place's possible seconds (`layoutLabels`),
 * so a pair whose second changes with the place («Подписать здесь» ↔ «Смета») keeps one layout and nothing under it moves.
 */
export function pairLabels<B extends { label: string }>(buttons: readonly B[], layoutLabels?: readonly string[]): B[] {
  if (!layoutLabels?.length || buttons.length < 2) return [...buttons];
  const widest = [buttons[1].label, ...layoutLabels].reduce((a, b) => (b.length > a.length ? b : a));
  return buttons.map((b, i) => (i === 1 ? { ...b, label: widest } : b));
}

/**
 * #3647, DS §7.3 «Порядок в паре» (HIG «Alerts») and §7.4: in a row (halves or by words) the `second` stands on the LEFT and the
 * `main` on the RIGHT — as ActionBar, the thumb's side; in the column the `main` is on top. The round icon (`ButtonPair icon`) is
 * always at the row's end, after the `main`. Two equals (`equal`: both of one variant, e.g. the 2 × 2 «＋ Позиция · ＋ Раздел» /
 * «Каталог · Шаблон» of the estimate, DS §8.2а) have no preferred one — they keep the reading order, `main` first.
 */
export function pairOrder(how: PairLayout, equal = false): readonly ("main" | "second")[] {
  return how === "column" || equal ? ["main", "second"] : ["second", "main"];
}

/**
 * #3151: before its width is measured (0) a pair of buttons is laid out by the labels alone, and on 820 / 1280 it changes to «words»
 * ~40 ms later (onLayout) — a press in between landed where no button stood any more. Until measured the pair is not shown and
 * takes no press; once measured it is drawn where it stays.
 */
export function pairShell(width: number | undefined): { opacity?: number; pointerEvents?: "none"; hidden: boolean } {
  return width ? { hidden: false } : { opacity: 0, pointerEvents: "none", hidden: true };
}

/**
 * A pair of fields (a date and a time, «с — по», a quantity and a unit) stands in a row when the width holds `count` fields of at
 * least `pair.fieldMin` with `space[2]` between them; a narrow screen keeps the column. Not measured yet — a row (the phone of 390
 * holds two).
 */
export function fieldRowLayout(width: number | undefined, count = 2, fontScale = 1): PairLayout {
  if (count < 2) return "column";
  if (!width) return "row";
  // the phone's bigger text takes more room: what fitted a row goes into a column
  return width >= count * component.pair.fieldMin * Math.max(1, fontScale) + (count - 1) * space[2] ? "row" : "column";
}
