import { component, font, size, space } from "@octo/design-tokens";

/**
 * The geometry of a long menu (DS А2, #1164). Pure, so it is tested by its numbers: how high the list is, and where it
 * scrolls to so the chosen row is in view.
 */

/** the list's height: its rows (and the lines between groups), but no more than `maxRows` (the last one half — it scrolls), and never more than the window leaves */
export function menuListHeight(o: { count: number; rowH: number; maxRows: number; room: number; pad: number; titleH: number; extra?: number }): number {
  // `extra` — what the rows do not count: the lines between groups (#2448: a menu of 5 rows with a line scrolled by the line's height,
  // and its last item, «Удалить», stood half out of sight)
  const x = o.extra ?? 0;
  return Math.max(0, Math.min(o.count * o.rowH + x, o.maxRows * o.rowH + x, o.room - o.pad * 2 - o.titleH));
}

/** where to scroll so the row at `rowY` is in the middle of the window; a list that fits does not scroll; never past the ends */
export function menuScrollTo(o: { rowY: number; rowH: number; viewH: number; contentH: number }): number {
  if (o.contentH <= o.viewH) return 0;
  return Math.max(0, Math.min(o.rowY - (o.viewH - o.rowH) / 2, o.contentH - o.viewH));
}

/**
 * Where a value menu stands (DS §9б.4, #2412): as wide as its words between `minW` and `maxW`. A field at least `maxW` wide — the
 * menu's right edge on the field's right edge (iOS pop-up); a narrower field — the menu starts at the field's left edge, but never
 * past the window's edges.
 */
export function fitMenuPlace(o: { x: number; w: number; winW: number; minW: number; maxW: number; edgeL: number; edgeR: number }): { left?: number; right?: number; minWidth: number; maxWidth: number } {
  if (o.w >= o.maxW) return { right: Math.max(o.edgeR, o.winW - (o.x + o.w)), minWidth: o.minW, maxWidth: o.maxW };
  return { left: Math.max(o.edgeL, Math.min(o.x, o.winW - o.edgeR - o.maxW)), minWidth: o.minW, maxWidth: o.maxW };
}

/**
 * How wide a value menu at its field may grow (DS §9б.4): as its words, up to `select.menuMaxW` 280; a menu of PEOPLE (rows with an
 * avatar — `PeopleField`) grows up to the field's own width, so a long name is not cut «…» (review #3710: 390 and 1280).
 */
export function fitMenuMaxW(o: { fieldW: number; people: boolean }): number {
  return o.people ? Math.max(component.select.menuMaxW, o.fieldW) : component.select.menuMaxW;
}

/** more than `maxItems`, a picture or a line under the name make a list, not a menu (DS §9б.1 п.6); long names — the place that
 *  knows its words says `list` (a count of letters would flip with the language and the data) */
export function opensList(items: { label?: string; leading?: unknown; subtitle?: string }[], maxItems: number): boolean {
  return items.length > maxItems || items.some((i) => !!i.leading || !!i.subtitle);
}

/**
 * Review 27.11 (#2935 п.5): an action menu («⋯») is `menuW` wide, wider by its longest label up to `select.menuMaxW` — the words of
 * an item stand on one line where they can (RU «Разложить по типам» wrapped at 240). The label's width is estimated as in `ButtonPair`
 * (`pair.charEm` of the body size per character); the row's chrome — the sides `space[4]`, the check column and the icon `iconMd`, two gaps `space[2]`.
 */
export function actionMenuWidth(labels: readonly string[]): number {
  const longest = Math.max(0, ...labels.map((l) => l.length));
  const chrome = space[4] * 2 + size.iconMd * 2 + space[2] * 2;
  const words = Math.ceil(longest * component.pair.charEm * font.size.body);
  return Math.min(component.select.menuMaxW, Math.max(component.menuW, words + chrome));
}
