/**
 * Where the water of an outlet goes (#4197 PR-2a, spec 79 §5.7). An outlet only (`outletOnly`, #4160) has no pipe: its water falls onto
 * the gutter below. Which one — the gutter a storey lower that the outlet stands over: the perpendicular from the outlet's point falls
 * on its line (between its ends). First the storey right under (s − 1), then the next ones down; on one storey — the nearest. No
 * threshold of distance (the plan is seen from above: «over it» is all the drawing knows).
 * The outlet's point: along its gutter by the typed length (`runLengthIn`, as the canvas draws it); its storey — its gutter's, not the
 * downspout's own `story`. A gutter that only comes off («Только снять», spec 73) takes no water. Pure; unit-tested
 * (test/gutterOutletNowhere.test.ts).
 */
import { runBelow, type Drawing, type DrawnDownspout } from "../geometry";

export { overRun, pointOn, runBelow } from "../geometry";

/**
 * An outlet with nowhere for its water (`outlet_nowhere`, spec 79 §5.7): an outlet only, put up, on a gutter of the drawing that is put
 * up, with no gutter below. ONE rule for «Проверка чертежа» and the outlet's window (code review PR-2a: they must never disagree).
 */
export function outletNowhere(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn" | "outletOnly" | "install">): boolean {
  const run = d.runs.find((r) => r.id === x.runId);
  return !!run && !!x.outletOnly && x.install !== false && run.attrs.install !== false && !runBelow(d, x);
}

/**
 * The splash guard's row in an outlet's window (#4197 PR-2b, С30): the number of the gutter below — only when the engine can count a part
 * there (an outlet only, a gutter below with a size; code review PR-2b №2); else undefined — no row.
 */
export function splashBelow(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn" | "outletOnly">, nos: ReadonlyMap<string, number>): number | undefined {
  const r = x.outletOnly ? runBelow(d, x) : undefined;
  return r?.attrs.size ? nos.get(r.id) : undefined;
}
