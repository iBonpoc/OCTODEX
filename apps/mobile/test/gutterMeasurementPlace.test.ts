/**
 * #4684 («Мост №4», iPhone 18.12): an estimate from a measurement is at the measurement's own address. A lead whose client has several
 * properties: the core's lead target gives the lead's property, or the client's FIRST one — the measurement made at another property
 * of that client must not put its estimate (and the route of the estimate's header) at the first one. Red before the fix.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate, EstimateDoc, Property } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { makeEstimate } from "../src/modules/gutters/estimateLink";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";
import { markUndo } from "../src/data/undo";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
const parts = computeGutterParts(sampleJob({})).parts;
const list = (): CatalogItem[] => missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234 }));
const prop = (id: string, customerId: string, address: string) => ({ id, customerId, address, city: "Los Angeles, CA", stories: 1 }) as Property;

const harness = (db: DB) => {
  const saved: { propertyId: string; customerId: string; doc: EstimateDoc }[] = [];
  const s = {
    db,
    moduleOp: (_m: string, c: { apply: (d: DB) => DB }) => ((s.db = c.apply(s.db)), markUndo(() => true)),
    // the core: the lead's client and the lead's property — none, so the client's FIRST one (leadEstimatePropertyId)
    leadEstimateTarget: () => ({ customerId: "c9", propertyId: "p-first", undo: markUndo(() => true) }),
    saveEstimate: (e: (typeof saved)[number] & { id: string }) => {
      saved.push(e);
      s.db = { ...s.db, estimates: [...s.db.estimates, { ...e, title: "T", totalCents: 0, status: "draft" } as unknown as Estimate] };
      return markUndo(() => true);
    },
  };
  return { s, saved };
};
const dbWith = (m: MeasurementRow): DB => {
  const d = withGutterData(makeSeed(), putMeasurement(m));
  return {
    ...d,
    company: { ...d.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
    leads: [...d.leads, { ...d.leads[0]!, id: "l9", customerId: "c9", propertyId: undefined }],
    properties: [...d.properties, prop("p-first", "c9", "4512 Ventura Canyon"), prop("p-house", "c9", "16830 Ventura Blvd"), prop("p-other", "c-other", "1 Other St")],
  } as DB;
};
const input = (m: MeasurementRow) => ({ m, elements: [], parts, catalog: list(), name, fallbackTitle: "Gutters", now: () => "2026-12-18T12:00:00Z" });

describe("the estimate of a measurement is at the measurement's property (#4684)", () => {
  it("С1: a lead's measurement made at another property of the lead's client: the estimate is at that property", () => {
    const m: MeasurementRow = { id: "m9", label: null, status: "draft", leadId: "l9", propertyId: "p-house" };
    const h = harness(dbWith(m));
    const r = makeEstimate(h.s as never, input(m));
    expect(r.ok).toBe(true);
    expect(h.saved[0]).toMatchObject({ customerId: "c9", propertyId: "p-house" });
  });
  it("С2: a measurement with no property of its own: the lead's target, as before", () => {
    const m: MeasurementRow = { id: "m9", label: null, status: "draft", leadId: "l9", propertyId: null };
    const h = harness(dbWith(m));
    makeEstimate(h.s as never, input(m));
    expect(h.saved[0]).toMatchObject({ propertyId: "p-first" });
  });
  it("С3: a property of ANOTHER client is never taken (the estimate is the lead's client's)", () => {
    const m: MeasurementRow = { id: "m9", label: null, status: "draft", leadId: "l9", propertyId: "p-other" };
    const h = harness(dbWith(m));
    makeEstimate(h.s as never, input(m));
    expect(h.saved[0]).toMatchObject({ customerId: "c9", propertyId: "p-first" });
  });
});
