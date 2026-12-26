/**
 * #4373 (#4370 б): the rows of «Цены и прайс» — the sample job's parts (what a new company's list is made of) AND the parts of every
 * measurement the company has drawn (a 6″ K gutter, a Fascia, their end caps and hangers are not in the sample). The same parts a
 * drawing's estimate asks the price list for (computeGutterParts of the drawing, as the measurement card counts them), so «Всё есть в
 * прайсе» is said only when every one of them has its item. Pure; labor and the supplier's own parts (purchase) are not rows.
 */
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { DB } from "@/data/types";
import { drawnNow } from "./canvas/readDrawing";
import { openInPart } from "./canvas/undecided";
import { gutterData } from "./data";
import { toMeasurement } from "./geometry";
import { matchKey, materialRows, type PriceRow } from "./prices";
import { readRules, toRulesOverride } from "./settings";

/** the material parts, one row per item (the order of the first seen) */
export function rowsOfParts(parts: readonly PartQty[], into: Map<string, PriceRow> = new Map()): PriceRow[] {
  for (const p of parts) {
    if (p.kind === "labor" || p.use === "purchase") continue;
    if (openInPart(p).length) continue; // #5314: nothing to price until it is chosen
    const key = matchKey(p);
    if (!into.has(key)) into.set(key, { key, part: p });
  }
  return [...into.values()];
}

/** the parts of the measurements drawn so far (no runs — nothing to price) */
export function measuredRows(db: Pick<DB, "moduleData">, raw: unknown, onlyId?: string): PriceRow[] {
  const g = gutterData(db);
  const over = toRulesOverride(raw);
  const corner = readRules(raw).corner;
  const seen = new Map<string, PriceRow>();
  for (const m of g.measurements) {
    if (onlyId && m.id !== onlyId) continue;
    const drawing = drawnNow(m, g.elements.filter((e) => e.measurementId === m.id));
    if (!drawing.runs.length) continue;
    rowsOfParts(computeGutterParts(toMeasurement(drawing, { method: corner }), over).parts, seen);
  }
  return [...seen.values()];
}

/** the sample's rows first, then the measurements' that the sample has not */
export function priceRows(db: Pick<DB, "moduleData">, raw: unknown): PriceRow[] {
  const seen = new Map(materialRows(raw).map((r) => [r.key, r] as const));
  return rowsOfParts(measuredRows(db, raw).map((r) => r.part), seen);
}
