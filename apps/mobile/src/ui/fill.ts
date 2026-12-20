import type { ViewStyle } from "react-native";
import type { ThemeColors } from "@octo/design-tokens";

/**
 * «Выбранное» (DS «Выделение выбранного», #1306 → #4890, founder 20.12): the one look of a chosen segment, tab, chip, tile, day and
 * tool — the solid accent: `acc` fill, `onAcc` ink, the `accEdge` frame where the control has a hairline. One role, one place (#4710):
 * it is derived from `acc / onAcc / accEdge`, so a changed accent changes every chosen thing at once. No shadow, no check mark on a
 * tile. It is a separate role from the main action (`oneAccent.test.ts` counts only buttons). The unchosen: no fill, text `mut`.
 */
export function selectedColors(c: ThemeColors): { fill: string; on: string; edge: string } {
  return { fill: c.acc, on: c.onAcc, edge: c.accEdge };
}

export function fillStyle(c: ThemeColors): ViewStyle {
  return { backgroundColor: selectedColors(c).fill };
}

/** Ink of a chosen thing (text and icon on the fill). */
export function selectedInk(c: ThemeColors): string {
  return selectedColors(c).on;
}

/** Frame of a chosen thing where the control draws a hairline (the fill alone is < 3:1 to the ground — palette A). */
export function selectedEdge(c: ThemeColors): string {
  return selectedColors(c).edge;
}

/**
 * The same without any shadow — kept as its own name for a moving slider (Segmented's, the tab bar's pill, #1354): the chosen look
 * has no shadow now, so both are one fill.
 */
export function fillStyleFlat(c: ThemeColors): ViewStyle {
  return fillStyle(c);
}
