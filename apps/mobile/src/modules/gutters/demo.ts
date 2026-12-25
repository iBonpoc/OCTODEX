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
import { DEMO_HOUSES, demoHouseId, demoHouseOf } from "./three/demoHouses";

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

/** the 3D trial (not for main): a house of two storeys to look at — /module/gutters/draw?m=gm-demo-3d&view=3d */
export const DEMO_3D_ID = "gm-demo-3d";
const DEMO_3D_PROPERTY = "p2";
export function demoHouse(): Drawing {
  const low = [[0, 0], [56, 0], [56, 26], [64, 34], [64, 52], [30, 52], [30, 40], [0, 40]], up = [[8, 8], [44, 8], [44, 32], [8, 32]];
  const ring = (ps: number[][], story: number) => ps.map((a, i) => {
    const b = ps[(i + 1) % ps.length]!;
    return { id: `gr-demo-3d-${story}-${i}`, a: [a[0]! * 12, a[1]! * 12] as [number, number], b: [b[0]! * 12, b[1]! * 12] as [number, number], attrs: { ...DEFAULT_RUN_ATTRS, story } };
  });
  const ds = (n: number, run: string, ft: number, lower = false) => ({ ...DEFAULT_DS_ATTRS, id: `gd-demo-3d-${n}`, runId: `gr-demo-3d-${run}`, atIn: ft * 12, ...(lower ? { bottom: { kind: "lower_roof" as const } } : {}) });
  return { runs: [...ring(low, 1), ...ring(up, 2)], downspouts: [ds(1, "1-0", 2), ds(2, "1-0", 54), ds(3, "1-4", 3), ds(4, "1-7", 3), ds(5, "2-0", 4, true), ds(6, "2-0", 32, true), ds(7, "2-2", 4)] };
}

/** the module's example in the demo; no such property (an older demo) — nothing, the module only switched on */
export function demoExample(db: Pick<DB, "properties">): GutterData {
  if (!db.properties.some((p) => p.id === DEMO_PROPERTY)) return { measurements: [], elements: [] };
  const m: MeasurementRow = { id: DEMO_MEASUREMENT_ID, label: null, status: "draft", propertyId: DEMO_PROPERTY, leadId: null, accuracy: "tape" };
  const house: MeasurementRow[] = db.properties.some((p) => p.id === DEMO_3D_PROPERTY) ? [{ ...m, id: DEMO_3D_ID, propertyId: DEMO_3D_PROPERTY }] : [];
  const set = DEMO_HOUSES.map((h) => ({ row: { ...m, id: demoHouseId(h), propertyId: null }, elements: toElements(demoHouseOf(h), demoHouseId(h)) }));
  return { measurements: [m, ...house, ...set.map((h) => h.row)], elements: [...toElements(demoDrawing(), DEMO_MEASUREMENT_ID), ...(house.length ? toElements(demoHouse(), DEMO_3D_ID) : []), ...set.flatMap((h) => h.elements)] };
}
