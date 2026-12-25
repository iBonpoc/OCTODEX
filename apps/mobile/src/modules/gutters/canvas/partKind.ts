/**
 * The parts of a drawing and what is done to them (#5149, 24.12.2026; the founder: «Я хочу на плане и чтобы и на 3д чтобы как-то элементы отличались по цвету»):
 * one answer for the plan and for the volume. The colour of a part is one table — `themes[t].drawing.part`; a gutter and its
 * end caps have their storey's — `drawing.story`, with the word «эт 2». Only what the drawing really holds: a downspout knows HOW MANY elbows and offsets it
 * has, not where they are. Pure.
 */
import { dsFittings, type ElbowRules } from "./attrs";
import { drawnLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";

/** `new` — goes up; `replace` — goes up and the old one comes off; `remove` — only comes off. «Stays as it is» is not in the drawing's data */
export type PartWork = "new" | "replace" | "remove";

export const runWork = (r: Pick<DrawnRun, "attrs">): PartWork => (r.attrs.install === false ? "remove" : r.attrs.tearOff ? "replace" : "new");
/** a downspout of a gutter that only comes off comes off with it */
export const dsWork = (d: Pick<DrawnDownspout, "install" | "tearOff">, run?: Pick<DrawnRun, "attrs">): PartWork =>
  d.install === false || (run && runWork(run) === "remove") ? "remove" : d.tearOff ? "replace" : "new";

/** how many elbows and offsets go up with a downspout, as the estimate counts them; an outlet alone, a Rain Chain and an old pipe have none */
export function fittingsOf(d: DrawnDownspout, run?: Pick<DrawnRun, "attrs">, rules?: ElbowRules): { elbows: number; offsets: number } {
  if (d.outletOnly || d.chain || dsWork(d, run) === "remove") return { elbows: 0, offsets: 0 };
  const all = dsFittings(d, rules);
  const n = (what: "elbow" | "offset") => all.reduce((s, f) => s + (f.what === what ? f.qty : 0), 0);
  return { elbows: n("elbow"), offsets: n("offset") };
}

type Line = Pick<DrawnRun, "a" | "b" | "lengthIn">;
const lengthOf = (r: Line) => r.lengthIn ?? drawnLengthIn(r);
/** the part of a gutter under a gutter guard, 0…1 from its start: the drawing holds the covered inches, not where they lie. 0 — no guard */
export function guardShare(r: Line & Pick<DrawnRun, "attrs">): number {
  const g = r.attrs.guardsIn;
  if (typeof g !== "number" || !(g > 0) || runWork(r) === "remove") return 0;
  return Math.min(1, g / (lengthOf(r) || 1));
}
/** the feet of the gutters under a guard, whole */
export const guardFeet = (runs: readonly DrawnRun[]): number => Math.round(runs.reduce((s, r) => s + guardShare(r) * lengthOf(r), 0) / 12);

/** the window's «Guard»: this kind on the whole length, or none (both keys gone: a drawing with no guard is as it was before it) */
export const guardPatch = (r: Line, kind: string | null): { guardsIn: number | undefined; guardType: string | undefined } =>
  kind ? { guardsIn: lengthOf(r), guardType: kind } : { guardsIn: undefined, guardType: undefined };
/** «Поставить на все gutters»: the same guard on every gutter that goes up, each on its whole length; the same drawing — nothing to change */
export function guardOnAll(d: Drawing, kind: string): Drawing {
  if (!kind) return d;
  let n = 0;
  const runs = d.runs.map((r) => {
    if (runWork(r) === "remove" || (r.attrs.guardType === kind && guardShare(r) === 1)) return r;
    n++;
    return { ...r, attrs: { ...r.attrs, guardsIn: lengthOf(r), guardType: kind } };
  });
  return n ? { ...d, runs } : d;
}
/** «Вернуть» of it: the guards as they were in `before`, every other edit made since stays */
export function guardsBack(now: Drawing, before: Drawing): Drawing {
  const was = new Map(before.runs.map((r) => [r.id, r.attrs]));
  let n = 0;
  const runs = now.runs.map((r) => {
    const o = was.get(r.id);
    if (!o || (o.guardType === r.attrs.guardType && o.guardsIn === r.attrs.guardsIn)) return r;
    n++;
    const { guardsIn: _g, guardType: _t, ...rest } = r.attrs;
    return { ...r, attrs: { ...rest, ...(o.guardsIn === undefined ? {} : { guardsIn: o.guardsIn }), ...(o.guardType === undefined ? {} : { guardType: o.guardType }) } };
  });
  return n ? { ...now, runs } : now;
}
/** a gutter's length changed: a guard that covered all of it covers all of it still; a part stays the part it was */
export function keepFullGuards(before: Drawing, after: Drawing): Drawing {
  const was = new Map(before.runs.map((r) => [r.id, r]));
  let n = 0;
  const runs = after.runs.map((r) => {
    const o = was.get(r.id), L = lengthOf(r);
    if (!o || !r.attrs.guardsIn || r.attrs.guardsIn !== o.attrs.guardsIn || r.attrs.guardsIn < lengthOf(o) || r.attrs.guardsIn === L) return r;
    n++;
    return { ...r, attrs: { ...r.attrs, guardsIn: L } };
  });
  return n ? { ...after, runs } : after;
}
