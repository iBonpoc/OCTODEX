/**
 * The drawing's checks (docs/specs/79-gutters-drawing-checks.md §5.1, #3449). Pure: the drawing in, the hints out — never
 * blocking, never a popup (§5.2, #1856: the canvas shows a quiet «Проверить: N»; the list says where).
 *  - `no_ds`       a chain of gutters (runs joined end to end, one storey) with no downspout: the water has nowhere to go;
 *  - `ds_short`    #5149: fewer downspouts than the one rule wants — one for every started `runPerDsFt` (50 ft) of the joined line of one
 *                  storey (`dsNeed`; exactly 50 ft — one). The fix: «Поставить». Its key is the canvas banner's (`shortChains`):
 *                  «Оставить так» said there is said here;
 *  - `far_ds`      downspouts enough, but the water's path from the farthest point to the nearest one is longer than `runPerDsFt`: the
 *                  number is right, the PLACE is not. The fix: «Передвинуть»;
 *  - `near_corner` two free ends of different gutters almost meet (closer than max(12″, ¼ of the shorter one)) and are not
 *                  joined: a corner the contractor forgot to close. Not two parallel gutters one beside the other (`besideParallel`);
 *  - `ds_off_run`  a downspout on no gutter (its gutter deleted);
 *  (`corner_mixed`, a corner of two kinds (#4177), is gone: founder 12.12, #4257 — different profiles or sizes on a corner do not
 *  happen, they are repairs; not counted. A stored «Оставить так» of it is never read.)
 *  - `ds_bottom_no_len` a downspout's Drain with no length (#4191: a Flex extension is one piece — not here) (#4189: a drawing before #4193, a length field emptied, the
 *                  «Новые — так же» kept before it): the engine counts them by the foot, a zero line leaves the estimate — no flex /
 *                  drain in it at all. Said, never filled in silently; no «Оставить так» (an empty length is never right — design / crm review).
 *  - `ds_load`     #4221 (founder 12.12: «давай подсказку только»): an upper gutter's outlet pours its water onto this chain
 *                  (`water.ts` `inflowByChain`) and the chain has fewer downspouts than ⌈(its length + that water) ÷ spacing⌉. A hint
 *                  only — the estimate is never changed by itself; «Поставить downspout» (the chip under the picked gutter) puts them.
 *                  One hint a chain: not with `no_ds` / `ds_short` / `far_ds`. The key has `need`: more water — a new place.
 *  - `outlet_nowhere` an outlet only (#4160: no pipe) with no gutter put up under it a storey lower (#4197 PR-2a, `water.ts`): the water
 *                  falls nowhere. «Оставить так» keeps it on the downspout (the key names its gutter: moved to another gutter — a new place).
 *  - `mixed_gutter` #4508 (founder 16.12: «если в одном чертеже два разных типа гаттерса или размера… уведомление… сделать
 *                  одинаковыми»): the gutters put up are of more than one profile or size. `variants` — each kind, the longest first.
 *  - `along_run`   #1330 (spec 33 П48): two gutters of a storey, both put up, lie along each other for more than 2″ (an old drawing, or a
 *                  length or an angle typed in): that stretch is counted twice. `lengthIn` — the common stretch. Never «Оставить так».
 *  - `mixed_ds`    #4508: the downspouts put up (a pipe, not an outlet only) are of more than one kind (shape and style) or size;
 *                  `variants` — the most first. Kept «Оставить так» on the first downspout; the key names the kinds: a new kind — the hint again.
 *  - `ds_roof_first` #5149: a downspout «onto the lower roof» from the 1st storey, no height typed: there is no roof below — counted to the ground
 *                  (10 ft). Never «Оставить так»: the row opens its window to pick another bottom.
 * A hint the contractor marked «Оставить так» (#4163, was «Так задумано») (its `key` in `checkOk` of the run or the downspout it names) is not returned.
 * Lengths: the typed length wins over the drawn one (`runLengthIn`); a gutter that only comes off («Только снять», spec 73) is no
 * gutter for the water.
 */
import type { GutterRulesOverride } from "@octo/estimating-engine";
import { dsOpen, runOpen } from "./undecided";
import { roofFromFirst } from "./dsLength";
import { inflowByChain, outletNowhere, runBelow } from "./water";
import { alongLenIn, drawnLengthIn, isOpenEnd, runLengthIn, sameStory, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";

const runBelowId = (d: Pick<Drawing, "runs">, x: DrawnDownspout) => runBelow(d, x)?.id;

export type CheckCode = "no_ds" | "ds_short" | "far_ds" | "near_corner" | "ds_off_run" | "ds_bottom_no_len" | "outlet_nowhere" | "ds_load" | "mixed_gutter" | "mixed_ds" | "along_run" | "ds_roof_first";
/** #1330 (spec 33 П48 С7–С8): hints that are never right — no «Оставить так»; the row goes to the place (a gutter counted twice is never meant) */
export const NO_OK_CODES: ReadonlySet<CheckCode> = new Set<CheckCode>(["along_run", "ds_roof_first"]);
/** #4508: the hints whose fix is «Сделать одинаковыми» (the row opens it; «Оставить так» is in that sheet) */
export const MIXED_CODES: ReadonlySet<CheckCode> = new Set<CheckCode>(["mixed_gutter", "mixed_ds"]);
/** #4508: what one kind of a mixed drawing is — its key (`runVariant` / `dsVariant`), how many, and the gutters' length */
export interface HintVariant { key: string; count: number; lengthIn: number }
/** a gutter's kind for #4508: profile and size («k:5») */
export const runVariant = (r: Pick<DrawnRun, "attrs">) => `${r.attrs.profile}:${r.attrs.size}`;
/** a downspout's kind for #4508: shape, style and size («rect:plain:2x3») */
export const dsVariant = (x: Pick<DrawnDownspout, "shape" | "dsStyle" | "size">) => `${x.shape}:${x.dsStyle ?? "plain"}:${x.size}`;
/** #5149: the hints «Поставить downspout» answers (`autoDs.ts` `putForHint`) */
export const PUT_CODES: ReadonlySet<CheckCode> = new Set<CheckCode>(["no_ds", "ds_short", "ds_load"]);
/** the hints of the estimate, not of the drawing (#4189): never «Оставить так» — the sheet's group «Смета» (spec 79 §5.6) */
export const ESTIMATE_CODES: ReadonlySet<CheckCode> = new Set<CheckCode>(["ds_bottom_no_len"]);
/** the bottoms the engine counted by the foot before version 17 (a drain — `ft(bottom.lengthIn)`; since #5457 its adapter and its fittings, no feet); #4191: a flex extension is one piece
 *  (founder 12.12: «Гибкий удлинитель штуками») — counted with no length too, its length is the crew's only */
export const BOTTOM_BY_FT: ReadonlySet<string> = new Set(["drain"]);
/** the bottom's length as the engine takes it (`whole`: a finite number rounded to whole inches, else 0) — 0 leaves the estimate */
export const bottomLenOf = (v: number | undefined): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
export interface DrawingHint {
  code: CheckCode;
  /** stable for the place it names: «Оставить так» keeps this key */
  key: string;
  /** the gutters it is about (the first one is where the canvas goes) */
  runIds: string[];
  /** the gutter that keeps «Оставить так» (the chain's head — the least id), none for a downspout off every gutter */
  holder?: string;
  downspoutId?: string;
  /** no_ds, ds_short: the chain's length; far_ds: the water's path — inches */
  lengthIn?: number;
  /** far_ds: the longest path the company allows, inches */
  limitIn?: number;
  /** near_corner: which ends (0 = start, 1 = end) of runIds[0] and runIds[1] */
  ends?: [0 | 1, 0 | 1];
  /** near_corner: the gap, inches */
  gapIn?: number;
  /** ds_short, ds_load: the downspouts put up on the chain and how many it wants */
  have?: number;
  need?: number;
  /** mixed_gutter / mixed_ds: the kinds found, the main one first (gutters — by length, downspouts — by count) */
  variants?: HintVariant[];
}

/** the least gap that is «almost a corner»; a longer pair of gutters gets ¼ of the shorter one */
export const NEAR_CORNER_MIN_IN = 12;
/**
 * THE rule of the number (#5149; founder's trade norm): one downspout for every started `spacingIn` (50 ft) of a joined line of one storey —
 * exactly 50′ is one, 50′ 1″ is two. The estimate, the banner, «Проверка чертежа» and the engine's advice all count so.
 */
export const dsNeed = (lengthIn: number, spacingIn: number): number => (spacingIn > 0 ? Math.ceil(lengthIn / spacingIn) : 0);
/** ends this close are one point (the drawing's joins — geometry's `tolIn`) */
const JOIN_IN = 1;
/** how close two free ends must be for «Концы почти сходятся»: max(12″, ¼ of the shorter DRAWN gutter) — spec 79 §5.1 */
export const nearCornerLimIn = (A: DrawnRun, B: DrawnRun) => Math.max(NEAR_CORNER_MIN_IN, 0.25 * Math.min(drawnLengthIn(A), drawnLengthIn(B)));
/** two gutters this near to parallel are two edges of the roof, not a corner: a drawn line is a few degrees off, a corner of a house is not this flat */
export const PARALLEL_DEG = 15;
/** the jump from the end `p` of A to the end `q` of B goes SIDEWAYS off parallel lines (founder 25.12: a gutter ends, the next begins 26″ lower) — more
 *  than 30° off the line; along the line it is one straight gutter with a gap in it, and that is said */
export function besideParallel(A: DrawnRun, B: DrawnRun, p: P, q: P): boolean {
  const [ax, ay, bx, by] = [A.b[0] - A.a[0], A.b[1] - A.a[1], B.b[0] - B.a[0], B.b[1] - B.a[1]];
  const [la, lb, gap] = [Math.hypot(ax, ay), Math.hypot(bx, by), dist(p, q)];
  if (!la || !lb || !gap) return false;
  if (Math.abs(ax * by - ay * bx) / (la * lb) > Math.sin((PARALLEL_DEG * Math.PI) / 180)) return false;
  return Math.abs(ax * (q[1] - p[1]) - ay * (q[0] - p[0])) / (la * gap) > 0.5;
}

const dist = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);

const water = (r: DrawnRun) => r.attrs.install !== false;
const okOf = (d: Pick<Drawing, "runs" | "downspouts">): Set<string> => {
  const s = new Set<string>();
  for (const r of d.runs) for (const k of r.attrs.checkOk ?? []) s.add(k);
  for (const x of d.downspouts) for (const k of x.checkOk ?? []) s.add(k);
  return s;
};

/** two ends join (water passes): one storey, within JOIN_IN, not split by the user — split only when BOTH ends carry
 *  «Разъединить угол», as findCorners and autoDs.chains read it (code review 79-1 №1: one end moved away and back keeps the other's mark) */
function joined(a: DrawnRun, ea: 0 | 1, b: DrawnRun, eb: 0 | 1): boolean {
  if (!sameStory(a, b)) return false;
  if (isOpenEnd(a, ea) && isOpenEnd(b, eb)) return false;
  return dist(ea ? a.b : a.a, eb ? b.b : b.a) <= JOIN_IN;
}

/** the chains: gutters joined end to end, each a list of runs (the drawing's order) */
export function waterChains(runs: readonly DrawnRun[]): DrawnRun[][] {
  const live = runs.filter(water);
  const seen = new Set<string>();
  const out: DrawnRun[][] = [];
  for (const r of live) {
    if (seen.has(r.id)) continue;
    const chain: DrawnRun[] = [];
    const todo = [r];
    seen.add(r.id);
    while (todo.length) {
      const x = todo.pop()!;
      chain.push(x);
      for (const o of live) {
        if (seen.has(o.id)) continue;
        if (([0, 1] as const).some((ex) => ([0, 1] as const).some((eo) => joined(x, ex, o, eo)))) {
          seen.add(o.id);
          todo.push(o);
        }
      }
    }
    out.push(live.filter((x) => chain.includes(x)));
  }
  return out;
}

/** the chains the check says «no downspout» of (`no_ds`): the water has nowhere to go; «Снять» takes none; «Оставить так» ones are left out. The canvas's triangle (signs.ts,
 *  #5521) is this very list — the sign and the check never part */
export function dryChains(d: Pick<Drawing, "runs" | "downspouts">): DrawnRun[][] {
  const wet = new Set(d.downspouts.filter((x) => x.install !== false).map((x) => x.runId)), ok = okOf(d);
  return waterChains(d.runs).filter((c) => !c.some((r) => wet.has(r.id)) && !ok.has(noDsKey(c)));
}
const headOf = (chain: readonly DrawnRun[]) => chain.map((r) => r.id).sort()[0]!;
const noDsKey = (chain: readonly DrawnRun[]) => `no_ds:${headOf(chain)}`;

/**
 * The water's longest path in a chain to its nearest downspout, inches, and the gutter it starts on. A graph: the runs' ends
 * (joined ends are one node) and the downspouts on the runs; shortest distance from any downspout to every node (Dijkstra); on a
 * stretch between two nodes the farthest point is (du + dv + L) / 2. No downspout — null.
 */
export const waterPath = (chain: readonly DrawnRun[], downspouts: readonly Pick<DrawnDownspout, "runId" | "atIn">[]): WaterPath => waterPaths(chain)(downspouts);
export type WaterPath = { pathIn: number; runId: string } | null;

/** the same for many places of the downspouts on ONE chain (`dsPlaces.ts` tries them one by one, #5149): its joins are found once */
export function waterPaths(chain: readonly DrawnRun[]): (downspouts: readonly Pick<DrawnDownspout, "runId" | "atIn">[]) => WaterPath {
  // nodes: the runs' ends, joined ends one node — union-find, so ends joined through a third one are one node too (review 79-1 №2)
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let x = k;
    while (parent.get(x) !== x) x = parent.get(x)!;
    parent.set(k, x);
    return x;
  };
  for (const r of chain) for (const e of [0, 1]) parent.set(`${r.id}:${e}`, `${r.id}:${e}`);
  for (const r of chain) for (const o of chain) for (const e of [0, 1] as const) for (const eo of [0, 1] as const) {
    if (r.id !== o.id && joined(r, e, o, eo)) parent.set(find(`${r.id}:${e}`), find(`${o.id}:${eo}`));
  }
  const index = new Map<string, number>();
  let count = 0;
  const nodeOf = (r: DrawnRun, e: 0 | 1): number => {
    const root = find(`${r.id}:${e}`);
    if (!index.has(root)) index.set(root, count++);
    return index.get(root)!;
  };
  const lines = chain.map((r) => ({ id: r.id, L: runLengthIn(r), a: nodeOf(r, 0), b: nodeOf(r, 1) }));
  const joints = count;
  return (downspouts) => pathIn(lines, joints, downspouts);
}

function pathIn(lines: readonly { id: string; L: number; a: number; b: number }[], joints: number, downspouts: readonly Pick<DrawnDownspout, "runId" | "atIn">[]): WaterPath {
  const ids = new Set(lines.map((r) => r.id));
  const ds = downspouts.filter((x) => ids.has(x.runId));
  if (!ds.length) return null;
  let count = joints;
  // stretches: each run cut by its downspouts; a downspout is a node of its own with distance 0
  type Edge = { u: number; v: number; len: number; runId: string };
  const edges: Edge[] = [];
  const source = new Set<number>();
  for (const { id, L, a, b } of lines) {
    const at = ds.filter((x) => x.runId === id).map((x) => Math.min(Math.max(x.atIn, 0), L)).sort((x, y) => x - y);
    let prev = a, prevAt = 0;
    for (const t of at) {
      const n = t === 0 ? a : t === L ? b : count++;
      source.add(n);
      if (n !== prev) edges.push({ u: prev, v: n, len: t - prevAt, runId: id });
      prev = n;
      prevAt = t;
    }
    if (prev !== b) edges.push({ u: prev, v: b, len: L - prevAt, runId: id });
  }
  const far = new Array<number>(count).fill(Infinity);
  for (const s of source) far[s] = 0;
  const done = new Set<number>();
  for (;;) {
    let u = -1;
    for (let i = 0; i < far.length; i++) if (!done.has(i) && far[i]! < Infinity && (u < 0 || far[i]! < far[u]!)) u = i;
    if (u < 0) break;
    done.add(u);
    for (const e of edges) {
      const w = e.u === u ? e.v : e.v === u ? e.u : -1;
      if (w >= 0 && far[u]! + e.len < far[w]!) far[w] = far[u]! + e.len;
    }
  }
  let best = { pathIn: 0, runId: lines[0]!.id };
  for (const e of edges) {
    const du = far[e.u]!, dv = far[e.v]!;
    // a stretch no downspout reaches (cannot be in one chain, kept safe): never an endless «path»
    if (!Number.isFinite(du) && !Number.isFinite(dv)) continue;
    const m = Math.abs(du - dv) >= e.len ? Math.max(du, dv) : (du + dv + e.len) / 2;
    if (m > best.pathIn) best = { pathIn: m, runId: e.runId };
  }
  return { pathIn: Math.round(best.pathIn), runId: best.runId };
}

/** the rules the drawing's estimate is counted by (`estimateRules`): what was sent before version 16 is not asked about by today's rule */
export type CheckRules = Pick<GutterRulesOverride, "dsPerStory" | "counts17">;

/** every hint of the drawing, «Оставить так» ones left out (`kept: true` — only those, for the sheet's folded group «Оставлено
 *  так»); `runPerDsFt` — the company's setting (50 by default) */
export function drawingChecks(d: Pick<Drawing, "runs" | "downspouts">, runPerDsFt = 50, kept = false, over?: CheckRules): DrawingHint[] {
  const ok = okOf(d);
  const out: DrawingHint[] = [];
  const runIds = new Set(d.runs.map((r) => r.id));
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  // #4189: a drain with no length — the estimate has none of it (#4191: flex is one piece, counted). Only what the engine counts: on a gutter of the drawing (one off
  // every gutter is `ds_off_run`), a pipe (not an outlet only), put up (neither the downspout nor its gutter «Только снять»)
  if (over?.counts17 === false) for (const x of d.downspouts) {
    const run = byId.get(x.runId);
    const kind = x.bottom?.kind;
    if (!run || x.outletOnly || x.chain || x.install === false || run.attrs.install === false || !kind || !BOTTOM_BY_FT.has(kind) || bottomLenOf(x.bottom.lengthIn) > 0) continue;
    out.push({ code: "ds_bottom_no_len", key: `ds_bottom_no_len:${x.id}:${kind}`, runIds: [x.runId], downspoutId: x.id });
  }
  // #5149: only what the engine counts (as above); an estimate sent before 10 ft a storey never counted it to the ground — nothing is said
  if (over?.dsPerStory !== false) for (const x of d.downspouts) {
    const run = byId.get(x.runId);
    if (!run || x.outletOnly || x.chain || x.install === false || run.attrs.install === false || !roofFromFirst(x, Number(run.attrs.story) || 1)) continue;
    out.push({ code: "ds_roof_first", key: `ds_roof_first:${x.id}`, runIds: [x.runId], downspoutId: x.id });
  }
  // #4197 PR-2a: an outlet's water falls onto the gutter below — none there, nowhere to go. Only an outlet put up on a gutter put up
  // (one off every gutter is `ds_off_run`; «Только снять» drains nothing). Kept on the downspout itself (no `holder`)
  for (const x of d.downspouts) {
    const run = byId.get(x.runId);
    if (!run || !outletNowhere(d, x)) continue;
    out.push({ code: "outlet_nowhere", key: `outlet_nowhere:${x.id}:${run.id}`, runIds: [run.id], downspoutId: x.id });
  }
  // #1330 (П48 С7–С8): two gutters along each other — the common stretch is in the estimate twice (said, the drawing is not changed)
  d.runs.forEach((r, i) => {
    if (r.attrs.install === false) return;
    for (const o of d.runs.slice(i + 1)) {
      if (o.attrs.install === false) continue;
      const lenIn = Math.max(alongLenIn(r, o), alongLenIn(o, r));
      if (lenIn <= 2) continue;
      const [a, b] = [r.id, o.id].sort() as [string, string];
      out.push({ code: "along_run", key: `along_run:${a}:${b}`, runIds: [r.id, o.id], lengthIn: Math.round(lenIn) });
    }
  });
  for (const x of d.downspouts) if (!runIds.has(x.runId)) out.push({ code: "ds_off_run", key: `ds_off_run:${x.id}`, runIds: [], downspoutId: x.id });
  const chainsW = waterChains(d.runs);
  const inflow = inflowByChain(d, chainsW.map((c) => c.map((r) => r.id)));
  chainsW.forEach((chain, ci) => {
    const ids = chain.map((r) => r.id);
    const head = headOf(chain);
    // #4197: a downspout that only comes off («Только снять») drains nothing — the engine drops it (`goneDs`)
    const path = waterPath(chain, d.downspouts.filter((x) => x.install !== false));
    const own = chain.reduce((s, r) => s + runLengthIn(r), 0);
    if (!path) {
      out.push({ code: "no_ds", key: noDsKey(chain), holder: head, runIds: ids, lengthIn: own });
      return;
    }
    const sp = runPerDsFt * 12;
    const set = new Set(ids);
    const have = d.downspouts.filter((x) => set.has(x.runId) && x.install !== false).length;
    const need = dsNeed(own, sp);
    const far = sp > 0 && path.pathIn > sp;
    // the path in 10-ft steps is part of the place: a path that grew is a new place, its hint comes back (review 79-1 №3)
    const farKey = `far_ds:${head}:${Math.floor(path.pathIn / 120)}`;
    // a line short of downspouts whose long path the contractor had already left as it is (before #5149) is not asked about again
    if (have < need && !(far && ok.has(farKey))) {
      out.push({ code: "ds_short", key: `ds_short:${head}:${need}`, holder: head, runIds: ids, lengthIn: own, have, need });
    } else if (far) {
      out.push({ code: "far_ds", key: farKey, holder: head, runIds: [path.runId, ...ids.filter((i) => i !== path.runId)], lengthIn: path.pathIn, limitIn: sp });
    } else if (inflow[ci]! > 0 && sp > 0) {
      // #4221: the water from above wants more downspouts here — said, never put by itself (founder 12.12)
      const wants = dsNeed(own + inflow[ci]!, sp);
      if (have < wants) {
        // the gutters the water falls on first: the place the row shows and the chip «Поставить downspout» stands under
        const below = new Set(d.downspouts.filter((x) => x.outletOnly && x.install !== false && !set.has(x.runId)).map((x) => runBelowId(d, x)).filter((id): id is string => !!id && set.has(id)));
        out.push({ code: "ds_load", key: `ds_load:${head}:${wants}`, holder: head, runIds: [...ids.filter((i) => below.has(i)), ...ids.filter((i) => !below.has(i))], have, need: wants });
      }
    }
  });
  // free ends that almost meet: not joined to anything, not split on purpose
  const live = d.runs.filter(water);
  const chainOfRun = new Map<string, number>();
  waterChains(d.runs).forEach((c, i) => c.forEach((r) => chainOfRun.set(r.id, i)));
  const free = (r: DrawnRun, e: 0 | 1) => !isOpenEnd(r, e) && !live.some((o) => o.id !== r.id && ([0, 1] as const).some((eo) => joined(r, e, o, eo)));
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const A = live[i]!, B = live[j]!;
      // one chain already (joined at the other end): not a forgotten corner (review 79-1 №7)
      if (!sameStory(A, B) || chainOfRun.get(A.id) === chainOfRun.get(B.id)) continue;
      // the gap is the drawing's, so is its limit: a quarter of the shorter DRAWN gutter (spec 79 §5.1)
      const lim = nearCornerLimIn(A, B);
      let pick: { ea: 0 | 1; eb: 0 | 1; gap: number } | null = null;
      for (const ea of [0, 1] as const) {
        for (const eb of [0, 1] as const) {
          if (!free(A, ea) || !free(B, eb)) continue;
          const p = ea ? A.b : A.a, q = eb ? B.b : B.a, gap = dist(p, q);
          if (gap > JOIN_IN && gap <= lim && (!pick || gap < pick.gap) && !besideParallel(A, B, p, q)) pick = { ea, eb, gap };
        }
      }
      if (pick) {
        const [x, y] = [A.id, B.id].sort();
        out.push({ code: "near_corner", key: `near_corner:${x}:${y}`, holder: x, runIds: [A.id, B.id], ends: [pick.ea, pick.eb], gapIn: Math.round(pick.gap) });
      }
    }
  }
  out.push(...mixedHints(d));
  return out.filter((h) => ok.has(h.key) === kept);
}

/** #4508: the kinds of the gutters put up and of the downspouts (pipes put up on a gutter put up) — a hint each when more than one */
function mixedHints(d: Pick<Drawing, "runs" | "downspouts">): DrawingHint[] {
  const out: DrawingHint[] = [];
  const group = <T,>(items: T[], key: (x: T) => string, len: (x: T) => number) => {
    const m = new Map<string, HintVariant & { items: T[] }>();
    for (const x of items) {
      const k = key(x);
      const v = m.get(k) ?? { key: k, count: 0, lengthIn: 0, items: [] };
      v.count++;
      v.lengthIn += len(x);
      v.items.push(x);
      m.set(k, v);
    }
    return [...m.values()];
  };
  const runs = d.runs.filter(water);
  // #5314: what is not chosen is of no kind yet — never «разные» against a chosen one
  const chosen = (keys: readonly string[]) => keys.every((k) => k === "color");
  const rv = group(runs.filter((r) => chosen(runOpen(r.attrs))), runVariant, runLengthIn).sort((a, b) => b.lengthIn - a.lengthIn || b.count - a.count || a.key.localeCompare(b.key));
  if (rv.length > 1) {
    const head = runs.map((r) => r.id).sort()[0]!;
    out.push({
      code: "mixed_gutter",
      key: `mixed_gutter:${rv.map((v) => v.key).sort().join("|")}`,
      holder: head,
      // the place: the gutters not of the main kind first
      runIds: rv.slice(1).flatMap((v) => v.items.map((r) => r.id)),
      variants: rv.map(({ key, count, lengthIn }) => ({ key, count, lengthIn })),
    });
  }
  const live = new Set(runs.map((r) => r.id));
  // #495 а PR-2: a rain chain is no pipe of another kind — not «разные водостоки» (its own kind by the founder's word, П49)
  const pipes = d.downspouts.filter((x) => !x.outletOnly && !x.chain && x.install !== false && live.has(x.runId));
  const dv = group(pipes.filter((x) => chosen(dsOpen(x))), dsVariant, () => 0).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  if (dv.length > 1) {
    const first = [...pipes].sort((a, b) => a.id.localeCompare(b.id))[0]!;
    const odd = dv.slice(1).flatMap((v) => v.items);
    out.push({
      code: "mixed_ds",
      key: `mixed_ds:${dv.map((v) => v.key).sort().join("|")}`,
      downspoutId: first.id,
      runIds: [...new Set(odd.map((x) => x.runId))],
      variants: dv.map(({ key, count, lengthIn }) => ({ key, count, lengthIn })),
    });
  }
  return out;
}

/** what «Оставить так» keeps: a hint, or the canvas's warning of a chain short of downspouts (#4028, `ShortChain`) */
export type OkPlace = Pick<DrawingHint, "key" | "holder" | "downspoutId">;

/**
 * «Оставить так»: the hint's key kept on the gutter (or the downspout) it names — the drawing carries it (rule 16: a new optional
 * field; an old phone copies the run whole and keeps it). On the hint's `holder` (the chain's head); a downspout off every gutter
 * keeps it itself.
 */
export function markOk<D extends Pick<Drawing, "runs" | "downspouts">>(d: D, h: OkPlace): D {
  const add = (list: readonly string[] | undefined) => [...(list ?? []), h.key];
  // already kept: the same drawing back — no empty step of «Назад», no second toast (code review 79-2 №3)
  const has = h.holder ? d.runs.find((r) => r.id === h.holder)?.attrs.checkOk?.includes(h.key) : d.downspouts.find((x) => x.id === h.downspoutId)?.checkOk?.includes(h.key);
  if (has) return d;
  if (h.holder) {
    const id = h.holder;
    return { ...d, runs: d.runs.map((r) => (r.id === id ? { ...r, attrs: { ...r.attrs, checkOk: add(r.attrs.checkOk) } } : r)) };
  }
  if (h.downspoutId) return { ...d, downspouts: d.downspouts.map((x) => (x.id === h.downspoutId ? { ...x, checkOk: add(x.checkOk) } : x)) };
  return d;
}

/** «Вернуть» a kept hint (from the toast or the folded group): its key off the gutter or the downspout that keeps it */
export function unmarkOk<D extends Pick<Drawing, "runs" | "downspouts">>(d: D, h: OkPlace): D {
  const has = h.holder ? d.runs.find((r) => r.id === h.holder)?.attrs.checkOk?.includes(h.key) : d.downspouts.find((x) => x.id === h.downspoutId)?.checkOk?.includes(h.key);
  if (!has) return d;
  const off = (list: readonly string[] | undefined) => (list ?? []).filter((k) => k !== h.key);
  if (h.holder) return { ...d, runs: d.runs.map((r) => (r.id === h.holder && r.attrs.checkOk?.includes(h.key) ? { ...r, attrs: { ...r.attrs, checkOk: off(r.attrs.checkOk) } } : r)) };
  if (h.downspoutId) return { ...d, downspouts: d.downspouts.map((x) => (x.id === h.downspoutId && x.checkOk?.includes(h.key) ? { ...x, checkOk: off(x.checkOk) } : x)) };
  return d;
}

/**
 * What the canvas and the review say (spec 79 §5.2): every hint, but «Нет downspout» while the drawing has no downspout at all — the
 * canvas's «Дальше: downspout» already says it (design / code review 79-2: the same thing twice); one rule for both screens.
 */
export const shownHints = (d: Pick<Drawing, "runs" | "downspouts">, runPerDsFt = 50, over?: CheckRules): DrawingHint[] =>
  drawingChecks(d, runPerDsFt, false, over).filter((h) => h.code !== "no_ds" || d.downspouts.length > 0);
