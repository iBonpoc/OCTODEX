/**
 * What the downspout window says under «Вид · Размер · Этаж» (v43 PR D): «Высота 10 ft», «Высота 15 ft (своя)». The
 * height by the storeys, as the engine counts them before its extension and bends (`downspoutLengthIn`: the downspout's own storey, else
 * its gutter's; onto a lower roof — a storey less; «Своя высота» wins). Pure — unit-tested (test/gutterDsStory.test.ts).
 */
import { DEFAULT_GUTTER_RULES, downspoutOrderIn, dsStoriesDown, dsStoryOf, resolveGutterRules, typedHeightIn, type GutterRulesOverride, type MeasuredDownspout } from "@octo/estimating-engine";
import type { DsAttrs } from "./attrs";

/** `orderFt` — the estimate's feet (the engine's `downspoutOrderIn`), never rounded here; `noRoof` — «onto the lower roof» from the 1st storey with no
 *  height typed: there is no roof below, it is counted to the ground (`roofFromFirst`); an estimate sent before version 16 — not said */
export type DsLengthLine = { own: boolean; ft: number; stories: number; orderFt: number; noRoof: boolean };

/** «onto the lower roof» from the 1st storey, no height typed — one rule for the window and «Проверка чертежа» (the engine's advice
 *  `lower_roof_from_first_story`) */
export const roofFromFirst = (ds: Pick<DsAttrs, "story" | "heightIn" | "bottom">, runStory: number): boolean =>
  ds.bottom?.kind === "lower_roof" && typedHeightIn(ds) === undefined && dsStoryOf(ds, runStory) <= 1;

/**
 * The HEIGHT the window says: by the storeys (or «Своя высота»), by the company's rules. What the estimate takes is
 * `orderFt`: 10 ft a storey, a typed height in whole 10 ft pieces (#5149).
 */
export function dsLengthLine(ds: Pick<DsAttrs, "story" | "heightIn" | "bottom">, runStory: number, over?: GutterRulesOverride): DsLengthLine {
  const rules = over ? resolveGutterRules(over) : DEFAULT_GUTTER_RULES;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  // an estimate before 10 ft a storey: the window said no feet of it (0 — not said)
  const orderFt = !rules.dsPerStory ? 0 : downspoutOrderIn({ ...ds, id: "", runId: "", shape: "rect", size: "", material: "" } as MeasuredDownspout, runStory) / 12;
  const typed = typedHeightIn(ds);
  if (typed !== undefined) return { own: true, ft: r1(typed / 12), stories: 0, orderFt, noRoof: false };
  const stories = dsStoriesDown(ds, dsStoryOf(ds, runStory));
  return { own: false, ft: r1((stories * rules.storyHeightIn) / 12), stories, orderFt, noRoof: rules.dsPerStory && roofFromFirst(ds, runStory) };
}

/** the feet said beside a downspout on the drawing («D5 · 20′»): the estimate's own (`orderFt`), so the drawing and the estimate never say two
 *  numbers. 0 — not said: one that only comes off (itself or with its gutter), an outlet only (no pipe), a Rain Chain (its length is not this rule's), an estimate sent before 10 ft a storey */
export const dsLabelFt = (ds: Pick<DsAttrs, "story" | "heightIn" | "bottom"> & { outletOnly?: boolean; chain?: boolean; install?: boolean }, run: { story?: unknown; install?: boolean }, over?: GutterRulesOverride): number =>
  ds.outletOnly || ds.chain || ds.install === false || run.install === false ? 0 : dsLengthLine(ds, Number(run.story) || 1, over).orderFt;
