import { createContext } from "react";
import type { Insets } from "react-native";

/** #5029: two small controls side by side (a title's «⌄» and «?», 8 apart): their 44 zones met and the later one took the edge
 *  of the other. The owner of the pair says how far each zone may go towards its neighbour — half the gap */
export type HitBoundSides = { left?: number; right?: number };
export const HitBound = createContext<HitBoundSides>({});

export function boundSlop(slop: Insets, bound?: HitBoundSides): Insets {
  return { ...slop, left: Math.min(slop.left ?? 0, bound?.left ?? Infinity), right: Math.min(slop.right ?? 0, bound?.right ?? Infinity) };
}
