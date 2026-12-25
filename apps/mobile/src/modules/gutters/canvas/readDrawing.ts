/**
 * A measurement's drawing as it is now (#3557): its rows, and the plan they were traced on — a gutter of the photo stands where its ends on
 * the photo are at the ruler's length of now (`planSide.follow`). A row written by a phone that did not know the new length yet reads right,
 * and is not scaled twice. Every reader of a drawing takes it from here, not from the rows alone. Pure.
 */
import type { Drawing } from "../geometry";
import { fromElements, type ElementRow, type MeasurementRow } from "./model";
import { follow } from "./planSide";

export const drawnNow = (m: Pick<MeasurementRow, "underlay"> | null | undefined, rows: readonly ElementRow[]): Drawing => follow(fromElements(rows), m?.underlay);

/** the same by the measurement's id */
export const drawingOf = (g: { measurements: readonly MeasurementRow[]; elements: readonly ElementRow[] }, id: string): Drawing =>
  drawnNow(g.measurements.find((m) => m.id === id), g.elements.filter((e) => e.measurementId === id));

/** the module's rows out of what a place is given (unknown to the core), without data.ts (it pulls the cloud client) */
export const rowsIn = (data: unknown): { measurements: MeasurementRow[]; elements: ElementRow[] } => {
  const x = data as { measurements?: unknown; elements?: unknown } | undefined;
  return { measurements: (Array.isArray(x?.measurements) ? x.measurements : []) as MeasurementRow[], elements: (Array.isArray(x?.elements) ? x.elements : []) as ElementRow[] };
};
