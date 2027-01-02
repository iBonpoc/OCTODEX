/**
 * #4794 (founder 19.12: «она показывает куда она станет, но врёт — показывает сильно большое место, хотя панель в два раза меньше»): the dashed frame
 * shown while the toolbar is carried is the toolbar's OWN rectangle where it will stand when let go — its size (the cells it has) and its place
 * (the same as the layout gives it), not the whole edge. One pure rule, no React: a unit test reads it, and the e2e compares it with the real plate.
 *
 * The plate: padding `space[2]` and the hairline around, cells in a line with `space[1]` between. A cell is `hit` (44) across and along; the grip
 * is `grip` (`iconMd`) along the line. Carried at a side, the plate is a column (the same cells, turned).
 */
import { component, size, space } from "@octo/design-tokens";
import type { ToolbarPlace } from "../canvas/localStore";

export interface PlateBox {
  /** the plate as a row (at the bottom / top / lying) */
  row: { w: number; h: number };
  /** the plate as a column (at a side) */
  col: { w: number; h: number };
}

/** the storey cell's width before it is measured (the row stretched at 390 never shows it natural): «Эт 1» as the app says it, measured e2e 4794 */
export const STORY_CELL_FALLBACK = 44;

/** the tools of the plate (look, the aim, the pencil, downspout, storey, undo, redo) before the grip; the storey's cell is the wide one (its word «Эт 1») */
const TOOLS = 7;

/**
 * Both shapes of the plate, from what its cells measure (measured on the phone, e2e 4794): a cell is `hit` wide, the storey's one `storyW`
 * (its word makes it wider) and `dockBtn` high; the grip is `iconMd` along the line and `hit` across it. A row is as high as the grip (`hit`); a
 * column is as wide as the widest cell. `lookW` — the look cell with its word beside the eye (#5521), in a row only. `grip` — it is seen (820 / 1280).
 */
export function plateBox(storyW: number = size.hitMin, lookW: number = size.hitMin, grip = true): PlateBox {
  const frame = 2 * (space[2] + component.hairline);
  // the grip is one more in the line (TOOLS gaps); a phone shows none (#5523): its row is as high as the cells
  const gaps = (grip ? TOOLS : TOOLS - 1) * space[1], end = grip ? size.iconMd : 0;
  const story = Math.max(size.hitMin, storyW);
  return {
    row: { w: frame + gaps + (TOOLS - 2) * size.hitMin + Math.max(size.hitMin, lookW) + story + end, h: frame + (grip ? size.hitMin : component.dockBtn) },
    col: { w: frame + story, h: frame + gaps + TOOLS * component.dockBtn + end },
  };
}

export interface DropArea {
  /** the window */
  w: number;
  h: number;
  /** the safe-area insets */
  l: number;
  r: number;
  b: number;
  /** the width the right-hand panel takes (wide screens), 0 without */
  panelSide: number;
  /** the header's bottom edge (the plate stuck to the top stands under it) */
  headerBottom: number;
  /** the phone on its side: the toolbar is a row beside the chips at the bottom, left unless put on the right */
  flat: boolean;
  /** 390 at the bottom / top: the row takes the whole width */
  stretch: boolean;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** where the plate stands (and how big it is) once let go at `place` — the frame's rectangle, window coordinates */
export function dropFrame(place: ToolbarPlace, box: PlateBox, a: DropArea): Rect {
  const gap = space[3];
  const colLeft = a.l + gap;
  const colRight = a.w - a.r - gap - a.panelSide;
  const baseline = a.h - a.b - gap; // the bottom column's bottom edge
  const row = box.row;
  const col = box.col;
  if (a.flat) {
    // a row at the bottom, left (right when put there): the chips come beside it
    const left = place === "right" ? colRight - row.w : colLeft;
    return { left, top: baseline - row.h, width: row.w, height: row.h };
  }
  if (place === "left") return { left: colLeft, top: baseline - col.h, width: col.w, height: col.h };
  if (place === "right") return { left: colRight - col.w, top: baseline - col.h, width: col.w, height: col.h };
  const width = a.stretch ? colRight - colLeft : row.w;
  const left = a.stretch ? colLeft : colLeft + (colRight - colLeft - row.w) / 2;
  if (place === "top") return { left, top: a.headerBottom + space[2], width, height: row.h };
  return { left, top: baseline - row.h, width, height: row.h };
}
