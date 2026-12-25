/**
 * A new length in a closed outline with square corners (#5149, audit 23.12 п.6): the corners stay square. The whole wall next to the
 * measured one moves along it, and the wall opposite takes the same change — a house drawn 34′ × 22′ and measured 45′ is 45′ × 22′, not a
 * skewed one whose labels lie.
 * What cannot be done silently: the wall that would have to change was measured itself (it has a length by hand), or it would go to nothing,
 * or the outline would cross itself. Then the typed length is kept as a number (it goes to the estimate, as before), the drawing stays
 * square, and `lengthGap` says by how much the lengths do not meet — the person chooses.
 * Slanted, open and branching outlines are not this file's: `setLength` treats them as before. Pure functions.
 */
import { chainOf, drawnLengthIn, runLengthIn, walkChain, type Drawing, type DrawnRun, type P } from "../geometry";

/** sine of the angle two walls may be off square: the corners stand on whole inches, a 3-ft wall is then off by up to 1° */
const OFF_SQUARE = 0.035;
/** lengths that differ by less meet: the drawing is on whole inches, a tape reads sixteenths */
const MEETS_IN = 1;
/** a wall does not go shorter than this */
const MIN_WALL_IN = 1;

const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1;
/** one wall piece as the outline is walked: from `p` to `q`, `u` — its direction */
interface Side { r: DrawnRun; forward: boolean; p: P; q: P; u: P }
const dot = (u: P, v: P) => u[0] * v[0] + u[1] * v[1];

/** the outline `id` belongs to, walked from it — when it is closed and each corner is square (a straight join of two pieces is no corner) */
function squareRing(d: Pick<Drawing, "runs">, id: string): Side[] | null {
  const ids = chainOf(d, id);
  const runs = d.runs.filter((r) => ids.has(r.id));
  if (runs.length < 4) return null;
  const walk = walkChain(runs, near);
  if (!walk || walk.points.length !== walk.steps.length) return null; // open or branching
  const sides = walk.steps.map((s): Side => {
    const r = runs.find((x) => x.id === s.id)!;
    const [p, q] = s.forward ? [r.a, r.b] : [r.b, r.a];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return { r, forward: s.forward, p, q, u: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] };
  });
  let corners = 0;
  for (let i = 0; i < sides.length; i++) {
    const c = dot(sides[i]!.u, sides[(i + 1) % sides.length]!.u);
    if (Math.abs(c) <= OFF_SQUARE) corners++;
    else if (c < 1 - OFF_SQUARE * OFF_SQUARE) return null; // slanted, or turned back on itself
  }
  if (corners < 4) return null;
  const at = sides.findIndex((s) => s.r.id === id);
  return [...sides.slice(at), ...sides.slice(0, at)];
}

/** do two walls that share no corner meet? */
function meet(a: Side, b: Side): boolean {
  const o = (p: P, q: P, x: P) => Math.sign((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]));
  const inBox = (p: P, q: P, x: P) => Math.min(p[0], q[0]) <= x[0] && x[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= x[1] && x[1] <= Math.max(p[1], q[1]);
  const [s1, s2, s3, s4] = [o(a.p, a.q, b.p), o(a.p, a.q, b.q), o(b.p, b.q, a.p), o(b.p, b.q, a.q)];
  return (s1 !== s2 && s3 !== s4) || (s1 === 0 && inBox(a.p, a.q, b.p)) || (s2 === 0 && inBox(a.p, a.q, b.q)) || (s3 === 0 && inBox(b.p, b.q, a.p)) || (s4 === 0 && inBox(b.p, b.q, a.q));
}
const crosses = (sides: readonly Side[]) => sides.some((s, i) => sides.some((x, j) => j > i + 1 && !(i === 0 && j === sides.length - 1) && meet(s, x)));

/** the wall next to the first one moved by `by` inches along it (`step` 1 — the wall at its end, −1 — at its start); `takes` — the wall that
 *  takes the change; `fits` false — a wall would go to nothing or cross another. null — nothing takes it */
function shiftNext(ring: readonly Side[], by: number, step: 1 | -1): { sides: Side[]; takes: number; fits: boolean } | null {
  const n = ring.length;
  const u = ring[0]!.u;
  const v: P = [Math.round(u[0] * by * step), Math.round(u[1] * by * step)];
  const plus = (p: P): P => [p[0] + v[0], p[1] + v[1]];
  const sides = ring.map((s) => ({ ...s }));
  const [far, nearEnd] = step === 1 ? (["q", "p"] as const) : (["p", "q"] as const);
  sides[0]![far] = plus(sides[0]![far]);
  let k = 1;
  const at = (i: number) => sides[(((i * step) % n) + n) % n]!;
  const along = (s: Side) => Math.abs(dot(s.u, u)) > 0.5;
  // the pieces that go on straight after it, then the whole wall across
  for (; k < n && along(at(k)); k++) { const s = at(k); s.p = plus(s.p); s.q = plus(s.q); }
  for (; k < n && !along(at(k)); k++) { const s = at(k); s.p = plus(s.p); s.q = plus(s.q); }
  if (k >= n) return null;
  const s = at(k);
  s[nearEnd] = plus(s[nearEnd]);
  const len = (x: Side) => dot([x.q[0] - x.p[0], x.q[1] - x.p[1]], x.u);
  const fits = len(s) >= MIN_WALL_IN && len(sides[0]!) >= MIN_WALL_IN && (!crosses(sides) || crosses(ring));
  return { sides, takes: (((k * step) % n) + n) % n, fits };
}
const ways = (ring: readonly Side[], by: number) => ([1, -1] as const).flatMap((step) => { const w = shiftNext(ring, by, step); return w ? [w] : []; });

/**
 * `id` measured `want` inches in a square outline. null — not such an outline. `both` — the person said to change the measured wall opposite
 * too. Otherwise a measured wall is never changed: only the number is kept.
 */
export function squareLength(d: Drawing, id: string, want: number, both = false): Drawing | null {
  const ring = squareRing(d, id);
  if (!ring) return null;
  const r = ring[0]!.r;
  const by = want - drawnLengthIn(r);
  const all = ways(ring, by);
  // a wall nobody measured takes it — the one that can (in an L the first may be too short, the other not); digits typed one by one (4 → 45)
  // do not change two walls: the window counts each of them from the drawing before the first (`DrawScreen` `lenFrom`)
  const way = all.find((w) => w.fits && (both || Math.abs(by) < MEETS_IN || ring[w.takes]!.r.lengthIn === undefined));
  const len = new Map<string, number | undefined>([[id, want]]);
  let runs = d.runs;
  if (way) {
    const taker = ring[way.takes]!.r;
    if (taker.lengthIn !== undefined && Math.abs(by) >= MEETS_IN) {
      const now = runLengthIn(taker) - gapAlong(ring, new Map([[id, want]])) * Math.sign(dot(ring[way.takes]!.u, ring[0]!.u));
      if (now < MIN_WALL_IN) return null; // other measured walls do not meet either: no length of this one closes the house
      len.set(taker.id, now);
    }
    const now = new Map(way.sides.map((s) => [s.r.id, s.forward ? { a: s.p, b: s.q } : { a: s.q, b: s.p }]));
    runs = runs.map((x) => (now.has(x.id) ? { ...x, ...now.get(x.id)! } : x));
  }
  runs = runs.map((x) => (len.has(x.id) ? { ...x, lengthIn: len.get(x.id)! } : x));
  // a downspout stays where it is drawn: its distance scales with its wall's length
  const was = new Map(d.runs.map((x) => [x.id, runLengthIn(x) || 1]));
  const is = new Map(runs.map((x) => [x.id, runLengthIn(x)]));
  const downspouts = d.downspouts.map((s) => {
    const L0 = was.get(s.runId), L1 = is.get(s.runId);
    return L0 === undefined || L1 === undefined || L0 === L1 || !ring.some((x) => x.r.id === s.runId) ? s : { ...s, atIn: Math.min(L1, Math.round((s.atIn * L1) / L0)) };
  });
  return { ...d, runs, downspouts };
}

/** the lengths along the first wall, there less back: 0 — they meet */
const gapAlong = (ring: readonly Side[], typed: ReadonlyMap<string, number> = new Map()) =>
  ring.reduce((s, x) => { const c = dot(x.u, ring[0]!.u); return Math.abs(c) > 0.5 ? s + Math.sign(c) * (typed.get(x.r.id) ?? runLengthIn(x.r)) : s; }, 0);

/**
 * «Не сходится на 2′ 3″»: in a square outline the lengths along this wall do not meet by `gapIn`. `other` — the wall «Изменить и Gutter N»
 * would change (none: no wall can take it). null — they meet, or it is not a square outline.
 */
export function lengthGap(d: Drawing, id: string): { gapIn: number; other?: DrawnRun } | null {
  const ring = squareRing(d, id);
  if (!ring) return null;
  const gapIn = Math.abs(gapAlong(ring));
  if (gapIn < MEETS_IN) return null;
  const way = ways(ring, runLengthIn(ring[0]!.r) - drawnLengthIn(ring[0]!.r)).find((w) => w.fits);
  return { gapIn, ...(way ? { other: ring[way.takes]!.r } : {}) };
}
