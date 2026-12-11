/**
 * #4230 Б: the order of a drawing's parts is the same on every phone. The order gives the numbers («Gutter № 2», «D1», «O1» —
 * canvas/partNo.ts) and the corner's stock (`toMeasurement`: the corner is of its first gutter's kind). The server reads the
 * elements by their random id, so the order of the array cannot be trusted: each part keeps its ordinal `seq` (attrs.seq, rule 16 —
 * a new optional field, no migration), given when it is made: the last one + 1, gutters and downspouts each their own count.
 * - The order: the numbered by (seq, id) — two phones offline gave the same seq → the id decides, the same on every phone; then
 *   the ones without a seq, as they came (an old drawing, or a part an old build added).
 * - An old drawing (no seq) is numbered on the phone in the order it shows (`numberMissing` at the opening of the canvas) and
 *   written with its first real edit only (canvas/draftStore.ts): opening the canvas writes nothing, and the numbers the contractor
 *   saw on this phone stay.
 * Pure; unit-tested (test/gutterSeq.test.ts).
 */
import type { Drawing } from "../geometry";

type Part = { id: string; seq?: number };

/** a stored seq: a whole number from 1; anything else is none (a bad write, an old phone) */
export const seqOf = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined);

const byOrder = (x: Part, y: Part): number => {
  if (x.seq === undefined || y.seq === undefined) return x.seq === undefined ? (y.seq === undefined ? 0 : 1) : -1; // stable: the unnumbered as they came
  return x.seq - y.seq || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
};

/** the parts in their order; the same array when it already is */
export function inOrder<T extends Part>(xs: readonly T[]): T[] {
  const s = [...xs].sort(byOrder);
  return s.every((x, i) => x === xs[i]) ? (xs as T[]) : s;
}

const top = (xs: readonly Part[]) => xs.reduce((m, x) => Math.max(m, x.seq ?? 0), 0);

/** each part without a seq gets the next one, in the array's order */
function fill<T extends Part>(xs: readonly T[], renumber: (x: T) => boolean): T[] {
  const keep = xs.map((x) => x.seq !== undefined && !renumber(x)); // asked once, in order: `renumber` may remember what it saw
  let n = top(xs.filter((_, i) => keep[i]));
  let changed = false;
  const out = xs.map((x, i) => {
    if (keep[i]) return x;
    changed = true;
    return { ...x, seq: ++n };
  });
  return changed ? out : (xs as T[]);
}

/** the opening of a drawing: the parts without a seq are numbered in the order shown (nothing else changes); the same object when none lacks one */
export function numberMissing<D extends Pick<Drawing, "runs" | "downspouts">>(d: D): D {
  const runs = fill(d.runs, () => false), downspouts = fill(d.downspouts, () => false);
  return runs === d.runs && downspouts === d.downspouts ? d : { ...d, runs, downspouts };
}

/**
 * An edit of the canvas: a part new to the drawing (its id was not in `before`) without a seq, or with one another part holds (a gutter
 * copied from another keeps its seq), gets the next one; a part brought back by «Отменить» keeps its own. A part already there is never
 * renumbered — two phones' equal seq stays (the id decides). Then the canonical order. The same object when nothing changes.
 */
export function withSeq<D extends Pick<Drawing, "runs" | "downspouts">>(next: D, before: Pick<Drawing, "runs" | "downspouts">): D {
  const fix = <T extends Part>(xs: readonly T[], was: readonly Part[]): T[] => {
    const known = new Set(was.map((x) => x.id));
    const held = new Map<number, number>(); // seq → how many parts already there hold it
    for (const x of xs) if (known.has(x.id) && x.seq !== undefined) held.set(x.seq, (held.get(x.seq) ?? 0) + 1);
    const seen = new Set<number>();
    return inOrder(
      fill(xs, (x) => {
        if (known.has(x.id) || x.seq === undefined) return false;
        const clash = held.has(x.seq) || seen.has(x.seq);
        seen.add(x.seq);
        return clash;
      }),
    );
  };
  const runs = fix(next.runs, before.runs), downspouts = fix(next.downspouts, before.downspouts);
  return runs === next.runs && downspouts === next.downspouts ? next : { ...next, runs, downspouts };
}
