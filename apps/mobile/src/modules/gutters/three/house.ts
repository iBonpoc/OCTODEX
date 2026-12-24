/**
 * The house of a drawing in volume (the 3D trial): the same gutters and downspouts, nothing counted here. What the drawing does not hold is not
 * made up, but for two things said on the screen: a storey is 10 ft (the estimate's own foot of downspout a storey) and the roof's slope.
 * Gutters all round — a hip roof; on two sides across from each other or on three — gables where there is none (gable.ts); any other open line of
 * gutters — its wall only, no roof. Pure, plan inches, z up from the ground.
 */
import { DS_PIECE_IN, dsStoryOf } from "@octo/estimating-engine";
import { chainOf, faceOffsetIn, houseSides, pointOn, walkChain, type Drawing, type DrawnRun, type P } from "../geometry";
import { dsLabelFt } from "../canvas/dsLength";
import { gableHouses, type GableHouse } from "./gable";
import { areaOf, crossesItself, roofOver, type P3 } from "./roof";

/** the roof's slope drawn: 5 in 12, a common one; the drawing holds none */
export const ROOF_RISE = 5 / 12;
export const STORY_IN = DS_PIECE_IN;

export type Part =
  /** `run` — the gutter over this wall: a tap on the wall says its length; none — a wall with no gutter */
  | { kind: "wall"; pts: P3[]; run?: string }
  | { kind: "roof"; pts: P3[] }
  /** a wall's corner and its foot, the roof's ridge, hips, valleys and the slant over a gable: thin lines, or a lit wall is lost on the ground of the
   *  screen and two slopes in one another */
  | { kind: "edge"; pts: P3[] }
  /** a gutter or a downspout: a line in its storey's colour; `off` — it only comes off */
  | { kind: "gutter" | "ds"; id: string; story: number; pts: P3[]; off?: true };
export interface House { parts: Part[]; /** a line of gutters that makes no house: no roof over it */ open: boolean; roof: boolean }

const storyOf = (r: Pick<DrawnRun, "attrs">) => Number(r.attrs.story) || 1;
const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1;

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
    const [a, b, c] = f as [P3, P3, P3];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(nz) < 1e-6) continue;
    const h = a[2] - (nx * (p[0] - a[0]) + ny * (p[1] - a[1])) / nz;
    if (h < z - 1 && (top === null || h > top)) top = h;
  }
  return top;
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

export function houseOf(d: Drawing): House {
  const parts: Part[] = [];
  const roofs: P3[][] = [];
  const side = houseSides(d);
  const chains: { chain: DrawnRun[]; walk: ReturnType<typeof walkChain>; closed: boolean }[] = [];
  const out = new Map<string, P>(); // away from the house, by the gutter
  const hung = new Map<string, DrawnRun>(); // where its wall stands
  const seen = new Set<string>();
  let open = false;
  // an inch over the slopes: a line in their very plane is half hidden by the one painted after it
  const over = (p: P3): P3 => [p[0], p[1], p[2] + 1];
  const folds: Part[] = [];
  const fold = (p: P3, q: P3) => folds.push({ kind: "edge", pts: [over(p), over(q)] });
  for (const r of d.runs) {
    if (seen.has(r.id)) continue;
    const ids = chainOf(d, r.id);
    ids.forEach((id) => seen.add(id));
    const chain = d.runs.filter((x) => ids.has(x.id));
    const walk = walkChain(chain, near);
    chains.push({ chain, walk, closed: !!walk && walk.points.length === chain.length && chain.length > 2 && !crossesItself(walk.points) });
  }
  const gabled = gableHouses(chains.map((c) => ({ story: storyOf(c.chain[0]!), runs: c.chain, points: c.walk?.points ?? null, closed: c.closed })));
  const inGabled = new Map<string, GableHouse>(gabled.flatMap((g) => [...g.lines.keys()].map((id) => [id, g] as const)));
  for (const { chain: drawn, walk, closed } of chains) {
    const house = inGabled.get(drawn[0]!.id);
    // the sides of a gable house are straightened: a taped line is a few inches off, a wall under a roof is not
    const chain = drawn.map((x) => ({ ...x, ...house?.lines.get(x.id) }));
    const z = storyOf(drawn[0]!) * STORY_IN;
    const ccw = closed && areaOf(walk!.points) > 0;
    for (const x of chain) {
      const L = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1;
      const left: P = [-(x.b[1] - x.a[1]) / L, (x.b[0] - x.a[0]) / L];
      const forward = walk?.steps.find((s) => s.id === x.id)?.forward ?? true;
      // a closed outline knows its inside; an open one — the side the drawing itself has
      const inLeft = closed ? ccw === forward : side(x) === "L";
      const o: P = house?.lines.get(x.id)?.out ?? (inLeft ? [-left[0], -left[1]] : left);
      hung.set(x.id, x);
      out.set(x.id, o);
      parts.push({ kind: "wall", run: x.id, pts: [[x.a[0], x.a[1], 0], [x.b[0], x.b[1], 0], [x.b[0], x.b[1], z], [x.a[0], x.a[1], z]] });
      for (const [p, q] of [[x.a, x.b], [x.a, x.a], [x.b, x.b]] as const) parts.push({ kind: "edge", pts: [[p[0], p[1], 0], [q[0], q[1], p === q ? z : 0]] });
    }
    for (const x of chain) {
      const [a, b] = [x.a, x.b].map((p) => gutterEnd(x, p, chain, out)) as [P, P];
      parts.push({ kind: "gutter", id: x.id, story: storyOf(x), pts: [[a[0], a[1], z], [b[0], b[1], z]], ...(x.attrs.install === false ? { off: true as const } : {}) });
    }
    const roof = closed ? roofOver(walk!.points, z, ROOF_RISE) : null;
    if (!roof?.slopes.length && !house) open = true;
    roofs.push(...(roof?.slopes ?? []));
    for (const [p, q] of roof?.folds ?? []) fold(p, q);
  }
  for (const g of gabled) {
    const z = g.story * STORY_IN;
    const { slopes, gables, folds: lines } = roofOver(g.outline, z, ROOF_RISE, g.gables);
    roofs.push(...slopes);
    for (const [p, q] of lines) fold(p, q);
    const wall = (pts: P3[]) => parts.push({ kind: "wall", pts });
    const edge = (p: P3, q: P3) => parts.push({ kind: "edge", pts: [p, q] });
    for (const [p, q] of g.bare) {
      wall([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], z], [p[0], p[1], z]]);
      edge([p[0], p[1], 0], [q[0], q[1], 0]);
    }
    for (const top of gables) {
      const a = top[0]!, b = top[top.length - 1]!;
      wall([[b[0], b[1], 0], [a[0], a[1], 0], ...top]);
      edge([a[0], a[1], 0], [b[0], b[1], 0]);
      for (const p of [a, b]) edge([p[0], p[1], 0], p);
      top.slice(1).forEach((p, i) => fold(top[i]!, p));
    }
  }
  for (const pts of roofs) parts.push({ kind: "roof", pts });
  parts.push(...folds);
  for (const ds of d.downspouts) {
    const r = hung.get(ds.runId);
    if (!r || ds.outletOnly) continue; // an outlet alone has no pipe
    const p = pointOn(r, ds.atIn);
    const o = out.get(r.id)!, f = faceOffsetIn(r);
    const top = storyOf(r) * STORY_IN;
    const x = p[0] + o[0] * f, y = p[1] + o[1] * f;
    const ft = dsLabelFt(ds, r.attrs);
    // onto the lower roof — to the roof drawn there; none drawn — as far as its own feet go; else to the ground
    const bottom = ds.bottom.kind === "lower_roof" && dsStoryOf(ds, storyOf(r)) > 1
      ? roofUnder(roofs, [x, y], top) ?? Math.max(0, top - (ft ? ft * 12 : STORY_IN))
      : 0;
    parts.push({ kind: "ds", id: ds.id, story: storyOf(r), pts: [[x, y, top], [x, y, bottom]], ...(ds.install === false || r.attrs.install === false ? { off: true as const } : {}) });
  }
  return { parts, open, roof: roofs.length > 0 };
}
