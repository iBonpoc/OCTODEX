import { component, nestedRadius, radius, rhythm, space } from "@octo/design-tokens";

/** DS §6.1а (#4045): the outer surfaces whose nested surfaces round by `nestedRadius(r, pad)` — their own radius and padding
 *  (the guard `nestedRadius.test.ts` checks each pair against DS). No RN here: the guard reads it in node. */
export const NEST_OUTERS = {
  /** `Card`: 22, `rhythm.cardPad` 16 → 6 */
  card: { r: radius.card, pad: rhythm.cardPad },
  /** `Card` straight on a sheet's glass (DS §6.1, #4120): its radius is the sheet's nested one (8); its hairline `bd` frame
   *  widens the gap to its nested ones — `nestedRadius(8, 16, 1)` → 4 (the floor) */
  cardOnSheet: { r: nestedRadius(component.sheetRadius, space[4]), pad: rhythm.cardPad, border: component.hairline },
  /** `Card inner`: 14 (or the outer's nested radius), `space[3]` 12 → 4 (the floor) */
  cardInner: { r: radius.inner, pad: space[3] },
  /** `Card record` (#4661, a list's record — `ListGroup separate`): 14, `space[3]` 12 → 4 (the floor), as `ListCard` */
  record: { r: radius.inner, pad: space[3] },
  /** `Sheet`: `component.sheetRadius` 24, `space[4]` 16 → 8 */
  sheet: { r: component.sheetRadius, pad: space[4] },
  /** the module input window `InputWindow` (a phone; from 820 it is the `Sheet`): 24, `space[4]` 16 → 8 */
  inputWindow: { r: component.sheetRadius, pad: space[4] },
  /** `ConfirmDialog`: 22, `space[5]` 20 → 4 (the floor) */
  dialog: { r: radius.card, pad: space[5] },
  /** `ListCard`: 14, `space[3]` 12 → 4 (the floor) */
  listCard: { r: radius.inner, pad: space[3] },
  /** `ListCard compact`: 12, `space[2]` 8 → 4 */
  listCardCompact: { r: radius.field, pad: space[2] },
} as const;
