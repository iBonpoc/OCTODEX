/**
 * Where the water of an outlet goes (#4197 PR-2a, spec 79 §5.7). An outlet only (`outletOnly`, #4160) has no pipe: its water falls onto
 * the gutter below. Which one — the gutter a storey lower that the outlet stands over: the perpendicular from the outlet's point falls
 * on its line (between its ends). First the storey right under (s − 1), then the next ones down; on one storey — the nearest. No
 * threshold of distance (the plan is seen from above: «over it» is all the drawing knows).
 * The outlet's point: along its gutter by the typed length (`runLengthIn`, as the canvas draws it); its storey — its gutter's, not the
 * downspout's own `story`. A gutter that only comes off («Только снять», spec 73) takes no water. Pure; unit-tested
 * (test/gutterOutletNowhere.test.ts).
 */
import { runBelow, runLengthIn, type Drawing, type DrawnDownspout } from "../geometry";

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

/**
 * #4221 (founder 12.12: «давай подсказку только»): the water an upper gutter pours onto a lower one through its outlets (an outlet only,
 * #4160: no pipe). Per chain of `chains` (the caller's chains of put-up gutters — `waterChains` of the checks, `chains` of the automatic
 * downspouts: passed in, so this file imports neither), inches of gutter: every outlet put up on a put-up chain brings its share of that
 * chain's water — the chain's length ÷ its drains put up (downspouts and outlets) — to the chain of the gutter below it (`runBelow`).
 * One storey of it: what the lower chain sends on is its own outlets' business, not counted again. A chain's own outlet onto itself — none.
 */
export function inflowByChain(d: Pick<Drawing, "runs" | "downspouts">, chains: readonly (readonly string[])[]): number[] {
  const out = chains.map(() => 0);
  const chainOf = new Map<string, number>();
  chains.forEach((c, i) => c.forEach((id) => chainOf.set(id, i)));
  const putUp = (x: { install?: boolean }) => x.install !== false;
  for (const x of d.downspouts) {
    if (!x.outletOnly || !putUp(x)) continue;
    const up = chainOf.get(x.runId);
    const below = runBelow(d, x);
    const low = below ? chainOf.get(below.id) : undefined;
    if (up === undefined || low === undefined || up === low) continue;
    const ids = new Set(chains[up]);
    const drains = d.downspouts.filter((y) => ids.has(y.runId) && putUp(y)).length;
    const len = d.runs.filter((r) => ids.has(r.id)).reduce((n, r) => n + runLengthIn(r), 0);
    if (drains > 0) out[low] += len / drains;
  }
  return out.map((n) => Math.round(n));
}
