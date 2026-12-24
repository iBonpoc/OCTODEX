/**
 * How a sheet comes in (DS Б1, §14.2, #5132). Pure: the look for `enter` going 1 → 0. The phone sheet rises from its own height
 * below the bottom edge — not from the window's: a low sheet used to spend more than half of its time outside the screen. The
 * centred window (from 820) does not ride: it dissolves in at its place over `durBase` and shrinks from `alertScale` to 1. Until
 * the phone sheet's height is known (`enter` = 1) nothing is drawn, so the content never flashes at its place. Reduced motion: it
 * only dissolves, in `durFast`.
 */
import { motion } from "@octo/design-tokens";

/** the way in on `easeOut`; reduced motion — a dissolve that the system setting must not skip (`always`) */
export function sheetEntrance(reduce: boolean, wide: boolean): { duration: number; curve: readonly [number, number, number, number]; always: boolean } {
  return { duration: reduce ? motion.durFast : wide ? motion.durBase : motion.durSlow, curve: motion.easeOut, always: reduce };
}

/** how far down the panel stands at `enter` (1 — out of sight, 0 — in place) */
export function enterShift(enter: number, height: number, winH: number, wide: boolean, reduce: boolean): number {
  "worklet";
  if (reduce || wide) return 0;
  // the height is not known yet: the whole window — surely out of sight
  if (height <= 0) return enter * winH;
  return enter * height;
}

/** the centred window's size at `enter`: from `alertScale` to 1; the phone sheet and reduced motion — never */
export function enterScale(enter: number, wide: boolean, reduce: boolean): number {
  "worklet";
  return wide && !reduce ? 1 + (motion.alertScale - 1) * enter : 1;
}

/** the panel's opacity at `enter`: the dissolve itself (from 820, or reduced motion); else hidden until it starts, whole on its way */
export function enterOpacity(enter: number, reduce: boolean, wide = false): number {
  "worklet";
  if (reduce || wide) return 1 - enter;
  return enter >= 1 ? 0 : 1;
}
