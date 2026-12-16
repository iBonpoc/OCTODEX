/**
 * #4497 (founder 16.12, #4495: «каждая позиция — отдельная карточка»; DS §8.3а): the estimate editor's rows — each LINE is a card
 * of its own (all four corners, its own ground), a gap `rhythm.cardGap` between two lines in a row; a section's title (and «Без
 * раздела») stands over its cards with its own top margin, as before. Pure: the screen gives the card's edge and the gap.
 */
import type { ViewStyle } from "react-native";

type Row = { type: string };

/** the look of a row: a line — the card's edge with all four corners; a title (not the first row) — its top margin */
export function rowCardLook(r: Row, i: number, edge: (first: boolean, last: boolean) => ViewStyle, titleGap: number): ViewStyle | undefined {
  // the gap over a group's title is the title row's own top margin — the whole row (with its «⠿») moves down, so the handle stands on
  // the title's line (design review: «ручка выше „⋯“»); the drag measures a row by what it draws
  if (r.type !== "line") return i > 0 && r.type === "section" ? { marginTop: titleGap } : undefined;
  return edge(true, true);
}

/** the transparent gap over a line's card: only between two lines (the first line under a title — the title's own gap) */
export function rowCardGap(view: readonly Row[], r: Row, i: number, gap: number): number {
  return r.type === "line" && view[i - 1]?.type === "line" ? gap : 0;
}
