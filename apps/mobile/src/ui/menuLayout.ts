import { component, font, size, space } from "@octo/design-tokens";
import { STAT_ONE_COLUMN_SCALE } from "./statTileLogic";

/**
 * The geometry of a long menu (DS А2, #1164). Pure, so it is tested by its numbers: how high the list is, and where it
 * scrolls to so the chosen row is in view.
 */

/** the list's height: its rows (and the lines between groups), but no more than `maxRows` (the last one half — it scrolls), and never more than the window leaves */
export function menuListHeight(o: { count: number; rowH: number; maxRows: number; room: number; pad: number; titleH: number; extra?: number; content?: number }): number {
  // `extra` — what the rows do not count: the lines between groups (#2448: a menu of 5 rows with a line scrolled by the line's height,
  // and its last item, «Удалить», stood half out of sight)
  const x = o.extra ?? 0;
  // `content` — the rows as drawn: with a large system text they are taller than `rowH`; it counts only for a menu shown whole
  const rows = o.maxRows >= o.count ? Math.max(o.count * o.rowH + x, o.content ?? 0) : Math.min(o.count * o.rowH, o.maxRows * o.rowH) + x;
  return Math.max(0, Math.min(rows, o.room - o.pad * 2 - o.titleH));
}

/** how many rows a menu shows before it scrolls: commands («⋯», a status) — all of them while the window has room, the last one is
 *  often the dangerous one and is never half hidden (#5151); a menu of values — `menuMaxRows`, the chosen one is scrolled to */
export function menuRowsShown(count: number, command: boolean): number {
  return command ? count : component.menuMaxRows;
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

/** the big system text (iOS Dynamic Type, Android font scale) from which a menu is a sheet-list (DS Б0 «Общие правила»; one number
 *  with the stat tiles' one column and `StatusMenu`) */
export const MENU_BIG_TEXT = STAT_ONE_COLUMN_SCALE;

/** how a value field opens (DS §9б.1, А2, Б0; #3635): `menu` — at the field; `sheet` — a sheet-list `fit` (`ChoiceList`, a tap
 *  chooses and closes); `picker` — the list with pictures, groups or the search (`PickerSheet`) */
export type SelectWay = "menu" | "sheet" | "picker";

/**
 * One rule for every value menu (DS Б0 «Общие правила», А2, §9б.1 п.6; founder «да» 02.12.2026, #3429; #3635):
 * - a menu holds at most `select.menuMaxItems` (6) items — every row seen whole (`menuMaxRows` 6,5);
 * - more, or the big system text (`fontScale` ≥ 1,35) — the same items as a sheet-list `fit` with a check on the right;
 * - from `select.searchFrom` (13) — the search on top (`large`); a picture, a sample, a line under the name, a group of its own
 *   (`top`) or the place's `list` — the list that draws them (`PickerSheet`).
 */
export function selectWay(
  items: readonly { label?: string; leading?: unknown; subtitle?: string; top?: boolean }[],
  o: { fontScale?: number; list?: boolean; maxItems?: number } = {},
): SelectWay {
  const max = o.maxItems ?? component.select.menuMaxItems;
  const rich = !!o.list || items.some((i) => (!!i.leading && !(typeof i.leading === "object" && "mark" in i.leading)) || !!i.subtitle);
  if (!rich && items.length <= max && (o.fontScale ?? 1) < MENU_BIG_TEXT) return "menu";
  if (rich || items.length >= component.select.searchFrom || items.some((i) => !!i.top)) return "picker";
  return "sheet";
}

/** where a sheet's body scrolls so the chosen row of a list is in its middle (the sheet opens at the chosen, as the menu did, А2):
 *  the rows are of one height — the list's `listH` over `count`; `listY` — the list's place in the body; never past the ends */
export function sheetRowScroll(o: { index: number; count: number; listY: number; listH: number; viewH: number; contentH: number }): number {
  if (o.index < 0 || o.count <= 0) return 0;
  const rowH = o.listH / o.count;
  return menuScrollTo({ rowY: o.listY + o.index * rowH, rowH, viewH: o.viewH, contentH: o.contentH });
}
