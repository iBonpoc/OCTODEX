/**
 * #4419 (founder 13.12 on #4327: «как считаешь правильным» → the drawing's parts are the house's sides): every gutter may carry the
 * side of the house it hangs on (`attrs.facade`; rule 16 — optional, none — an old drawing or not said; not `houseSide`, which is the side
 * of its own line the house is on). A panel of the sheet (view/blueprint.ts) is named by the sides of its gutters when every one of them has one; otherwise it stays «Участок N».
 * The side is a key — its word comes from i18n in the reader's language (rule 7: the client's PDF — the client's language). Pure.
 */
import type { DictKey } from "@/i18n";

export const FACADES = ["front", "back", "left", "right"] as const;
export type Facade = (typeof FACADES)[number];

export const isFacade = (v: unknown): v is Facade => typeof v === "string" && (FACADES as readonly string[]).includes(v);

export const facadeKey = (s: Facade) => `mod.gutters.side.${s}` as DictKey;

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/**
 * The name of a group of gutters by their sides: the sides there are, in the order Front, Back, Left, Right, joined «, ».
 * Null when the group is empty or a gutter of it has no side — a part named by only some of its gutters would say wrong.
 */
export function sidesLabel(runs: readonly { attrs: { facade?: unknown } }[], t: Tr): string | null {
  if (!runs.length || !runs.every((r) => isFacade(r.attrs.facade))) return null;
  const have = new Set(runs.map((r) => r.attrs.facade as Facade));
  return FACADES.filter((s) => have.has(s)).map((s) => t(facadeKey(s))).join(", ");
}

/** a panel's gutters: their numbers on the sheet as «1–4» when they run in a row, else «1, 3, 5» */
export function runsText(nums: readonly number[]): string {
  const first = nums[0]!, last = nums[nums.length - 1]!;
  return nums.length > 1 && last - first === nums.length - 1 ? `${first}–${last}` : nums.join(", ");
}

/**
 * The titles of the sheet's panels (`groups`: the gutters of each, their indexes in `runs`). A panel whose gutters all have a side is
 * named by them, «Front · gutter 1–4»; two panels of the same sides keep their number, «Front · Участок 2 · gutter 5–6» (design review
 * #4419 №9); a panel not fully named stays «Участок N · gutter …». Null for every panel when one panel has no side — the sheet as before
 * (no title over a single drawing). `fits`: whether a title fits the sheet's width — one that does not is shortened.
 */
export function panelTitles(runs: readonly { attrs: { facade?: unknown } }[], groups: readonly number[][], t: Tr, split: boolean, fits: (s: string) => boolean = () => true): (string | null)[] {
  const labels = groups.map((g) => sidesLabel(g.map((i) => runs[i]!), t));
  if (!split && !labels.some(Boolean)) return groups.map(() => null);
  return groups.map((g, pi) => {
    const p = { n: pi + 1, runs: runsText(g.map((i) => i + 1)) };
    const side = labels[pi];
    const plain = t("mod.gutters.sheet.panel", p);
    if (!side) return plain;
    const twin = labels.filter((x) => x === side).length > 1;
    const full = twin ? t("mod.gutters.side.panelN", { ...p, side }) : t("mod.gutters.side.panel", { ...p, side });
    // a title wider than the sheet (code review #4419: four sides in Spanish and a list of numbers): the sides alone; two parts of the
    // same sides — the plain «Участок N» tells them apart
    return fits(full) ? full : twin ? plain : side;
  });
}
