import { createContext, useContext } from "react";
import { rhythm, space } from "@octo/design-tokens";

/** DS §11 п.17 (#4358): true inside a form block (`FieldGroup block`) — a field there draws no frame and no `in` plate of its own,
 *  its caption stands small over the value */
export const InBlockCtx = createContext(false);
export const useInBlock = () => useContext(InBlockCtx);

/** DS §11 п.17 (#4358, founder 14.12 «чтоб не было сверху пустоты»): a block stands `rhythm.blockGap` below what is above it (the
 *  screen's title, another block) — the form column already puts `space[3]` between its children (`Screen form`), the block adds the
 *  rest. Pure: the guard `test/formBlocks.test.ts` checks the sum */
export const FORM_COLUMN_GAP = space[3];
export const BLOCK_TOP = rhythm.blockGap - FORM_COLUMN_GAP;
