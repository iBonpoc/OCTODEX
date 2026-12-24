import { createContext } from "react";
import { font, rhythm, space } from "@octo/design-tokens";
import { labelOverhang } from "./floatLabelRule";

/** DS §11 п.17 (#4358, founder 14.12 «чтоб не было сверху пустоты»): a block stands `rhythm.blockGap` below what is above it (the
 *  screen's title, another block) — the form column already puts `space[3]` between its children (`Screen form`), the block adds the
 *  rest. Pure: the guard `test/formBlocks.test.ts` checks the sum */
export const FORM_COLUMN_GAP = space[3];
/** the gap of the column the block stands in: `Screen form` — `FORM_COLUMN_GAP`, `EditorScreen` — `EDITOR_COLUMN_GAP` (its own,
 *  shared with the forms not moved yet); the column tells it (`ColumnGapCtx`), the block adds the rest up to `rhythm.blockGap` */
export const EDITOR_COLUMN_GAP = space[3];
export const ColumnGapCtx = createContext<number>(FORM_COLUMN_GAP);
export const blockTop = (columnGap: number) => Math.max(0, rhythm.blockGap - columnGap);
export const BLOCK_TOP = blockTop(FORM_COLUMN_GAP);
/** #5113: a block's fields keep room above their frames for the raised label, so the fields stand that much farther apart — and so
 *  does a block from what is above it: else its title reads as the previous field's */
export const FIELD_ROOM = labelOverhang(Math.round(font.size.input * font.lineHeight.body));
