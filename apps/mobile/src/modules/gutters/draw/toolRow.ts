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

/**
 * A kind chosen in the row is the drawing's at once, on every width: the next one drawn is of it. With the window «Для новых …» open (the column of 820 / 1280) the window's draft
 * takes it too — its unsaved edits are counted from the drawing's own choice (`newDirty`), so the kind is not one of them and «Не сохранять» gives back the other rows only.
 * The kind both already have (`is`) writes nothing.
 */
export function kindChosen(held: { def: NewDefaults; draft: NewDefaults | null }, is: (nd: NewDefaults) => boolean, write: (nd: NewDefaults) => NewDefaults): { def: NewDefaults; draft: NewDefaults | null } | null {
  const one = (nd: NewDefaults) => (is(nd) ? nd : write(nd));
  if (is(held.def) && (!held.draft || is(held.draft))) return null;
  return { def: one(held.def), draft: held.draft && one(held.draft) };
}

/** the window's draft as it is (re)opened from the row: the open one goes on, none — from what the drawing uses now */
export const draftFor = (draft: NewDefaults | null, def: NewDefaults): NewDefaults => draft ?? def;
