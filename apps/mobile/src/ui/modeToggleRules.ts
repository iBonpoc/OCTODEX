import { component, nestedRadius, radius, size } from "@octo/design-tokens";

/**
 * #4416 (founder 15.12, iPhone: «Все тогл переключатели сделай что бы они были один сплошной хит бокс а не только сама точка что
 * переключается»): the press zone of `ModeToggle` (DS §8.7а) as pure math.
 * Before: each position had its own zone 44 high, placed absolutely past the track (30 high, the end ones 7 past its sides) — on iOS a
 * touch outside the parent's bounds never reaches a child, so only the strip inside the track answered («только сама точка»).
 * Now the toggle's own box IS the zone: the track's width (a cell per position — the totals row's one line needs it, `modeRowShape`)
 * and `hitMin` high, the track centred in it; the positions split the box with no gap and nothing outside it.
 */
export const toggleBox = (n: number): { w: number; h: number } => ({ w: component.modeToggle.cell * n, h: size.hitMin });

const { h, knob } = component.modeToggle;

/** #5349 (founder 25.12: «Давай делать квадратные»): the toggle's corners — the track as a segment (§2.2а), the knob concentric in it
 *  (the track's radius minus the gap between their edges). The plain switch `Toggle` stays round. */
export const toggleShape = { track: radius.segment, knob: nestedRadius(radius.segment, (h - knob) / 2) };

/** the position under a point of the box (x from the box's left edge): left / middle / right part; a point past an end is that end */
export function positionAt(x: number, n: number): number {
  if (n <= 1) return 0;
  const { cell } = component.modeToggle;
  return Math.min(n - 1, Math.max(0, Math.floor(x / cell)));
}

/**
 * Two positions (the tax «%» · «Выкл.») read and work as a switch (iOS UISwitch; crm-review of #4416, the founder: «один сплошной хит
 * бокс»): a press anywhere flips it — turning an old «по видам» tax off keeps its setting, turning it on asks «было / станет».
 * Three (the discount, the deposit «% · Выкл. · $») — a segmented control: the third under the finger, the chosen one changes nothing.
 */
export const flipsAnywhere = (n: number): boolean => n === 2;
