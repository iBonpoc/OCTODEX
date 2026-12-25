/**
 * Houses with a gutter not on every side (the 3D trial, the founder 24.12: «а если дом с 2 гаттерсами двух уклонная крыша»). Water runs to the
 * sides with a gutter, the others are gables: two gutters across from each other — a gable roof, the ridge between them; a line round three
 * sides — a slope to each, the fourth a gable. Two on two storeys — one house with a long slope and a short one; one line going on from a
 * house's side — a low wing of it. A pair is made only when there is one way to make it; any other line alone, an L and anything else make
 * no house here. «Только снять» is a side like the others: an old gutter hangs there, so water runs there. Pure, plan inches.
 */
import { DS_PIECE_IN } from "@octo/estimating-engine";
import type { DrawnRun, P } from "../geometry";
import { areaOf, crossesItself } from "./roof";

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
  /** the storey of its side 2 when it is another one: a house with a long slope and a short one */
  high?: number;
  /** a wing: this side of it stands at a house */
  joins?: number;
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

/** a gutter's end this near to a house is at it: drawn with a finger, ±1 ft on each of the two */
const AT_HOUSE_IN = 2 * TAPE_IN;
/**
 * A gutter alone that goes on from a house's side: a low wing there, its gutter on one long side, none on the other. Only when it is plain: it runs straight away
 * from that side, its end is at it, its own house side is towards the rest of that side, it is no higher than the house, nothing else stands there.
 */
function wingOf(s: Side, story: number, houses: readonly GableHouse[], isLeft: (r: DrawnRun) => boolean, clearFor: (o: readonly P[]) => boolean): GableHouse | null {
  const r = longest(s.runs), left = isLeft(r);
  if (s.runs.some((x) => isLeft(x) !== left && dot(sub(x.b, x.a), s.u) > 0)) return null;
  const inward: P = left ? [-s.u[1], s.u[0]] : [s.u[1], -s.u[0]];
  const found = houses.flatMap((h) => h.outline.flatMap((p, i): GableHouse[] => {
    const q = next(h.outline, i), v = unit(sub(q, p)), L = len(sub(q, p)), away: P = [v[1], -v[0]];
    if (h.joins !== undefined || story > Math.min(h.story, h.high ?? h.story) || Math.abs(dot(v, s.u)) > MAX_TURN) return [];
    const d = s.runs.flatMap((x) => [x.a, x.b]).map((x) => dot(sub(x, p), away));
    if (Math.abs(Math.min(...d)) > AT_HOUSE_IN || Math.max(...d) < MIN_DEPTH_IN) return [];
    const t = dot(sub(middle([r.a, r.b]), p), v), way = Math.sign(dot(inward, v)), depth = way > 0 ? L - t : t;
    if (t < -TAPE_IN || t > L + TAPE_IN || depth < MIN_DEPTH_IN || depth > MAX_SPAN_IN) return [];
    const far = Math.max(...d), end = way > 0 ? L : 0;
    const at = (x: number, y: number): P => [p[0] + v[0] * x + away[0] * y, p[1] + v[1] * x + away[1] * y];
    // round it with the inside on the left; side 0 has the gutter
    const outline = way > 0 ? [at(t, 0), at(t, far), at(end, far), at(end, 0)] : [at(t, far), at(t, 0), at(end, 0), at(end, far)];
    if (!clearFor(outline)) return [];
    const u = unit(sub(outline[1]!, outline[0]!));
    const on = (x: P): P => { const k = Math.min(far, Math.max(0, dot(sub(x, p), away))); return at(t, k); };
    const lines: GableHouse["lines"] = new Map(s.runs.map((x) => [x.id, { a: on(x.a), b: on(x.b), out: [u[1], -u[0]] as P }]));
    return [{ story, outline, gables: [1, 3], lines, bare: [...bareOf(outline[0]!, outline[1]!, [...lines.values()]), [outline[2]!, outline[3]!]], joins: way > 0 ? 3 : 1 }];
  }));
  return found.length === 1 ? found[0]! : null;
}

/** lies on a side of a house that is there: both ends within the tape */
const atWall = (a: P, b: P, houses: readonly (readonly P[])[]) => houses.some((o) => o.some((p, i) => {
  const q = next(o, i), u = unit(sub(q, p)), L = len(sub(q, p));
  return [a, b].every((x) => { const t = dot(sub(x, p), u); return Math.abs(cross(u, sub(x, p))) <= TAPE_IN && t >= -TAPE_IN && t <= L + TAPE_IN; });
}));
/**
 * A line with a bay or a jog in it, alone or with one across from it (h14, the founder 24.12: «с эркерами… не со всех сторон были гаттерсы»): the outline is
 * closed where there is no gutter. Only plainly: the side without one is square to both gutters it joins — the shorter one's wall goes on straight to it, no
 * more than its line is long — or it stands at the wall of a house (`walls`). `isLeft` — the house is on the left of the gutter as it is drawn.
 */
function ringOf(cs: readonly { points: readonly P[]; runs: readonly DrawnRun[] }[], story: number, others: readonly DrawnRun[], walls: readonly (readonly P[])[], isLeft: (r: DrawnRun) => boolean): GableHouse | null {
  const same = (p: P, q: P) => len(sub(p, q)) <= 1;
  // each line walked with the house on the left
  const ways: P[][] = [];
  for (const c of cs) {
    const inside = c.runs.map((r) => {
      const i = c.points.findIndex((p, k) => k < c.points.length - 1 && ((same(p, r.a) && same(c.points[k + 1]!, r.b)) || (same(p, r.b) && same(c.points[k + 1]!, r.a))));
      return i < 0 ? null : isLeft(r) === same(c.points[i]!, r.a);
    });
    if (inside.some((x) => x === null || x !== inside[0])) return null;
    ways.push(inside[0] ? [...c.points] : [...c.points].reverse());
  }
  const outline: P[] = [], gables: number[] = [], bare: [P, P][] = [];
  let joins: number | undefined;
  for (let k = 0; k < ways.length; k++) {
    const w = ways[k]!, n = ways[(k + 1) % ways.length]!;
    outline.push(...(k === 0 ? w : w.slice(outline.length && same(outline[outline.length - 1]!, w[0]!) ? 1 : 0)));
    const a = w[w.length - 1]!, b = n[0]!, u = unit(sub(a, w[w.length - 2]!)), v = unit(sub(n[1]!, b)), g = sub(b, a);
    if (len(g) <= 1) return null;
    const wall = atWall(a, b, walls);
    if (!wall) {
      if (dot(u, v) > -Math.cos((10 * Math.PI) / 180)) return null;
      if (len(sub(a, w[w.length - 2]!)) < MIN_DEPTH_IN || len(sub(n[1]!, b)) < MIN_DEPTH_IN) return null; // a short return round a corner
      const e = dot(g, u), room = Math.max(...[w, n].map((l) => l.slice(1).reduce((s, p, i) => s + len(sub(p, l[i]!)), 0))) / 2;
      if (Math.abs(e) > room) return null;
      if (e > TAPE_IN) { const p: P = [a[0] + u[0] * e, a[1] + u[1] * e]; bare.push([a, p]); outline.push(p); gables.push(outline.length - 1); }
      else if (e < -TAPE_IN) { const p: P = [b[0] + v[0] * e, b[1] + v[1] * e]; bare.push([p, b]); gables.push(outline.length - 1); outline.push(p); }
      else gables.push(outline.length - 1);
    } else { joins = outline.length - 1; gables.push(joins); }
  }
  if (outline.length < 4 || areaOf(outline) < MIN_DEPTH_IN ** 2 / 2 || crossesItself(outline) || others.some((r) => holds(outline, middle([r.a, r.b])))) return null;
  const lines: GableHouse["lines"] = new Map(cs.flatMap((c) => c.runs).map((r) => { const d = unit(sub(r.b, r.a)), n: P = [-d[1], d[0]]; return [r.id, { a: r.a, b: r.b, out: isLeft(r) ? [-n[0], -n[1]] : n }]; }));
  return { story, outline, gables, lines, bare, ...(joins === undefined ? {} : { joins }) };
}

/** `sideOfRun` — which side of a gutter the house is on, as the drawing shows it */
export function gableHouses(chains: readonly Chain[], sideOfRun?: (r: DrawnRun) => "L" | "R"): GableHouse[] {
  const out: GableHouse[] = [];
  const alone: { side: Side; story: number }[] = [];
  const all = chains.flatMap((c) => c.runs);
  const outlines: P[][] = chains.filter((c) => c.closed).map((c) => [...c.points!]);
  const others = (own: readonly DrawnRun[]) => all.filter((r) => !own.includes(r));
  // from the top storey down: a low bay stands at the wall of the house over it
  for (const story of [...new Set(chains.map((c) => c.story))].sort((a, b) => b - a)) {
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
    if (sideOfRun) {
      const left = (r: DrawnRun) => sideOfRun(r) === "L", taken = new Set(out.flatMap((h) => [...h.lines.keys()]));
      const loose = here.filter((c) => !c.closed && c.points && !taken.has(c.runs[0]!.id));
      for (const c of loose.filter((x) => !onOneLine(sideOf(x.runs)))) {
        if (taken.has(c.runs[0]!.id)) continue;
        const ring = (cs: Chain[]) => ringOf(cs.map((x) => ({ points: x.points!, runs: x.runs })), story, except(cs.flatMap((x) => x.runs)), out.map((h) => h.outline), left);
        const two = loose.filter((x) => x !== c && !taken.has(x.runs[0]!.id)).flatMap((x) => { const h = ring([c, x]); return h ? [h] : []; });
        const h = ring([c]) ?? (two.length === 1 ? two[0]! : null);
        if (!h) continue;
        out.push(h);
        built.push(h.outline);
        for (const id of h.lines.keys()) taken.add(id);
        for (const s of [...free]) if (s.runs.some((r) => taken.has(r.id))) free.delete(s);
      }
    }
    alone.push(...[...free].map((side) => ({ side, story })));
  }
  // two sides across from each other on two storeys (the founder's drawing 24.12): one house, the roof goes down further on the lower side. Of the
  // same storey is told first; the only way to pair both — or none
  outlines.push(...out.map((h) => h.outline));
  const left = new Set(alone);
  const mixed = alone.flatMap((x, i) => alone.slice(i + 1).flatMap((y) => {
    const p = x.story === y.story ? null : pairOf(x.side, y.side);
    // steeper than 12 in 12 — no roof
    return p && clear(p.outline, others([...p.a.runs, ...p.b.runs]), outlines) && Math.abs(x.story - y.story) * DS_PIECE_IN <= p.span * 0.6 ? [{ p, x, y }] : [];
  }));
  for (const m of mixed) {
    if (mixed.some((o) => o !== m && [o.x, o.y].some((k) => k === m.x || k === m.y))) continue;
    const storyAt = (s: Side) => (s === m.x.side ? m.x.story : m.y.story);
    const h = boxOf(m.p, storyAt(m.p.a), new Set());
    out.push({ ...h, high: storyAt(m.p.b) });
    outlines.push(h.outline);
    left.delete(m.x);
    left.delete(m.y);
  }
  if (sideOfRun) {
    const houses = [...out];
    for (const k of left) {
      const w = wingOf(k.side, k.story, houses, (r) => sideOfRun(r) === "L", (o) => clear(o, others(k.side.runs), outlines));
      if (w) { out.push(w); outlines.push(w.outline); }
    }
  }
  return out;
}
