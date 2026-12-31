/**
 * The numbers of the parts of a drawing (#4159, founder 10.12: «сверху должно быть написано даунспот номер 3… должно быть понятно, к какому
 * гаттерсу этот даунспот относится»). ONE count for the canvas, the windows, the bottom chip, the measurement and the PDF — the crew's
 * paper and the contractor's phone say the same number (crm-review #4159):
 * - a gutter — its place among the drawing's gutters (1, 2, 3 …);
 * - a downspout — its place among the downspouts that stand on a gutter of the drawing (one whose gutter is gone is not drawn and has
 *   no number). Through the whole drawing, not inside its gutter: «D2» may stand on Gutter № 1.
 * - an outlet only (#4160: a downspout with `outletOnly` — no pipe, the water goes to the gutter below): a count of its own, «O1», «O2» …
 *   (leader's decision 11.12, crm-review: the crew does not look for a pipe «D2» that is not there); the downspouts count the pipes only.
 *   Turned into an outlet, a downspout leaves the D count and the D after it move up one («не взято», #4160).
 * The numbers follow the order of the drawing: a part taken away moves the ones after it (as the PDF always did — «не взято», #4159).
 * The order of the drawing is its parts' ordinals (#4230 Б, canvas/seq.ts): the same on every phone and after a reload from the cloud.
 * #5522 (the coordinator's decision 30.12): AFTER THE SIGNATURE the numbers stay — D3 taken off leaves D1, D2, D4, D5, a new one is D6. The change agreed
 * writes them on the parts (`keepNos`, attrs.no): the crew's phone and the papers read the elements alone and know nothing of the signed estimate.
 * Pure; unit-tested (test/gutterPartNo.test.ts, test/gutterKeptNos5522.test.ts).
 */
import type { Drawing, DrawnDownspout, KeptNo } from "../geometry";

export type PartNos = { run: ReadonlyMap<string, number>; ds: ReadonlyMap<string, number>; outlet: ReadonlyMap<string, number> };

export function partNos(d: Pick<Drawing, "runs" | "downspouts">): PartNos {
  const tops = topsOf(d);
  const run = count(d.runs, (r) => r.no?.n, tops[0]);
  const on = d.downspouts.filter((x) => run.has(x.runId));
  return { run, ds: count(on.filter((x) => !x.outletOnly), noOf, tops[1]), outlet: count(on.filter((x) => x.outletOnly), noOf, tops[2]) };
}

/** a number kept as a pipe's is not the outlet's it was turned into, and the other way */
const noOf = (x: DrawnDownspout): number | undefined => (!!x.no?.o === !!x.outletOnly ? x.no?.n : undefined);
/** the last number ever given: gutters, downspouts, outlets — on every part, so it is known when the last one is gone */
const topsOf = (d: Pick<Drawing, "runs" | "downspouts">): KeptNo["tops"] =>
  [...d.runs, ...d.downspouts].reduce<KeptNo["tops"]>((m, x) => (x.no ? [Math.max(m[0], x.no.tops[0]), Math.max(m[1], x.no.tops[1]), Math.max(m[2], x.no.tops[2])] : m), [0, 0, 0]);
/** the kept numbers; the rest — the next ones, in the drawing's order (two phones kept one number for two parts: the later one is numbered anew) */
function count<T extends { id: string }>(xs: readonly T[], kept: (x: T) => number | undefined, top: number): Map<string, number> {
  const said = new Map<number, string>();
  for (const x of xs) { const n = kept(x); if (n !== undefined && !said.has(n)) said.set(n, x.id); }
  let last = Math.max(top, 0, ...said.keys());
  return new Map(xs.map((x) => { const n = kept(x); return [x.id, n !== undefined && said.get(n) === x.id ? n : ++last]; }));
}

/** the drawing `now` with the numbers the client knows: what was in `before` keeps its number, what was taken off and is back gets its own again, what is new
 *  — the next one; a number once given is given to nothing else */
export function keepNos<D extends Pick<Drawing, "runs" | "downspouts">>(before: Pick<Drawing, "runs" | "downspouts">, now: D): D {
  const was = partNos(before), t = topsOf(before), max = (a: number, m: ReadonlyMap<string, number>) => Math.max(a, 0, ...m.values());
  const tops: KeptNo["tops"] = [max(t[0], was.run), max(t[1], was.ds), max(t[2], was.outlet)];
  const old: NonNullable<KeptNo["off"]> = Object.assign({}, ...[...before.runs, ...before.downspouts].map((x) => x.no?.off));
  const next = (m: ReadonlyMap<string, number>, id: string, i: 0 | 1 | 2) => m.get(id) ?? (old[id]?.[0] === i ? old[id]![1] : ++tops[i]);
  const here = new Set([...now.runs, ...now.downspouts].map((x) => x.id)), all = { ...old };
  [was.run, was.ds, was.outlet].forEach((m, i) => m.forEach((n, id) => { all[id] = [i as 0 | 1 | 2, n]; }));
  const gone = Object.entries(all).filter(([id]) => !here.has(id)), off = gone.length ? { off: Object.fromEntries(gone) } : {};
  const run = now.runs.map((r) => next(was.run, r.id, 0));
  const ds = now.downspouts.map((x) => (x.outletOnly ? next(was.outlet, x.id, 2) : next(was.ds, x.id, 1)));
  return {
    ...now,
    runs: now.runs.map((r, i) => ({ ...r, no: { n: run[i]!, tops, ...off } })),
    downspouts: now.downspouts.map((x, i) => ({ ...x, no: { n: ds[i]!, tops, ...off, ...(x.outletOnly ? { o: true as const } : {}) } })),
  };
}

/** a stored one: whole numbers from 1 (a bad write — none) */
export const keptNoOf = (v: unknown): KeptNo | undefined => {
  const x = v as Partial<KeptNo> | null | undefined, whole = (n: unknown, from: number) => typeof n === "number" && Number.isInteger(n) && n >= from;
  const off = x?.off && typeof x.off === "object" && !Array.isArray(x.off) ? Object.entries(x.off).filter(([, o]) => Array.isArray(o) && o.length === 2 && [0, 1, 2].includes(o[0]) && whole(o[1], 1)) : [];
  return x && whole(x.n, 1) && Array.isArray(x.tops) && x.tops.length === 3 && x.tops.every((n) => whole(n, 0)) ? { n: x.n!, tops: [x.tops[0], x.tops[1], x.tops[2]], ...(x.o === true ? { o: true as const } : {}), ...(off.length ? { off: Object.fromEntries(off) } : {}) } : undefined;
};
