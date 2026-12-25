/**
 * #3615 (from #3583): the demo opens with Gutters switched on (no term, as the demo's own «Подключить») and one example
 * measurement — never an empty canvas. The core adds nothing of its own: each module says it (ModuleDef.demo). The e2e
 * runner's mark (`MODULE_DEMO_KEY`) keeps the modules on but without their examples — a spec counts its own drawings.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import gutters from "../src/modules/gutters/module";
import { makeSeed } from "../src/data/seed";
import { MODULE_DEMO_KEY, moduleActive, moduleDef, registerModule, withModuleDemos } from "../src/modules/registry";
import { gutterData } from "../src/modules/gutters/data";
import { DEMO_3D_ID, DEMO_MEASUREMENT_ID } from "../src/modules/gutters/demo";
import { demoHouseName } from "../src/modules/gutters/three/demoHouses";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { findCorners } from "../src/modules/gutters/geometry";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
// the demo as the site shows it (in vitest no mark means «off», registry.demoMark)
beforeEach(() => store.set(MODULE_DEMO_KEY, "on"));
afterEach(() => store.clear());
// the app finds the modules by require.context (registry.ts); vitest registers the one it tests
if (!moduleDef("gutters")) registerModule(gutters);

describe("unit:seedModuleDemo — the demo with Gutters on (#3615)", () => {
  it("Gutters is on, no term (the demo has no trial), active", () => {
    const db = makeSeed();
    const g = db.company!.modules!.gutters!;
    expect(g).toMatchObject({ enabled: true, unlimited: true });
    expect(g.trialEndsAt).toBeUndefined();
    expect(moduleActive(db.company, "gutters")).toBe(true);
  });
  it("one example measurement at the first demo client's house: two gutters with a corner and a downspout, taped", () => {
    const g = gutterData(makeSeed());
    expect(g.measurements.filter((m) => m.id !== DEMO_3D_ID && !demoHouseName(m.id))).toEqual([expect.objectContaining({ id: DEMO_MEASUREMENT_ID, propertyId: "p1", leadId: null, status: "draft", accuracy: "tape" })]);
    const d = fromElements(g.elements.filter((e) => e.measurementId === DEMO_MEASUREMENT_ID));
    expect(d.runs.map((r) => r.lengthIn)).toEqual([408, 264]);
    expect(d.downspouts).toHaveLength(1);
    expect(findCorners(d)).toHaveLength(1);
  });
  it("the same every day (the demo is reseeded): the same ids, never a second copy", () => {
    const a = gutterData(makeSeed()), b = gutterData(makeSeed());
    expect(b).toEqual(a);
  });
  it("the e2e runner's mark «example-off»: the module on, no example (a spec counts the drawings it makes)", () => {
    store.set(MODULE_DEMO_KEY, "example-off");
    const db = makeSeed();
    expect(db.company!.modules!.gutters!.enabled).toBe(true);
    expect(gutterData(db).measurements).toEqual([]);
  });
  it("the e2e runner's mark «off»: no module switched on, no data (the specs written before the demo had them)", () => {
    store.set(MODULE_DEMO_KEY, "off");
    const db = makeSeed();
    expect(db.company!.modules?.gutters).toBeUndefined();
    expect(db.moduleData?.gutters).toBeUndefined();
  });
  it("a company that already has the module's record keeps it (switched off stays off), and its data stays", () => {
    const db = makeSeed();
    const off = { ...db, company: { ...db.company!, modules: { gutters: { ...db.company!.modules!.gutters!, enabled: false } } }, moduleData: { gutters: { measurements: [], elements: [] } } };
    const again = withModuleDemos(off, "on");
    expect(again.company!.modules!.gutters!.enabled).toBe(false);
    expect(gutterData(again).measurements).toEqual([]);
  });
});
