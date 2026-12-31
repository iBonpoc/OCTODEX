/**
 * What the canvas's plate says (#5149, DS §19а): the NEW gutters — their total when they are on more storeys than one, then each storey's; what only comes
 * off; the downspouts; the guard; the old gutters that come off (#5550) — all of them in one figure. Pure. The total is the sum of the exact lengths, rounded once (`gutterFeet`) — not of the rounded parts.
 */
import { guardFeet, runWork } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import type { Drawing } from "../geometry";
import { gutterFeet } from "./summary";

export type LegendRow = { key: "total" | "gutter" | "story" | "remove" | "downspout" | "guard" | "old"; ft: number; /** its storey */ story?: number; /** a gutter in it is measured on the photo (#3557): the figure is approximate */ about?: true };

export function legendRows(runs: Drawing["runs"], /** none — no downspout yet */ pipeFt?: number): LegendRow[] {
  const up = runs.filter((r) => runWork(r) !== "remove"), off = runs.filter((r) => runWork(r) === "remove"), guardFt = guardFeet(runs), old = runs.some((r) => runWork(r) === "replace") ? runs.filter((r) => runWork(r) !== "new") : [];
  const about = (rs: Drawing["runs"]) => (rs.some((r) => r.byPhoto) ? { about: true as const } : {});
  const levels = [...new Set(up.map((r) => storyOf(r.attrs.story)))].sort();
  const storeys = levels.map((n): LegendRow => {
    const on = up.filter((r) => storyOf(r.attrs.story) === n);
    return { key: levels.length > 1 ? "story" : "gutter", story: n, ft: gutterFeet({ runs: on }), ...about(on) };
  });
  return [
    ...(storeys.length > 1 ? [{ key: "total" as const, ft: gutterFeet({ runs: up }), ...about(up) }] : []),
    ...storeys,
    ...(off.length && !old.length ? [{ key: "remove" as const, ft: gutterFeet({ runs: off }), ...about(off) }] : []),
    ...(pipeFt === undefined ? [] : [{ key: "downspout" as const, ft: pipeFt }]),
    ...(guardFt ? [{ key: "guard" as const, ft: guardFt, ...about(runs.filter((r) => guardFeet([r]) > 0)) }] : []),
    ...(old.length ? [{ key: "old" as const, ft: gutterFeet({ runs: old }), ...about(old) }] : []),
  ];
}
