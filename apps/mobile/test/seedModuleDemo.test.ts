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
import { tFor } from "../src/i18n/translate";
import { crewSheet } from "../src/modules/gutters/crew/crewSheet";
import { DEMO_JOB_ID, DEMO_JOB_MEASUREMENT_ID, DEMO_MEASUREMENT_ID } from "../src/modules/gutters/demo";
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
  it("an example measurement at the first demo client's house: two gutters with a corner and a downspout, taped — with no estimate yet; the job's own is another one", () => {
    const g = gutterData(makeSeed());
    expect(g.measurements).toEqual([
      expect.objectContaining({ id: DEMO_MEASUREMENT_ID, propertyId: "p1", leadId: null, status: "draft", accuracy: "tape" }),
      expect.objectContaining({ id: DEMO_JOB_MEASUREMENT_ID, propertyId: "p5" }),
    ]);
    // «Сделать смету» is there to be pressed: no estimate is made of the first example (4301, 53581)
    expect(JSON.stringify(makeSeed().estimates)).not.toContain(`"${DEMO_MEASUREMENT_ID}"`);
    const d = fromElements(g.elements.filter((e) => e.measurementId === DEMO_MEASUREMENT_ID));
    expect(d.runs.map((r) => r.lengthIn)).toEqual([408, 264]);
    expect(d.downspouts).toHaveLength(1);
    expect(findCorners(d)).toHaveLength(1);
  });
  it("#5173: the example's own gutters job, with a signed estimate made of the drawing — the crew's sheet opens there, never on a job with no drawing", () => {
    const db = makeSeed(), who = { role: "director" as const, mode: "demo" as const, me: db.me }, t = tFor("en");
    const job = db.jobs.find((j) => j.id === DEMO_JOB_ID)!;
    const s = crewSheet(db, job.id, who, t)!;
    expect(s).toMatchObject({ unsigned: false, houses: [{ put: expect.arrayContaining([expect.objectContaining({ value: "≈80′" })]) }] });
    expect(s.byEstimate).toBeUndefined();
    expect(job.amountCents).toBe(db.estimates.find((e) => e.id === job.estimateId)!.totalCents);
    expect(job.amountCents).toBeGreaterThan(0);
    expect(crewSheet(db, "j1", who, t)).toMatchObject({ none: "drawing", houses: [] });
    // the numbers are nobody else's; the runner's marks add no record
    for (const l of [db.jobs, db.estimates]) expect(new Set(l.map((x) => x.number)).size).toBe(l.length);
    store.set(MODULE_DEMO_KEY, "example-off");
    expect(makeSeed().jobs.some((j) => j.id === DEMO_JOB_ID)).toBe(false);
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
