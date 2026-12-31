/**
 * What is done to the old gutters and where the guard goes (#5550, the founder 30.12.2026: «если я поставил его на весь дом, то он весь выбирается… если каждую секцию я
 * ставил, тогда выбирается только секция»): the two fields of a gutter's window — «Демонтаж» (none · this gutter · the whole house; a gutter comes off whole, end to
 * end) and «Guard» (none · this gutter · a part of it, by its feet · the whole house) — and what one tap on the sign picks. The answer of a field takes the place of
 * the one before: a thing put on the whole house and then answered «none» or «this gutter» is off the rest of the house too. What was put gutter by gutter stays.
 * The old downspouts come off with the old gutter: such a mark is the gutter's (`tearOffBy`) and goes with it; the hand's own answer in the downspout's window —
 * «Да» or «Нет» — stays whatever its gutter's. Pure; the same drawing back when nothing changes.
 */
import { guardInches, runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";

export type OldScope = "none" | "run" | "all";
export type GuardScope = "none" | "run" | "part" | "all";
export type SignWhat = "old" | "guard";

/** a new gutter goes up here: «Только снять» has neither a choice of removal nor a guard */
export const goesUp = (r: Pick<DrawnRun, "attrs">) => r.attrs.install !== false;
export const oldScope = (r: Pick<DrawnRun, "attrs">): OldScope => (!r.attrs.tearOff ? "none" : r.attrs.tearOffBy === "all" ? "all" : "run");
export const guardScope = (r: DrawnRun): GuardScope => (!r.attrs.guardsIn ? "none" : r.attrs.guardBy ?? (r.attrs.guardsIn >= runLengthIn(r) ? "run" : "part"));
const scopeOf = (r: DrawnRun, what: SignWhat) => (what === "old" ? oldScope(r) : guardScope(r));

/** the gutters one tap on the sign of gutter `id` picks: all of it put on the whole house, else this one; no such sign on it — none */
export function signRuns(d: Pick<Drawing, "runs">, what: SignWhat, id: string): string[] {
  const r = d.runs.find((x) => x.id === id), s = r && goesUp(r) ? scopeOf(r, what) : "none";
  return s === "none" ? [] : s === "all" ? d.runs.filter((x) => goesUp(x) && scopeOf(x, what) === "all").map((x) => x.id) : [id];
}

/** the downspouts whose old one comes off with the old gutter: an outlet only has no downspout to stand in its place, and no choice in its window */
const withGutter = (x: DrawnDownspout) => !x.outletOnly && x.install !== false;
const without = <T extends object, K extends keyof T>(o: T, ...keys: K[]): T => { const n = { ...o }; for (const k of keys) delete n[k]; return n; };

/** the mark a downspout has from its gutter */
const BY_GUTTER = { tearOff: true, tearOffBy: "gutter" } as const;
const unmarked = (x: DrawnDownspout) => without(x, "tearOff", "tearOffBy");

/** the answer of «Демонтаж» in a downspout's window: the hand's own from then on; «Нет» where the old gutter stays is no answer to keep — nothing comes off there anyway */
export function answerDsOld(d: Pick<Drawing, "runs" | "downspouts">, id: string, yes: boolean): Partial<Pick<DrawnDownspout, "tearOff" | "tearOffBy">> {
  const on = d.downspouts.find((x) => x.id === id)?.runId;
  return { tearOff: yes ? true : d.runs.find((r) => r.id === on)?.attrs.tearOff ? false : undefined, tearOffBy: undefined };
}

function putOld(d: Drawing, ids: ReadonlySet<string>, all: boolean): Drawing {
  return {
    ...d,
    runs: d.runs.map((r) => (ids.has(r.id) && goesUp(r) ? { ...r, attrs: { ...without(r.attrs, "tearOffBy"), tearOff: true, ...(all ? { tearOffBy: "all" as const } : {}) } } : r)),
    downspouts: d.downspouts.map((x) => (ids.has(x.runId) && withGutter(x) && x.tearOff === undefined ? { ...x, ...BY_GUTTER } : x)),
  };
}
const putGuard = (d: Drawing, ids: ReadonlySet<string>, by: "run" | "part" | "all", inches?: number): Drawing => ({
  ...d,
  runs: d.runs.map((r) => (ids.has(r.id) && goesUp(r) ? { ...r, attrs: { ...r.attrs, guardsIn: inches ?? runLengthIn(r), guardBy: by } } : r)),
});

/** the sign's gutters are free of it: 🗑, «Нет» */
export function clearSign(d: Drawing, what: SignWhat, ids: Iterable<string>): Drawing {
  const set = new Set(ids);
  if (!d.runs.some((r) => set.has(r.id) && scopeOf(r, what) !== "none")) return d;
  if (what === "guard") return { ...d, runs: d.runs.map((r) => (set.has(r.id) ? { ...r, attrs: without(r.attrs, "guardsIn", "guardBy") } : r)) };
  return {
    ...d,
    runs: d.runs.map((r) => (set.has(r.id) ? { ...r, attrs: without(r.attrs, "tearOff", "tearOffBy") } : r)),
    downspouts: d.downspouts.map((x) => (set.has(x.runId) && x.tearOffBy ? unmarked(x) : x)),
  };
}

const allUp = (d: Drawing) => new Set(d.runs.filter(goesUp).map((r) => r.id));

/** «Весь дом» answered in this very window and taken back: the other gutters get what they had when it began; a window that began with «Весь дом» — off the whole house */
const giveBack = (d: Drawing, what: SignWhat, id: string, rest: readonly string[], before?: Drawing): Drawing => {
  const was = before?.runs.find((r) => r.id === id);
  return !was || scopeOf(was, what) === "all" ? d : restoreSign(d, before!, what, rest.filter((x) => x !== id));
};

export function setOld(d: Drawing, id: string, to: OldScope, /** the drawing before the window's first edit */ before?: Drawing): Drawing {
  const r = d.runs.find((x) => x.id === id);
  if (!r || !goesUp(r) || oldScope(r) === to) return d;
  if (to === "all") return putOld(d, allUp(d), true);
  const rest = signRuns(d, "old", id), whole = oldScope(r) === "all";
  const n = to === "none" ? clearSign(d, "old", rest) : putOld(clearSign(d, "old", rest.filter((x) => x !== id)), new Set([id]), false);
  return whole ? giveBack(n, "old", id, rest, before) : n;
}

/** half of the gutter in whole feet — what «Часть» begins with (the founder: «наполовину, например»); never none, never more than the gutter */
export const partStart = (r: DrawnRun): number => Math.min(runLengthIn(r), Math.max(12, Math.floor(runLengthIn(r) / 24) * 12));

export function setGuard(d: Drawing, id: string, to: GuardScope, inches?: number, before?: Drawing): Drawing {
  const r = d.runs.find((x) => x.id === id);
  if (!r || !goesUp(r)) return d;
  const now = guardScope(r), part = to === "part" ? Math.min(runLengthIn(r), inches ?? (now === "part" ? guardInches(r)! : partStart(r))) : undefined;
  if (now === to && (to !== "part" || (part === r.attrs.guardsIn && r.attrs.guardBy === "part"))) return d;
  if (to === "all") return putGuard(d, allUp(d), "all");
  const rest = signRuns(d, "guard", id);
  const n = to === "none" ? clearSign(d, "guard", rest) : putGuard(clearSign(d, "guard", rest.filter((x) => x !== id)), new Set([id]), to, part);
  return now === "all" ? giveBack(n, "guard", id, rest, before) : n;
}

/** «Вернуть» on the toast of 🗑: the sign as it was on its gutters, everything drawn since as it is */
export function restoreSign(now: Drawing, before: Drawing, what: SignWhat, ids: readonly string[]): Drawing {
  const set = new Set(ids), runs = new Map(before.runs.map((r) => [r.id, r])), ds = new Map(before.downspouts.map((x) => [x.id, x]));
  const keys = what === "old" ? (["tearOff", "tearOffBy"] as const) : (["guardsIn", "guardBy"] as const);
  return {
    ...now,
    runs: now.runs.map((r) => {
      const was = set.has(r.id) ? runs.get(r.id) : undefined;
      if (!was) return r;
      const attrs = without(r.attrs, ...keys);
      for (const k of keys) if (was.attrs[k] !== undefined) Object.assign(attrs, { [k]: was.attrs[k] });
      return { ...r, attrs };
    }),
    downspouts: what === "guard" ? now.downspouts : now.downspouts.map((x) => { const was = ds.get(x.id); return was?.tearOffBy && set.has(x.runId) && withGutter(x) && x.tearOff === undefined ? { ...x, ...BY_GUTTER } : x; }),
  };
}

/**
 * What an edit brought takes the house's answer: a new gutter of a house «Весь дом» is a part of the house; a downspout takes the answer
 * of the gutter it now hangs on; the feet of a whole guard are written as long as the gutter is now (for a phone of an older version — this one counts them itself, `guardInches`).
 */
export function followHouse(prev: Drawing, next: Drawing): Drawing {
  if (next === prev) return next;
  const had = new Map(prev.runs.map((r) => [r.id, r])), fresh = new Set(next.runs.filter((r) => !had.has(r.id) && goesUp(r)).map((r) => r.id));
  let d = next;
  if (fresh.size && prev.runs.some((r) => oldScope(r) === "all")) d = putOld(d, fresh, true);
  if (fresh.size && prev.runs.some((r) => guardScope(r) === "all")) d = putGuard(d, fresh, "all");
  // a downspout put or moved onto a gutter, or made of an outlet, asks this gutter; a mark it had from another one is not its own. An outlet has nothing to take off
  const stood = new Map(prev.downspouts.map((x) => [x.id, x])), torn = new Set(d.runs.filter((r) => goesUp(r) && r.attrs.tearOff).map((r) => r.id));
  const asks = (x: DrawnDownspout): DrawnDownspout => {
    const was = stood.get(x.id), y = x.tearOff && ((x.tearOffBy && !torn.has(x.runId)) || (x.outletOnly && !was?.outletOnly)) ? unmarked(x) : x;
    return y.tearOff === undefined && torn.has(y.runId) && withGutter(y) && (!was || was.runId !== y.runId || !withGutter(was)) ? { ...y, ...BY_GUTTER } : y;
  };
  const downspouts = d.downspouts.map(asks);
  if (downspouts.some((x, i) => x !== d.downspouts[i])) d = { ...d, downspouts };
  const stale = (r: DrawnRun) => r.attrs.guardBy !== "part" && r.attrs.guardsIn !== guardInches(r); // a part keeps its own feet: the gutter pulled back has them again
  if (d.runs.some(stale)) d = { ...d, runs: d.runs.map((r) => (stale(r) ? { ...r, attrs: { ...r.attrs, guardsIn: guardInches(r) } } : r)) };
  return d;
}
