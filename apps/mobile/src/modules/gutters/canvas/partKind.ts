/**
 * The parts of a drawing and what is done to them (#5149, 24.12.2026; the founder: «Я хочу на плане и чтобы и на 3д чтобы как-то элементы отличались по цвету»):
 * one answer for all who draw them. The colour of a part is one table — `themes[t].drawing.part`; a gutter and its
 * end caps have their storey's — `drawing.story`, with the word «эт 2». Only what the drawing really holds: a downspout knows HOW MANY elbows and offsets it
 * has, not where they are. Pure.
 */
import { dsFittings, type ElbowRules } from "./attrs";
import { drawnLengthIn, guardInches, type DrawnDownspout, type DrawnRun } from "../geometry";

/** `new` — goes up; `replace` — goes up and the old one comes off; `remove` — only comes off. «Stays as it is» is not in the drawing's data */
export type PartWork = "new" | "replace" | "remove";

export const runWork = (r: Pick<DrawnRun, "attrs">): PartWork => (r.attrs.install === false ? "remove" : r.attrs.tearOff ? "replace" : "new");
/** a downspout of a gutter that only comes off comes off with it */
export const dsWork = (d: Pick<DrawnDownspout, "install" | "tearOff">, run?: Pick<DrawnRun, "attrs">): PartWork =>
  d.install === false || (run && runWork(run) === "remove") ? "remove" : d.tearOff ? "replace" : "new";

/** how many elbows — bought or bent on site — and offsets go up with a downspout, as the estimate counts them; an outlet alone, a Rain Chain and an old pipe have none */
export function fittingsOf(d: DrawnDownspout, run?: Pick<DrawnRun, "attrs">, rules?: ElbowRules): { elbows: number; offsets: number } {
  if (d.outletOnly || d.chain || dsWork(d, run) === "remove") return { elbows: 0, offsets: 0 };
  const all = dsFittings(d, rules);
  const n = (what: "elbow" | "bend" | "offset") => all.reduce((s, f) => s + (f.what === what ? f.qty : 0), 0);
  return { elbows: n("elbow") + n("bend"), offsets: n("offset") };
}

type Line = Pick<DrawnRun, "a" | "b" | "lengthIn">;
const lengthOf = (r: Line) => r.lengthIn ?? drawnLengthIn(r);
/** the part of a gutter under a gutter guard, 0…1 from its start: the drawing holds the covered inches, not where they lie. 0 — no guard */
export function guardShare(r: Line & Pick<DrawnRun, "attrs">): number {
  const g = guardInches(r);
  if (typeof g !== "number" || !(g > 0) || runWork(r) === "remove") return 0;
  return Math.min(1, g / (lengthOf(r) || 1));
}
/** the feet of the gutters under a guard, whole */
export const guardFeet = (runs: readonly DrawnRun[]): number => Math.round(runs.reduce((s, r) => s + guardShare(r) * lengthOf(r), 0) / 12);
