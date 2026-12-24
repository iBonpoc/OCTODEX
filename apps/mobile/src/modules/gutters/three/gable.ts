/**
 * Houses with a gutter not on every side (the 3D trial, the founder 24.12: «а если дом с 2 гаттерсами двух уклонная крыша»). Water runs to the
 * sides with a gutter, the others are gables: two gutters across from each other — a gable roof, the ridge between them; a line round three
 * sides — a slope to each, the fourth a gable. A pair is made only when there is one way to make it; one line alone, an L and anything else make
 * no house here. «Только снять» is a side like the others: an old gutter hangs there, so water runs there. Pure, plan inches.
 */
import type { DrawnRun, P } from "../geometry";

/** the tape's ±1 ft: a side this far off its line, or not quite parallel to the other, is still that side */
const TAPE_IN = 12;
/** two sides nearer than this are not a house (a gutter's short return round a corner) */
const MIN_DEPTH_IN = 48;
/** and farther than this, or than twice their length, are two buildings */
const MAX_SPAN_IN = 720;
const MAX_TURN = Math.sin((10 * Math.PI) / 180);
/** gutters in one line with a chimney or a door between them: one side; a wider gap — only when one gutter across from them runs past it */
const GAP_IN = 72;

export interface Chain { story: number; runs: readonly DrawnRun[]; /** its corners in order; null — it branches */ points: readonly P[] | null; closed: boolean }
export interface GableHouse {
  story: number;
  outline: P[];
  /** the sides without a gutter: side i — from point i to the next one */
  gables: number[];
  /** its gutters: where each hangs on the outline and which way is out from the house */
  lines: Map<string, { a: P; b: P; out: P }>;
  /** the wall under the eave past the gutters' ends */
  bare: [P, P][];
}

const sub = (p: P, q: P): P => [p[0] - q[0], p[1] - q[1]];
const cross = (u: P, v: P) => u[0] * v[1] - u[1] * v[0];
const dot = (u: P, v: P) => u[0] * v[0] + u[1] * v[1];
const len = (v: P) => Math.hypot(v[0], v[1]);
const unit = (v: P): P => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; };
const next = <T,>(a: readonly T[], i: number): T => a[(i + 1) % a.length]!;

/** a straight side: its gutters, in one line */
interface Side { runs: readonly DrawnRun[]; u: P }
const lineIn = (r: Pick<DrawnRun, "a" | "b">) => len(sub(r.b, r.a));
const longest = (rs: readonly DrawnRun[]) => rs.reduce((a, b) => (lineIn(b) > lineIn(a) ? b : a));
const sideOf = (runs: readonly DrawnRun[]): Side => { const l = longest(runs); return { runs, u: unit(sub(l.b, l.a)) }; };
/** from … to, along `u` */
const along = (rs: readonly DrawnRun[], u: P): [number, number] => { const t = rs.flatMap((r) => [dot(r.a, u), dot(r.b, u)]); return [Math.min(...t), Math.max(...t)]; };
const lengthOf = (s: Side) => { const [a, b] = along(s.runs, s.u); return b - a; };
/** how far left of `u` the line is: the longer gutters weigh more */
const acrossOf = (rs: readonly DrawnRun[], u: P) => rs.reduce((s, r) => s + (lineIn(r) * (cross(u, r.a) + cross(u, r.b))) / 2, 0) / (rs.reduce((s, r) => s + lineIn(r), 0) || 1);
/** parallel within the tape: ±1 ft at each end, and not turned away */
const parallel = (r: Pick<DrawnRun, "a" | "b">, u: P) => { const off = Math.abs(cross(u, sub(r.b, r.a))); return off <= 2 * TAPE_IN && off <= MAX_TURN * lineIn(r); };
const onOneLine = ({ runs, u }: Side) => { const c = acrossOf(runs, u); return runs.every((r) => parallel(r, u) && [r.a, r.b].every((p) => Math.abs(cross(u, p) - c) <= TAPE_IN)); };

/** does the line a–b go through the inside of the outline (convex, counter-clockwise), more than ±1 ft in from its sides? */
function goesThrough(a: P, b: P, outline: readonly P[]): boolean {
  let lo = 0, hi = 1;
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i]!, u = unit(sub(next(outline, i), p));
    const da = cross(u, sub(a, p)) - TAPE_IN - 1, db = cross(u, sub(b, p)) - TAPE_IN - 1;
    if (da <= 0 && db <= 0) return false;
    if (da < 0) lo = Math.max(lo, da / (da - db));
    if (db < 0) hi = Math.min(hi, da / (da - db));
  }
  return hi - lo > 1e-6;
}
const holds = (outline: readonly P[], p: P) => {
  let inside = false;
  outline.forEach((a, i) => { const b = next(outline, i); if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; });
  return inside;
};
const middle = (ps: readonly P[]): P => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
/** nothing of the same storey stands inside it, and it stands inside nothing */
const clear = (outline: readonly P[], others: readonly DrawnRun[], built: readonly (readonly P[])[]) =>
  !others.some((r) => goesThrough(r.a, r.b, outline)) && !built.some((o) => o.some((p, i) => goesThrough(p, next(o, i), outline)) || holds(o, middle(outline)));

/** the side the house is on, set by hand, agrees with the house being towards `inward` (none set — the drawing only guesses it) */
const agrees = (r: DrawnRun, inward: P) => !r.houseSide || (r.houseSide === "L") === cross(sub(r.b, r.a), inward) > 0;

/** what of the outline's side p–q has no gutter over it */
function bareOf(p: P, q: P, runs: readonly { a: P; b: P }[]): [P, P][] {
  const u = unit(sub(q, p)), L = len(sub(q, p));
  const cover = runs.map((r) => [dot(sub(r.a, p), u), dot(sub(r.b, p), u)].sort((x, y) => x - y) as [number, number]).sort((x, y) => x[0] - y[0]);
  const at = (t: number): P => [p[0] + u[0] * t, p[1] + u[1] * t];
  const out: [P, P][] = [];
  let done = 0;
  for (const [a, b] of [...cover, [L, L] as [number, number]]) {
    if (a - done > 1) out.push([at(done), at(a)]);
    done = Math.max(done, b);
  }
  return out;
}

/** a line round three sides: a middle one and two that go the same way from it, about as long */
function threeSided(c: Chain, others: readonly DrawnRun[], built: readonly P[][]): GableHouse | null {
  if (!c.points || c.closed || c.runs.length < 3) return null;
  // its four corners: the joints on a straight stretch, a little off it, are not corners
  let ps = [...c.points];
  for (let i = 1; i < ps.length - 1; ) {
    const a = ps[i - 1]!, b = ps[i + 1]!;
    if (Math.abs(cross(unit(sub(b, a)), sub(ps[i]!, a))) <= TAPE_IN && dot(sub(ps[i]!, a), sub(b, ps[i]!)) > 0) ps.splice(i, 1);
    else i++;
  }
  if (ps.length !== 4) return null;
  let full = [...c.points];
  if (cross(sub(ps[1]!, ps[0]!), sub(ps[2]!, ps[1]!)) < 0) { ps = ps.reverse(); full = full.reverse(); }
  const [p0, p1, p2, p3] = ps as [P, P, P, P];
  const u = unit(sub(p2, p1)), l1 = sub(p0, p1), l2 = sub(p3, p2);
  if (cross(u, l1) <= 0 || cross(u, l2) <= 0) return null; // the two go different ways: a Z
  const [longer, shorter] = len(l1) >= len(l2) ? [l1, l2] : [l2, l1];
  const w = unit(longer);
  if (Math.abs(dot(u, w)) > 0.5 || !parallel({ a: [0, 0], b: shorter }, w)) return null;
  if (len(shorter) < MIN_DEPTH_IN || len(shorter) < len(longer) / 2) return null;
  // the open side is square to the two: the shorter one's wall goes on without a gutter
  const end = Math.max(dot(p0, w), dot(p3, w));
  const on = (p: P, leg: P): P => { const v = unit(leg), t = (end - dot(p, w)) / dot(v, w); return [p[0] + v[0] * t, p[1] + v[1] * t]; };
  const e0 = on(p0, l1), e3 = on(p3, l2);
  const outline = [e0, ...full.slice(1, -1), e3], box = [e0, p1, p2, e3];
  if (!clear(box, others, built)) return null;
  const lines: GableHouse["lines"] = new Map();
  for (const r of c.runs) {
    const inward = sub(middle(box), r.a);
    if (!agrees(r, inward)) return null;
    const v = unit(sub(r.b, r.a)), n: P = [-v[1], v[0]];
    lines.set(r.id, { a: r.a, b: r.b, out: dot(n, inward) > 0 ? [-n[0], -n[1]] : n });
  }
  const bare = ([[p0, e0], [p3, e3]] as [P, P][]).filter(([a, b]) => len(sub(a, b)) > 1);
  return { story: c.story, outline, gables: [outline.length - 1], lines, bare };
}

interface Pair { a: Side; b: Side; span: number; outline: P[] }
/** two sides across from each other: the box between them, as long as both — where one is shorter its wall goes on without a gutter */
function pairOf(s: Side, t: Side): Pair | null {
  const [a, b] = lengthOf(s) >= lengthOf(t) ? [s, t] : [t, s];
  const u = a.u;
  if (!onOneLine({ runs: b.runs, u })) return null;
  const ca = acrossOf(a.runs, u), cb = acrossOf(b.runs, u), span = Math.abs(ca - cb);
  const [a0, a1] = along(a.runs, u), [b0, b1] = along(b.runs, u);
  if (span < MIN_DEPTH_IN || span > Math.min(MAX_SPAN_IN, 2 * (a1 - a0)) || Math.min(a1, b1) - Math.max(a0, b0) < (a1 - a0) / 2) return null;
  const n: P = [-u[1], u[0]], inA: P = ca < cb ? n : [-n[0], -n[1]];
  if (!a.runs.every((r) => agrees(r, inA)) || !b.runs.every((r) => agrees(r, [-inA[0], -inA[1]]))) return null;
  const lo = Math.min(a0, b0), hi = Math.max(a1, b1), low = Math.min(ca, cb), high = Math.max(ca, cb);
  const at = (t: number, c: number): P => [u[0] * t + n[0] * c, u[1] * t + n[1] * c];
  // the sides 0 and 2 have the gutters
  const [first, second] = ca < cb ? [a, b] : [b, a];
  return { a: first, b: second, span, outline: [at(lo, low), at(hi, low), at(hi, high), at(lo, high)] };
}

/** the house of a pair; `free` — the sides that are in no house yet */
function boxOf({ a, b, outline }: Pair, story: number, free: Set<Side>): GableHouse {
  const lines: GableHouse["lines"] = new Map(), bare: [P, P][] = [], gables: number[] = [];
  const hang = (rs: readonly DrawnRun[], i: number) => {
    const p = outline[i]!, q = next(outline, i), u = unit(sub(q, p));
    const at = (x: P): P => { const t = dot(sub(x, p), u); return [p[0] + u[0] * t, p[1] + u[1] * t]; };
    const hung = rs.map((r) => ({ a: at(r.a), b: at(r.b), out: [u[1], -u[0]] as P }));
    rs.forEach((r, k) => lines.set(r.id, hung[k]!));
    bare.push(...bareOf(p, q, hung));
  };
  hang(a.runs, 0);
  hang(b.runs, 2);
  for (const i of [1, 3]) {
    // a gutter hangs along the end too, its corners not joined: water runs there, no gable
    const p = outline[i]!, q = next(outline, i), u = unit(sub(q, p)), L = len(sub(q, p));
    const there = [...free].filter((s) => s.runs.every((r) => parallel(r, u) && agrees(r, [-u[1], u[0]]) && [r.a, r.b].every((x) => Math.abs(cross(u, sub(x, p))) <= TAPE_IN && dot(sub(x, p), u) > -TAPE_IN && dot(sub(x, p), u) < L + TAPE_IN)));
    if (there.reduce((n, s) => n + lengthOf(s), 0) < L / 2) { gables.push(i); continue; }
    there.forEach((s) => free.delete(s));
    hang(there.flatMap((s) => s.runs), i);
  }
  return { story, outline, gables, lines, bare };
}

/** the gutters in one line with a gap between them put together: each side of a house once */
function joined(sides: Side[], isHouse: (p: Pair) => boolean): Side[] {
  for (const s of sides)
    for (const x of sides) {
      if (x === s) continue;
      const both = sideOf([...s.runs, ...x.runs]);
      if (!onOneLine(both)) continue;
      const [a0, a1] = along(s.runs, both.u), [b0, b1] = along(x.runs, both.u);
      const from = Math.min(a1, b1), to = Math.max(a0, b0);
      const past = (o: Side) => { const [c0, c1] = along(o.runs, both.u), p = pairOf(both, o); return c0 < from && c1 > to && !!p && isHouse(p); };
      if (to - from <= GAP_IN || sides.some((o) => o !== s && o !== x && past(o))) return joined([...sides.filter((o) => o !== s && o !== x), both], isHouse);
    }
  return sides;
}

export function gableHouses(chains: readonly Chain[]): GableHouse[] {
  const out: GableHouse[] = [];
  for (const story of new Set(chains.map((c) => c.story))) {
    const here = chains.filter((c) => c.story === story);
    const runs = here.flatMap((c) => c.runs);
    const built: P[][] = here.filter((c) => c.closed).map((c) => [...c.points!]);
    const except = (own: readonly DrawnRun[]) => runs.filter((r) => !own.includes(r));
    for (const c of here) {
      const h = threeSided(c, except(c.runs), built);
      if (h) { out.push(h); built.push(h.outline); }
    }
    const isHouse = (p: Pair) => clear(p.outline, except([...p.a.runs, ...p.b.runs]), built);
    const straight = here.filter((c) => !c.closed && c.points).map((c) => sideOf(c.runs)).filter((s) => lengthOf(s) > 1 && onOneLine(s));
    const free = new Set(joined(straight, isHouse));
    for (;;) {
      const left = [...free];
      const pairs = left.flatMap((s, i) => left.slice(i + 1).flatMap((t) => pairOf(s, t) ?? [])).filter(isHouse);
      if (!pairs.length) break;
      // a side with only one across from it goes first: of four in a row — the two houses, not the yard between them; then the nearest two
      const ways = (s: Side) => pairs.filter((p) => p.a === s || p.b === s).length;
      const sure = pairs.filter((p) => ways(p.a) === 1 || ways(p.b) === 1);
      const from = sure.length ? sure : pairs;
      const p = from.reduce((x, y) => (y.span < x.span ? y : x));
      // as near to a third one: no telling which two — none of them gets a roof
      const rival = from.filter((x) => x !== p && [x.a, x.b].some((s) => s === p.a || s === p.b) && x.span - p.span <= 2 * TAPE_IN);
      for (const x of [p, ...rival]) { free.delete(x.a); free.delete(x.b); }
      if (rival.length) continue;
      const h = boxOf(p, story, free);
      out.push(h);
      built.push(h.outline);
    }
  }
  return out;
}
