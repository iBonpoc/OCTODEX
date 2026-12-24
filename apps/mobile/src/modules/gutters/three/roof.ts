/**
 * The roof over a closed line of gutters (the 3D trial). Every side of the outline carries a gutter, so water runs down to every side: a hip roof,
 * each plane rising from its side at one slope. The outline shrinks inwards, all its sides at one speed; what each side sweeps on the way is
 * its plane, cut into flat pieces at every change of the shrinking outline (a side gone, the outline split in two). Pure, plan inches.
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

/** no point twice, no point in the middle of a straight side, no spike (a side walked there and back) */
function clean(ps: readonly P[]): P[] {
  const out = [...ps];
  for (let i = 0; out.length > 2 && i < out.length; ) {
    const p = at(out, i - 1), q = out[i]!, r = at(out, i + 1);
    if (len(sub(p, q)) < SAME || Math.abs(cross(unit(sub(q, p)), unit(sub(r, q)))) < 1e-4) {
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

/** the roof's flat pieces, `rise` — up per inch in from the side; empty when the outline makes no roof (crossing itself, no area) */
export function hipRoof(outline: readonly P[], baseZ: number, rise: number): P3[][] {
  let start = clean(outline);
  if (start.length < 3 || crossesItself(start)) return [];
  if (areaOf(start) < 0) start = start.reverse();
  const out: P3[][] = [];
  const todo: { ps: P[]; d: number }[] = [{ ps: start, d: 0 }];
  // each step ends a side or splits the outline: far fewer steps than this for any outline; the bound only keeps a broken one from hanging
  for (let guard = 0; todo.length && guard < 40 * start.length; guard++) {
    const { ps: raw, d } = todo.pop()!;
    const ps = clean(raw);
    const n = ps.length;
    if (n < 3 || areaOf(ps) < 1) continue;
    const u = ps.map((p, i) => unit(sub(at(ps, i + 1), p)));
    const nrm = u.map((v): P => [-v[1], v[0]]);
    // a corner's way: both its sides move in by 1
    const vel = ps.map((_, i): P => {
      const a = at(nrm, i - 1), b = nrm[i]!;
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
        const nearing = 1 - dot(nrm[j]!, vel[i]!);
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
    if (!Number.isFinite(step)) return [];
    const next = ps.map((_, i) => move(i, step));
    const z0 = baseZ + d * rise, z1 = baseZ + (d + step) * rise;
    if (step > EPS)
      for (let i = 0; i < n; i++) {
        const p = ps[i]!, q = at(ps, i + 1), q1 = at(next, i + 1), p1 = next[i]!;
        const f: P3[] = [[p[0], p[1], z0], [q[0], q[1], z0], [q1[0], q1[1], z1]];
        if (len(sub(p1, q1)) > SAME) f.push([p1[0], p1[1], z1]);
        out.push(f);
      }
    const hit = hits.find((h) => h.s <= step + EPS && !(h.j === (h.i + 1) % n && len(sub(next[h.i]!, at(next, h.i + 1))) < SAME) && !(h.j === (h.i - 2 + n) % n && len(sub(next[h.i]!, at(next, h.i - 1))) < SAME));
    if (hit) {
      const walk = (from: number, to: number) => { const o: P[] = []; for (let k = from; ; k++) { o.push(at(next, k)); if (((k % n) + n) % n === to) return o; } };
      todo.push({ ps: walk(hit.i, hit.j), d: d + step }, { ps: walk(hit.j + 1, hit.i), d: d + step });
    } else todo.push({ ps: next, d: d + step });
  }
  return out;
}
