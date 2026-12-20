import type { ViewStyle } from "react-native";
import { component } from "@octo/design-tokens";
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
