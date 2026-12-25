/**
 * What the canvas's plate says (#5149, DS §19а): the gutters of each storey, what only comes off, their total, the downspouts, the guard. Pure. The total is
 * the sum of the exact lengths, rounded once (`gutterFeet`) — not of the rounded parts: 155′ + 67′ may stand by «всего 223′».
 */
import { guardFeet, runWork } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import type { Drawing } from "../geometry";
import { gutterFeet } from "./summary";

export type LegendRow = { key: "total" | "gutter" | "story" | "remove" | "downspout" | "guard"; ft: number; /** its storey */ story?: number };

export function legendRows(runs: Drawing["runs"], /** none — no downspout yet */ pipeFt?: number): LegendRow[] {
  const up = runs.filter((r) => runWork(r) !== "remove"), off = runs.filter((r) => runWork(r) === "remove"), guardFt = guardFeet(runs);
  const levels = [...new Set(up.map((r) => storyOf(r.attrs.story)))].sort();
  const parts: LegendRow[] = [
    ...levels.map((n): LegendRow => ({ key: levels.length > 1 ? "story" : "gutter", story: n, ft: gutterFeet({ runs: up.filter((r) => storyOf(r.attrs.story) === n) }) })),
    ...(off.length ? [{ key: "remove" as const, ft: gutterFeet({ runs: off }) }] : []),
  ];
  return [
    ...(parts.length > 1 ? [{ key: "total" as const, ft: gutterFeet({ runs }) }] : []),
    ...parts,
    ...(pipeFt === undefined ? [] : [{ key: "downspout" as const, ft: pipeFt }]),
    ...(guardFt ? [{ key: "guard" as const, ft: guardFt }] : []),
  ];
}
