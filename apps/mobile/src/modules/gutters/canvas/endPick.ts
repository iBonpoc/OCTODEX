/**
 * A cap picked on its own (#1855, founder 16.11: «выбираю End Cap и нажимаю удалить — удаляется весь желоб… надо нажимать на
 * end cap и удалять её одну»). A tap on a free end with a cap picks that end; 🗑 then takes the cap off (the end stays a free
 * end «без заглушки», as its sheet's row does) and the gutter stays. Pure: the canvas screen keeps the picked end.
 */
import { findCorners, runEnds, sameStory, type Drawing } from "../geometry";
import type { Lift } from "./edit";

export type PickedEnd = { id: string; end: 0 | 1 } | null;

/** the end has a cap now: a free end (not a corner, not butted to another gutter) and not set «без заглушки» */
export function hasCap(d: Pick<Drawing, "runs">, id: string, end: 0 | 1): boolean {
  const r = d.runs.find((x) => x.id === id);
  if (!r || r.noCap?.[end]) return false;
  return runEnds(d, findCorners(d))[id]?.[end]?.kind === "cap";
}

/** a free end — with its cap or without: not a corner, not butted to another gutter; it is picked by itself (#5521) */
export function isFreeEnd(d: Pick<Drawing, "runs">, id: string, end: 0 | 1): boolean {
  const r = d.runs.find((x) => x.id === id), found = findCorners(d);
  return !!r && !found.some((c) => c.runs.some((x) => x.id === id && x.end === end)) && (!!r.noCap?.[end] || runEnds(d, found)[id]?.[end]?.kind === "cap");
}

/** an end the finger can pull: free, with its cap or without, and no other gutter standing right at it (a straight joint is not pulled apart: a line goes on from it) */
export function canPull(d: Pick<Drawing, "runs">, id: string, end: 0 | 1): boolean {
  const r = d.runs.find((x) => x.id === id);
  if (!r || !isFreeEnd(d, id, end)) return false;
  const p = end ? r.b : r.a, near = (q: readonly [number, number]) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= 1;
  return hasCap(d, id, end) || !d.runs.some((o) => o.id !== id && sameStory(o, r) && (near(o.a) || near(o.b)));
}

/** what is the picked one once `x` is taken by a hold: an end is picked itself, not left on what was picked before (🗑 took the old end's cap off instead of the gutter) */
export const endOfLift = (x: Lift): PickedEnd => (x.kind === "end" ? { id: x.id, end: x.end } : null);

/** the end that is picked itself: of what is picked, and still free — pulled to another gutter it is a corner now, and its gutter is the picked one */
export const endPickedOf = (d: Pick<Drawing, "runs">, selected: string | null, end: PickedEnd): PickedEnd => (end && end.id === selected && isFreeEnd(d, end.id, end.end) ? end : null);

/** a hold took the corner (or the joint of three) that is picked already: it stays the picked one, not one of its gutters (🗑 took the gutter away instead of the corner apart) */
export function holdsCorner(d: Pick<Drawing, "runs">, x: Lift, picked: string | null): boolean {
  if (!picked || (x.kind !== "corner" && x.kind !== "joint")) return false;
  if (x.kind === "corner") return x.cornerId === picked;
  const c = findCorners(d).find((q) => q.id === picked);
  return !!c && Math.hypot(c.at[0] - x.at[0], c.at[1] - x.at[1]) <= 1;
}

/** what 🗑 removes: the picked end's cap (none on it — nothing: the end is picked, not its gutter), else the picked element (a gutter, a downspout), else nothing */
export function deleteTarget(d: Pick<Drawing, "runs">, selected: string | null, end: PickedEnd): { kind: "cap"; id: string; end: 0 | 1 } | { kind: "element"; id: string } | null {
  if (!selected) return null;
  if (end && end.id === selected && hasCap(d, end.id, end.end)) return { kind: "cap", id: end.id, end: end.end };
  if (end && end.id === selected && isFreeEnd(d, end.id, end.end)) return null;
  return { kind: "element", id: selected };
}
