/**
 * How a menu opens (DS А2, §14.2, #5132). Pure. From 820 it grows from `menuScale` to 1 out of the element it belongs to, with the
 * dissolve, on `easeOut` in `durFast`; the phone and reduced motion keep the dissolve alone.
 */
import { motion } from "@octo/design-tokens";

export const menuGrows = (wide: boolean, reduce: boolean): boolean => wide && !reduce;

/** the menu's size at `p` going 0 → 1 */
export function menuScaleAt(p: number): number {
  "worklet";
  return motion.menuScale + (1 - motion.menuScale) * p;
}

/** the point the menu grows out of: its side by the element (`rightAligned` — a value menu held by its right edge), its edge by it
 *  (`above` — it opened upward) */
export function menuOrigin(o: { rightAligned: boolean; anchorMid: number; menuMid: number; above: boolean }): `${"left" | "right"} ${"top" | "bottom"}` {
  return `${o.rightAligned || o.anchorMid > o.menuMid ? "right" : "left"} ${o.above ? "bottom" : "top"}`;
}
