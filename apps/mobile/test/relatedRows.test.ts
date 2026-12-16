/**
 * #4450 (rule 34, DS §12.2а п.7): «Связано» of the estimate's «⌄» counts the modules' rows — an estimate of a drawing without a
 * lead and a job still has the group (its «Чертёж»); an estimate with neither links nor a drawing — no group.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { registerModule } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";
import { newDoc } from "../src/features/estimateDoc";
import { relatedOf } from "../src/features/related";
import { hasRelatedRows, relatedModuleRows } from "../src/features/relatedRows";

registerModule(gutters);
const FUTURE = new Date(Date.now() + 5 * 86_400_000).toISOString();
const HIDE = ["estimate", "property", "customer"] as const;

function dbWith(drawing: boolean): DB {
  const seed = makeSeed();
  const c = seed.customers[0]!;
  const lines = [{ id: "l1", name: "Gutter", quantity: "1", unitPriceCents: 0, group: "material", ...(drawing ? { source: { module: "gutters", measurementId: "m1", at: "2026-12-01T10:00:00Z" } } : {}) }];
  const e = { id: "e4450", customerId: c.id, propertyId: undefined, title: "T", totalCents: 0, status: "draft", doc: { ...newDoc(), options: [{ id: "o1", name: "Option", lines }] } as unknown as EstimateDoc } as unknown as Estimate;
  const m = { id: "m1", label: null, status: "ready", propertyId: null, leadId: null, updatedAt: "2026-12-01T10:00:00Z" } as unknown as MeasurementRow;
  return {
    ...seed,
    estimates: [...seed.estimates, e],
    company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: FUTURE, settings: {}, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: [m], elements: [] } },
  } as DB;
}
const OF = { type: "estimate", id: "e4450" } as const;

describe("#4450: «Связано» of an estimate without a lead and a job", () => {
  it("С1: a drawing, no lead, no job → the group is drawn (its «Чертёж»)", () => {
    const db = dbWith(true);
    // the links alone (what the panel counted before) say nothing — only the client, which the panel hides
    expect(relatedOf(db, OF, "director").filter((l) => !(HIDE as readonly string[]).includes(l.kind))).toEqual([]);
    expect(relatedModuleRows(db, OF, "director").map((a) => a.id)).toEqual(["drawing"]);
    expect(hasRelatedRows(db, OF, "director", [...HIDE])).toBe(true);
  });
  it("С2: no drawing, no lead, no job → no group", () => {
    expect(hasRelatedRows(dbWith(false), OF, "director", [...HIDE])).toBe(false);
  });
  it("С3: not an estimate → no module's rows", () => {
    const db = dbWith(true);
    expect(relatedModuleRows(db, { type: "job", id: db.jobs[0]?.id ?? "x" }, "director")).toEqual([]);
  });
});
