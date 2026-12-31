/**
 * #5559: the rules of the row folded out in the canvas toolbar (`Toolbar fold`) — no React: test/toolbarFold.test.ts.
 * The row of kinds is about the NEW gutters / downspouts: what is picked on the drawing is let go as it opens; the storeys' row is about what is picked.
 */
import type { NewDefaults } from "../canvas/toolDefaults";

export type FoldKind = "line" | "ds" | "story";

/** a press on a tool: put on, or — already in use — its kinds fold out */
export const toolPressed = (now: string, tool: "line" | "ds"): "pick" | "unfold" => (now === tool ? "unfold" : "pick");

/** something was picked on the drawing or let go: does the open row stand? */
export const foldStands = (fold: FoldKind | null, picked: boolean): boolean => fold !== null && fold !== "story" && !picked;

/** a kind chosen in the row: the one already chosen writes nothing; with the window «Для новых …» open (the column of a wide screen) it goes into the window's draft — what was
 *  changed there is kept, «Сохранить» is still to be pressed; else the drawing's own choice */
export function kindChosen(same: boolean, held: { def: NewDefaults; draft: NewDefaults | null }, write: (nd: NewDefaults) => NewDefaults): { draft: NewDefaults } | { def: NewDefaults } | null {
  if (same) return null;
  return held.draft ? { draft: write(held.draft) } : { def: write(held.def) };
}

/** the window's draft as it is (re)opened from the row: the open one goes on, none — from what the drawing uses now */
export const draftFor = (draft: NewDefaults | null, def: NewDefaults): NewDefaults => draft ?? def;
