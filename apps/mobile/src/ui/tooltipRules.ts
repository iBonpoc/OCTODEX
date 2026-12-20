/**
 * The tooltip's rules (DS Б6, Н-51; #4864) — pure, tested in test/tooltip.test.ts.
 * Shown: a mouse hovered the control for `motion.tipDelayMs` (the timer is the hook's), or a keyboard focus is on it (at once), or — on a
 * touch screen — a long press asked for it (the canvas toolbar's old way). A phone has no hover: the mouse and the keyboard are not there.
 */
export type TipState = { hovered: boolean; focusedByKey: boolean; touched: boolean };

export function tipShows(device: "phone" | "tablet" | "desktop", s: TipState): boolean {
  if (s.touched) return true;
  if (device === "phone") return false;
  return s.hovered || s.focusedByKey;
}
