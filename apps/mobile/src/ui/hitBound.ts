import { createContext } from "react";
import type { Insets } from "react-native";

/** #5029: two small controls side by side (a title's «⌄» and «?», 8 apart): their 44 zones met and the later one took the edge
 *  of the other. The owner of the pair says how far each zone may go towards its neighbour — half the gap; what is cut there goes
 *  to the other side, so the zone is as wide as before (44) */
export type HitBoundSides = { left?: number; right?: number };
export const HitBound = createContext<HitBoundSides>({});

export function boundSlop(slop: Insets, bound?: HitBoundSides): Insets {
  const { left = 0, right = 0 } = slop;
  const cutLeft = Math.max(0, left - (bound?.left ?? Infinity));
  const cutRight = Math.max(0, right - (bound?.right ?? Infinity));
  return { ...slop, left: left - cutLeft + cutRight, right: right - cutRight + cutLeft };
}
