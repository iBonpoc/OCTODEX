/**
 * What the downspout window says under «Вид · Размер · Этаж» (v43 PR D): «Высота 10 ft», «Высота 15 ft (своя)». The
 * height by the storeys, as the engine counts them before its extension and bends (`downspoutLengthIn`: the downspout's own storey, else
 * its gutter's; onto a lower roof — a storey less; «Своя высота» wins). Pure — unit-tested (test/gutterDsStory.test.ts).
 */
import { DEFAULT_GUTTER_RULES, downspoutOrderIn, dsStoriesDown, dsStoryOf, resolveGutterRules, type GutterRulesOverride, type MeasuredDownspout } from "@octo/estimating-engine";
import type { DsAttrs } from "./attrs";

/** `orderFt` — the downspout to order (the engine's `downspoutOrderIn`): the same number as the estimate's, never rounded here */
export type DsLengthLine = { own: boolean; ft: number; stories: number; orderFt: number };

/**
 * The HEIGHT the window says: by the storeys (or «Своя высота»), by the company's rules. What the estimate and the order take is
 * `orderFt`: 10 ft a storey, a typed height in whole 10 ft pieces (#5149).
 */
export function dsLengthLine(ds: Pick<DsAttrs, "story" | "heightIn" | "bottom">, runStory: number, over?: GutterRulesOverride): DsLengthLine {
  const rules = over ? resolveGutterRules(over) : DEFAULT_GUTTER_RULES;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const orderFt = downspoutOrderIn({ ...ds, id: "", runId: "", shape: "rect", size: "", material: "" } as MeasuredDownspout, runStory, rules) / 12;
  if (ds.heightIn !== undefined) return { own: true, ft: r1(ds.heightIn / 12), stories: 0, orderFt };
  const stories = dsStoriesDown(ds, dsStoryOf(ds, runStory));
  return { own: false, ft: r1((stories * rules.storyHeightIn) / 12), stories, orderFt };
}
