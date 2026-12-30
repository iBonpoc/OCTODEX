/**
 * The house of a drawing in volume (#5149): the same gutters and downspouts, nothing counted here. What the drawing does not hold is not
 * made up, but for two things said on the screen: a storey is 10 ft (the estimate's own foot of downspout a storey) and the roof's slope.
 * Gutters all round — a hip roof; on two sides across from each other or on three — gables where there is none (gable.ts); any other open line of
 * gutters — its wall only, no roof but the strip over it. The roof goes OVERHANG_IN out over the walls (overhang.ts). Pure, plan inches, z up from the ground.
 */
import { DS_PIECE_IN, dsStoryOf } from "@octo/estimating-engine";
import { capSide, chainOf, faceOffsetIn, findCorners, houseSides, runEnds, pointOn, walkChain, type Drawing, type DrawnRun, type P } from "../geometry";
import { dsLabelFt } from "../canvas/dsLength";
import { gableHouses, type GableHouse } from "./gable";
import type { ElbowRules } from "../canvas/attrs";
import { dsWork, fittingsOf, guardShare, runWork } from "../canvas/partKind";
import { elbowsUp, OUTLET_IN, pipeOf } from "./fittings";
import { FASCIA_IN, onWall, OVERHANG_IN, wallsUnder, type Under } from "./overhang";
import { areaOf, crossesItself, roofOver, twoHeights, type P3 } from "./roof";

/** the roof's slope drawn: 5 in 12, a common one; the drawing holds none */
export const ROOF_RISE = 5 / 12;
export const STORY_IN = DS_PIECE_IN;

export type Part =
  /** `run` — the gutter over this wall: a tap on the wall says its length; none — a wall with no gutter */
  | { kind: "wall"; pts: P3[]; /** its storeys: from the 2nd up it has a tone of its own */ story: number; /** the piece above the 1st (`byStorey`) */ upper?: true; run?: string; /** no house behind it, only this wall: what hangs on its far side is seen as on the near one */ thin?: true }
  | { kind: "roof"; pts: P3[] }
  /** the board at the roof's edge; over a wall with no roof — the strip of the roof out over it, too. `run`, `thin` — as a wall's */
  | { kind: "eave"; pts: P3[]; run?: string; thin?: true }
  /** a wall's corner and its foot, the roof's ridge, hips, valleys and the slant over a gable: thin lines, or a lit wall is lost on the ground of the
   *  screen and two slopes in one another */
  | { kind: "edge"; pts: P3[] }
  /** a gutter or a downspout: a line in its part's colour; `off` — it only comes off */
  | { kind: "gutter" | "ds"; id: string; story: number; pts: P3[]; off?: true }
  /** a gutter guard: its ticks go along this part of the gutter */
  | { kind: "guard"; of: string; pts: P3[] }
  /** the fittings, `of` — whose they are: elbows (offsets) and a bare outlet of a downspout; a corner and an end cap of a gutter are signs at a point
   *  (both `pts` are it), `to` — where the gutter goes from it */
  | { kind: "elbow" | "outlet"; of: string; pts: P3[] }
  | { kind: "corner" | "cap"; of: string; pts: P3[]; inside?: true; /** an end cap: the left or the right one */ side?: "L" | "R"; to: P3 };
export interface House { parts: Part[]; /** a line of gutters that makes no house: no roof over it */ open: boolean; roof: boolean }

const storyOf = (r: Pick<DrawnRun, "attrs">) => Number(r.attrs.story) || 1;
/** on the outline's side i — from point i to the next one */
const onSide = (o: readonly P[], i: number, p: P) => {
  const a = o[i]!, b = o[(i + 1) % o.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L < 1;
};
const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1;

const insideOf = (o: readonly P[], p: P) => o.reduce((in_, a, i) => { const b = o[(i + 1) % o.length]!; return a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0] ? !in_ : in_; }, false);

/** the top of the roof under a point, below `z`; null — no roof there */
export function roofUnder(roof: readonly P3[][], p: P, z: number): number | null {
  let top: number | null = null;
  for (const f of roof) {
    let side = 0, inside = true;
    for (let i = 0; i < f.length && inside; i++) {
      const a = f[i]!, b = f[(i + 1) % f.length]!;
      const c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      if (Math.abs(c) < 1e-6) continue;
      if (side && Math.sign(c) !== side) inside = false;
      side = Math.sign(c);
    }
    if (!inside) continue;
    const h = heightAt(f, p);
    if (h !== null && h < z - 1 && (top === null || h > top)) top = h;
  }
  return top;
}

/** a shorter line is a corner of the slope at the wall, not a join: a foot, in */
const MEET_MIN = 12;
/** the line where an upright wall stands in a slope, between the wall's foot and its top; null — they do not meet */
export function meet(wall: readonly P3[], slope: readonly P3[]): [P3, P3] | null {
  const a = wall[0]!, b = wall[1]!, high = Math.max(...wall.map((p) => p[2])), w = slope.map((p): P => [p[0], p[1]]);
  let t0 = 0, t1 = 1;
  const ccw = areaOf(w) > 0 ? 1 : -1, side = (p: P3, i: number) => { const u = w[i]!, v = w[(i + 1) % w.length]!; return ccw * ((v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0])); };
  for (let i = 0; i < w.length; i++) {
    const s = side(a, i), e = side(b, i);
    if (s < 0 && e < 0) return null;
    if (s < 0) t0 = Math.max(t0, s / (s - e)); else if (e < 0) t1 = Math.min(t1, s / (s - e));
  }
  if (t1 - t0 < 1e-3) return null;
  const on = (t: number): P3 | null => { const p: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], z = heightAt(slope, p); return z !== null && z > 1 && z < high - 1 ? [p[0], p[1], z] : null; };
  const p = on(t0), q = on(t1);
  return p && q && Math.hypot(q[0] - p[0], q[1] - p[1]) >= MEET_MIN ? [p, q] : null;
}
/** the height of a slope's plane at a point of the plan; null — it is upright */
function heightAt(f: readonly P3[], p: P): number | null {
  const [a, b, c] = f as [P3, P3, P3];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nz = ux * vy - uy * vx;
  return Math.abs(nz) < 1e-6 ? null : a[2] - ((uy * vz - uz * vy) * (p[0] - a[0]) + (uz * vx - ux * vz) * (p[1] - a[1])) / nz;
}

/** a gutter's end, out from the wall by its size; at a corner — where it meets the next gutter, so the two lines close up */
function gutterEnd(x: DrawnRun, p: P, chain: readonly DrawnRun[], out: ReadonlyMap<string, P>): P {
  const o = out.get(x.id)!, f = faceOffsetIn(x);
  const own: P = [p[0] + o[0] * f, p[1] + o[1] * f];
  const next = chain.filter((y) => y.id !== x.id && (near(y.a, p) || near(y.b, p)));
  if (next.length !== 1) return own; // a loose end, or three lines in one point: no one corner
  const n = out.get(next[0]!.id)!, g = faceOffsetIn(next[0]!);
  const det = o[0] * n[1] - o[1] * n[0];
  if (Math.abs(det) < 0.2) return own; // nearly one line: they would meet far away
  return [p[0] + (f * n[1] - g * o[1]) / det, p[1] + (g * o[0] - f * n[0]) / det];
}

/** the sides of a gable house: which way is out, its walls under the roof's edge, the roof's own outline */
const madeSides = new WeakMap<GableHouse, { outs: P[]; walls: Under[]; roof: P[]; under: (p: P, q: P) => Under }>();
function sidesOf(g: GableHouse) {
  const was = madeSides.get(g);
  if (was) return was;
  const ps = g.outline, n = ps.length, turn = areaOf(ps) > 0 ? 1 : -1;
  const outs = ps.map((p, i): P => { const q = ps[(i + 1) % n]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(turn * (q[1] - p[1])) / L, (-turn * (q[0] - p[0])) / L]; });
  // where it stands at a house its walls and its roof go on to that one's wall, a little into it
  const into = -OVERHANG_IN - 2;
  const walls = wallsUnder(ps.map((a, i) => ({ a, b: ps[(i + 1) % n]!, out: outs[i]!, ...(i === g.joins ? { w: into } : {}) })));
  const roof = [...ps];
  if (g.joins !== undefined) {
    const far = wallsUnder(ps.map((a, i) => ({ a, b: ps[(i + 1) % n]!, out: outs[i]!, w: i === g.joins ? into : 0 })));
    roof[g.joins] = far[g.joins]!.a;
    roof[(g.joins + 1) % n] = far[g.joins]!.b;
  }
  const under = (p: P, q: P): Under => {
    const m: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let i = 0, least = Infinity;
    ps.forEach((a, k) => {
      const b = ps[(k + 1) % n]!, L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.min(1, Math.max(0, ((m[0] - a[0]) * (b[0] - a[0]) + (m[1] - a[1]) * (b[1] - a[1])) / L2));
      const far = Math.hypot(a[0] + (b[0] - a[0]) * t - m[0], a[1] + (b[1] - a[1]) * t - m[1]);
      if (far < least) { least = far; i = k; }
    });
    const w = walls[i]!, o = outs[i]!, to = (x: P): P => (near(x, ps[i]!) ? w.a : near(x, ps[(i + 1) % n]!) ? w.b : [x[0] - o[0] * w.w, x[1] - o[1] * w.w]);
    return { a: to(p), b: to(q), w: w.w };
  };
  const made = { outs, walls, roof, under };
  madeSides.set(g, made);
  return made;
}

/** `rules` — the company's defaults of the elbows (the estimate counts by them) */
export function houseOf(d: Drawing, rules?: ElbowRules): House {
  const parts: Part[] = [];
  const roofs: P3[][] = [];
  const side = houseSides(d);
  /** `closed` — a line all round; `around` — and the house is inside it, by the plan's own side of every gutter; `roofed` — a roof can be drawn over it */
  const chains: { chain: DrawnRun[]; walk: ReturnType<typeof walkChain>; closed: boolean; around: boolean; roofed: boolean }[] = [];
  const out = new Map<string, P>(); // away from the house, by the gutter
  const hung = new Map<string, DrawnRun>(); // where the roof's edge is
  const under = new Map<string, Under>(); // where its wall stands
  const seen = new Set<string>();
  let open = false;
  // an inch over the slopes: a line in their very plane is half hidden by the one painted after it
  const over = (p: P3): P3 => [p[0], p[1], p[2] + 1];
  const folds: Part[] = [];
  const fold = (p: P3, q: P3) => folds.push({ kind: "edge", pts: [over(p), over(q)] });
  const board = (p: P3, q: P3, more: { run?: string; thin?: true } = {}) => {
    const low = (v: P3): P3 => [v[0], v[1], v[2] - FASCIA_IN];
    parts.push({ kind: "eave", ...more, pts: [low(p), low(q), q, p] }, { kind: "edge", pts: [low(p), low(q)] });
  };
  /** a line round the wall between its storeys */
  const levels = (p: P, q: P, story: number) => { for (let k = 1; k < story; k++) parts.push({ kind: "edge", pts: [[p[0], p[1], k * STORY_IN], [q[0], q[1], k * STORY_IN]] }); };
  for (const r of d.runs) {
    if (seen.has(r.id)) continue;
    const ids = chainOf(d, r.id);
    ids.forEach((id) => seen.add(id));
    const chain = d.runs.filter((x) => ids.has(x.id));
    const walk = walkChain(chain, near);
    const closed = !!walk && walk.points.length === chain.length && chain.length > 2 && !crossesItself(walk.points);
    const inside = closed && areaOf(walk!.points) > 0 ? "L" : "R";
    const around = closed && walk!.steps.every((s) => side(chain.find((x) => x.id === s.id)!) === (s.forward ? inside : inside === "L" ? "R" : "L"));
    chains.push({ chain, walk, closed, around, roofed: around });
  }
  // a yard: a closed line with the house outside of it, inside another one of the same storey (a storey above stands on the roof, it is no yard) — how the roof goes round it the drawing does not say
  for (const c of chains) if (c.around && chains.some((y) => y.closed && !y.around && storyOf(y.chain[0]!) === storyOf(c.chain[0]!) && y.walk!.points.every((p) => insideOf(c.walk!.points, p)))) c.roofed = false;
  const gabled = gableHouses(chains.map((c) => ({ story: storyOf(c.chain[0]!), runs: c.chain, ...(c.closed && !c.roofed ? { points: null, closed: false } : { points: c.walk?.points ?? null, closed: c.closed }) })), (r) => side(r)); // (a line round no known house is no side of another one)
  const inGabled = new Map<string, GableHouse>(gabled.flatMap((g) => [...g.lines.keys()].map((id) => [id, g] as const)));
  for (const { chain: drawn, walk, roofed } of chains) {
    const house = inGabled.get(drawn[0]!.id);
    // the sides of a gable house are straightened: a taped line is a few inches off, a wall under a roof is not
    const chain = drawn.map((x) => ({ ...x, ...house?.lines.get(x.id) }));
    const z = storyOf(drawn[0]!) * STORY_IN;
    const roof = roofed ? roofOver(walk!.points, z, ROOF_RISE) : null;
    const thin = !roof?.slopes.length && !house;
    const outs = chain.map((x): P => {
      const L = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1;
      const left: P = [-(x.b[1] - x.a[1]) / L, (x.b[0] - x.a[0]) / L];
      // the plan's own side of it (`houseSides`): by its line, or as the person turned it
      return house?.lines.get(x.id)?.out ?? (side(x) === "L" ? [-left[0], -left[1]] : left);
    });
    const walls = house ? chain.map((x) => sidesOf(house).under(x.a, x.b)) : wallsUnder(chain.map((x, i) => ({ a: x.a, b: x.b, out: outs[i]! })));
    chain.forEach((x, i) => {
      const w = walls[i]!, more = { run: x.id, ...(thin ? { thin: true as const } : {}) };
      hung.set(x.id, x);
      out.set(x.id, outs[i]!);
      under.set(x.id, w);
      // under a roof the wall goes up to the soffit; alone — to the strip of the roof over it
      const top = thin ? z + w.w * ROOF_RISE : z - FASCIA_IN;
      board([x.a[0], x.a[1], z], [x.b[0], x.b[1], z], more);
      if (thin && w.w > 1) parts.push({ kind: "eave", ...more, pts: [[x.a[0], x.a[1], z], [x.b[0], x.b[1], z], [w.b[0], w.b[1], top], [w.a[0], w.a[1], top]] }, { kind: "edge", pts: [[w.a[0], w.a[1], top], [w.b[0], w.b[1], top]] });
      parts.push({ kind: "wall", story: storyOf(x), ...more, pts: [[w.a[0], w.a[1], 0], [w.b[0], w.b[1], 0], [w.b[0], w.b[1], top], [w.a[0], w.a[1], top]] });
      for (const [p, q] of [[w.a, w.b], [w.a, w.a], [w.b, w.b]] as const) parts.push({ kind: "edge", pts: [[p[0], p[1], 0], [q[0], q[1], p === q ? top : 0]] });
      levels(w.a, w.b, storyOf(x));
    });
    for (const x of chain) {
      const [a, b] = [x.a, x.b].map((p) => gutterEnd(x, p, chain, out)) as [P, P];
      parts.push({ kind: "gutter", id: x.id, story: storyOf(x), pts: [[a[0], a[1], z], [b[0], b[1], z]], ...(runWork(x) === "remove" ? { off: true as const } : {}) });
      const g = guardShare(x);
      if (g) parts.push({ kind: "guard", of: x.id, pts: [[a[0], a[1], z], [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, z]] });
    }
    if (thin) open = true;
    roofs.push(...(roof?.slopes ?? []));
    for (const [p, q] of roof?.folds ?? []) fold(p, q);
  }
  for (const g of gabled) {
    const z = g.story * STORY_IN;
    // a wing's roof goes on to the wall of the house it stands at, under that one's own overhang
    const ring = sidesOf(g).roof;
    const { slopes, gables, folds: lines } = g.high ? twoHeights(ring, z, g.high * STORY_IN) : roofOver(ring, z, ROOF_RISE, g.gables);
    const zAt = (p: P) => (g.high && onSide(g.outline, 2, p) ? g.high * STORY_IN : z);
    roofs.push(...slopes);
    for (const [p, q] of lines) fold(p, q);
    const story = Math.max(g.story, g.high ?? 0);
    const wall = (pts: P3[]) => parts.push({ kind: "wall", story, pts });
    const edge = (p: P3, q: P3) => parts.push({ kind: "edge", pts: [p, q] });
    for (const [p, q] of g.bare) {
      const { a, b } = sidesOf(g).under(p, q), up = Math.min(zAt(p), zAt(q));
      board([p[0], p[1], up], [q[0], q[1], up]);
      wall([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], up - FASCIA_IN], [a[0], a[1], up - FASCIA_IN]]);
      edge([a[0], a[1], 0], [b[0], b[1], 0]);
      levels(a, b, Math.round(up / STORY_IN));
    }
    for (const top of gables) {
      const a = top[0]!, b = top[top.length - 1]!;
      // a wing's end that stands at the house: the house's own wall is there
      if (g.joins !== undefined && onSide(ring, g.joins, [a[0], a[1]]) && onSide(ring, g.joins, [b[0], b[1]])) continue;
      // the wall under it stands in too: up to the soffit as wide as the walls are, from there on — between the slopes, as wide as the roof
      const side = sidesOf(g), i = g.outline.findIndex((_, k) => onSide(g.outline, k, [a[0], a[1]]) && onSide(g.outline, k, [b[0], b[1]]));
      const w = side.walls[i]!, o = side.outs[i]!, to = (p: P3, down = 0): P3 => [p[0] - o[0] * w.w, p[1] - o[1] * w.w, p[2] - down];
      const [wa, wb] = Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < Math.hypot(w.b[0] - a[0], w.b[1] - a[1]) ? [w.a, w.b] : [w.b, w.a];
      const la = to(a, FASCIA_IN), lb = to(b, FASCIA_IN), L2 = (lb[0] - la[0]) ** 2 + (lb[1] - la[1]) ** 2 || 1;
      const up = (p: P): P3 => [p[0], p[1], la[2] + (lb[2] - la[2]) * Math.min(1, Math.max(0, ((p[0] - la[0]) * (lb[0] - la[0]) + (p[1] - la[1]) * (lb[1] - la[1])) / L2))];
      wall([[wb[0], wb[1], 0], [wa[0], wa[1], 0], up(wa), up(wb)]);
      wall([lb, la, ...top.map((p) => to(p, 2))]); // (a little under the slopes: in their very plane its edge shows through)
      edge([wa[0], wa[1], 0], [wb[0], wb[1], 0]);
      levels(wa, wb, story);
      for (const p of [wa, wb]) edge([p[0], p[1], 0], up(p));
      top.slice(1).forEach((p, k) => { fold(top[k]!, p); board(top[k]!, p); });
    }
  }
  // where an upper wall comes out of the lower roof: the line between the two houses
  for (const w of parts.flatMap((p) => (p.kind === "wall" && p.story > 1 && p.pts[0]![2] === 0 ? [p] : []))) for (const f of roofs) { const s = meet(w.pts, f); if (s) fold(...s); }
  for (const pts of roofs) parts.push({ kind: "roof", pts });
  parts.push(...folds);
  // the corners and the ends of the lines, over the gutters they join
  const found = findCorners(d), ends = runEnds(d, found);
  const lines = new Map(parts.flatMap((p) => (p.kind === "gutter" ? [[p.id, p] as const] : [])));
  for (const k of found) {
    const [x, y] = k.runs, g = lines.get(x.id);
    if (!g || g.off || lines.get(y.id)?.off) continue; // a gutter there only comes off: no new corner is made
    parts.push({ kind: "corner", of: x.id, pts: [g.pts[x.end]!, g.pts[x.end]!], to: g.pts[1 - x.end]!, ...(k.kind === "in" ? { inside: true as const } : {}) });
  }
  for (const [id, g] of lines) for (const e of [0, 1] as const) if (!g.off && ends[id]?.[e]?.kind === "cap") parts.push({ kind: "cap", of: id, pts: [g.pts[e]!, g.pts[e]!], side: capSide(e, side(d.runs.find((r) => r.id === id)!)), to: g.pts[1 - e]! });
  for (const ds of d.downspouts) {
    const r = hung.get(ds.runId);
    if (!r) continue;
    const p = pointOn(r, ds.atIn);
    const o = out.get(r.id)!, f = faceOffsetIn(r);
    const top = storyOf(r) * STORY_IN;
    const x = p[0] + o[0] * f, y = p[1] + o[1] * f;
    const ft = dsLabelFt(ds, r.attrs);
    const n = { ...fittingsOf(ds, r, rules), drain: ds.bottom.kind === "drain" };
    // elbows at the top bring it under the roof to the wall; none — it hangs straight down from the gutter
    const at = onWall(under.get(r.id)!, o, p, 4), foot: P = !ds.outletOnly && elbowsUp(n) > 0 ? at : [x, y];
    // onto the lower roof — to the roof drawn there; none drawn — as far as its own feet go; else to the ground
    const bottom = ds.bottom.kind === "lower_roof" && dsStoryOf(ds, storyOf(r)) > 1
      ? roofUnder(roofs, foot, top) ?? Math.max(0, top - (ft ? ft * 12 : STORY_IN))
      : 0;
    // an outlet alone has no pipe: a short stub under the gutter
    if (ds.outletOnly) {
      if (dsWork(ds, r) !== "remove") parts.push({ kind: "outlet", of: ds.id, pts: [[x, y, top], [x, y, top - OUTLET_IN]] });
      continue;
    }
    parts.push(...pipeOf({ id: ds.id, story: storyOf(r), ...(dsWork(ds, r) === "remove" ? { off: true as const } : {}) }, [x, y, top], at, o, bottom, n));
  }
  return { parts, open, roof: roofs.length > 0 };
}
