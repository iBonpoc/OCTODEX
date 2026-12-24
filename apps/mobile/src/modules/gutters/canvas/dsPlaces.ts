/**
 * WHERE the downspouts of a line stand (#5149). How many — `autoDs.ts` (one per every started `spacingIn` of the line); here only the place,
 * and the place has one test: the water's path to its nearest downspout is within `spacingIn` (`checks.ts` `waterPath`, the same measure
 * «Проверка чертежа» uses — so the program never finds fault with what it put itself).
 *  - an open line: its free ends first, the rest in the middle of the longest gutters; does the water run too far — evenly along the line;
 *  - a closed line (round the house): at the corners, `edgeIn` from the corner, never the middle of a wall while a corner will do; more
 *    downspouts than corners — the rest in the middle of the longest stretches;
 *  - two storeys over one wall: a place already taken by another storey's downspout is stepped aside, so both marks are seen.
 *  - the trying has an end (`MAX_STEPS`): a big drawing never holds the phone — past it the best places found so far. The NUMBER is never cut.
 *    A line walked end to end keeps a part of the tries for the even places: a house of 40 walls used them all up at the corners and stood
 *    worse than «evenly round it» (the second review of #5159: the water ran 197′).
 * Pure functions.
 */
import { isOpenEnd, pointOn, runLengthIn, sameStory, walkChain, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";
import { waterPaths } from "./checks";

export type Slot = { runId: string; atIn: number };
export interface PlaceRule { spacingIn: number; edgeIn: number }

const putUp = (x: { install?: boolean }) => x.install !== false;
const near1 = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1;
/** a turn this small is a straight join, not a corner (geometry's MIN_TURN_DEG) */
const STRAIGHT_COS = Math.cos((20 * Math.PI) / 180);
/** another storey's downspout this close in the plan hides the mark under it */
const SAME_PLACE_IN = 24;

/** a free end: no other gutter's end meets it (or the join was split) */
export function freeEnds(d: Pick<Drawing, "runs">, r: DrawnRun): (0 | 1)[] {
  return ([0, 1] as const).filter((e) => {
    const p = e ? r.b : r.a;
    return isOpenEnd(r, e) || !d.runs.some((o) => o.id !== r.id && putUp(o.attrs) && sameStory(o, r) && [o.a, o.b].some((q) => near1(q, p)));
  });
}

/**
 * How much one press may try (#5149 review: a branching line of 15 gutters took more than a second on the interface's own thread). A step —
 * one gutter or downspout met by one another while the water's way is measured, so a longer line gets fewer tries, not a longer wait.
 */
export const MAX_STEPS = 2_000_000;
export interface Meter { steps: number; max: number }
export const newMeter = (max = MAX_STEPS): Meter => ({ steps: 0, max });
const spent = (m: Meter) => m.steps >= m.max;

/** the water's path in the line with these downspouts, inches (none — endless); every measuring is counted */
function measure(runs: readonly DrawnRun[], meter: Meter): (at: readonly Slot[]) => number {
  const path = waterPaths(runs);
  return (at) => {
    meter.steps += (runs.length + at.length) ** 2;
    return path(at)?.pathIn ?? Infinity;
  };
}

/** `atIn` kept `edgeIn` off both ends of its gutter (a gutter shorter than twice that — its middle) */
const offEnds = (L: number, atIn: number, edgeIn: number) => (L < 2 * edgeIn ? Math.round(L / 2) : Math.min(L - edgeIn, Math.max(edgeIn, Math.round(atIn))));

/** the line walked end to end: where each gutter starts along it, and the place at a distance from its start */
function ruler(runs: readonly DrawnRun[]) {
  const walk = walkChain(runs, near1);
  if (!walk) return null;
  const byId = new Map(runs.map((r) => [r.id, r]));
  let at = 0;
  const steps = walk.steps.map((s) => {
    const r = byId.get(s.id)!;
    const L = runLengthIn(r);
    const u: P = s.forward ? [r.b[0] - r.a[0], r.b[1] - r.a[1]] : [r.a[0] - r.b[0], r.a[1] - r.b[1]];
    const n = Math.hypot(u[0], u[1]) || 1;
    const step = { r, L, from: at, forward: s.forward, u: [u[0] / n, u[1] / n] as P };
    at += L;
    return step;
  });
  const total = at;
  const on = (s: number, edgeIn: number): Slot => {
    const step = steps.find((x) => s < x.from + x.L) ?? steps[steps.length - 1]!;
    const local = offEnds(step.L, s - step.from, edgeIn);
    return { runId: step.r.id, atIn: step.forward ? local : step.L - local };
  };
  const where = (x: Slot): number => { const step = steps.find((y) => y.r.id === x.runId)!; return step.from + (step.forward ? x.atIn : step.L - x.atIn); };
  return { steps, total, on, where };
}
type Ruler = NonNullable<ReturnType<typeof ruler>>;

/** `k` more places in the longest stretches between those that stand: each stretch cut evenly */
function fillGaps(line: Ruler, stand: readonly Slot[], k: number, closed: boolean, edgeIn: number): Slot[] {
  const at = stand.map(line.where).sort((a, b) => a - b);
  const gaps: { from: number; len: number; add: number }[] = [];
  for (let i = 0; i + 1 < at.length; i++) gaps.push({ from: at[i]!, len: at[i + 1]! - at[i]!, add: 0 });
  if (closed && at.length) gaps.push({ from: at[at.length - 1]!, len: line.total - at[at.length - 1]! + at[0]!, add: 0 });
  if (!gaps.length) return [];
  for (let i = 0; i < k; i++) gaps.reduce((a, b) => (b.len / (b.add + 1) > a.len / (a.add + 1) ? b : a)).add++;
  return gaps.flatMap((g) => Array.from({ length: g.add }, (_, j) => line.on((g.from + (g.len * (j + 1)) / (g.add + 1)) % line.total, edgeIn)));
}

/**
 * Where `want` downspouts of a line (`runs`, one chain) stand, beside the `standing` ones the program does not move. Fewer than the line
 * needs by its length (one was taken off by hand) — the usual places, the path is not asked for.
 */
export function placesFor(d: Drawing, runs: readonly DrawnRun[], want: number, o: PlaceRule, standing: readonly Slot[], whole: Meter = newMeter()): Slot[] {
  if (want <= 0 || !runs.length) return [];
  const line = ruler(runs);
  // the even places' own tries: one measuring from each corner (a gutter each at most) and one more; the rest — for all the others
  const kept = line ? Math.min((whole.max - whole.steps) / 2, (runs.length + 2) * (runs.length + standing.length + want) ** 2) : 0;
  const meter: Meter = { steps: whole.steps, max: whole.max - kept };
  const pathOf = measure(runs, meter);
  const ids = new Set(runs.map((r) => r.id));
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const pt = (s: Slot): P => pointOn(byId.get(s.runId)!, s.atIn);
  const others = d.downspouts.filter((x) => !ids.has(x.runId) && putUp(x) && byId.has(x.runId)).map(pt);
  const hidden = (s: Slot) => others.some((q) => { const p = pt(s); return Math.hypot(p[0] - q[0], p[1] - q[1]) < SAME_PLACE_IN; });
  const close = (s: Slot, list: readonly Slot[]) => list.some((m) => { const p = pt(s), q = pt(m); return Math.hypot(p[0] - q[0], p[1] - q[1]) < 2 * o.edgeIn; });
  const total = runs.reduce((n, r) => n + runLengthIn(r), 0);
  const asked = (want + standing.length) * o.spacingIn >= total;
  const good = (list: readonly Slot[]) => list.length === want && (!asked || pathOf([...standing, ...list]) <= o.spacingIn);

  // the free ends: the last drawn gutter's end first; one hidden under another storey's downspout — after the others
  const ends: Slot[] = [];
  for (const r of [...runs].reverse()) {
    const L = runLengthIn(r);
    const free = freeEnds(d, r);
    for (const e of [1, 0] as const) if (free.includes(e)) ends.push({ runId: r.id, atIn: offEnds(L, e ? L : 0, o.edgeIn) });
  }
  const aside = (s: Slot): Slot => {
    const L = runLengthIn(byId.get(s.runId)!);
    if (!hidden(s) || L < 4 * o.edgeIn) return s;
    const in2 = { runId: s.runId, atIn: s.atIn > L / 2 ? s.atIn - o.edgeIn : s.atIn + o.edgeIn };
    return hidden(in2) ? s : in2;
  };
  const openEnds = [...ends.filter((s) => !hidden(s)), ...ends.filter(hidden)].filter((s) => !close(s, standing)).slice(0, want).map(aside);
  const tries: (() => Slot[])[] = [];
  /** evenly along the line — needs no measuring to be made */
  const even: (() => Slot[])[] = [];
  if (ends.length || !line) {
    tries.push(() => [...openEnds, ...middles(runs, want - openEnds.length, openEnds).filter((s) => !close(s, standing))]);
    if (line && ends.length === 2) tries.push(() => [...openEnds, ...fillGaps(line, [...standing, ...openEnds], want - openEnds.length, false, o.edgeIn)]);
  } else {
    // round the house: each corner has two places, one on either wall — the longer wall, unless another storey's stands there
    const n = line.steps.length;
    const corners = line.steps.flatMap((s, i) => {
      const prev = line.steps[(i + n - 1) % n]!;
      if (n > 1 && s.u[0] * prev.u[0] + s.u[1] * prev.u[1] > STRAIGHT_COS) return [];
      const after = line.on(s.from, o.edgeIn), before = { runId: prev.r.id, atIn: offEnds(prev.L, prev.forward ? prev.L : 0, o.edgeIn) };
      const both = prev.L > s.L ? [before, after] : [after, before];
      return [{ from: s.from, slot: both.find((x) => !hidden(x)) ?? both[0]! }];
    });
    const free = corners.filter((c) => !close(c.slot, standing));
    // the corners one by one, each where the water had the longest way to go
    tries.push(() => {
      const out: Slot[] = [];
      const left = [...free];
      while (out.length < want && left.length) {
        // no tries left: the corners as they come round the house
        if (spent(meter)) { out.push(...left.splice(0, want - out.length).map((c) => c.slot)); break; }
        const best = left.map((c, i) => ({ i, path: pathOf([...standing, ...out, c.slot]) })).reduce((a, b) => (b.path < a.path ? b : a));
        out.push(left.splice(best.i, 1)[0]!.slot);
      }
      return [...out, ...fillGaps(line, [...standing, ...out], want - out.length, true, o.edgeIn)];
    });
    // evenly round the house, each drawn to the nearest corner while the water still makes it (never farther than half a spacing)
    if (!standing.length) for (const c0 of corners.length ? corners : [{ from: 0 }]) even.push(() => {
      const left = [...free];
      return Array.from({ length: want }, (_, j) => {
        const s = (c0.from + (j * line.total) / want) % line.total;
        const gap = (c: { from: number }) => { const g = Math.abs(c.from - s); return Math.min(g, line.total - g); };
        const i = left.reduce((b, c, k) => (b < 0 || gap(c) < gap(left[b]!) ? k : b), -1);
        return i >= 0 && gap(left[i]!) <= o.spacingIn / 2 - o.edgeIn ? left.splice(i, 1)[0]!.slot : line.on(s, o.edgeIn);
      });
    });
    else even.push(() => fillGaps(line, standing, want, true, o.edgeIn));
  }
  let best: Slot[] = [];
  for (const make of standing.length ? tries : [...tries, ...even]) {
    if (best.length && spent(meter)) break;
    const list = make();
    if (good(list)) { whole.steps = meter.steps; return list; }
    if (list.length > best.length || !best.length) best = list;
  }
  if (asked || best.length < want) best = shorten(runs, best, want, o, standing, pathOf, meter);
  whole.steps = meter.steps;
  if (!asked || !even.length || spent(whole)) return best;
  // the water still runs too far: the even places by their own tries — the first that is right, else the shortest way
  const pathAll = measure(runs, whole);
  let path = pathAll([...standing, ...best]);
  for (const make of even) {
    if (path <= o.spacingIn || spent(whole)) break;
    const list = make();
    const p = list.length === want ? pathAll([...standing, ...list]) : Infinity;
    if (p < path) { best = list; path = p; }
  }
  return best;
}

/** the old way of the rest (#1264): each goes to the gutter with the most length per downspout, at the middles of its parts */
function middles(runs: readonly DrawnRun[], extra: number, stand: readonly Slot[]): Slot[] {
  const count = new Map(runs.map((r) => [r.id, stand.filter((s) => s.runId === r.id).length]));
  const add = new Map<string, number>();
  for (; extra > 0; extra--) {
    const best = runs.reduce((a, b) => (runLengthIn(b) / (count.get(b.id)! + 1) > runLengthIn(a) / (count.get(a.id)! + 1) ? b : a));
    count.set(best.id, count.get(best.id)! + 1);
    add.set(best.id, (add.get(best.id) ?? 0) + 1);
  }
  return runs.flatMap((r) => Array.from({ length: add.get(r.id) ?? 0 }, (_, j) => ({ runId: r.id, atIn: Math.round((runLengthIn(r) * (j + 1)) / (add.get(r.id)! + 1)) })));
}

/** every place worth trying: near both ends of each gutter and along it */
function candidates(runs: readonly DrawnRun[], o: PlaceRule): Slot[] {
  return runs.flatMap((r) => {
    const L = runLengthIn(r);
    const from = offEnds(L, 0, o.edgeIn), to = offEnds(L, L, o.edgeIn);
    const n = Math.ceil((to - from) / (o.spacingIn / 8));
    return Array.from({ length: n + 1 }, (_, i) => ({ runId: r.id, atIn: n ? Math.round(from + ((to - from) * i) / n) : from }));
  });
}

/** a line that branches, or one with downspouts put by hand: the lacking ones and then one swap at a time, while the water's way gets shorter
 *  and there are tries left */
function shorten(runs: readonly DrawnRun[], start: readonly Slot[], want: number, o: PlaceRule, standing: readonly Slot[], pathOf: (at: readonly Slot[]) => number, meter: Meter): Slot[] {
  const all = candidates(runs, o);
  const grow = (list: Slot[]) => {
    while (list.length < want) {
      const free = all.filter((s) => ![...standing, ...list].some((m) => m.runId === s.runId && Math.abs(m.atIn - s.atIn) < o.edgeIn));
      if (!free.length) break;
      // no tries left: the number is still the rule's — a place on the gutter with the most length per downspout
      if (spent(meter)) {
        const load = (id: string) => runLengthIn(runs.find((r) => r.id === id)!) / (1 + [...standing, ...list].filter((m) => m.runId === id).length);
        const top = free.reduce((a, s) => (load(s.runId) > load(a.runId) ? s : a)).runId;
        const on = free.filter((s) => s.runId === top);
        list.push(on[Math.floor(on.length / 2)]!);
        continue;
      }
      list.push(free.reduce((a, s) => { const p = pathOf([...standing, ...list, s]); return p < a.p ? { s, p } : a; }, { s: free[0]!, p: Infinity }).s);
    }
    return list;
  };
  const swap = (list: Slot[]) => {
    let path = pathOf([...standing, ...list]);
    for (let round = 0; round < 2 * want && path > o.spacingIn && !spent(meter); round++) {
      let to: Slot[] | null = null;
      for (let i = 0; i < list.length; i++) for (const s of all) {
        if (spent(meter)) break;
        const next = list.map((x, j) => (j === i ? s : x));
        const p = pathOf([...standing, ...next]);
        if (p < path) { path = p; to = next; }
      }
      if (!to) break;
      list = to;
    }
    return { list, path };
  };
  const a = swap(grow([...start]));
  if (a.path <= o.spacingIn || spent(meter)) return a.list;
  const b = swap(grow([]));
  return b.path < a.path ? b.list : a.list;
}

/**
 * «Передвинуть» on «Воде далеко до слива»: the line has downspouts enough, they stand badly. One of them goes to the nearest place that
 * makes the water's path right (a corner or an end before the middle of a wall); one is not enough — all of them by the rule. An outlet with
 * no pipe stays (its water falls on the gutter below it), and so does the number. The same drawing back when nothing helps.
 */
export function moveDownspouts(d: Drawing, runIds: readonly string[], o: PlaceRule, meter: Meter = newMeter()): Drawing {
  const ids = new Set(runIds);
  const runs = d.runs.filter((r) => ids.has(r.id) && putUp(r.attrs));
  const pathOf = measure(runs, meter);
  const here = d.downspouts.filter((s) => ids.has(s.runId) && putUp(s));
  const pipes = here.filter((s) => !s.outletOnly), fixed = here.filter((s) => s.outletOnly);
  if (!pipes.length || pathOf(here) <= o.spacingIn) return d;
  const put = (to: ReadonlyMap<string, Slot>): Drawing => ({ ...d, downspouts: d.downspouts.map((s) => { const x = to.get(s.id); return x && (x.runId !== s.runId || x.atIn !== s.atIn) ? { ...s, ...x } : s; }) });
  const byId = new Map(runs.map((r) => [r.id, r]));
  const far = (s: DrawnDownspout, x: Slot) => { const p = pointOn(byId.get(s.runId)!, s.atIn), q = pointOn(byId.get(x.runId)!, x.atIn); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  const atEnd = (x: Slot) => { const L = runLengthIn(byId.get(x.runId)!); return Math.min(x.atIn, L - x.atIn) <= o.edgeIn; };
  let one: { id: string; x: Slot; cost: number } | null = null;
  for (const s of pipes) for (const x of candidates(runs, o)) {
    if (spent(meter)) break;
    const rest = here.filter((y) => y !== s);
    if (rest.some((y) => far(y, x) < 2 * o.edgeIn) || pathOf([...rest, x]) > o.spacingIn) continue;
    const cost = far(s, x) + (atEnd(x) ? 0 : o.spacingIn);
    if (!one || cost < one.cost) one = { id: s.id, x, cost };
  }
  if (one) return put(new Map([[one.id, one.x]]));
  const slots = placesFor(d, runs, pipes.length, o, fixed, newMeter(meter.max));
  if (slots.length < pipes.length || pathOf([...fixed, ...slots]) > o.spacingIn) return d;
  const to = new Map<string, Slot>();
  for (const s of pipes) {
    const i = slots.reduce((b, x, k) => (far(s, x) < far(s, slots[b]!) ? k : b), 0);
    to.set(s.id, slots.splice(i, 1)[0]!);
  }
  return put(to);
}
