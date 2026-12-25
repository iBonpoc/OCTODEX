/**
 * «Чертёж по фото» — the photo on its way from the picker to the sheet screens (spec 83 §5.1, #3557 83-1б-2 B): in memory only, one at a
 * time. The photo is added to the measurement (a file, the queue) only when the sheet is set — a photo taken and then left costs nothing.
 * A reload loses it: the screen then goes back to the canvas. `fresh` — the drawing has no line yet: its measurement is made with the plan (planBegin.ts).
 */
import type { FreshDrawing } from "./planBegin";

export interface PlanDraft { measurementId: string; uri: string; fresh?: FreshDrawing }
let draft: PlanDraft | null = null;
export const setPlanDraft = (d: PlanDraft | null): void => void (draft = d);
export const getPlanDraft = (measurementId: string | null | undefined): PlanDraft | null => (draft && draft.measurementId === measurementId ? draft : null);
