/**
 * Which of the engine's parts are measured by a gutter read off a photo (#3557, review of #5363 №2): their feet are approximate and every document says «≈».
 * The feet of a gutter's stock and of its guard; a count of hangers or caps is no length. Pure.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { DrawnRun } from "./geometry";

const STOCK = ["profile", "size", "material", "gauge", "color"] as const;
const SECTIONS: ReadonlySet<string> = new Set(["gutter", "guards"]);

/** a value the gutter or the part does not name is the engine's default and does not tell them apart */
export function aboutOf(runs: readonly Pick<DrawnRun, "byPhoto" | "attrs">[]): (p: PartQty) => boolean {
  const near = runs.filter((r) => r.byPhoto);
  return (p) =>
    p.unit === "ft" && SECTIONS.has(p.section) &&
    near.some((r) => STOCK.every((k) => p.attrs[k] === undefined || r.attrs[k] === undefined || String(r.attrs[k]) === p.attrs[k]));
}
