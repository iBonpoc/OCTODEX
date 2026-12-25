import { component, rhythm, space } from "@octo/design-tokens";

/**
 * The card's bottom bar (#4692, SPEC «Вёрстка шаблона»): Call · Text · Route — `component.cardBar.side` wide each, `space[2]` apart —
 * and the yellow main takes the rest of the row inside the screen's sides (`rhythm.screen`). Pure: `CardBar` measures its width
 * and asks here. 390 → 390 − 2·16 − 3·44 − 3·8 = 202 (the sides are icons alone: the main step's words stand in one line).
 * `width` 0 / undefined — not measured yet: no main width (the row's flex lays it out until the measure comes).
 */
export function cardBarMainWidth(width: number | undefined, sideCount: number, hasMain = true): number | undefined {
  if (!width || !hasMain) return undefined;
  const sides = sideCount * component.cardBar.side + sideCount * space[2];
  return Math.max(0, width - 2 * rhythm.screen - sides);
}
