/**
 * The numbers of the parts of a drawing (#4159, founder 10.12: «сверху должно быть написано даунспот номер 3… должно быть понятно, к какому
 * гаттерсу этот даунспот относится»). ONE count for the canvas, the windows, the bottom chip, the measurement and the PDF — the crew's
 * paper and the contractor's phone say the same number (crm-review #4159):
 * - a gutter — its place among the drawing's gutters (1, 2, 3 …);
 * - a downspout — its place among the downspouts that stand on a gutter of the drawing (one whose gutter is gone is not drawn and has
 *   no number). Through the whole drawing, not inside its gutter: «D2» may stand on Gutter № 1.
 * - an outlet only (#4160: a downspout with `outletOnly` — no pipe, the water goes to the gutter below): a count of its own, «O1», «O2» …
 *   (leader's decision 11.12, crm-review: the crew does not look for a pipe «D2» that is not there); the downspouts count the pipes only.
 *   Turned into an outlet, a downspout leaves the D count and the D after it move up one («не взято», #4160).
 * The numbers follow the order of the drawing: a part taken away moves the ones after it (as the PDF always did — «не взято», #4159).
 * The order of the drawing is its parts' ordinals (#4230 Б, canvas/seq.ts): the same on every phone and after a reload from the cloud.
 * Pure; unit-tested (test/gutterPartNo.test.ts).
 */
import type { Drawing } from "../geometry";

export type PartNos = { run: ReadonlyMap<string, number>; ds: ReadonlyMap<string, number>; outlet: ReadonlyMap<string, number> };

export function partNos(d: Pick<Drawing, "runs" | "downspouts">): PartNos {
  const run = new Map(d.runs.map((r, i) => [r.id, i + 1]));
  const ds = new Map<string, number>();
  const outlet = new Map<string, number>();
  for (const x of d.downspouts) {
    if (!run.has(x.runId)) continue;
    const to = x.outletOnly ? outlet : ds;
    to.set(x.id, to.size + 1);
  }
  return { run, ds, outlet };
}
