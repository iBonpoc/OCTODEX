/**
 * «Вернуть» on the toasts about downspouts the program put, moved or took off (#5149, the second review of #5159). One rule: only what THAT
 * step did is taken back, from the drawing as it is NOW — a gutter drawn after the toast, a downspout the person moved since stay.
 * Told by the ids and the places, never by the objects: the canvas numbers a drawing it shows (`withSeq`), so they are new ones. Pure functions.
 */
import { dsNeed } from "./checks";
import { chains, liveRuns, offOf, putUp, removedOf } from "./autoDs";
import { inflowByChain } from "./water";
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";

/** one step of the program: `was` — the person's edit without it, `next` — with it; `kind` — what the toast says: more, or fewer */
export interface DsStep { kind: "put" | "off"; was: Drawing; next: Drawing }

const count = (d: Drawing) => d.downspouts.filter((x) => x.auto).length;

/**
 * What the automatic pass did with an edit (`prev` → `made`, the pass → `next`), when it must be said: it took some off (the line wants fewer),
 * or put MORE on a line that was there before (it became longer, was joined, its house was drawn before each storey had its own) — a pipe is
 * money, it never comes in silence. A line just drawn comes with its downspout (#1246): that is the drawing itself, nothing is said.
 */
export function dsStep(prev: Drawing, made: Drawing, next: Drawing): DsStep | null {
  if (next === made) return null;
  if (count(next) < count(made)) return { kind: "off", was: made, next };
  if (next.downspouts.length <= made.downspouts.length) return null;
  const old = new Set(prev.runs.map((r) => r.id));
  const on = (d: Drawing, ids: ReadonlySet<string>) => d.downspouts.filter((x) => ids.has(x.runId) && putUp(x)).length;
  const more = chains(liveRuns(next)).some((c) => { const ids = new Set(c); return c.some((id) => old.has(id)) && on(next, ids) > on(made, ids); });
  return more ? { kind: "put", was: made, next } : null;
}

/** the gutters a step put a downspout on or took one off */
function changed({ was, next }: DsStep): string[] {
  const had = new Set(was.downspouts.map((x) => x.id)), has = new Set(next.downspouts.map((x) => x.id));
  return [...next.downspouts.filter((x) => !had.has(x.id)), ...was.downspouts.filter((x) => !has.has(x.id))].map((x) => x.runId);
}

/**
 * The steps one toast stands for. A house drawn wall by wall is one toast with the last number: a step that put more joins the ones on the
 * screen (`shown`) when all of them put on ONE line — and its «Вернуть» takes them all back. Another line, or a step that took some off —
 * its own toast beside the old one, so no «Вернуть» is lost.
 */
export function dsSeries(shown: readonly DsStep[], step: DsStep): DsStep[] {
  const all = [...shown, step];
  if (!shown.length || all.some((s) => s.kind !== "put")) return [step];
  const ids = [...new Set(all.flatMap(changed))];
  return chains(liveRuns(step.next)).some((c) => ids.every((id) => c.includes(id))) ? all : [step];
}

/** does it stand where the step left it — in the same place of its gutter, or in the same part of it when its length was typed since */
function untouched(x: DrawnDownspout, left: DrawnDownspout, now: ReadonlyMap<string, DrawnRun>, then: ReadonlyMap<string, DrawnRun>): boolean {
  if (x.runId !== left.runId || !!x.auto !== !!left.auto) return false; // moved by hand it is no more `auto`
  if (Math.abs(x.atIn - left.atIn) <= 1) return true;
  const L = now.get(x.runId), L0 = then.get(x.runId);
  return !!L && !!L0 && Math.abs(x.atIn - (left.atIn * runLengthIn(L)) / runLengthIn(L0)) <= 1;
}

/** the marks of the program a step changed on a gutter (the counts it zeroed at a join, «counts the water from above») go back — unless
 *  changed again since; «the program manages this» (`dsAuto`) stays: then the banner says what lacks */
function marksBack(r: DrawnRun, was: DrawnRun | undefined, left: DrawnRun | undefined): DrawnRun {
  if (!was || !left) return r;
  let attrs = r.attrs;
  for (const k of ["dsAutoOff", "dsLoad"] as const) {
    if (was.attrs[k] === left.attrs[k] || r.attrs[k] !== left.attrs[k]) continue;
    const { [k]: _gone, ...rest } = attrs;
    attrs = was.attrs[k] === undefined ? rest : { ...rest, [k]: was.attrs[k] };
  }
  return attrs === r.attrs ? r : { ...r, attrs };
}

/**
 * «Вернуть»: the downspouts the step put come off, the ones it moved go back, the ones it took off come back — each only if its gutter is still
 * there and the person has not moved it since; never past the end of a gutter made shorter. An automatic one refused so is remembered as one
 * taken off by hand (`attrs.dsAutoOff`): the next edit of the length does not put it again. Nothing left to take back — the same drawing (no
 * empty step of «Назад»).
 */
export function takeBackDs(now: Drawing, { was, next }: Pick<DsStep, "was" | "next">, spacingIn: number): Drawing {
  const byId = <T extends { id: string }>(xs: readonly T[]) => new Map(xs.map((x) => [x.id, x]));
  const had = byId(was.downspouts), left = byId(next.downspouts), here = byId(now.downspouts);
  const nowR = byId(now.runs), wasR = byId(was.runs), nextR = byId(next.runs);
  const on = (x: DrawnDownspout) => Math.min(x.atIn, runLengthIn(nowR.get(x.runId)!));
  const refused: DrawnDownspout[] = [];
  let same = true;
  const downspouts: DrawnDownspout[] = [];
  for (const x of now.downspouts) {
    const w = had.get(x.id), l = left.get(x.id);
    // the program's own stays its own wherever a later pass moved it; one the person moved is his
    if (!w && l && (l.auto ? x.auto : untouched(x, l, nowR, nextR))) { same = false; refused.push(x); continue; }
    const moved = w && l && (w.runId !== l.runId || w.atIn !== l.atIn) && nowR.has(w.runId) && untouched(x, l, nowR, nextR);
    if (moved && (x.runId !== w.runId || x.atIn !== on(w))) { same = false; downspouts.push({ ...x, runId: w.runId, atIn: on(w) }); } else downspouts.push(x);
  }
  for (const w of was.downspouts) if (!left.has(w.id) && !here.has(w.id) && nowR.has(w.runId)) { same = false; downspouts.push({ ...w, atIn: on(w) }); }
  if (same) return now; // gone already — with «Назад» or by hand
  const runs = now.runs.map((r) => marksBack(r, wasR.get(r.id), nextR.get(r.id)));
  return refuse({ ...now, runs, downspouts }, refused.filter((x) => x.auto), spacingIn);
}

/** a toast of several steps: the last one first */
export const takeBackAll = (now: Drawing, steps: readonly DsStep[], spacingIn: number): Drawing => steps.reduceRight((d, s) => takeBackDs(d, s, spacingIn), now);

/** the refused downspouts counted on their gutters — as many as the rule would put again, never more */
function refuse(d: Drawing, refused: readonly DrawnDownspout[], spacingIn: number): Drawing {
  if (!refused.length) return d;
  const all = chains(liveRuns(d));
  const inflow = d.runs.some((r) => r.attrs.dsLoad) ? inflowByChain(d, all) : null;
  const add = new Map<string, number>();
  for (const [i, c] of all.entries()) {
    const mine = refused.filter((x) => c.includes(x.runId));
    if (!mine.length) continue;
    const runs = d.runs.filter((r) => c.includes(r.id));
    const total = runs.reduce((n, r) => n + runLengthIn(r), 0) + (inflow && runs.some((r) => r.attrs.dsLoad) ? inflow[i]! : 0);
    const stand = d.downspouts.filter((x) => c.includes(x.runId) && putUp(x)).length;
    for (const x of mine.slice(0, Math.max(0, dsNeed(total, spacingIn) - stand - removedOf(runs)))) add.set(x.runId, (add.get(x.runId) ?? 0) + 1);
  }
  return add.size ? { ...d, runs: d.runs.map((r) => (add.has(r.id) ? { ...r, attrs: { ...r.attrs, dsAutoOff: offOf(r) + add.get(r.id)! } } : r)) } : d;
}
