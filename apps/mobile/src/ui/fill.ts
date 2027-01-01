import type { ViewStyle } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import type { ThemeColors } from "@octo/design-tokens";

/**
 * «Выбранное» (DS «Выделение выбранного», #1306 → #4890, founder 20.12, variant «Е»): the one look of a chosen segment, tab, chip, tile,
 * day and tool — the background is NOT changed (no fill, no shadow, no check on a tile); a frame `component.selectedBorder` 2 in `acc`,
 * the word 600 `ink`; on the light theme an outer 1 `accEdge` edge (the yellow alone is almost lost on a light ground). One role, one
 * place (#4710). It is not the main action: that one stays the yellow FILL (`oneAccent.test.ts` counts buttons).
 * The unchosen: no frame (the control's own hairline), text `mut`.
 */
export function selectedFrame(c: ThemeColors): ViewStyle {
  // on the light theme `accText` is the darkened yellow; on the dark one it equals `acc`
  const light = c.accText !== c.acc;
  return {
    borderWidth: component.selectedBorder,
    borderColor: c.acc,
    ...(light ? ({ boxShadow: `0 0 0 ${component.hairline}px ${c.accEdge}` } as ViewStyle) : null),
  };
}

/** The chosen look as a style to spread over a control (name kept: every consumer already calls it). */
export function fillStyle(c: ThemeColors): ViewStyle {
  return selectedFrame(c);
}

/** For a moving slider (Segmented's pill, #1354): the same frame, no shadow of its own. */
export function fillStyleFlat(c: ThemeColors): ViewStyle {
  return selectedFrame(c);
}

/**
 * A chosen row of a list (#5562, founder 31.12, question 69): «Выбранное» frame and a `CheckMark` at the right — one of many and
 * several alike, no squares, no circles. The unchosen row keeps the frame's width, unseen: the row does not jump.
 */
export function chosenRow(c: ThemeColors, on: boolean, r: number): ViewStyle {
  return on ? { ...selectedFrame(c), borderRadius: r } : { borderWidth: component.selectedBorder, borderColor: "transparent", borderRadius: r };
}

/** `chosenRow` for a row that stands at its block's edge (no side field of its own): the frame steps out, the words stay put */
export function chosenBleed(c: ThemeColors, on: boolean): ViewStyle {
  return { ...chosenRow(c, on, radius.tab), marginHorizontal: -space[2], paddingHorizontal: space[2] - component.selectedBorder };
}
