/**
 * How a sheet comes in (DS Б1, §14.2, #5132). Pure: the look for `enter` going 1 → 0. The phone sheet rises from its own height
 * below the bottom edge — not from the window's: a low sheet used to spend more than half of its time outside the screen. The
 * centred window (from 820) comes from under the window's bottom edge. Until its height is known (`enter` = 1) nothing is drawn,
 * so the content never flashes at its place. Reduced motion: it dissolves in place in `durFast`.
 */
import { motion } from "@octo/design-tokens";

/** the way in: a slide on `easeOut`; reduced motion — a dissolve that the system setting must not skip (`always`) */
export function sheetEntrance(reduce: boolean): { duration: number; curve: readonly [number, number, number, number]; always: boolean } {
  return { duration: reduce ? motion.durFast : motion.durSlow, curve: motion.easeOut, always: reduce };
}

/** how far down the panel stands at `enter` (1 — out of sight, 0 — in place) */
export function enterShift(enter: number, height: number, winH: number, wide: boolean, reduce: boolean): number {
  "worklet";
  if (reduce) return 0;
  // the height is not known yet: the whole window — surely out of sight
  if (height <= 0) return enter * winH;
  return enter * (wide ? (winH + height) / 2 : height);
}

/** the panel's opacity at `enter`: hidden until it starts, whole on its way; reduced motion — the dissolve itself */
export function enterOpacity(enter: number, reduce: boolean): number {
  "worklet";
  if (reduce) return 1 - enter;
  return enter >= 1 ? 0 : 1;
}
