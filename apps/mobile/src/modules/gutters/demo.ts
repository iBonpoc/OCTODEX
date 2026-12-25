/**
 * #3615 (from #3583): the demo opens with Gutters switched on and one example measurement — a drawing to look at instead of an
 * empty canvas. The example is the module's own data (ModuleDef.demo, the core never knows what is in it): the first demo
 * client's house (1420 Oak Grove Ave), an L of two gutters on the eave — 34′ and 22′ with an outside corner — and one downspout
 * at the far end. Lengths as taped (the demo shows a drawing to cut by). Ids are fixed: the demo is reseeded each day and the
 * example must stay the same one, never a second copy.
 */
import { computeGutterParts, GUTTER_PARTS_VERSION } from "@octo/estimating-engine";
import type { DB, Estimate, EstimateDoc, Job, Visit } from "@/data/types";
import { DEFAULT_SETTINGS, summarize } from "@/features/estimateDoc";
import { addDays } from "@/features/calendar";
import { DEMO_ZONE, demoToday, wallToInstant } from "@/features/zone";
import { tFor } from "@/i18n/translate";
import { linesFromParts } from "./estimate";
import { partName } from "./prices";
import { readRules, toRulesOverride } from "./settings";
import { toMeasurement, type Drawing } from "./geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, toElements, type MeasurementRow } from "./canvas/model";
import type { GutterData } from "./data";

export const DEMO_MEASUREMENT_ID = "gm-demo-1";
export const DEMO_JOB_ID = "j-gm-demo-1";
const DEMO_SIGNATURE = "M20 110 C 50 40, 80 40, 95 105 S 140 150, 170 70 L 200 95 C 230 120, 260 60, 300 80 L 370 70";
/** the demo's first client's house (seed: customer c1, property p1) */
const DEMO_PROPERTY = "p1";

/** the example drawing: inches, the canvas's own axes (y down) */
export const demoDrawing = (): Drawing => ({
  runs: [
    { id: "gr-demo-1", a: [0, 0], b: [408, 0], lengthIn: 408, attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } },
    { id: "gr-demo-2", a: [408, 0], b: [408, 264], lengthIn: 264, attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } },
  ],
  downspouts: [{ ...DEFAULT_DS_ATTRS, id: "gd-demo-1", runId: "gr-demo-2", atIn: 252 }],
});

/** the module's example in the demo; no such property (an older demo) — nothing, the module only switched on */
export function demoExample(db: Pick<DB, "properties">): GutterData {
  if (!db.properties.some((p) => p.id === DEMO_PROPERTY)) return { measurements: [], elements: [] };
  const m: MeasurementRow = { id: DEMO_MEASUREMENT_ID, label: null, status: "draft", propertyId: DEMO_PROPERTY, leadId: null, accuracy: "tape" };
  return { measurements: [m], elements: toElements(demoDrawing(), DEMO_MEASUREMENT_ID) };
}

/**
 * #5173 (crm-review): the example's own job — the house of the drawing belongs to a gutters job with an estimate made of it and signed, never
 * to the bathroom job of the same address: there the crew's sheet can be looked at. Ids and numbers are fixed and clear of the seed's.
 */
export function demoRecords(db: DB, now: number = Date.now()): Pick<DB, "estimates" | "jobs" | "visits"> {
  const home = db.properties.find((p) => p.id === DEMO_PROPERTY), none = { estimates: [], jobs: [], visits: [] };
  if (!home || !db.moduleData?.gutters) return none;
  const raw = db.company?.modules?.gutters?.settings, t = tFor("en");
  const parts = computeGutterParts(toMeasurement(demoDrawing(), { method: readRules(raw).corner }), toRulesOverride(raw)).parts;
  let n = 0;
  const lines = linesFromParts(parts, db.catalog, (p) => partName(t, p), () => `l-${DEMO_JOB_ID}-${++n}`, undefined, DEMO_MEASUREMENT_ID, undefined, GUTTER_PARTS_VERSION);
  const doc: EstimateDoc = { settings: { ...DEFAULT_SETTINGS, deposit: { kind: "none" } }, options: [{ id: `o-${DEMO_JOB_ID}`, name: "Standard", recommended: true, lines }] };
  const { totalCents, lines: sums, marginPct } = summarize(doc);
  const day = (d: number, h: number) => wallToInstant(addDays(demoToday(now), d), h * 60, DEMO_ZONE);
  const title = "New gutters, front and side", at = { customerId: home.customerId, propertyId: home.id };
  const est: Estimate = {
    id: `e-${DEMO_JOB_ID}`, ...at, number: "EST-0090", title, doc, totalCents, lines: sums, marginPct, status: "approved", sentAt: day(-3, 10), approvedAt: day(-2, 11),
    approval: { optionId: doc.options[0]!.id, addonIds: [], signerName: "Sarah Mitchell", signature: DEMO_SIGNATURE, at: day(-2, 11), channel: "portal", totalCents, depositCents: 0 },
  };
  const job: Job = { id: DEMO_JOB_ID, number: "JOB-0090", ...at, title, status: "scheduled", amountCents: totalCents, estimateId: est.id };
  const visit: Visit = {
    id: `v-${DEMO_JOB_ID}`, jobId: job.id, techId: db.me, start: day(2, 9), durationMin: 240, step: "scheduled", scope: ["Hang 56 ft of 5 in. K-style gutter", "One downspout at the back corner"],
    checklist: [], photos: [], amountDueCents: totalCents,
  };
  return { estimates: [est], jobs: [job], visits: [visit] };
}
