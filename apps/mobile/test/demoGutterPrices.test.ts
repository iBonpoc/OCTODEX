/**
 * #4533: the demo's price list has the Gutters items a new company gets with «Создать позиции сразу» — the founder's starting
 * costs (#4178, founderPrices.ts) on the company's markup, the rest a sample. A draft from a measurement in the demo has a sum,
 * never $0 (it was: the demo had no gutter items). The e2e runner's «example-off» / «off» keep the price list as it was
 * (a spec counts the items it makes).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import { catalogPrice, computeGutterParts, DEFAULT_COMPANY_MATERIAL_MARKUP_BPS } from "@octo/estimating-engine";
import gutters from "../src/modules/gutters/module";
import { makeSeed } from "../src/data/seed";
import { MODULE_DEMO_KEY, moduleDef, registerModule } from "../src/modules/registry";
import { demoDrawing } from "../src/modules/gutters/demo";
import { demoCatalog } from "../src/modules/gutters/demoCatalog";
import { measurementTotal } from "../src/modules/gutters/estimate";
import { findItem } from "../src/modules/gutters/prices";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { readRules, toRulesOverride } from "../src/modules/gutters/settings";
import type { CatalogItem } from "../src/data/types";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
beforeEach(() => store.set(MODULE_DEMO_KEY, "on"));
afterEach(() => store.clear());
if (!moduleDef("gutters")) registerModule(gutters);

const gutterItems = (c: readonly CatalogItem[]) => c.filter((it) => it.attributes?.part || it.attributes?.work);
const demoParts = () => computeGutterParts(toMeasurement(demoDrawing(), { method: readRules(undefined).corner }), toRulesOverride(undefined)).parts;

describe("unit:demoGutterPrices — the demo's Gutters price list (#4533)", () => {
  it("the demo has the Gutters items: the 5″ K .027 gutter at the founder's cost ($4.35 a lb ÷ 2.6 ft, rounded up) and the company's markup", () => {
    const db = makeSeed();
    const g = findItem(db.catalog, { key: "gutter", kind: "material", unit: "ft", attrs: { part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027" } } as never);
    expect(g).toBeDefined();
    expect(g).toMatchObject({ costCents: 168, vendorTaxBps: 1025, placeholder: false, markupFromCompany: true, markupBps: DEFAULT_COMPANY_MATERIAL_MARKUP_BPS });
    expect(g!.priceCents).toBe(catalogPrice(168, 1025, DEFAULT_COMPANY_MATERIAL_MARKUP_BPS));
  });
  it("the example drawing's estimate has a sum (was $0: no item) — every material line priced", () => {
    const parts = demoParts();
    const before = measurementTotal(parts, makeSeed().catalog.filter((it) => !gutterItems([it]).length));
    expect(before.totalCents).toBe(0);
    const after = measurementTotal(parts, makeSeed().catalog);
    expect(after.totalCents).toBeGreaterThan(0);
    expect(after.noPrice).toBe(0);
  });
  it("the work is a sample (the founder's list has no labor), marked so the company changes it", () => {
    const labor = makeSeed().catalog.filter((it) => it.kind === "labor" && it.attributes?.work);
    expect(labor.length).toBeGreaterThan(0);
    expect(labor.every((it) => it.placeholder)).toBe(true);
  });
  it("the same every day (the demo is reseeded): the same ids, nothing twice; a second pass makes nothing", () => {
    const a = makeSeed(), b = makeSeed();
    expect(gutterItems(b.catalog)).toEqual(gutterItems(a.catalog));
    const ids = a.catalog.map((it) => it.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(demoCatalog(a)).toEqual([]);
  });
  it("the e2e runner's «example-off» and «off»: no Gutters items (a spec makes its own)", () => {
    for (const mark of ["example-off", "off"]) {
      store.set(MODULE_DEMO_KEY, mark);
      expect(gutterItems(makeSeed().catalog)).toEqual([]);
    }
  });
});
