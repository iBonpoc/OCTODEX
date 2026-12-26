/**
 * #5314 (founder 24.12: «Все вопросы… обязательными к выбору и не должно быть предварительно заполнено ничего. Но… можно не выбирать
 * сразу»): the answers of «Новый чертёж» and of «Не выбрано» — a value or «Решим позже» (`LATER`); not answered — no key. Pure.
 */
import { DS_KINDS, DS_SIZES, dsKindOf, MILL_ONLY, SIZES_BY_PROFILE, type DsAttrs, type DsKind, type RunAttrs } from "../canvas/attrs";
import { setDsAttrs, setRunAttrs } from "../canvas/edit";
import { dsFor, patchDs, patchRun, runFor, type NewDefaults } from "../canvas/toolDefaults";
import { DS_OPEN, dsOpen, openOf, openWord, RUN_OPEN, runOpen, type DsOpen, type OpenChoices, type RunOpen } from "../canvas/undecided";
import type { Drawing } from "../geometry";
import type { Choices } from "../settings";
import { askSizes } from "./newAsk";

export const LATER = "@later";
/** the colour field's own words (draw/colorChoices.ts) */
export const MILL = "@mill";
export const AS_RUN = "@run";
export interface MaterialAnswers { run: Partial<Record<RunOpen, string>>; ds: Partial<Record<DsOpen, string>> }
export const NO_ANSWERS: MaterialAnswers = { run: {}, ds: {} };
export const ALL: OpenChoices = { run: [...RUN_OPEN], ds: [...DS_OPEN] };
export const ALL_LATER: MaterialAnswers = { run: { profile: LATER, size: LATER, color: LATER }, ds: { kind: LATER, size: LATER, color: LATER } };

/**
 * What a new drawing asks. The material is never asked (founder 24.12: «Алюминий, сталь, медь не спрашивать. Это точно»): it is the
 * company's («Gutters → Настройки», `ch.run.material`), changed in «Для новых» or in a part's own window; the colour — not of bare metal.
 */
export const askedOf = (ch: Choices): OpenChoices => ({
  run: RUN_OPEN.filter((k) => k !== "color" || !MILL_ONLY.has(ch.run.material)),
  ds: DS_OPEN.filter((k) => k !== "color" || !MILL_ONLY.has(ch.ds.material)),
});
/** the questions with no answer, in the order they stand: «run.profile» */
export const missing = (a: MaterialAnswers, asked: OpenChoices): string[] => [...asked.run.filter((k) => !a.run[k]).map((k) => `run.${k}`), ...asked.ds.filter((k) => !a.ds[k]).map((k) => `ds.${k}`)];
/** «Решить всё позже»: only what is empty — an answer given stays */
export const laterRest = (a: MaterialAnswers, asked: OpenChoices): MaterialAnswers => ({ run: { ...Object.fromEntries(asked.run.map((k) => [k, LATER])), ...a.run }, ds: { ...Object.fromEntries(asked.ds.map((k) => [k, LATER])), ...a.ds } });
export const anyAnswer = (a: MaterialAnswers) => Object.keys(a.run).length + Object.keys(a.ds).length > 0;
export const kindOfAnswer = (v: string | undefined): DsKind | undefined => DS_KINDS.find((x) => x.key === v);

/** the sizes offered for a profile */
export const profileSizes = (ch: Choices, profile: string): string[] => askSizes(ch.offer.sizes[profile as RunAttrs["profile"]], SIZES_BY_PROFILE[profile as RunAttrs["profile"]] ?? []);

/** an answer changed; the kind of a downspout takes its size with it (the sizes are the kind's): not known — the size is not either. A size
 *  the picked profile is not made in is no answer any more: it is asked again */
export function answer(a: MaterialAnswers, part: "run" | "ds", key: string, v: string, ch: Choices): MaterialAnswers {
  const next: MaterialAnswers = { ...a, [part]: { ...a[part], [key]: v } };
  if (part === "run" && key === "profile" && v !== LATER && real(a.run.size) && !profileSizes(ch, v).includes(a.run.size!)) {
    const { size: _s, ...run } = next.run;
    return { ...next, run };
  }
  if (part !== "ds" || key !== "kind") return next;
  if (v === LATER) return { ...next, ds: { ...next.ds, size: LATER } };
  const was = kindOfAnswer(a.ds.kind), now = kindOfAnswer(v);
  if (was?.shape === now?.shape) return next;
  const { size: _s, ...ds } = next.ds;
  return { ...next, ds };
}

const real = (v: string | undefined) => (v && v !== LATER ? v : undefined);
/** a value picked — not «later» and not «as the gutter» */
export const picked = (v: string | undefined) => (real(v) && v !== AS_RUN ? v : undefined);
const paint = (v: string | undefined) => (!real(v) || v === AS_RUN ? {} : v === MILL ? { finish: "mill" as const } : { finish: "painted" as const, color: v });
export const runPatch = (a: MaterialAnswers["run"]): Partial<RunAttrs> => ({ ...(real(a.profile) ? { profile: a.profile as RunAttrs["profile"] } : {}), ...(real(a.size) ? { size: a.size! } : {}), ...paint(a.color) });
export const dsPatch = (a: MaterialAnswers["ds"], run?: Pick<RunAttrs, "finish" | "color">): Partial<DsAttrs> => {
  const k = kindOfAnswer(a.kind);
  return { ...(k ? { shape: k.shape, dsStyle: k.style } : {}), ...(real(a.size) ? { size: a.size! } : {}), ...(a.color === AS_RUN ? (run ? { chosen: AS_RUN, finish: run.finish ?? (run.color ? "painted" : "mill"), ...(run.color ? { color: run.color } : {}) } : {}) : paint(a.color)) };
};

/** «Начать»: this drawing's «Для новых» — the values picked, the company's working ones under «Решим позже» with their mark */
export function answersToDefaults(ch: Choices, a: MaterialAnswers): NewDefaults {
  let nd = patchRun(ch, {}, runPatch(a.run));
  const asked = askedOf(ch);
  const run = withMark(runFor(ch, 1, nd), openWord(asked.run.filter((k) => a.run[k] === LATER)));
  nd = { ...nd, run };
  nd = patchDs(ch, nd, dsPatch(a.ds, run));
  // «как у gutter», and the gutter's own is for later — `dsOnGutter` says it of each downspout put on such a gutter
  return { ...nd, ds: withMark(dsFor(ch, nd), openWord(asked.ds.filter((k) => a.ds[k] === LATER))) };
}
function withMark<A extends { tbd?: string }>(a: A, tbd: string | undefined): A {
  const { tbd: _t, ...rest } = a;
  return (tbd ? { ...rest, tbd } : rest) as A;
}

/**
 * What «Не выбрано» asks for these answers: the open questions, and the size again when the picked profile / kind is not made in the size
 * chosen before (a gutter 7″, now K-Style).
 */
export function askedNow(d: Drawing, a: MaterialAnswers, ch: Choices): OpenChoices {
  const o = openOf(d);
  const p = real(a.run.profile);
  const k = kindOfAnswer(a.ds.kind);
  const run = !!p && d.runs.some((r) => runOpen(r.attrs).includes("profile") && !runOpen(r.attrs).includes("size") && !profileSizes(ch, p).includes(r.attrs.size));
  const ds = !!k && d.downspouts.some((x) => !x.chain && dsOpen(x).includes("kind") && !dsOpen(x).includes("size") && !DS_SIZES[k.shape].includes(x.size));
  return { run: RUN_OPEN.filter((x) => o.run.includes(x) || (run && x === "size")), ds: DS_OPEN.filter((x) => o.ds.includes(x) || (ds && x === "size")) };
}

/** what the answers chose and what is still open — for the word after «Сохранить» */
export function chosenOf(before: Drawing, after: Drawing): { chosen: OpenChoices; left: OpenChoices } {
  const was = openOf(before), left = openOf(after);
  return { chosen: { run: was.run.filter((k) => !left.run.includes(k)), ds: was.ds.filter((k) => !left.ds.includes(k)) }, left };
}

/** «Выбрать» for the whole drawing: every gutter and downspout where it was open takes the answer; what is set by hand is not touched */
export function chooseOpen(d: Drawing, a: MaterialAnswers, ch: Choices): Drawing {
  let next = d;
  for (const r of d.runs) {
    const open = runOpen(r.attrs);
    const misfit = open.includes("profile") && !open.includes("size") && !!real(a.run.profile) && !profileSizes(ch, a.run.profile!).includes(r.attrs.size);
    const mine = Object.fromEntries((misfit ? [...open, "size" as const] : open).filter((k) => real(a.run[k])).map((k) => [k, a.run[k]]));
    if (!Object.keys(mine).length) continue;
    next = setRunAttrs(next, r.id, runPatch(mine), ch);
    if (misfit && !mine.size) next = { ...next, runs: next.runs.map((x) => (x.id === r.id ? { ...x, attrs: withMark(x.attrs, openWord([...runOpen(x.attrs), "size"])) } : x)) };
  }
  // what was open BEFORE its gutter took the answer: a downspout «as the gutter» has followed it by now, its own answer still wins
  for (const was of d.downspouts.filter((x) => !x.chain)) {
    const x = next.downspouts.find((y) => y.id === was.id)!;
    const run = next.runs.find((r) => r.id === x.runId)?.attrs;
    const kind = kindOfAnswer(a.ds.kind);
    const misfit = !!kind && dsOpen(was).includes("kind") && !dsOpen(was).includes("size") && !DS_SIZES[kind.shape].includes(was.size);
    const mine = Object.fromEntries((misfit ? [...dsOpen(was), "size" as const] : dsOpen(was)).filter((k) => real(a.ds[k]) && !(a.ds[k] === AS_RUN && (!run || runOpen(run).includes("color")))).map((k) => [k, a.ds[k]]));
    if (!Object.keys(mine).length) continue;
    const { chosen: _c, ...patch } = dsPatch(mine, run);
    next = setDsAttrs(next, x.id, patch, ch);
    if (misfit && !mine.size) next = { ...next, downspouts: next.downspouts.map((y) => (y.id === x.id ? withMark(y, openWord([...dsOpen(y), "size"])) : y)) };
    if (x.auto) next = { ...next, downspouts: next.downspouts.map((y) => (y.id === x.id ? { ...y, auto: x.auto } : y)) };
  }
  return next;
}
/** the kind the sizes of a downspout are of: the answer's, else the drawing's working one */
export const shapeAsked = (a: MaterialAnswers, cur: { shape: string; dsStyle?: string }) => (kindOfAnswer(a.ds.kind) ?? dsKindOf(cur.shape, cur.dsStyle)).shape;
/** the same for this drawing's «Для новых» */
export function chooseInDefaults(nd: NewDefaults, a: MaterialAnswers, ch: Choices): NewDefaults {
  const own = <K extends string>(open: readonly K[], x: Partial<Record<K, string>>) => Object.fromEntries(open.filter((k) => real(x[k])).map((k) => [k, x[k]]));
  // the size of «Для новых» the picked profile / kind is not made in: the one answered with it, else asked again (as in the drawing)
  const rMis = !!nd.run && runOpen(nd.run).includes("profile") && !runOpen(nd.run).includes("size") && !!real(a.run.profile) && !profileSizes(ch, a.run.profile!).includes(nd.run.size);
  const kind = kindOfAnswer(a.ds.kind);
  const dMis = !!nd.ds && !!kind && dsOpen(nd.ds).includes("kind") && !dsOpen(nd.ds).includes("size") && !DS_SIZES[kind.shape].includes(nd.ds.size);
  let out = nd;
  const run = nd.run ? own(rMis ? [...runOpen(nd.run), "size"] : runOpen(nd.run), a.run) : {};
  if (Object.keys(run).length) out = patchRun(ch, out, runPatch(run));
  if (rMis && !run.size && out.run) out = { ...out, run: withMark(out.run, openWord([...runOpen(out.run), "size"])) };
  const ds = nd.ds ? own(dMis ? [...dsOpen(nd.ds), "size"] : dsOpen(nd.ds), a.ds) : {};
  if (Object.keys(ds).length) out = patchDs(ch, out, dsPatch(ds, out.run));
  if (dMis && !ds.size && out.ds) out = { ...out, ds: withMark(out.ds, openWord([...dsOpen(out.ds), "size"])) };
  return out;
}
