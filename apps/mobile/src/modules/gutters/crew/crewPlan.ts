/**
 * #5173 «Лист для бригады»: the plan of the house as the crew reads it — thick lines of the gutters with their number in a circle and the
 * length in whole feet («① ≈40′»), D1 — a downspout, O1 — an outlet with no pipe, E — an end cap, G — a splash guard, a dashed line —
 * only comes off, a double line — the 2nd storey and up. No exact sizes: those are the measurement's own drawing (view/blueprint.ts, view/shop).
 *
 * It only says WHERE the shapes stand; the shapes are the core's (`OwnPrim`), drawn by the core on the paper (`ownSheetSvg`) and on the
 * screen (`OwnSheet`) — no second renderer. The corners, the caps and the numbers are the drawing's own (geometry.ts, canvas/partNo.ts).
 * Sizes — `drawingPrint`; `w` — the sheet's width in them (a wider sheet — smaller words on the same paper).
 */
import { drawingPrint as DP } from "@octo/design-tokens";
import type { OwnPrim } from "@/features/docPages";
import { findCorners, houseSides, pointOn, runEnds, runLengthIn, splashOff, type Drawing, type DrawnRun, type P } from "../geometry";
import { crosses, segmentHitsBox, textWidth } from "../canvas/labels";
import { partNos, type PartNos } from "../canvas/partNo";

export interface CrewPlan {
  w: number;
  h: number;
  items: OwnPrim[];
  /** the gutters whose length found no place beside them (their number stands on the line itself): said in words under the plan */
  noRoom: { n: number; ft: number }[];
  /** the plan is turned a quarter to fit a tall screen */
  turned: boolean;
  /** some word needed a thin line to its gutter */
  leaders: boolean;
}

export const wholeFt = (inches: number) => Math.round(inches / 12);
const feet = (r: DrawnRun) => `≈${Math.max(1, wholeFt(runLengthIn(r)))}′`;
const storyOfRun = (r: DrawnRun) => Number(r.attrs.story) || 1;
/** a house wider than this many times its depth is turned on a tall screen */
const TURN_FROM = 1.5;
/** the plan's own proportions, in parts of `drawingPrint` (docs: design/gorix-ds/gutters.md §19а) */
const K = {
  /** a gutter is the thickest line of the sheet */
  run: DP.runW * 1.4,
  /** the dashed line and the two lines of an upper storey: between thin and thick */
  mid: DP.thinW * 1.5,
  /** the diamond round «G»: its letter is as big as every other sign's */
  gem: DP.numR * 1.05,
  /** an end cap's half-length across its gutter, and how far its «E» stands from the end */
  cap: DP.endCapLen * 0.8,
  capOff: DP.numR + DP.removeGap,
  /** half a letter's box */
  letter: DP.fontSm * 0.55,
  /** the corner of the box «D1» */
  boxR: DP.removeGap,
  /** the baseline under the middle of a word, in parts of its size */
  base: 0.36,
} as const;
/** how much wider than its place the sheet may be laid out (its words get smaller by as much): `fontSm` × the scale never under 11 on a
 *  screen, 9 pt on paper — `most` is the caller's, by its own scale */
const WIDER = [1, 1.15, 1.3, 1.5] as const;
type Box = [number, number, number, number];
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const at = (b: Box) => ({ x0: b[0], y0: b[1], x1: b[2], y1: b[3] });

export interface PlanOpts {
  w: number;
  /** the tallest it may be; none — by the drawing */
  maxH?: number;
  /** the lengths beside the numbers, or the numbers only */
  lengths: boolean;
  /** a tall screen: a wide house is turned, the length stands under its number */
  tall?: boolean;
  /** the widest layout of `WIDER` this place allows */
  most?: number;
}
/** what of the drawing is worked on (crewSheet.ts `CrewHouse`); none — all of it */
export interface PlanOf { nos?: PartNos; idle?: ReadonlySet<string>; splash?: boolean; caps?: boolean }

function layout(d: Drawing, o: PlanOpts, of: PlanOf): CrewPlan {
  const idle = of.idle ?? new Set<string>(), busyRuns = d.runs.filter((r) => !idle.has(r.id));
  const pts: P[] = d.runs.flatMap((r) => [r.a, r.b]);
  const raw = (i: 0 | 1) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))] as const;
  const turned = !!o.tall && raw(0)[1] - raw(0)[0] > TURN_FROM * (raw(1)[1] - raw(1)[0]);
  // the plan's y looks up (canvas/scene.ts `toScreen`); turned — a quarter clockwise
  const turn = (p: P): P => (turned ? [p[1], p[0]] : [p[0], -p[1]]);
  const q = pts.map(turn);
  const x0 = Math.min(...q.map((p) => p[0])), x1 = Math.max(...q.map((p) => p[0]));
  const y0 = Math.min(...q.map((p) => p[1])), y1 = Math.max(...q.map((p) => p[1]));
  const stacked = turned && o.lengths;
  const R = DP.numR, F = DP.fontSm, D = 2 * R;
  const words = new Map(busyRuns.map((r) => [r.id, o.lengths ? feet(r) : ""]));
  const wide = (s: string) => (s ? textWidth(s, DP.font, 1) : 0);
  const size = (s: string): [number, number] => (stacked ? [Math.max(D, wide(s)), D + DP.font + 2] : [D + (s ? wide(s) + DP.extGap : 0), D]);
  const widest = Math.max(D, ...[...words.values()].map((s) => size(s)[0]));
  const mx = widest + DP.numR + DP.tick, my = (stacked ? D + DP.font : D) + DP.numR + DP.tick;
  const k = Math.max(1e-6, Math.min((o.w - 2 * mx) / (x1 - x0 || 1), o.maxH ? (o.maxH - 2 * my) / (y1 - y0 || 1) : Infinity, (2 * o.w) / (y1 - y0 || 1)));
  const W = o.w, H = Math.ceil((y1 - y0) * k + 2 * my);
  const s = (p0: P): P => {
    const p = turn(p0);
    return [W / 2 + (p[0] - (x0 + x1) / 2) * k, H / 2 + (p[1] - (y0 + y1) / 2) * k];
  };
  const back: OwnPrim[] = [], top: OwnPrim[] = [];
  const line = (a: readonly number[], b: readonly number[], sw: number, dash?: number): OwnPrim => ({ t: "l", x1: a[0]!, y1: a[1]!, x2: b[0]!, y2: b[1]!, sw, ink: "ink", ...(dash ? { dash } : {}) });
  /** the baseline that puts a word's middle at y */
  const mid = (y: number, fs: number) => y + fs * K.base;
  const side = houseSides(d);
  const nos = of.nos ?? partNos(d);
  const RUN = K.run;
  const storeys = new Set(d.runs.map(storyOfRun)).size > 1;
  const lines = d.runs.map((r) => {
    const a = s(r.a), b = s(r.b), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // away from the house: the plan is mirrored on the sheet either way (up–down, or by its diagonal when turned), so is its left and right
    const away = (side(r) === "L" ? 1 : -1);
    return { r, a, b, L, out: [(-(b[1] - a[1]) / L) * away, ((b[0] - a[0]) / L) * away] as P };
  });
  const busy: Box[] = [];
  const inside = (b: Box) => b[0] >= 1 && b[1] >= 1 && b[2] <= W - 1 && b[3] <= H - 1;
  const leads: [P, P][] = [];

  for (const { r, a, b } of lines) {
    const off = r.attrs.install === false;
    // nobody works on it: the outline of the house, quiet
    if (idle.has(r.id)) back.push({ ...line(a, b, DP.thinW), ink: "mut" } as OwnPrim);
    else if (off) back.push(line(a, b, K.mid, DP.removeDash));
    else if (storeys && storyOfRun(r) > 1) {
      const n = lines.find((l) => l.r.id === r.id)!.out, g = RUN / 2 + DP.thinW / 2;
      for (const z of [g, -g]) back.push(line([a[0] + n[0] * z, a[1] + n[1] * z], [b[0] + n[0] * z, b[1] + n[1] * z], K.mid));
    } else back.push(line(a, b, RUN));
  }

  // the marks stand exactly where the thing is
  const corners = findCorners(d);
  for (const f of of.splash === false ? [] : idle.size ? findCorners({ ...d, runs: busyRuns }) : corners) {
    if (!(d.corners?.[f.id]?.splashGuard ?? (f.kind === "in" && !splashOff(d, f)))) continue;
    const [x, y] = s(f.at), g = K.gem;
    top.push({ t: "d", cx: x, cy: y, r: g, sw: DP.endCapW, fill: "paper" }, { t: "s", x, y: mid(y, F), s: "G", fs: F });
    busy.push([x - g - 1, y - g - 1, x + g + 1, y + g + 1]);
  }
  const caps = runEnds(d, corners);
  for (const { r, a, b, L } of lines) {
    if (r.attrs.install === false || of.caps === false || idle.has(r.id)) continue;
    for (const e of [0, 1] as const) {
      if (caps[r.id]?.[e]?.kind !== "cap") continue;
      const p = e ? b : a, u: P = e ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [(a[0] - b[0]) / L, (a[1] - b[1]) / L], h = K.cap;
      top.push(line([p[0] - u[1] * h, p[1] + u[0] * h], [p[0] + u[1] * h, p[1] - u[0] * h], RUN));
      const at0: P = [p[0] + u[0] * K.capOff, p[1] + u[1] * K.capOff], q = K.letter;
      const near = (c: P): Box => [c[0] - q, c[1] - q, c[0] + q, c[1] + q];
      // two open ends at one point: the second letter steps aside, both are read
      const c = [0, 1, -1, 2, -2].map((n): P => [at0[0] - u[1] * n * 2 * q, at0[1] + u[0] * n * 2 * q]).find((z) => !busy.some((x) => hit(near(z), x))) ?? at0;
      top.push({ t: "s", x: c[0], y: mid(c[1], F), s: "E", fs: F });
      busy.push(near(c));
    }
  }
  for (const x of d.downspouts) {
    const l = lines.find((z) => z.r.id === x.runId);
    if (!l) continue;
    const word = x.outletOnly ? `O${nos.outlet.get(x.id)}` : `D${nos.ds.get(x.id)}`;
    const p = s(pointOn(l.r, x.atIn)), w = textWidth(word, F, DP.extGap), h = DP.font + DP.removeGap;
    const box = (c: P): Box => [c[0] - w / 2 - 1, c[1] - h / 2 - 1, c[0] + w / 2 + 1, c[1] + h / 2 + 1];
    // two marks at one corner: the second steps off its gutter, a thin line shows its place
    let c = p;
    for (const step of [0, 1, -1, 2, -2, 3, -3]) {
      const t: P = [p[0] + l.out[0] * step * (R * 2), p[1] + l.out[1] * step * (R * 2)];
      if (!busy.some((z) => hit(box(t), z)) && inside(box(t))) { c = t; break; }
    }
    if (c !== p) { back.push(line(p, c, DP.thinW)); leads.push([p, c]); }
    const old = x.install === false || l.r.attrs.install === false || x.outletOnly;
    top.push({ t: "b", cx: c[0], cy: c[1], w, h, r: K.boxR, sw: DP.thinW, fill: old ? "paper" : "ink" }, { t: "s", x: c[0], y: mid(c[1], F), s: word, fs: F, on: old ? "paper" : "ink" });
    busy.push(box(c));
  }

  // a number stands beside the middle of its own gutter, outside first; no room — farther off with a thin line to it; none — on its line
  const noRoom: CrewPlan["noRoom"] = [];
  let leaders = false;
  const order = [...lines.keys()].filter((i) => !idle.has(lines[i]!.r.id)).sort((i, j) => lines[i]!.L - lines[j]!.L);
  for (const i of order) {
    const { r, a, b, out } = lines[i]!, text = words.get(r.id)!, [w, h] = size(text), n = nos.run.get(r.id)!;
    const reach = Math.abs(out[0]) * (w / 2) + Math.abs(out[1]) * (h / 2) + DP.tick;
    const on = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const boxAt = (c: P): Box => [c[0] - w / 2, c[1] - h / 2, c[0] + w / 2, c[1] + h / 2];
    const free = (c: P, m: P, lead: boolean) => {
      const z = boxAt(c), g: Box = [z[0] - 2, z[1] - 2, z[2] + 2, z[3] + 2];
      if (!inside(z) || busy.some((x) => hit(z, x)) || lines.some((l) => segmentHitsBox(l.a, l.b, at(g))) || leads.some(([u, v]) => segmentHitsBox(u, v, at(g)))) return false;
      if (lines.some((l, j) => j !== i && crosses(m, c, l.a, l.b)) || leads.some(([u, v]) => crosses(m, c, u, v))) return false;
      return !lead || !busy.some((x) => segmentHitsBox(m, c, at(x)));
    };
    let found: { c: P; m: P; lead: boolean } | undefined;
    const look = (far: number, ts: readonly number[], degs: readonly number[]) => {
      for (const t of ts) for (const sg of [1, -1]) for (const deg of degs) {
        const cs = Math.cos((deg * Math.PI) / 180), sn = Math.sin((deg * Math.PI) / 180), m = on(t);
        const v: P = [(out[0] * cs - out[1] * sn) * sg, (out[0] * sn + out[1] * cs) * sg];
        const c: P = [m[0] + v[0] * (reach + far), m[1] + v[1] * (reach + far)], lead = far > R || deg !== 0;
        if (free(c, m, lead)) return (found = { c, m, lead });
      }
      return undefined;
    };
    look(0, [0.5, 0.42, 0.58, 0.34, 0.66, 0.25, 0.75], [0]);
    for (const far of [2, 6, 10, 14, 18, 22, 28, 36, 46, 58, 70, 90]) if (found || look(far, [0.5, 0.35, 0.65, 0.2, 0.8], [0, 15, -15, 30, -30, 45, -45, 60, -60])) break;
    if (!found) {
      // the number on its own line: never lost; its length is said in words under the plan
      const free1 = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map(on).find((m) => !busy.some((x) => hit([m[0] - R, m[1] - R, m[0] + R, m[1] + R], x))) ?? on(0.5);
      top.push({ t: "c", cx: free1[0], cy: free1[1], r: R, sw: DP.thinW, fill: "paper" }, { t: "s", x: free1[0], y: mid(free1[1], F), s: String(n), fs: F });
      busy.push([free1[0] - R, free1[1] - R, free1[0] + R, free1[1] + R]);
      if (o.lengths) noRoom.push({ n, ft: Math.max(1, wholeFt(runLengthIn(r))) });
      continue;
    }
    const { c, m, lead } = found, z = boxAt(c);
    busy.push(z);
    if (lead) {
      // the line stops at the word
      const dx = m[0] - c[0], dy = m[1] - c[1], f = Math.min(1, w / 2 / Math.abs(dx || 1e-9), h / 2 / Math.abs(dy || 1e-9)), e: P = [c[0] + dx * f, c[1] + dy * f];
      leads.push([m, e]);
      if (Math.hypot(m[0] - e[0], m[1] - e[1]) > R) { back.push(line(m, e, DP.thinW)); leaders = true; }
    }
    const cx = stacked ? c[0] : z[0] + R, cy = stacked ? z[1] + R : c[1];
    top.push({ t: "c", cx, cy, r: R - 0.5, sw: DP.thinW, fill: "paper" }, { t: "s", x: cx, y: mid(cy, F), s: String(n), fs: F });
    if (text) top.push(stacked ? { t: "s", x: c[0], y: z[3] - 2, s: text, fs: DP.font } : { t: "s", x: z[0] + D + DP.extGap, y: mid(c[1], DP.font), s: text, fs: DP.font, anchor: "start" });
  }
  noRoom.sort((p, z) => p.n - z.n);
  return { w: W, h: H, items: [...back, ...top], noRoom, turned, leaders };
}

const round = (p: OwnPrim): OwnPrim => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? Math.round(v * 10) / 10 : v])) as OwnPrim;

/** the plan; a crowded one is laid out on a wider sheet (its words get smaller, by `most` at the most) before a length goes under the plan */
export function crewPlan(d: Drawing, o: PlanOpts, of: PlanOf = {}): CrewPlan | null {
  if (!d.runs.length) return null;
  let best: CrewPlan | undefined;
  for (const z of o.lengths ? WIDER.filter((k) => k <= (o.most ?? 1)) : [1]) {
    const p = layout(d, { ...o, w: o.w * z, ...(o.maxH ? { maxH: o.maxH * z } : {}) }, of);
    if (!best || p.noRoom.length < best.noRoom.length) best = p;
    if (!best.noRoom.length) break;
  }
  return { ...best!, items: best!.items.map(round) };
}

/** the plan in the card: with the lengths when each stands by its gutter, else the numbers only (the lengths — «во весь экран») */
export function crewCardPlan(d: Drawing, w: number, maxH: number, tall = true, of: PlanOf = {}): { plan: CrewPlan; lengths: boolean } | null {
  const full = d.runs.length ? layout(d, { w, maxH, lengths: true, tall }, of) : null;
  if (!full) return null;
  if (!full.noRoom.length && (!tall || (!full.leaders && !full.turned))) return { plan: { ...full, items: full.items.map(round) }, lengths: true };
  return { plan: crewPlan(d, { w, ...(tall ? {} : { maxH }), lengths: false, tall }, of)!, lengths: false };
}
