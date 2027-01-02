/**
 * The signs of the drawing as they are seen (#5521, DS §19а «Знаки чертежа»; the founder 28.12.2026: «сильно большой значок… оно все так спутывается», and of the
 * mock-up — «мне очень нравится… чтобы в моем приложении вот оно работало все вот так»). From the scene's geometry to shapes: the size of each is px on the SCREEN and
 * flows between two sizes with the zoom; no sign ever lies on another — a small gutter has small signs, two downspouts too near to be told apart stand in one frame.
 * All of it is in the SCREEN's frame (the painter turns the whole layer back): a mark is level however the canvas is turned. Pure, no React; the words — signLabels.ts.
 */
import { drawSign as S } from "@octo/design-tokens";
import type { Drawing } from "../geometry";
import { dryChains } from "./checks";
import { clipSegment } from "./labels";
import type { Scene, SceneCap, SceneCorner, SceneDs, SceneRun } from "./scene";
import { along, boxAt, boxesMeet, boxOf, dist, gone, hatch, hatchEnd, houseBand, cornerMark, cornerRound, mesh, mitre, mix, shield, signLine, smooth, unit, type Pt, type SignBox, type SignLine } from "./signShapes";

export interface SignRun extends SignLine {
  id: string; src: SceneRun; w: number;
  /** the house's side: where its strokes lie (no word goes there), the strokes */ band: [Pt, Pt, Pt, Pt]; hatch: Pt[][];
  mesh?: { ties: Pt[][]; mid: Pt[][]; /** how far off the line its middle is, how wide it is, how far along the gutter it goes */ off: number; w: number; end: number };
  /** what comes off: beside the new gutter, or in its own place («Только снять»: there is no other line then) */
  gone?: { line: [Pt, Pt]; crosses: Pt[][]; /** how far off the line */ off: number };
}
export interface SignCorner { id: string; src: SceneCorner; at: Pt; /** none — no room for it at this zoom */ mark?: Pt[]; shield?: { q: Pt[]; ribs: Pt[][]; c: Pt } }
export interface SignCap { id: string; src: SceneCap; at: Pt; bar: [Pt, Pt] }
export interface SignDs { id: string; src: SceneDs; at: Pt; size: number; run: SignRun; /** in a frame with its neighbours */ group?: string; /** two marks one on another: the group's own mark stands for them */ hidden?: true }
export interface SignGroup { id: string; of: SignDs[]; at: Pt; box: SignBox; one: boolean }
export interface SignHandle { id: string; runId: string; end: 0 | 1; from: Pt; at: Pt; deg: number }
export interface Signs {
  /** 0 — far, 1 — near: how much of the fine detail is seen */
  near: number;
  /** how near for the strokes to the house: they are full-size sooner than the rest */
  nearHouse: number;
  runs: SignRun[]; corners: SignCorner[]; caps: SignCap[]; ds: SignDs[]; groups: SignGroup[];
  handles: SignHandle[];
  /** the end picked by itself (#5521): the middle and the half of its ring */
  end?: { at: Pt; half: number };
  /** a gutter with nowhere for its water */
  warns: { id: string; at: Pt }[];
  /** where the water of the picked gutter goes */
  flow: Pt[][];
}
/** half of a handle's square, the gap from the end to its middle: a free end, a corner */
export const HANDLE = S.handle, HANDLE_END = S.handleEnd;
/** half of the one mark of two downspouts that stand on each other */
export const ONE = S.one;

export interface SignsIn extends Pick<Scene, "runs" | "corners" | "caps" | "ds"> {
  d: Drawing;
  pickedEnd?: { id: string; end: 0 | 1 };
  /** the corners' gutters, by the corner's id */
  joints: ReadonlyMap<string, readonly { id: string; end: 0 | 1 }[]>;
  /** px to an inch */
  k: number;
  /** a point of the layer on the screen */
  outP: (p: [number, number]) => [number, number];
  /** the screen and as much round it (a drag shows it before the next scene): no stroke is made farther */
  seen?: SignBox;
  /** the downspouts' layer is off: nothing is said of what is hidden */
  noDs?: boolean;
  /** the gutters of the line still led by the aim (#5523): its downspouts are there and not drawn yet — nothing lacks on it */
  led?: ReadonlySet<string>;
}

export function buildSigns(q: SignsIn): Signs {
  const z = q.k * 12, near = smooth(z, S.near), { outP } = q;
  const twoOf = (r: SceneRun) => r.story > 1 && r.work !== "remove";
  /** half of the line and a little: signs beside it start here */
  const half = (r: SceneRun) => (twoOf(r) ? S.run2 : mix(S.run, near)) / 2;
  const lines = new Map(q.runs.map((r) => {
    const a = outP(r.a), b = outP(r.b), f = outP(r.face[0]);
    return [r.id, { r, l: signLine(a, b, [f[0] - a[0], f[1] - a[1]]) }] as const;
  }));
  // the corners first: the bands of two gutters meet in them
  const joints = q.corners.flatMap((c) => {
    const pair = (q.joints.get(c.id) ?? []).flatMap((x) => { const l = lines.get(x.id); return l ? [{ ...l, end: x.end }] : []; });
    if (pair.length < 2) return [];
    const [p, o] = [pair[0]!, pair[1]!], out = mitre(p.l.n, o.l.n);
    for (const x of [p, o]) x.l[x.end ? "ob" : "oa"] = out;
    const way = (x: typeof p): Pt => (x.end ? [-x.l.u[0], -x.l.u[1]] : x.l.u);
    return [{ c, at: outP(c.at), out, d1: way(p), d2: way(o), room: Math.min(p.l.L, o.l.L), two: twoOf(p.r) || twoOf(o.r) }];
  });
  const cornerAt = (p: Pt) => joints.find((j) => dist(j.at, p) < 1);

  // the downspouts: never more than a third of their gutter, never on a neighbour
  const base = mix(S.ds, smooth(z, S.dsNear));
  const homes = new Map(q.d.downspouts.map((x) => [x.id, x.runId]));
  const nh = smooth(z, S.hatchNear), deep = mix(S.hatch, nh);
  /** the strokes to the house start here: past the line, past the ring of a picked one and the «×» of what only comes off */
  const hatchFrom = (r: SceneRun) => (r.work === "remove" ? mix(S.cross, near) + S.crossW / 2 : half(r)) + S.hatchOff + (r.selected || r.lifted ? S.halo / 2 : 0);
  const runs: SignRun[] = q.runs.map((r) => {
    const { l } = lines.get(r.id)!;
    return { ...l, id: r.id, src: r, w: 2 * half(r), band: houseBand(l, hatchFrom(r), deep + mix(S.hatchEdge, nh) / 2), hatch: [] };
  });
  const runOf = new Map(runs.map((r) => [r.id, r]));
  const ds: SignDs[] = q.ds.flatMap((x) => {
    const run = runOf.get(homes.get(x.id) ?? "");
    return run ? [{ id: x.id, src: x, at: outP(x.at), run, size: Math.max(S.dsMin, Math.min(base * (x.outlet ? S.outlet : 1), run.L / 3)) }] : [];
  });
  const free = ds.filter((x) => !x.src.lifted);
  for (const x of free) for (const o of free) if (o !== x) x.size = Math.max(S.dsMin, Math.min(x.size, dist(x.at, o.at) - S.pick));
  // nearer than a finger tells them apart: one frame, one word «2 DS»
  const groups: SignGroup[] = [];
  const pipes = free.filter((x) => !x.src.outlet && !x.src.selected);
  for (const x of pipes) if (!x.group) {
    const of = [x];
    for (const o of of) for (const y of pipes) if (!y.group && !of.includes(y) && dist(o.at, y.at) < S.tight) of.push(y);
    if (of.length < 2) continue;
    const far = Math.max(...of.map((o) => dist(x.at, o.at))), one = far < S.oneFar;
    const box = boxOf(of.map((o) => o.at), one ? S.one - 1 : Math.max(...of.map((o) => o.size)) / 2 + S.framePad), id = `group:${x.id}`;
    for (const o of of) { o.group = id; if (one) o.hidden = true; else o.size = Math.min(o.size, mix(S.frameDs, smooth(far, S.frameFar))); }
    groups.push({ id, of, one, box, at: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2] });
  }
  /** the marks that are drawn, as boxes */
  const taken: { p: Pt; r: number }[] = [...ds.filter((x) => !x.hidden).map((x) => ({ p: x.at, r: x.size / 2 + (x.src.selected || x.src.lifted ? S.ring / 2 + 1 : 0) })), ...groups.filter((g) => g.one).map((g) => ({ p: g.at, r: ONE }))];
  const offMarks = (b: SignBox) => !taken.some((m) => boxesMeet(b, boxAt(m.p, m.r * 2, m.r * 2), 0.5));

  /** a corner's bracket, off the marks near it; an inside one lies on the house's side — the strokes start past it */
  const brackets = new Map(joints.flatMap((j) => {
    const leg = Math.min(mix(S.corner, near), j.room / 3), mark = cornerMark(j.at, cornerRound(j.c.kind === "in", j.out), j.d1, j.d2, (j.two ? S.run2 : S.run[1]) / 2 + mix(S.cornerGap, near), leg);
    return leg >= S.least && offMarks(boxOf(mark, 1)) ? [[j, { mark, leg }] as const] : [];
  }));
  for (const r of runs) {
    const cut = q.seen && clipSegment([...r.a], [...r.b], q.seen), seen: Pt = q.seen ? (cut ? [dist(r.a, cut[0]), dist(r.a, cut[1])] : [0, 0]) : [0, Infinity];
    const { src } = r, from = half(src) + 1.7, busy = ds.filter((x) => x.run === r).map((x) => [(x.at[0] - r.a[0]) * r.u[0] + (x.at[1] - r.a[1]) * r.u[1], x.size / 2 + S.pick] as const);
    // the strokes to the house keep off every mark by the gutter, its own or a neighbour's, and off the frame of «2 DS»
    const line = boxOf(r.band), inWay = [...taken.map((m) => boxAt(m.p, 2 * m.r, 2 * m.r)), ...groups.map((g) => g.box)].filter((b) => boxesMeet(b, line, S.pick)).map((b) => {
      const c: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      return [(c[0] - r.a[0]) * r.u[0] + (c[1] - r.a[1]) * r.u[1], (Math.abs(r.u[0]) * (b.x1 - b.x0) + Math.abs(r.u[1]) * (b.y1 - b.y0)) / 2 + S.pick] as const;
    });
    const hf = hatchFrom(src), endOf = (p: Pt) => { const j = cornerAt(p); if (!j) return S.hatchEnd; const mine: Pt = p === r.a ? r.u : [-r.u[0], -r.u[1]], other = j.d1[0] === mine[0] && j.d1[1] === mine[1] ? j.d2 : j.d1; return hatchEnd(r, mine, other, hf + deep, j.c.kind === "in" && brackets.get(j) ? brackets.get(j)!.leg + S.pick : S.hatchEnd); };
    r.hatch = hatch(r, { from: hf, w: deep, step: mix(S.hatchStep, nh), slant: mix(S.hatchSlant, nh) }, [endOf(r.a), endOf(r.b)], inWay, seen);
    if (src.guard) { const w = mix(S.mesh, near), end = r.L * src.guard; r.mesh = { ...mesh(r, near, from, end, [!!cornerAt(r.a), !!cornerAt(r.b)], busy, 1, seen), off: from + w / 2, w, end }; }
    if (src.work !== "new") { const off = src.work === "remove" ? 0 : src.guard ? mix(S.oldOffMesh, near) : S.oldOff; r.gone = { ...gone(r, near, off, 1, seen), off }; }
  }

  const corners = joints.map((q0): SignCorner => {
    const { c, at, d1, d2, room } = q0, made: SignCorner = { id: c.id, src: c, at, mark: brackets.get(q0)?.mark };
    if (c.kind === "in" && c.splash) {
      const into = unit([d1[0] + d2[0], d1[1] + d2[1]]), m0 = Math.max(Math.min(mix(S.corner, near), room / 3) * Math.SQRT1_2 + mix(S.shieldOff, near), S.shieldFrom), h = mix(S.shieldH, near);
      // (it lies over the filling of «2 DS» — the frame is only a ground; off the marks themselves)
      for (let i = 0, l = mix(S.shield, near); i < 20; i++, l = Math.max(S.shieldLeast, l - S.shieldStep)) {
        const t = shield(at, into, m0 + i * S.shieldStep, l, h);
        if (offMarks(boxOf(t.q, 1))) { made.shield = t; break; }
      }
    }
    return made;
  });

  const caps = q.caps.flatMap((c): SignCap[] => {
    const r = runOf.get(c.runId);
    if (!r) return [];
    const at = outP(c.at), h = Math.min(mix(S.cap, near), r.L / 3);
    return [{ id: c.id, src: c, at, bar: [along(at, r.n, -h), along(at, r.n, h)] }];
  });

  const handles: SignHandle[] = [], flow: Pt[][] = [];
  for (const r of runs) if ((r.src.selected || q.pickedEnd?.id === r.id) && !r.src.lifted) {
    for (const end of [0, 1] as const) {
      if (!r.src.selected && q.pickedEnd?.end !== end) continue; // an end picked by itself: its own handle
      const from = end ? r.b : r.a, j = cornerAt(from), dir = j ? unit(j.c.kind === "in" ? [-(j.d1[0] + j.d2[0]), -(j.d1[1] + j.d2[1])] : j.out) : end ? r.u : ([-r.u[0], -r.u[1]] as const);
      const sit = q.corners.some((c) => c.lifted) || q.caps.some((c) => c.lifted);
      if (!sit) handles.push({ id: j ? j.c.id : `cap:${r.id}:${end}`, runId: r.id, end, from, at: along(from, dir, j ? S.handleCorner : HANDLE_END), deg: (Math.atan2(dir[1], dir[0]) * 180) / Math.PI });
    }
    const own = ds.filter((x) => x.run === r);
    if (!own.length || !r.src.selected || r.src.work === "remove") continue;
    const n = Math.floor(r.L / Math.max(S.flowStep, r.L / 5)), off = r.src.work === "replace" || r.src.guard ? S.flowOff[1] : S.flowOff[0];
    for (let i = 0; i < n; i++) {
      const p = along(r.a, r.u, ((i + 0.5) * r.L) / n), to = own.reduce((a, b) => (dist(a.at, p) < dist(b.at, p) ? a : b)), dd = (to.at[0] - p[0]) * r.u[0] + (to.at[1] - p[1]) * r.u[1];
      if (Math.abs(dd) < HANDLE_END) continue;
      const g = Math.sign(dd), o = along(p, r.n, off), back = along(o, r.u, -g * 1.6);
      flow.push([along(back, r.n, S.flow), along(o, r.u, g * S.flow), along(back, r.n, -S.flow)]);
    }
  }

  // gutters joined end to end with no downspout: the check's own list (checks.ts), one triangle a chain — by its longest gutter; once the drawing has a downspout at all
  const warns = q.noDs || !q.ds.length ? [] : dryChains(q.d).flatMap((chain) => {
    if (q.led && chain.some((x) => q.led!.has(x.id))) return [];
    const r = chain.map((x) => runOf.get(x.id)!).reduce((a, b) => (b.L > a.L ? b : a));
    return r.src.lifted ? [] : [{ id: r.id, at: along(along(r.a, r.u, r.L / 2), r.n, -(hatchFrom(r.src) + deep + S.warnOff)) }];
  });
  const pe = q.pickedEnd, pr = pe && runOf.get(pe.id), pc = pe && caps.find((c) => c.src.runId === pe.id && c.src.end === pe.end);
  const end = pr && pe && !pr.src.lifted && !pc?.src.lifted ? { at: pc?.at ?? (pe.end ? pr.b : pr.a), half: (mix(S.cap, near) * 2 + S.ring) / 2 } : undefined;
  return { near, nearHouse: nh, runs, corners, caps, ds, groups, handles, warns, flow, ...(end ? { end } : {}) };
}

/** the ends of the finger's reach on a handle: its square and a little */
export const handleAt = (s: Signs | undefined, p: Pt): SignHandle | undefined => s?.handles.find((h) => Math.abs(p[0] - h.at[0]) <= HANDLE + S.reach && Math.abs(p[1] - h.at[1]) <= HANDLE + S.reach);

/** the way of a sign beside its gutter, on the face's side: the guard's mesh, the old gutter's line (#5550) */
export function signWay(r: SignRun, what: "old" | "guard"): [Pt, Pt] | undefined {
  if (what === "old") return r.gone && r.src.work === "replace" ? r.gone.line : undefined;
  return r.mesh && [along(r.a, r.n, r.mesh.off), along(along(r.a, r.n, r.mesh.off), r.u, r.mesh.end)];
}
/** the sign a finger is on (#5550, the founder: «появляется фильтр — я могу его выбрать, и так же… демонтаж»): beside the gutter, on its face's side. The gutter comes first:
 *  it has `oldOff` there and up to the middle of its sign, the guard — up to the middle of the old one's (between the two it has no more room than from its own middle); from there outwards (its own stroke too) the sign is as wide as a finger. Nearer
 *  to another gutter's line than to the sign — that gutter's (a parallel eave, 12–48″ off). The line itself, the house's side, an end — the gutter's */
export function signAt(s: Signs | undefined, p: Pt, reach: number): { what: "old" | "guard"; id: string } | undefined {
  let best: { what: "old" | "guard"; id: string; d: number } | undefined;
  for (const r of s?.runs ?? []) {
    const v: Pt = [p[0] - r.a[0], p[1] - r.a[1]], t = v[0] * r.u[0] + v[1] * r.u[1], out = v[0] * r.n[0] + v[1] * r.n[1];
    // the old one's is the outer of the two
    for (const what of ["old", "guard"] as const) {
      const way = signWay(r, what), off = what === "old" ? r.gone?.off ?? 0 : r.mesh?.off ?? 0, d = Math.abs(out - off);
      if (!way || t < 0 || t > dist(way[0], way[1]) || out < (what === "guard" && r.gone ? off : Math.max(off, S.oldOff) - S.oldW) || out > off + reach) continue;
      if (!best || d < best.d) best = { what, id: r.id, d };
      break;
    }
  }
  return best && !s!.runs.some((r) => r.id !== best!.id && toLine(p, r) <= best!.d) ? { what: best.what, id: best.id } : undefined;
}
/** how far a point is from a gutter's line, its ends included */
function toLine(p: Pt, r: SignRun): number {
  const t = Math.min(r.L, Math.max(0, (p[0] - r.a[0]) * r.u[0] + (p[1] - r.a[1]) * r.u[1]));
  return dist(p, along(r.a, r.u, t));
}
