/**
 * #5314: the drawing as the count of the estimate's lines that wait for a choice reads it (`settleLots`, estimate.ts): its gutters and
 * downspouts by id, and the estimate's quantities without some of them — the same count as the lines' own (`linesFromParts`, the company's
 * rules `over`). Pure: the estimate and the supplier's order read it.
 */
import { computeGutterParts } from "@octo/estimating-engine";
import { fromElements, type ElementRow } from "./canvas/model";
import { dsOpen, runOpen } from "./canvas/undecided";
import { linesFromParts, type DrawingCount } from "./estimate";
import { toMeasurement, type Drawing } from "./geometry";
import { readRules, toRulesOverride } from "./settings";

export function countOfDrawing(d: Drawing, settings: unknown, over: Parameters<typeof computeGutterParts>[1] = toRulesOverride(settings)): DrawingCount {
  const method = readRules(settings).corner;
  const pipes = d.downspouts.filter((x) => !x.chain);
  // one count for one list of ids: every option of the estimate and every line asks the same lists (fifth review №3)
  const counted = new Map<string, ReadonlyMap<string, string>>();
  const count = (ids: readonly string[]): ReadonlyMap<string, string> => {
    const off = new Set(ids);
    const runs = d.runs.filter((r) => !off.has(r.id));
    if (!runs.length) return new Map();
    const rest = { ...d, runs, downspouts: d.downspouts.filter((x) => !off.has(x.id) && !off.has(x.runId)) };
    const lines = linesFromParts(computeGutterParts(toMeasurement(rest, { method }), over).parts, [], () => "", () => "");
    return new Map(lines.map((l) => [l.source!.key, l.source!.qty]));
  };
  return {
    runs: d.runs.map((r) => r.id),
    downspouts: pipes.map((x) => x.id),
    open: [...d.runs.filter((r) => runOpen(r.attrs).length).map((r) => r.id), ...pipes.filter((x) => dsOpen(x).length).map((x) => x.id)],
    without: (ids) => {
      const k = [...ids].sort().join("\u0001");
      if (!counted.has(k)) counted.set(k, count(ids));
      return counted.get(k)!;
    },
  };
}
export const drawingCount = (elements: readonly ElementRow[], settings: unknown, over?: Parameters<typeof computeGutterParts>[1]): DrawingCount => countOfDrawing(fromElements(elements), settings, over);
