/**
 * The summary chip in the lower corner of the canvas (#1274, founder 12.11: «строки выбора нет, вместо неё маленькая полупрозрачная плашка-сводка»).
 * Pure: the drawing, its parts (the engine's — rule 8, no arithmetic of our own for the pipes) and what is picked in, what the chip says out.
 *  - something is picked → the picked one: «Желоб · 29′» (one row — no «Дальше» under it, variant Г of #4750);
 *  - gutters drawn, no downspout yet → «86′ · ＋ downspout» (the plate's «Дальше»);
 *  - otherwise → «[желоб] 86′ · [водосток] 3 · 30′» (the downspouts count and their feet in the estimate; the consumables are not shown);
 *  - an empty drawing → nothing.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { IconKey } from "@/ui/primitives";
import { runWork } from "../canvas/partKind";
import { runLengthIn, type Drawing } from "../geometry";

export type Summary =
  | { kind: "selected"; text: string; dsIcon: IconKey | null }
  | { kind: "nextDs"; gutterFt: number }
  | { kind: "total"; gutterFt: number; dsCount: number; pipeFt: number };

/** the gutters' total, whole feet (every run's length: typed wins over drawn) */
export const gutterFeet = (d: Pick<Drawing, "runs">): number => Math.round(d.runs.reduce((s, r) => s + runLengthIn(r), 0) / 12);

/** the downspouts' feet: the estimate's lines (`ds.*`, 10 ft a storey — #5149), not the supplier's sticks; `sticks` —
 *  by the rule of an estimate sent before it (`dsPerStory` off): the sticks, as the plate said then */
export function pipeFeet(parts: readonly Pick<PartQty, "key" | "qty" | "attrs">[], sticks = false): number {
  if (sticks) return parts.filter((p) => p.key.startsWith("dsstick.")).reduce((s, p) => s + (Number(p.qty) * (Number(p.attrs.stickIn) || 120)) / 12, 0);
  return parts.filter((p) => p.key.startsWith("ds.")).reduce((s, p) => s + Number(p.qty), 0);
}

/** what goes up: the plate's figure says it alone, what only comes off is named apart (#5149) */
export const newFeet = (d: Pick<Drawing, "runs">) => gutterFeet({ runs: d.runs.filter((r) => runWork(r) !== "remove") });
/** `hideNext`: the downspout tool is on (or a line is being drawn): the hint «Дальше: водостоки» is not said — the user is doing it */
export function summaryOf(d: Drawing, parts: readonly Pick<PartQty, "key" | "qty" | "attrs">[], picked: { text: string; dsIcon: IconKey | null } | null, hideNext = false, sticks = false): Summary | null {
  if (picked) return { kind: "selected", text: picked.text, dsIcon: picked.dsIcon };
  if (!d.runs.length) return null;
  if (!d.downspouts.length) return hideNext ? null : { kind: "nextDs", gutterFt: newFeet(d) };
  return { kind: "total", gutterFt: newFeet(d), dsCount: d.downspouts.filter((x) => !x.outletOnly).length /* #4160: an outlet only has no pipe */, pipeFt: Math.round(pipeFeet(parts, sticks)) };
}
