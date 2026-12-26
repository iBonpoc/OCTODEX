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
/** #5173: the drawing of the example's own job — another client's house; the first one stays free for «Сделать смету» */
export const DEMO_JOB_MEASUREMENT_ID = "gm-demo-2";
export const DEMO_JOB_ID = "j-gm-demo-1";
const DEMO_SIGNATURE = "M20 110 C 50 40, 80 40, 95 105 S 140 150, 170 70 L 200 95 C 230 120, 260 60, 300 80 L 370 70";
/** the demo's first client's house (seed: customer c1, property p1) */
const DEMO_PROPERTY = "p1";
/** the house of the example's job (seed: customer c5, property p5, one storey) */
const DEMO_JOB_PROPERTY = "p5";

/** the example drawing: inches, the canvas's own axes (y down) */
export const demoDrawing = (): Drawing => ({
  runs: [
    { id: "gr-demo-1", a: [0, 0], b: [408, 0], lengthIn: 408, attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } },
    { id: "gr-demo-2", a: [408, 0], b: [408, 264], lengthIn: 264, attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } },
  ],
  downspouts: [{ ...DEFAULT_DS_ATTRS, id: "gd-demo-1", runId: "gr-demo-2", atIn: 252 }],
});

/** the job's house: the old gutters of the front and the back eave come off, new ones go up — 40′ each with a downspout at both ends */
export const demoJobDrawing = (): Drawing => {
  const eave = { ...DEFAULT_RUN_ATTRS, story: 1, tearOff: true }, ds = { ...DEFAULT_DS_ATTRS, tearOff: true, bottom: { kind: "splash_block" as const } };
  return {
    runs: [
      { id: "gr-demo-3", a: [480, 336], b: [0, 336], lengthIn: 480, attrs: { ...eave } },
      { id: "gr-demo-4", a: [0, 0], b: [480, 0], lengthIn: 480, attrs: { ...eave } },
    ],
    downspouts: [["gr-demo-3", 12], ["gr-demo-3", 468], ["gr-demo-4", 12], ["gr-demo-4", 468]].map(([runId, atIn], i) => ({ ...ds, id: `gd-demo-${i + 2}`, runId: String(runId), atIn: Number(atIn) })),
  };
};

/** the module's example in the demo; no such property (an older demo) — nothing, the module only switched on */
export function demoExample(db: Pick<DB, "properties">): GutterData {
  const out: GutterData = { measurements: [], elements: [] };
  for (const [id, propertyId, drawing] of [[DEMO_MEASUREMENT_ID, DEMO_PROPERTY, demoDrawing], [DEMO_JOB_MEASUREMENT_ID, DEMO_JOB_PROPERTY, demoJobDrawing]] as const) {
    if (!db.properties.some((p) => p.id === propertyId)) continue;
    const m: MeasurementRow = { id, label: null, status: "draft", propertyId, leadId: null, accuracy: "tape" };
    out.measurements.push(m);
    out.elements.push(...toElements(drawing(), id));
  }
  return out;
}

/**
 * #5173 (crm-review): the example's own job — a gutters job with a drawing of its own and an estimate made of it and signed: there the crew's
 * sheet can be looked at. The first example has no estimate: it shows how one is made. Ids and numbers are fixed and clear of the seed's.
 */
export function demoRecords(db: DB, now: number = Date.now()): Pick<DB, "estimates" | "jobs" | "visits"> {
  const home = db.properties.find((p) => p.id === DEMO_JOB_PROPERTY), none = { estimates: [], jobs: [], visits: [] };
  if (!home || !db.moduleData?.gutters) return none;
  const raw = db.company?.modules?.gutters?.settings, t = tFor("en");
  const parts = computeGutterParts(toMeasurement(demoJobDrawing(), { method: readRules(raw).corner }), toRulesOverride(raw)).parts;
  let n = 0;
  const lines = linesFromParts(parts, db.catalog, (p) => partName(t, p), () => `l-${DEMO_JOB_ID}-${++n}`, undefined, DEMO_JOB_MEASUREMENT_ID, undefined, GUTTER_PARTS_VERSION);
  const doc: EstimateDoc = { settings: { ...DEFAULT_SETTINGS, deposit: { kind: "none" } }, options: [{ id: `o-${DEMO_JOB_ID}`, name: "Standard", recommended: true, lines }] };
  const { totalCents, lines: sums, marginPct } = summarize(doc);
  const day = (d: number, h: number) => wallToInstant(addDays(demoToday(now), d), h * 60, DEMO_ZONE);
  const title = "New gutters, front and back", at = { customerId: home.customerId, propertyId: home.id };
  const est: Estimate = {
    id: `e-${DEMO_JOB_ID}`, ...at, number: "EST-0090", title, doc, totalCents, lines: sums, marginPct, status: "approved", sentAt: day(-3, 10), approvedAt: day(-2, 11),
    approval: { optionId: doc.options[0]!.id, addonIds: [], signerName: "Maria Gonzalez", signature: DEMO_SIGNATURE, at: day(-2, 11), channel: "portal", totalCents, depositCents: 0 },
  };
  const job: Job = { id: DEMO_JOB_ID, number: "JOB-0090", ...at, title, status: "scheduled", amountCents: totalCents, estimateId: est.id };
  const visit: Visit = {
    id: `v-${DEMO_JOB_ID}`, jobId: job.id, techId: db.me, start: day(2, 9), durationMin: 240, step: "scheduled", scope: ["Take off the old gutters, front and back", "Hang 80 ft of 5 in. K-style gutter, four downspouts"],
    checklist: [], photos: [], amountDueCents: totalCents,
  };
  return { estimates: [est], jobs: [job], visits: [visit] };
}
