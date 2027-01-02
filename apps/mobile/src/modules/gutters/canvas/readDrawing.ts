/**
 * A measurement's drawing as it is now (#3557): its rows, and the plan they were traced on — a gutter of the photo stands where its ends on
 * the photo are at the ruler's length of now (`planSide.follow`). A row written by a phone that did not know the new length yet reads right,
 * and is not scaled twice. Every reader of a drawing takes it from here, not from the rows alone. Pure.
 */
import type { Drawing } from "../geometry";
import { fromElements, toElements, type ElementRow, type MeasurementRow } from "./model";
import { atStorey, follow } from "./planSide";

export const drawnNow = (m: Pick<MeasurementRow, "underlay"> | null | undefined, rows: readonly ElementRow[]): Drawing => atStorey(drawnOf(m, rows), m?.underlay);
/** the drawing itself, its lengths by the ruler alone (a Google Earth picture: before the height of the storey) — for the canvas, which edits and keeps it; everyone else — `drawnNow` */
export const drawnOf = (m: Pick<MeasurementRow, "underlay"> | null | undefined, rows: readonly ElementRow[]): Drawing => follow(fromElements(rows), m?.underlay);

/** the rows themselves as `drawnNow` reads them — for a copy that leaves the photo behind; nothing moved — the very rows. Only the places are new: what a newer version keeps in a row stays */
export function rowsNow(m: Pick<MeasurementRow, "underlay"> | null | undefined, rows: readonly ElementRow[]): readonly ElementRow[] {
  const was = fromElements(rows), now = atStorey(follow(was, m?.underlay), m?.underlay);
  if (now === was) return rows;
  // the length is said for good here: the height of the storey is not taken off it a second time
  const flat = { ...now, runs: now.runs.map((r) => (r.ph?.h ? { ...r, ph: { p: r.ph.p, a: r.ph.a, b: r.ph.b, k: r.ph.k } } : r)) };
  const geom = new Map(toElements(flat, "").map((e) => [e.id, e.geom]));
  return rows.map((e) => ({ ...e, geom: geom.get(e.id) ?? e.geom }));
}

/** the same by the measurement's id */
export const drawingOf = (g: { measurements: readonly MeasurementRow[]; elements: readonly ElementRow[] }, id: string): Drawing =>
  drawnNow(g.measurements.find((m) => m.id === id), g.elements.filter((e) => e.measurementId === id));

/** …as the canvas keeps it (`drawnOf`) */
export const drawingKept = (g: { measurements: readonly MeasurementRow[]; elements: readonly ElementRow[] }, id: string): Drawing =>
  drawnOf(g.measurements.find((m) => m.id === id), g.elements.filter((e) => e.measurementId === id));

/** the drawing an estimate was made from (a revision, #5318), at the length it was counted at: what is signed is signed, a ruler corrected since is a change of
 *  the drawing NOW — read at the length of now it would hide that change, and the order would stay at the signed feet. The rows are kept whole for it (`rowsNow`, makeEstimate) */
export const drawingSigned = (rev: { elements: readonly ElementRow[] }): Drawing => fromElements(rev.elements);

/** the module's rows out of what a place is given (unknown to the core), without data.ts (it pulls the cloud client) */
export const rowsIn = (data: unknown): { measurements: MeasurementRow[]; elements: ElementRow[] } => {
  const x = data as { measurements?: unknown; elements?: unknown } | undefined;
  return { measurements: (Array.isArray(x?.measurements) ? x.measurements : []) as MeasurementRow[], elements: (Array.isArray(x?.elements) ? x.elements : []) as ElementRow[] };
};
