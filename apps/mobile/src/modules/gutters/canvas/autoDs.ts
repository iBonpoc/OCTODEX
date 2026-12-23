/**
 * A downspout by itself (spec 33-gutters-ds-auto, #1246; founder 12.11: «на каждом водостоке по-любому должен быть даунспот»).
 *
 * The unit is the CHAIN (a joined line: gutters whose ends meet, a corner or a straight join, not split by the user), not a single
 * gutter — two gutters joined into a corner are one chain, so «a corner of two lines has ONE downspout» needs no special case.
 * A chain wants ⌈length ÷ spacing⌉ downspouts (spacing = the company's «runPerDsFt», 40 ft by default: one downspout on a very long
 * straight gutter overflows), less the ones the user put by hand. The ones put here carry `auto` and are the program's: whenever a
 * chain is touched (a gutter drawn, joined, split, deleted, moved, its length typed) its automatic downspouts are put again where
 * they belong — `dsPlaces.ts`: the free ends, round a house the corners — so they never stand where the line was before; one that already
 * stands at a free end stays. How MANY is this rule alone; the water's path only says WHERE (#5149).
 * A downspout taken off by hand is COUNTED on its gutter (and the counts are zeroed when two chains are joined: the new chain is another) (`attrs.dsAutoOff`, a number): the chain wants that many less. The program
 * puts no downspout out of the drawing just because there is no place for it: it takes one off only when the chain wants fewer (it was
 * made shorter, joined, split), the one nearest the middle first.
 *
 * A drawing is managed only when it began so — it was empty when the first line was drawn, or a gutter carries `attrs.dsAuto`
 * (written here, in the attrs an old phone copies whole); a measurement from before this feature gets none by an edit — only by the
 * explicit «Расставить водостоки» (`force`). Pure functions: the same drawing back when nothing changes.
 */
import { dsNeed, PUT_CODES, waterPath, type DrawingHint } from "./checks";
import { freeEnds, moveDownspouts, placesFor, type Slot } from "./dsPlaces";
import { addDownspout } from "./edit";
import { inflowByChain } from "./water";
import { isOpenEnd, pointOn, runLengthIn, sameStory, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";
import type { Choices } from "../settings";

/** a chain: the gutters that meet end to end (a join the user split with «Разъединить угол» breaks it) */
export function chains(d: Pick<Drawing, "runs">, tolIn = 1): string[][] {
  const rs = d.runs;
  const parent = rs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < rs.length; i++) {
    for (let j = i + 1; j < rs.length; j++) {
      const A = rs[i]!, B = rs[j]!;
      if (!sameStory(A, B)) continue;
      let joined = false;
      for (const ea of [0, 1] as const) for (const eb of [0, 1] as const) {
        const pa = ea ? A.b : A.a, pb = eb ? B.b : B.a;
        if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= tolIn && !(isOpenEnd(A, ea) && isOpenEnd(B, eb))) joined = true;
      }
      if (joined) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, string[]>();
  rs.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r.id]));
  return [...groups.values()];
}

/** #4197: what only comes off («Только снять», spec 73) is no gutter and no downspout for the water — the engine drops it (gutterParts
 *  `goneRuns`/`goneDs`); the chains, their length and the downspouts that drain them count only what is put up */
const putUp = (x: { install?: boolean }) => x.install !== false;
const liveRuns = (d: Pick<Drawing, "runs">): Pick<Drawing, "runs"> => ({ runs: d.runs.filter((r) => putUp(r.attrs)) });

export interface AutoDsOptions {
  /** one downspout per this much chain length, inches (the company's «runPerDsFt», 40 ft by default) */
  spacingIn: number;
  /** from the end, inches (company setting; 12″) */
  edgeIn: number;
  /** the downspout as the company makes it (`newDsAttrs`), and the choices (size by the gutter's size, colour) */
  attrs: Omit<DrawnDownspout, "id" | "runId" | "atIn">;
  ch?: Choices;
  newId: () => string;
}

export const AUTO_DS_SPACING_IN = 40 * 12; // = the rule «runPerDsFt» 40 ft by default (Rules, settings.ts)
/** the default of the rule «dsEdgeIn» (settings.ts RULE_NUMS): 3 ft from a free end (#1473; was 12″) */
export const AUTO_DS_EDGE_IN = 36;

const sig = (d: Pick<Drawing, "runs">, id: string) => {
  const c = chains(liveRuns(d)).find((g) => g.includes(id));
  return c ? [...c].sort().join(",") : "";
};
const shape = (r: DrawnRun) => `${r.a}|${r.b}|${r.lengthIn ?? ""}|${r.attrs.story ?? ""}|${JSON.stringify(r.attrs.openEnds ?? null)}|${putUp(r.attrs)}`;

/** the runs a change touched: new, moved, retyped, or whose chain is not the same any more (a join made, split, a neighbour deleted) */
function touched(before: Drawing, after: Drawing): Set<string> {
  const was = new Map(before.runs.map((r) => [r.id, r]));
  const out = new Set<string>();
  for (const r of after.runs) {
    const w = was.get(r.id);
    if (!w || shape(w) !== shape(r) || sig(before, r.id) !== sig(after, r.id)) out.add(r.id);
  }
  // #4197: a downspout switched to «Только снять» (or back) — its chain counts again
  const dsWas = new Map(before.downspouts.map((x) => [x.id, x]));
  for (const x of after.downspouts) { const w = dsWas.get(x.id); if (w && putUp(w) !== putUp(x)) out.add(x.runId); }
  return out;
}

/** a downspout made by the one way of the canvas (`addDownspout`: size by the gutter, its colour), on ITS gutter — never on another storey's
 *  gutter that lies over it in the plan (#5149) */
function putOn(d: Drawing, sl: Slot, o: AutoDsOptions): DrawnDownspout {
  const id = o.newId();
  const r = d.runs.find((x) => x.id === sl.runId)!;
  const s = addDownspout(d, id, pointOn(r, sl.atIn), Infinity, o.attrs, o.ch, { runId: r.id }).downspouts.find((x) => x.id === id)!;
  return { ...s, atIn: sl.atIn };
}

/** does the program manage this drawing? (it was empty when the first line came, or a gutter says so) */
export const autoManaged = (before: Drawing | undefined): boolean => !before || before.runs.length === 0 || before.runs.some((r) => r.attrs.dsAuto);

/** how many automatic downspouts of this gutter the user took off */
const offOf = (r: DrawnRun): number => Number(r.attrs.dsAutoOff) || 0;

/** does an automatic downspout stand where one belongs — `edgeIn` from a FREE end of its gutter (a short gutter: its middle)? Such a one is not moved */
function atFreeEnd(d: Drawing, s: DrawnDownspout, edgeIn: number): boolean {
  const r = d.runs.find((x) => x.id === s.runId);
  if (!r) return false;
  const L = runLengthIn(r);
  const edge = L < 2 * edgeIn ? Math.round(L / 2) : edgeIn;
  return freeEnds(d, r).some((e) => Math.abs((e ? L - s.atIn : s.atIn) - edge) <= 1);
}

/**
 * Put the downspouts of the chains a change touched (`before`: the drawing before the change; none — every chain). A chain wants
 * ⌈length ÷ spacing⌉ − (those by hand) − (the removed ones, counted on its gutters). Its automatic downspouts: the ones that stand
 * where they belong (a free end, or the evenly spread places) stay as they are, id and all; the others move to the places that are
 * lacking; the missing ones are put; taken off — only when the chain wants FEWER than it has (shorter, joined, split), the ones that
 * do not stand at a free end and nearest the middle first. No place for one is never a reason to take one off. Nothing is put in a
 * drawing the program does not manage (`autoManaged`) unless `force`.
 */
export function autoDownspouts(d: Drawing, o: AutoDsOptions, before?: Drawing, force = false, only?: ReadonlySet<string>): Drawing {
  if (!force && !autoManaged(before)) return d;
  const hot = before && !force ? touched(before, d) : null;
  let next = d;
  const all = chains(liveRuns(d));
  // #4221: a chain marked «Поставить downspout» on «Воды больше» (`dsLoad`) counts the water poured in from above too
  const inflow = d.runs.some((r) => r.attrs.dsLoad) ? inflowByChain(d, all) : null;
  for (const [ci, ids] of all.entries()) {
    if (hot && !ids.some((id) => hot.has(id))) continue;
    if (only && !ids.some((id) => only.has(id))) continue;
    const set = new Set(ids);
    // two chains joined into one (the sign: its gutters came from two different chains before): the counts of removed downspouts are
    // zeroed — the person took one off in the OLD chain, the new one is another (decision of the director 12.11); the ones that stand stay
    if (before && !force && new Set(ids.map((id) => sig(before, id)).filter(Boolean)).size > 1 && next.runs.some((r) => set.has(r.id) && offOf(r))) {
      next = { ...next, runs: next.runs.map((r) => { if (!set.has(r.id) || !offOf(r)) return r; const { dsAutoOff: _o, ...rest } = r.attrs; return { ...r, attrs: rest }; }) };
    }
    const runs = next.runs.filter((r) => set.has(r.id));
    const own = runs.reduce((n, r) => n + runLengthIn(r), 0);
    if (own <= 0) continue;
    const total = own + (inflow && runs.some((r) => r.attrs.dsLoad) ? inflow[ci]! : 0);
    // #4197: one that only comes off drains nothing — not counted, not moved, never taken off (its tear-off is money)
    const here = next.downspouts.filter((s) => set.has(s.runId) && putUp(s));
    const manual = here.filter((s) => !s.auto);
    const autos = here.filter((s) => s.auto);
    const removed = runs.reduce((n, r) => n + offOf(r), 0);
    const want = Math.max(0, dsNeed(total, o.spacingIn) - manual.length - removed);
    const slots = placesFor(next, runs, want, o, manual);
    const onSlot = (s: DrawnDownspout) => slots.some((sl) => sl.runId === s.runId && Math.abs(sl.atIn - s.atIn) <= 1);
    // the ones that stand right stay; when the water still runs too far with a downspout left at its old free end, only the places count
    const lay = (stays: (s: DrawnDownspout) => boolean): DrawnDownspout[] => {
      const settled = autos.filter(stays);
      const loose = autos.filter((s) => !settled.includes(s));
      // taken off: only the excess over what the chain wants; the loose ones first (farthest from a free end), then the settled
      const edgeDist = (s: DrawnDownspout) => { const r = next.runs.find((x) => x.id === s.runId)!; const L = runLengthIn(r); return Math.min(...freeEnds(next, r).map((e) => (e ? L - s.atIn : s.atIn)), Infinity); };
      const far = (a: DrawnDownspout, b: DrawnDownspout) => edgeDist(b) - edgeDist(a);
      let excess = Math.max(0, autos.length - want);
      const drop = new Set<string>();
      for (const s of [...loose].sort(far)) if (excess > 0) { drop.add(s.id); excess--; }
      for (const s of [...settled].sort(far)) if (excess > 0) { drop.add(s.id); excess--; }
      const keepSettled = settled.filter((s) => !drop.has(s.id));
      const keepLoose = loose.filter((s) => !drop.has(s.id));
      // the places still lacking: not near one that stays
      const taken = (sl: Slot) => keepSettled.some((s) => s.runId === sl.runId && Math.abs(s.atIn - sl.atIn) < 2 * o.edgeIn);
      const open = slots.filter((sl) => !taken(sl));
      const placed: DrawnDownspout[] = [...keepSettled];
      for (const s of keepLoose) {
        const sl = open.shift();
        placed.push(sl ? { ...s, runId: sl.runId, atIn: sl.atIn } : s); // no place: it stays where it is, never taken off for that
      }
      for (let need = want - placed.length; need > 0 && open.length; need--) placed.push({ ...putOn(next, open.shift()!, o), auto: true });
      return placed;
    };
    let placed = lay((s) => onSlot(s) || atFreeEnd(next, s, o.edgeIn));
    const enough = placed.length + manual.length >= dsNeed(own, o.spacingIn);
    const tooFar = (list: readonly Slot[]) => (waterPath(runs, [...manual, ...list])?.pathIn ?? 0) > o.spacingIn;
    if (enough && tooFar(placed)) { const again = lay(onSlot); if (!tooFar(again)) placed = again; }
    const keep = next.downspouts.filter((s) => !(set.has(s.runId) && s.auto && putUp(s)));
    const same = placed.length === autos.length && placed.every((s) => autos.some((a) => a === s));
    // every gutter of the chain says «the program manages this» (written in attrs: an old phone copies them whole)
    const marked = runs.every((r) => r.attrs.dsAuto);
    if (same && marked) continue;
    next = {
      ...next,
      runs: marked ? next.runs : next.runs.map((r) => (set.has(r.id) ? { ...r, attrs: { ...r.attrs, dsAuto: true as const } } : r)),
      downspouts: same ? next.downspouts : [...keep, ...placed],
    };
  }
  return next;
}

/**
 * What a finished edit becomes (the one place `DrawScreen.commit` asks): the chains it touched get their downspouts — unless it is a
 * put-back (`placed`: «Отменить» of a toast, the drawing as it was), which is set as it is: the recount would see the old drawing as
 * «a join» and zero the counts (review of the director on #1264).
 */
export function commitAuto(made: Drawing, prev: Drawing, placed: boolean, o: AutoDsOptions | null): Drawing {
  return placed || !o ? made : autoDownspouts(made, o, prev);
}

/**
 * #5149: did the program itself put MORE downspouts on a line that was there before this action (it became longer, was joined, its house
 * was drawn before each storey had its own)? A pipe is money — it never comes in silence. A line just drawn comes with its downspout
 * (#1246): that is the drawing itself, nothing is said. `made` — the person's edit, `next` — what `commitAuto` made of it.
 */
export function putMore(prev: Drawing, made: Drawing, next: Drawing): boolean {
  if (next === made || next.downspouts.length <= made.downspouts.length) return false;
  const old = new Set(prev.runs.map((r) => r.id));
  const count = (d: Drawing, ids: ReadonlySet<string>) => d.downspouts.filter((x) => ids.has(x.runId) && putUp(x)).length;
  return chains(liveRuns(next)).some((c) => { const ids = new Set(c); return c.some((id) => old.has(id)) && count(next, ids) > count(made, ids); });
}

/** «Вернуть» on a toast about downspouts just put (`was` → `next`): nothing changed since — as it was; else only the ones put then come off,
 *  the rest as it is now; already gone — the same drawing back (no empty step of «Назад») */
export function takeBackPut(now: Drawing, was: Drawing, next: Drawing): Drawing {
  if (now === next) return was;
  const had = new Set(was.downspouts.map((x) => x.id));
  const put = new Set(next.downspouts.filter((x) => !had.has(x.id)).map((x) => x.id));
  return now.downspouts.some((x) => put.has(x.id)) ? { ...now, downspouts: now.downspouts.filter((x) => !put.has(x.id)) } : now;
}

/** «Вернуть» on «Downspout передвинут»: only the moved ones go back, on gutters that are still there — and never past the end of a gutter
 *  made shorter since (review #5159) */
export function takeBackMove(now: Drawing, was: Drawing, next: Drawing): Drawing {
  if (now === next) return was;
  const from = new Map(was.downspouts.map((x) => [x.id, x]));
  const moved = new Set(next.downspouts.filter((x) => from.has(x.id) && from.get(x.id) !== x).map((x) => x.id));
  const runs = new Map(now.runs.map((r) => [r.id, r]));
  return { ...now, downspouts: now.downspouts.map((x) => {
    const w = moved.has(x.id) ? from.get(x.id) : undefined;
    const r = w && runs.get(w.runId);
    return w && r ? { ...x, runId: w.runId, atIn: Math.min(w.atIn, runLengthIn(r)) } : x;
  }) };
}

/** a chain short of downspouts (#1570): its gutters, how many it needs by the company's spacing, how many stand on it; #4028: the key
 *  «Так задумано» keeps on the chain's head (`holder`, the least id) — `need` is part of it: a chain that grew to need more speaks again */
export interface ShortChain { runIds: string[]; need: number; have: number; key: string; holder: string }

/**
 * «Поставить downspout» on «Воды больше» (#4221, founder 12.12: a hint only — the estimate changes by this press, never by itself): the chain
 * of these gutters gets the downspouts its water wants, ⌈(its length + the water from above) ÷ spacing⌉ (`water.ts` `inflowByChain`).
 * A chain of the program's downspouts (`dsAuto`) is marked `dsLoad` — its automatic downspouts count that water from now on (a manual one
 * would be taken off by the next pass: `want` counts the manual ones); only this chain is put again. A chain of the contractor's own gets
 * the lacking ones as his — the program never manages a drawing that did not begin so. Pure; the same drawing back when nothing lacks.
 */
export function loadChain(d: Drawing, runIds: readonly string[], o: AutoDsOptions): Drawing {
  const set = new Set(runIds);
  const all = chains(liveRuns(d));
  const ids = all.find((c) => c.some((id) => set.has(id)));
  if (!ids) return d;
  const chain = new Set(ids);
  const runs = d.runs.filter((r) => chain.has(r.id));
  if (runs.some((r) => r.attrs.dsAuto)) {
    const marked: Drawing = runs.every((r) => r.attrs.dsLoad) ? d : { ...d, runs: d.runs.map((r) => (chain.has(r.id) && !r.attrs.dsLoad ? { ...r, attrs: { ...r.attrs, dsLoad: true as const } } : r)) };
    return autoDownspouts(marked, o, undefined, true, chain);
  }
  const inflow = inflowByChain(d, all)[all.indexOf(ids)] ?? 0;
  const here = d.downspouts.filter((s) => chain.has(s.runId) && putUp(s));
  const want = dsNeed(runs.reduce((n, r) => n + runLengthIn(r), 0) + inflow, o.spacingIn) - here.length;
  let next = d;
  for (const sl of want > 0 ? placesFor(d, runs, want, o, here) : []) {
    next = { ...next, downspouts: [...next.downspouts, putOn(next, sl, o)] };
  }
  return next;
}

/**
 * The chains with fewer downspouts than ⌈length ÷ spacing⌉ (#1570, founder 14.11: «если я удалил водосток откуда-то, чтобы писало, что не
 * хватает водостока»). Every downspout counts, by hand or automatic. Only the chains the program manages (`dsAuto` on a gutter): there a
 * shortage comes only from a downspout taken off by hand; a drawing without automatic downspouts says nothing (the person puts them).
 * A chain the contractor marked «Так задумано» (#4028) is left out.
 */
export function shortChains(d: Drawing, spacingIn: number): ShortChain[] {
  if (!(spacingIn > 0)) return [];
  const out: ShortChain[] = [];
  for (const ids of chains(liveRuns(d))) {
    const set = new Set(ids);
    const runs = d.runs.filter((r) => set.has(r.id));
    if (!runs.some((r) => r.attrs.dsAuto)) continue;
    const total = runs.reduce((n, r) => n + runLengthIn(r), 0);
    if (total <= 0) continue;
    const need = dsNeed(total, spacingIn);
    const have = d.downspouts.filter((s) => set.has(s.runId) && putUp(s)).length;
    const holder = [...ids].sort()[0]!;
    const key = `ds_short:${holder}:${need}`;
    // «Так задумано» on it (#4028, founder 09.12: «может быть, там старый даунспот… или не нужно его ставить»): not said again
    if (have < need && !runs.some((r) => r.attrs.checkOk?.includes(key))) out.push({ runIds: ids, need, have, key, holder });
  }
  return out;
}

/**
 * «Поставить водосток» (#1570): the chains of these gutters forget the downspouts taken off by hand (if any were counted) and get their automatic
 * ones again by the rule; the rest of the drawing as it is. A chain short for another reason — a downspout put BY HAND was taken off, which
 * counts nothing (code-reviewer #1576) — gets its downspout too: the pass is forced, not left to «what the change touched».
 */
export function refillChain(d: Drawing, runIds: readonly string[], o: AutoDsOptions): Drawing {
  const set = new Set(runIds);
  const cleared: Drawing = d.runs.some((r) => set.has(r.id) && offOf(r))
    ? { ...d, runs: d.runs.map((r) => { if (!set.has(r.id) || !offOf(r)) return r; const { dsAutoOff: _o, ...rest } = r.attrs; return { ...r, attrs: rest }; }) }
    : d;
  // these chains as the rule wants them (`force`); the rest of the drawing is not touched (#5149: nothing moves that was not asked for)
  return autoDownspouts(cleared, o, undefined, true, set);
}

/**
 * #4874 (rule 33): «Поставить downspout» under the gutter of a finding — «Воды больше» (`ds_load`) or «Нет downspout» (`no_ds`). A chain with no
 * downspout at all may be an automatic one whose downspouts were taken off by hand (counted, `dsAutoOff`): asked to put them, it forgets those
 * (as «Поставить водосток» of the banner, `refillChain`) — else the rule wants none and nothing is put (code-review #4874). Then `loadChain`.
 */
export function putForHint(d: Drawing, hint: Pick<DrawingHint, "code" | "runIds">, o: AutoDsOptions): Drawing {
  const set = new Set(hint.runIds);
  const cleared: Drawing = (hint.code === "no_ds" || hint.code === "ds_short") && d.runs.some((r) => set.has(r.id) && offOf(r))
    ? { ...d, runs: d.runs.map((r) => { if (!set.has(r.id) || !offOf(r)) return r; const { dsAutoOff: _o, ...rest } = r.attrs; return { ...r, attrs: rest }; }) }
    : d;
  // a line short by its own length: its own length only (the water from above is «Воды больше», asked for on its own)
  if (hint.code === "ds_short" && cleared.runs.some((r) => set.has(r.id) && r.attrs.dsAuto)) return autoDownspouts(cleared, o, undefined, true, set);
  return loadChain(cleared, hint.runIds, o);
}

/** the fix of a finding, one press under the picked gutter: put the lacking downspouts, or move the one that stands badly (#5149) */
export function fixHint(d: Drawing, hint: Pick<DrawingHint, "code" | "runIds">, o: AutoDsOptions): Drawing {
  if (hint.code === "far_ds") return moveDownspouts(d, hint.runIds, o);
  return PUT_CODES.has(hint.code) ? putForHint(d, hint, o) : d;
}
