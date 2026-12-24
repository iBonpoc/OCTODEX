/**
 * The roof over an outline (the 3D trial). A side with a gutter: water runs down to it, its plane rises from it at one slope; every side with
 * a gutter — a hip roof. The outline shrinks inwards, those sides at one speed; what each side sweeps on the way is its plane, cut into flat
 * pieces at every change of the shrinking outline (a side gone, the outline split in two). A side without one — a gable: it stands still, and
 * what it sweeps is upright, the wall under the slopes. Pure, plan inches.
 */
import type { P } from "../geometry";

export type P3 = [number, number, number];

const EPS = 1e-6;
/** plan inches: nearer than this is the same point */
const SAME = 0.05;
const sub = (p: P, q: P): P => [p[0] - q[0], p[1] - q[1]];
const cross = (u: P, v: P) => u[0] * v[1] - u[1] * v[0];
const dot = (u: P, v: P) => u[0] * v[0] + u[1] * v[1];
const len = (v: P) => Math.hypot(v[0], v[1]);
const unit = (v: P): P => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; };
const at = <T,>(a: readonly T[], i: number): T => a[((i % a.length) + a.length) % a.length]!;

export const areaOf = (ps: readonly P[]): number => ps.reduce((s, p, i) => s + cross(p, at(ps, i + 1)), 0) / 2;

/** a corner of the outline and the side that starts at it: its number in the outline given, still — a gable */
interface Corner { p: P; side: number; still: boolean }
/** no point twice, no point in the middle of a straight side, no spike (a side walked there and back) */
function clean(ps: readonly Corner[]): Corner[] {
  const out = [...ps];
  for (let i = 0; out.length > 2 && i < out.length; ) {
    const a = at(out, i - 1), b = out[i]!, p = a.p, q = b.p, r = at(out, i + 1).p;
    const twice = len(sub(p, q)) < SAME;
    if (twice || Math.abs(cross(unit(sub(q, p)), unit(sub(r, q)))) < 1e-4) {
      // the side with no length left goes, not the one after it
      if (twice) out[(i - 1 + out.length) % out.length] = { ...b, p };
      out.splice(i, 1);
      i = Math.max(0, i - 2);
    } else i++;
  }
  return out;
}

/** does the outline cross itself? then no roof is drawn: there is no telling what is inside */
export function crossesItself(ps: readonly P[]): boolean {
  const n = ps.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = ps[i]!, b = at(ps, i + 1), c = ps[j]!, d = at(ps, j + 1);
      const s = cross(sub(b, a), sub(c, a)) * cross(sub(b, a), sub(d, a));
      const t = cross(sub(d, c), sub(a, c)) * cross(sub(d, c), sub(b, c));
      if ((s < 0 && t <= 0) || (s <= 0 && t < 0)) return true; // both 0 — two sides on one line, apart (a T, a U)
    }
  return false;
}

/** a roof: its slopes and, over each gable, the upright wall from the eave up — its points from the eave's one end over the top to the other */
export interface Roof { slopes: P3[][]; gables: P3[][]; /** where two slopes meet: the ridge, a hip, a valley */ folds: [P3, P3][] }

/** the roof's flat pieces, `rise` — up per inch in from the side; empty when the outline makes no roof (crossing itself, no area) */
export const hipRoof = (outline: readonly P[], baseZ: number, rise: number): P3[][] => roofOver(outline, baseZ, rise).slopes;

/** `gables` — the sides of the outline without a gutter (side i — from point i to the next one) */
export function roofOver(outline: readonly P[], baseZ: number, rise: number, gables: readonly number[] = []): Roof {
  const given = outline.map((p, side): Corner => ({ p, side, still: gables.includes(side) }));
  // the other way round: the side after a point is the one that was before it
  let start = clean(areaOf(outline) < 0 ? given.map((_, i) => ({ ...at(given, -i - 1), p: at(given, -i).p })) : given);
  const none: Roof = { slopes: [], gables: [], folds: [] };
  if (start.length < 3 || crossesItself(start.map((c) => c.p)) || start.every((c) => c.still)) return none;
  const out: P3[][] = [];
  const folds: Roof["folds"] = [];
  const up = new Map<number, { from: P3[]; to: P3[] }>(); // a gable's two edges, going up
  const todo: { ps: Corner[]; d: number }[] = [{ ps: start, d: 0 }];
  // each step ends a side or splits the outline: far fewer steps than this for any outline; the bound only keeps a broken one from hanging
  for (let guard = 0; todo.length && guard < 40 * start.length; guard++) {
    const { ps: raw, d } = todo.pop()!;
    const cs = clean(raw);
    const ps = cs.map((c) => c.p);
    const n = ps.length;
    if (n < 3 || areaOf(ps) < 1) continue;
    const u = ps.map((p, i) => unit(sub(at(ps, i + 1), p)));
    const nrm = u.map((v): P => [-v[1], v[0]]);
    const speed = cs.map((c) => (c.still ? 0 : 1));
    // a corner's way: both its sides move in by 1, a gable — by nothing
    const vel = ps.map((_, i): P => {
      const a = at(nrm, i - 1), b = nrm[i]!, sa = at(speed, i - 1), sb = speed[i]!, det = cross(a, b);
      if (sa !== sb && Math.abs(det) > EPS) return [(sa * b[1] - sb * a[1]) / det, (sb * a[0] - sa * b[0]) / det];
      if (!sa && !sb) return [0, 0];
      const k = 1 / Math.max(1 + dot(a, b), EPS);
      return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
    });
    let step = Infinity;
    for (let i = 0; i < n; i++) {
      const closing = -dot(sub(at(vel, i + 1), vel[i]!), u[i]!);
      if (closing > EPS) step = Math.min(step, len(sub(at(ps, i + 1), ps[i]!)) / closing);
    }
    const move = (i: number, s: number): P => { const p = at(ps, i), v = at(vel, i); return [p[0] + v[0] * s, p[1] + v[1] * s]; };
    // an inside corner that reaches a side across the outline
    const hits: { i: number; j: number; s: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (cross(at(u, i - 1), u[i]!) >= -EPS) continue;
      for (let j = 0; j < n; j++) {
        if (j === i || j === (i - 1 + n) % n) continue;
        const nearing = speed[j]! - dot(nrm[j]!, vel[i]!);
        const away = dot(nrm[j]!, sub(ps[i]!, ps[j]!));
        if (nearing < EPS || away < -SAME) continue;
        const s = Math.max(0, away) / nearing;
        const x = move(i, s), a = move(j, s), b = move(j + 1, s);
        const along = dot(sub(x, a), u[j]!);
        if (along < -SAME || along > dot(sub(b, a), u[j]!) + SAME) continue;
        hits.push({ i, j, s });
        step = Math.min(step, s);
      }
    }
    if (!Number.isFinite(step)) return none;
    const next = cs.map((c, i): Corner => ({ ...c, p: move(i, step) }));
    const z0 = baseZ + d * rise, z1 = baseZ + (d + step) * rise;
    if (step > EPS)
      for (let i = 0; i < n; i++) {
        const p = ps[i]!, q = at(ps, i + 1), q1 = at(next, i + 1).p, p1 = next[i]!.p;
        if (cs[i]!.still) {
          const g = up.get(cs[i]!.side) ?? { from: [[p[0], p[1], z0]], to: [[q[0], q[1], z0]] };
          g.from.push([p1[0], p1[1], z1]);
          g.to.push([q1[0], q1[1], z1]);
          up.set(cs[i]!.side, g);
          continue;
        }
        const f: P3[] = [[p[0], p[1], z0], [q[0], q[1], z0], [q1[0], q1[1], z1]];
        if (len(sub(p1, q1)) > SAME) f.push([p1[0], p1[1], z1]);
        out.push(f);
        if (!at(cs, i - 1).still && len(sub(p1, p)) > SAME) folds.push([[p[0], p[1], z0], [p1[0], p1[1], z1]]);
      }
    // two sides that came together: the ridge between them
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (cs[i]!.still || cs[j]!.still || dot(u[i]!, u[j]!) > -0.9999) continue;
        const a = next[i]!.p, b = at(next, i + 1).p, c = next[j]!.p, e = at(next, j + 1).p;
        if (Math.abs(cross(u[i]!, sub(c, a))) > SAME) continue;
        const from = Math.max(0, dot(u[i]!, sub(e, a))), to = Math.min(dot(u[i]!, sub(b, a)), dot(u[i]!, sub(c, a)));
        const on = (t: number): P3 => [a[0] + u[i]![0] * t, a[1] + u[i]![1] * t, z1];
        if (to - from > SAME) folds.push([on(from), on(to)]);
      }
    const hit = hits.find((h) => h.s <= step + EPS && !(h.j === (h.i + 1) % n && len(sub(next[h.i]!.p, at(next, h.i + 1).p)) < SAME) && !(h.j === (h.i - 2 + n) % n && len(sub(next[h.i]!.p, at(next, h.i - 1).p)) < SAME));
    if (hit) {
      const walk = (from: number, to: number) => { const o: Corner[] = []; for (let k = from; ; k++) { o.push(at(next, k)); if (((k % n) + n) % n === to) return o; } };
      todo.push({ ps: walk(hit.i, hit.j), d: d + step }, { ps: walk(hit.j + 1, hit.i), d: d + step });
    } else todo.push({ ps: next, d: d + step });
  }
  const same = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < SAME;
  const walls = [...up.values()].map(({ from, to }) => [...from, ...to.reverse()].filter((p, i, all) => !i || !same(p, all[i - 1]!)));
  return { slopes: out, gables: walls.filter((w) => w.length > 2), folds };
}

/** the roof over a box whose sides 0 and 2 have gutters at two heights, `low` and `high` (either may be the higher): a slope up from each, the longer one from
 *  the lower side; the common slope — or steeper, so that the ridge stands over the house and water runs to both. `gables` — the walls under it, up from the eaves */
export function twoHeights(outline: readonly P[], z0: number, z2: number, rise = 5 / 12): Roof {
  const [a, b, c, d] = outline as [P, P, P, P];
  const span = len(sub(d, a)), up = z2 - z0;
  const k = Math.max(rise, Math.abs(up) / (span * 0.6));
  const t = (span + up / k) / 2 / span, zr = z0 + t * span * k;
  const on = (p: P, q: P): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, zr];
  const at3 = (p: P, z: number): P3 => [p[0], p[1], z];
  const l = on(a, d), r = on(b, c);
  return {
    slopes: [[at3(a, z0), at3(b, z0), r, l], [at3(c, z2), at3(d, z2), l, r]],
    gables: [[at3(b, z0), r, at3(c, z2)], [at3(d, z2), l, at3(a, z0)]],
    folds: [[l, r]],
  };
}
