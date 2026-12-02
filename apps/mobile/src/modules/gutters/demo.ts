/**
 * #3615 (from #3583): the demo opens with Gutters switched on and one example measurement — a drawing to look at instead of an
 * empty canvas. The example is the module's own data (ModuleDef.demo, the core never knows what is in it): the first demo
 * client's house (1420 Oak Grove Ave), an L of two gutters on the eave — 34′ and 22′ with an outside corner — and one downspout
 * at the far end. Lengths as taped (the demo shows a drawing to cut by). Ids are fixed: the demo is reseeded each day and the
 * example must stay the same one, never a second copy.
 */
import type { DB } from "@/data/types";
import type { Drawing } from "./geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, toElements, type MeasurementRow } from "./canvas/model";
import type { GutterData } from "./data";

export const DEMO_MEASUREMENT_ID = "gm-demo-1";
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
