/**
 * The drawing's checks (docs/specs/79-gutters-drawing-checks.md §5.1, #3449). Pure: the drawing in, the hints out — never
 * blocking, never a popup (§5.2, #1856: the canvas shows a quiet «Проверить: N»; the list says where).
 *  - `no_ds`       a chain of gutters (runs joined end to end, one storey) with no downspout: the water has nowhere to go;
 *  - `far_ds`      the water's path from the chain's farthest point to its nearest downspout is longer than the company's
 *                  `runPerDsFt` (40 ft): the «slope» check — at 1/4″ per 10 ft the gutter drops `dropIn` over that path;
 *  - `near_corner` two free ends of different gutters almost meet (closer than max(12″, ¼ of the shorter one)) and are not
 *                  joined: a corner the contractor forgot to close;
 *  - `ds_off_run`  a downspout on no gutter (its gutter deleted);
 *  - `corner_mixed` a corner of two gutters of a different kind (profile or size; #4177): the estimate counts the first one's corner —
 *                  said, never fixed (what goes on that corner is the contractor's; the money waits for the founder's word).
 *  - `ds_bottom_no_len` a downspout's Flex extension / Drain with no length (#4189: a drawing before #4193, a length field emptied, the
 *                  «Новые — так же» kept before it): the engine counts them by the foot, a zero line leaves the estimate — no flex /
 *                  drain in it at all. Said, never filled in silently; no «Всё верно» (an empty length is never right — design / crm review).
 *  - `ds_load`     #4221 (founder 12.12: «давай подсказку только»): an upper gutter's outlet pours its water onto this chain
 *                  (`water.ts` `inflowByChain`) and the chain has fewer downspouts than ⌈(its length + that water) ÷ spacing⌉. A hint
 *                  only — the estimate is never changed by itself; «Поставить downspout» (the chip under the picked gutter) puts them.
 *                  One hint a chain: not with `no_ds` / `far_ds`, nor on a chain of the program's downspouts short by its own length
 *                  (the canvas's «Не хватает downspout» says that). The key has `need`: more water — a new place.
 *  - `outlet_nowhere` an outlet only (#4160: no pipe) with no gutter put up under it a storey lower (#4197 PR-2a, `water.ts`): the water
 *                  falls nowhere. «Всё верно» keeps it on the downspout (the key names its gutter: moved to another gutter — a new place).
 * A hint the contractor marked «Всё верно» (#4163, was «Так задумано») (its `key` in `checkOk` of the run or the downspout it names) is not returned.
 * Lengths: the typed length wins over the drawn one (`runLengthIn`); a gutter that only comes off («Только снять», spec 73) is no
 * gutter for the water.
 */
import { inflowByChain, outletNowhere, runBelow } from "./water";
import { drawnLengthIn, findCorners, isOpenEnd, runLengthIn, sameStory, withoutDuplicates, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";

const runBelowId = (d: Pick<Drawing, "runs">, x: DrawnDownspout) => runBelow(d, x)?.id;

export type CheckCode = "no_ds" | "far_ds" | "near_corner" | "ds_off_run" | "corner_mixed" | "ds_bottom_no_len" | "outlet_nowhere" | "ds_load";
/** the hints of the estimate, not of the drawing (#4189): never «Всё верно» — the sheet's group «Смета» (spec 79 §5.6) */
export const ESTIMATE_CODES: ReadonlySet<CheckCode> = new Set<CheckCode>(["ds_bottom_no_len"]);
/** the bottoms the engine counts by the foot (`gutterParts.ts`: flex, drain — `ft(bottom.lengthIn)`) */
export const BOTTOM_BY_FT: ReadonlySet<string> = new Set(["flex", "drain"]);
/** the bottom's length as the engine takes it (`whole`: a finite number rounded to whole inches, else 0) — 0 leaves the estimate */
export const bottomLenOf = (v: number | undefined): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
export interface DrawingHint {
  code: CheckCode;
  /** stable for the place it names: «Всё верно» keeps this key */
  key: string;
  /** the gutters it is about (the first one is where the canvas goes) */
  runIds: string[];
  /** the gutter that keeps «Всё верно» (the chain's head — the least id), none for a downspout off every gutter */
  holder?: string;
  downspoutId?: string;
  /** no_ds: the chain's length; far_ds: the water's path — inches */
  lengthIn?: number;
  /** far_ds: the drop over the path at 1/4″ per 10 ft, to 1/8″ */
  dropIn?: number;
  /** near_corner, corner_mixed: which ends (0 = start, 1 = end) of runIds[0] and runIds[1] */
  ends?: [0 | 1, 0 | 1];
  /** near_corner: the gap, inches */
  gapIn?: number;
  /** ds_load: the downspouts put up on the chain and how many its water wants */
  have?: number;
  need?: number;
}

/** the drop a gutter is hung with, inches per 10 ft (the trade's usual 1/4″) */
export const FALL_IN_PER_10FT = 0.25;
/** the least gap that is «almost a corner»; a longer pair of gutters gets ¼ of the shorter one */
export const NEAR_CORNER_MIN_IN = 12;
/** ends this close are one point (the drawing's joins — geometry's `tolIn`) */
const JOIN_IN = 1;
/** how close two free ends must be for «Концы почти сходятся»: max(12″, ¼ of the shorter DRAWN gutter) — spec 79 §5.1; «Соединить углом»
 *  (#4212, canvas/edit.ts `joinEnds`) moves the ends no farther */
export const nearCornerLimIn = (A: DrawnRun, B: DrawnRun) => Math.max(NEAR_CORNER_MIN_IN, 0.25 * Math.min(drawnLengthIn(A), drawnLengthIn(B)));

const dist = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const eighth = (n: number) => Math.round(n * 8) / 8;
/** the drop over a path, to 1/8″ */
export const dropOver = (pathIn: number) => eighth((pathIn / 120) * FALL_IN_PER_10FT);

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

/**
 * The water's longest path in a chain to its nearest downspout, inches, and the gutter it starts on. A graph: the runs' ends
 * (joined ends are one node) and the downspouts on the runs; shortest distance from any downspout to every node (Dijkstra); on a
 * stretch between two nodes the farthest point is (du + dv + L) / 2. No downspout — null.
 */
export function waterPath(chain: readonly DrawnRun[], downspouts: readonly Pick<DrawnDownspout, "runId" | "atIn">[]): { pathIn: number; runId: string } | null {
  const ids = new Set(chain.map((r) => r.id));
  const ds = downspouts.filter((x) => ids.has(x.runId));
  if (!ds.length) return null;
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
  // stretches: each run cut by its downspouts; a downspout is a node of its own with distance 0
  type Edge = { u: number; v: number; len: number; runId: string };
  const edges: Edge[] = [];
  const source = new Set<number>();
  for (const r of chain) {
    const L = runLengthIn(r);
    const a = nodeOf(r, 0), b = nodeOf(r, 1);
    const at = ds.filter((x) => x.runId === r.id).map((x) => Math.min(Math.max(x.atIn, 0), L)).sort((x, y) => x - y);
    let prev = a, prevAt = 0;
    for (const t of at) {
      const n = t === 0 ? a : t === L ? b : count++;
      source.add(n);
      if (n !== prev) edges.push({ u: prev, v: n, len: t - prevAt, runId: r.id });
      prev = n;
      prevAt = t;
    }
    if (prev !== b) edges.push({ u: prev, v: b, len: L - prevAt, runId: r.id });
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
  let best = { pathIn: 0, runId: chain[0]!.id };
  for (const e of edges) {
    const du = far[e.u]!, dv = far[e.v]!;
    // a stretch no downspout reaches (cannot be in one chain, kept safe): never an endless «path»
    if (!Number.isFinite(du) && !Number.isFinite(dv)) continue;
    const m = Math.abs(du - dv) >= e.len ? Math.max(du, dv) : (du + dv + e.len) / 2;
    if (m > best.pathIn) best = { pathIn: m, runId: e.runId };
  }
  return { pathIn: Math.round(best.pathIn), runId: best.runId };
}

/** every hint of the drawing, «Всё верно» ones left out (`kept: true` — only those, for the sheet's folded group «Отмечено
 *  верным»); `runPerDsFt` — the company's setting (40 by default) */
export function drawingChecks(d: Pick<Drawing, "runs" | "downspouts">, runPerDsFt = 40, kept = false): DrawingHint[] {
  const ok = okOf(d);
  const out: DrawingHint[] = [];
  const runIds = new Set(d.runs.map((r) => r.id));
  // #4177: a corner of two kinds — first in the list (it changes the estimate). The corners as the estimate sees them (a gutter lying on
  // another counted once, as `toMeasurement`); one that only comes off is no corner; a gutter with no size (an old drawing) is not judged.
  // The key is the two gutters (sorted), their ends and kinds — never the corner's id (the runs' order in the drawing); a kind changed is
  // a new place, the same kind back — the old «Всё верно» again (as `far_ds`)
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const kindOf = (r: DrawnRun) => `${r.attrs.profile}/${r.attrs.size}`;
  for (const f of findCorners(withoutDuplicates(d))) {
    const [x, y] = f.runs;
    const A = byId.get(x.id), B = byId.get(y.id);
    if (!A || !B || !water(A) || !water(B) || !A.attrs.size || !B.attrs.size || kindOf(A) === kindOf(B)) continue;
    const [lo, hi] = A.id < B.id ? [{ r: A, e: x.end }, { r: B, e: y.end }] : [{ r: B, e: y.end }, { r: A, e: x.end }];
    out.push({ code: "corner_mixed", key: `corner_mixed:${lo.r.id}:${hi.r.id}:${lo.e}${hi.e}:${kindOf(lo.r)}|${kindOf(hi.r)}`, holder: lo.r.id, runIds: [x.id, y.id], ends: [x.end, y.end] });
  }
  // #4189: flex / drain with no length — the estimate has none of it. Only what the engine counts: on a gutter of the drawing (one off
  // every gutter is `ds_off_run`), a pipe (not an outlet only), put up (neither the downspout nor its gutter «Только снять»)
  for (const x of d.downspouts) {
    const run = byId.get(x.runId);
    const kind = x.bottom?.kind;
    if (!run || x.outletOnly || x.install === false || run.attrs.install === false || !kind || !BOTTOM_BY_FT.has(kind) || bottomLenOf(x.bottom.lengthIn) > 0) continue;
    out.push({ code: "ds_bottom_no_len", key: `ds_bottom_no_len:${x.id}:${kind}`, runIds: [x.runId], downspoutId: x.id });
  }
  // #4197 PR-2a: an outlet's water falls onto the gutter below — none there, nowhere to go. Only an outlet put up on a gutter put up
  // (one off every gutter is `ds_off_run`; «Только снять» drains nothing). Kept on the downspout itself (no `holder`)
  for (const x of d.downspouts) {
    const run = byId.get(x.runId);
    if (!run || !outletNowhere(d, x)) continue;
    out.push({ code: "outlet_nowhere", key: `outlet_nowhere:${x.id}:${run.id}`, runIds: [run.id], downspoutId: x.id });
  }
  for (const x of d.downspouts) if (!runIds.has(x.runId)) out.push({ code: "ds_off_run", key: `ds_off_run:${x.id}`, runIds: [], downspoutId: x.id });
  const chainsW = waterChains(d.runs);
  const inflow = inflowByChain(d, chainsW.map((c) => c.map((r) => r.id)));
  chainsW.forEach((chain, ci) => {
    const ids = chain.map((r) => r.id);
    const head = [...ids].sort()[0]!;
    // #4197: a downspout that only comes off («Только снять») drains nothing — the engine drops it (`goneDs`)
    const path = waterPath(chain, d.downspouts.filter((x) => x.install !== false));
    if (!path) {
      out.push({ code: "no_ds", key: `no_ds:${head}`, holder: head, runIds: ids, lengthIn: chain.reduce((s, r) => s + runLengthIn(r), 0) });
    } else if (path.pathIn > runPerDsFt * 12) {
      // the path in 10-ft steps is part of the place: a path that grew is a new place, its hint comes back (review 79-1 №3)
      out.push({ code: "far_ds", key: `far_ds:${head}:${Math.floor(path.pathIn / 120)}`, holder: head, runIds: [path.runId, ...ids.filter((i) => i !== path.runId)], lengthIn: path.pathIn, dropIn: dropOver(path.pathIn) });
    } else if (inflow[ci]! > 0 && runPerDsFt > 0) {
      // #4221: the water from above wants more downspouts here — said, never put by itself (founder 12.12)
      const own = chain.reduce((s, r) => s + runLengthIn(r), 0);
      const sp = runPerDsFt * 12;
      const set = new Set(ids);
      const have = d.downspouts.filter((x) => set.has(x.runId) && x.install !== false).length;
      const need = Math.ceil((own + inflow[ci]!) / sp);
      // the program's chain short by its own length: the canvas's «Не хватает downspout» (`shortChains`) says it — one word a chain
      const shortOwn = chain.some((r) => r.attrs.dsAuto) && have < Math.ceil(own / sp);
      if (have < need && !shortOwn) {
        // the gutters the water falls on first: the place the row shows and the chip «Поставить downspout» stands under
        const below = new Set(d.downspouts.filter((x) => x.outletOnly && x.install !== false && !set.has(x.runId)).map((x) => runBelowId(d, x)).filter((id): id is string => !!id && set.has(id)));
        out.push({ code: "ds_load", key: `ds_load:${head}:${need}`, holder: head, runIds: [...ids.filter((i) => below.has(i)), ...ids.filter((i) => !below.has(i))], have, need });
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
          const gap = dist(ea ? A.b : A.a, eb ? B.b : B.a);
          if (gap > JOIN_IN && gap <= lim && (!pick || gap < pick.gap)) pick = { ea, eb, gap };
        }
      }
      if (pick) {
        const [x, y] = [A.id, B.id].sort();
        out.push({ code: "near_corner", key: `near_corner:${x}:${y}`, holder: x, runIds: [A.id, B.id], ends: [pick.ea, pick.eb], gapIn: Math.round(pick.gap) });
      }
    }
  }
  return out.filter((h) => ok.has(h.key) === kept);
}

/** what «Всё верно» keeps: a hint, or the canvas's warning of a chain short of downspouts (#4028, `ShortChain`) */
export type OkPlace = Pick<DrawingHint, "key" | "holder" | "downspoutId">;

/**
 * «Всё верно»: the hint's key kept on the gutter (or the downspout) it names — the drawing carries it (rule 16: a new optional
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
export const shownHints = (d: Pick<Drawing, "runs" | "downspouts">, runPerDsFt = 40): DrawingHint[] =>
  drawingChecks(d, runPerDsFt).filter((h) => h.code !== "no_ds" || d.downspouts.length > 0);
