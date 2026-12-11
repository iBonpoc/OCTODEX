/**
 * The numbers of the parts of a drawing (#4159, founder 10.12: «сверху должно быть написано даунспот номер 3… должно быть понятно, к какому
 * гаттерсу этот даунспот относится»). ONE count for the canvas, the windows, the bottom chip, the measurement and the PDF — the crew's
 * paper and the contractor's phone say the same number (crm-review #4159):
 * - a gutter — its place among the drawing's gutters (1, 2, 3 …);
 * - a downspout — its place among the downspouts that stand on a gutter of the drawing (one whose gutter is gone is not drawn and has
 *   no number). Through the whole drawing, not inside its gutter: «D2» may stand on Gutter № 1.
 * The numbers follow the order of the drawing: a part taken away moves the ones after it (as the PDF always did — «не взято», #4159).
 * Pure; unit-tested (test/gutterPartNo.test.ts).
 */
import type { Drawing } from "../geometry";

export type PartNos = { run: ReadonlyMap<string, number>; ds: ReadonlyMap<string, number> };

export function partNos(d: Pick<Drawing, "runs" | "downspouts">): PartNos {
  const run = new Map(d.runs.map((r, i) => [r.id, i + 1]));
  const ds = new Map<string, number>();
  for (const x of d.downspouts) if (run.has(x.runId)) ds.set(x.id, ds.size + 1);
  return { run, ds };
}
