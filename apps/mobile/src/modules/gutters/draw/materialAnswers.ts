/**
 * #5314 (founder 24.12: «Все вопросы… обязательными к выбору и не должно быть предварительно заполнено ничего. Но… можно не выбирать
 * сразу»): the answers of «Новый чертёж» and of «Не выбрано» — a value or «Решим позже» (`LATER`); not answered — no key. Pure.
 */
import { DS_KINDS, dsKindOf, MILL_ONLY, type DsAttrs, type DsKind, type RunAttrs } from "../canvas/attrs";
import { setDsAttrs, setRunAttrs } from "../canvas/edit";
import { dsFor, patchDs, patchRun, runFor, type NewDefaults } from "../canvas/toolDefaults";
import { DS_OPEN, dsOpen, openWord, RUN_OPEN, runOpen, type DsOpen, type OpenChoices, type RunOpen } from "../canvas/undecided";
import type { Drawing } from "../geometry";
import type { Choices } from "../settings";

export const LATER = "@later";
/** the colour field's own words (draw/colorChoices.ts) */
export const MILL = "@mill";
export const AS_RUN = "@run";
export interface MaterialAnswers { run: Partial<Record<RunOpen, string>>; ds: Partial<Record<DsOpen, string>> }
export const NO_ANSWERS: MaterialAnswers = { run: {}, ds: {} };
export const ALL: OpenChoices = { run: [...RUN_OPEN], ds: [...DS_OPEN] };
export const ALL_LATER: MaterialAnswers = { run: { profile: LATER, material: LATER, size: LATER, color: LATER }, ds: { kind: LATER, material: LATER, size: LATER, color: LATER } };

const bareOf = (v: string | undefined, own: string) => MILL_ONLY.has(v && v !== LATER ? v : own) && v !== LATER;
/** what a new drawing asks: the material — only when the company has more than one; the colour — not of bare metal */
export function askedOf(ch: Choices, a: MaterialAnswers = NO_ANSWERS): OpenChoices {
  const many = ch.offer.materials.length > 1;
  return onlyColoured({ run: RUN_OPEN.filter((k) => k !== "material" || many), ds: DS_OPEN.filter((k) => k !== "material" || many) }, a, { run: ch.run.material, ds: ch.ds.material });
}
/** the colour is not asked of a material that has none (picked just now, or the drawing's own) */
export function onlyColoured(o: OpenChoices, a: MaterialAnswers, own: { run: string; ds: string }): OpenChoices {
  const run = bareOf(a.run.material, own.run);
  const ds = a.ds.material === AS_RUN ? run : bareOf(a.ds.material, own.ds);
  return { run: o.run.filter((k) => k !== "color" || !run), ds: o.ds.filter((k) => k !== "color" || !ds) };
}
/** the questions with no answer, in the order they stand: «run.profile» */
export const missing = (a: MaterialAnswers, asked: OpenChoices): string[] => [...asked.run.filter((k) => !a.run[k]).map((k) => `run.${k}`), ...asked.ds.filter((k) => !a.ds[k]).map((k) => `ds.${k}`)];
/** «Решить всё позже»: only what is empty — an answer given stays */
export const laterRest = (a: MaterialAnswers, asked: OpenChoices): MaterialAnswers => ({ run: { ...Object.fromEntries(asked.run.map((k) => [k, LATER])), ...a.run }, ds: { ...Object.fromEntries(asked.ds.map((k) => [k, LATER])), ...a.ds } });
export const anyAnswer = (a: MaterialAnswers) => Object.keys(a.run).length + Object.keys(a.ds).length > 0;
export const kindOfAnswer = (v: string | undefined): DsKind | undefined => DS_KINDS.find((x) => x.key === v);

/** an answer changed; the kind of a downspout takes its size with it (the sizes are the kind's): not known — the size is not either */
export function answer(a: MaterialAnswers, part: "run" | "ds", key: string, v: string): MaterialAnswers {
  const next: MaterialAnswers = { ...a, [part]: { ...a[part], [key]: v } };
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
export const runPatch = (a: MaterialAnswers["run"]): Partial<RunAttrs> => ({ ...(real(a.profile) ? { profile: a.profile as RunAttrs["profile"] } : {}), ...(real(a.size) ? { size: a.size! } : {}), ...(real(a.material) ? { material: a.material! } : {}), ...paint(a.color) });
export const dsPatch = (a: MaterialAnswers["ds"], run?: Pick<RunAttrs, "finish" | "color" | "material">): Partial<DsAttrs> => {
  const k = kindOfAnswer(a.kind);
  return { ...(k ? { shape: k.shape, dsStyle: k.style } : {}), ...(real(a.size) ? { size: a.size! } : {}), ...(picked(a.material) ? { material: a.material! } : a.material === AS_RUN && run ? { material: run.material } : {}), ...(a.color === AS_RUN && run ? { finish: run.finish, ...(run.color ? { color: run.color } : {}) } : paint(a.color)) };
};

/** «Начать»: this drawing's «Для новых» — the values picked, the company's working ones under «Решим позже» with their mark */
export function answersToDefaults(ch: Choices, a: MaterialAnswers): NewDefaults {
  let nd = patchRun(ch, {}, runPatch(a.run));
  const asked = askedOf(ch, a);
  const run = withMark(runFor(ch, 1, nd), openWord(asked.run.filter((k) => a.run[k] === LATER)));
  nd = { ...nd, run };
  nd = patchDs(ch, nd, dsPatch(a.ds, run));
  // «как у gutter», and the gutter's own is for later — the downspout's is too
  const dsLater = asked.ds.filter((k) => a.ds[k] === LATER || (a.ds[k] === AS_RUN && (k === "color" || k === "material") && a.run[k] === LATER));
  return { ...nd, ds: withMark(dsFor(ch, nd), openWord(dsLater)) };
}
function withMark<A extends { tbd?: string }>(a: A, tbd: string | undefined): A {
  const { tbd: _t, ...rest } = a;
  return (tbd ? { ...rest, tbd } : rest) as A;
}

/** «Выбрать» for the whole drawing: every gutter and downspout where it was open takes the answer; what is set by hand is not touched */
export function chooseOpen(d: Drawing, a: MaterialAnswers, ch: Choices): Drawing {
  let next = d;
  for (const r of d.runs) {
    const open = runOpen(r.attrs);
    const mine = Object.fromEntries(open.filter((k) => real(a.run[k])).map((k) => [k, a.run[k]]));
    if (Object.keys(mine).length) next = setRunAttrs(next, r.id, runPatch(mine), ch);
  }
  for (const id of d.downspouts.filter((x) => !x.chain).map((x) => x.id)) {
    const x = next.downspouts.find((y) => y.id === id)!;
    const mine = Object.fromEntries(dsOpen(x).filter((k) => real(a.ds[k])).map((k) => [k, a.ds[k]]));
    if (!Object.keys(mine).length) continue;
    const auto = x.auto;
    next = setDsAttrs(next, id, dsPatch(mine, next.runs.find((r) => r.id === x.runId)?.attrs), ch);
    if (auto) next = { ...next, downspouts: next.downspouts.map((y) => (y.id === id ? { ...y, auto } : y)) };
  }
  return next;
}
/** the kind the sizes of a downspout are of: the answer's, else the drawing's working one */
export const shapeAsked = (a: MaterialAnswers, cur: { shape: string; dsStyle?: string }) => (kindOfAnswer(a.ds.kind) ?? dsKindOf(cur.shape, cur.dsStyle)).shape;
/** the same for this drawing's «Для новых» */
export function chooseInDefaults(nd: NewDefaults, a: MaterialAnswers, ch: Choices): NewDefaults {
  const own = <K extends string>(open: readonly K[], x: Partial<Record<K, string>>) => Object.fromEntries(open.filter((k) => real(x[k])).map((k) => [k, x[k]]));
  let out = nd;
  if (nd.run) out = patchRun(ch, out, runPatch(own(runOpen(nd.run), a.run)));
  if (nd.ds) out = patchDs(ch, out, dsPatch(own(dsOpen(nd.ds), a.ds), out.run));
  return out;
}
