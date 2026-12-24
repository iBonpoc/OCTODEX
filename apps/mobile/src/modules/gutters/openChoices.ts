/**
 * #5314: the open choices of an estimate's and a job's measurements — for the estimate's banner and the supplier order's hold. The drawing is
 * the truth (chosen there — gone here at once), never the written lines. Pure.
 */
import type { DB, Estimate, Job } from "@/data/types";
import type { ModuleHold, ModuleNote } from "../registry";
import { fromElements } from "./canvas/model";
import { anyOpen, openOf, pricedOpen, type OpenChoices } from "./canvas/undecided";
import { gutterData } from "./data";
import { measurementsOfEstimate } from "./estimateLink";
import { openList } from "./openText";
import { jobMeasurements } from "./purchase";

const DRAW = "/module/gutters/draw";
export interface OpenMeasurement { id: string; open: OpenChoices }
const openOfMeasurement = (db: Pick<DB, "moduleData">, id: string): OpenChoices => openOf(fromElements(gutterData(db as DB).elements.filter((x) => x.measurementId === id)));
const firstOpen = (db: Pick<DB, "moduleData">, ids: readonly string[]): OpenMeasurement | null => {
  for (const id of ids) {
    const open = openOfMeasurement(db, id);
    if (anyOpen(open)) return { id, open };
  }
  return null;
};
export const openOfEstimate = (db: DB, e: Estimate) => firstOpen(db, measurementsOfEstimate(db.moduleData?.gutters, e).map((m) => m.id));
const hold = (x: OpenMeasurement): ModuleHold => ({ titleKey: "mod.gutters.open.title", what: (t) => openList(t, x.open), href: `${DRAW}?m=${encodeURIComponent(x.id)}&choose=1` });
export function openNote(x: OpenMeasurement): ModuleNote {
  const stops = anyOpen(pricedOpen(x.open));
  return { id: "open", labelKey: "mod.gutters.open.choose", hintKey: stops ? "mod.gutters.open.estStops" : "mod.gutters.open.estColor", hold: { ...hold(x), stops } };
}
export function openOfJob(db: DB, job: Job): ModuleHold | null {
  const x = firstOpen(db, jobMeasurements(db, job));
  return x ? hold(x) : null;
}
