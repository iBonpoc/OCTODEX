/**
 * #5516: four mistakes of the catalog and the templates, confirmed by a probe. An expense (a cost, no price) from the catalog comes hidden;
 * the template's cost is kept when the catalog has none; a hidden line of a template stays hidden; a cost of $0 written on purpose is kept.
 * The estimates and the templates that exist do not change; who does not see costs gets none.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import { DEFAULT_TAX, computeCustomOption, type CustomLine } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "../src/data/types";
import { editClean } from "../src/features/catalogEdit";
import { catalogItemEconomics, clientDoc, linesFromCatalog, newLine, normalizeDoc } from "../src/features/estimateDoc";
import { replaceLine } from "../src/features/estimateRows";
import { fromTemplate } from "../src/features/estimateTemplate";

const item = (id: string, x: Partial<CatalogItem>): CatalogItem => ({ id, kind: "service", name: id, unit: "ea", priceCents: 0, ...x });
const ads = item("Ads", { costCents: 15000 });
const visit = item("Visit", { priceCents: 15000 });
const line = (id: string, x: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: 0, ...x });
const doc = (lines: CustomLine[]): EstimateDoc => ({ options: [{ id: "o", name: "A", lines }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } });
const made = (lines: CustomLine[], catalog: CatalogItem[], costs: Record<string, number> = {}, see = true) => fromTemplate(doc(lines), catalog, costs, see).doc.options[0]!.lines;

describe("1. a cost and no price in the catalog: an expense, hidden from the client", () => {
  it("added to an estimate — hidden, its cost counted; the client's document has no «$0.00» line", () => {
    const [l] = linesFromCatalog(ads, [ads]);
    expect(l).toMatchObject({ unitPriceCents: 0, unitCostCents: 15000, clientVisible: false });
    const d = doc([line("a", { unitPriceCents: 20000 }), l!]);
    expect(clientDoc(d).options[0]!.lines.map((x) => x.name)).toEqual(["a"]);
    expect(computeCustomOption(d.options[0]!, d.settings).subtotal).toBe(20000);
  });
  it("«Заменить» on it, and inside a kit — the same", () => {
    expect(replaceLine(line("old", { unitPriceCents: 500 }), linesFromCatalog(ads, [ads])[0]!).clientVisible).toBe(false);
    const kit = item("Kit", { kind: "kit", components: [{ itemId: "Ads", qty: "1" }, { itemId: "Visit", qty: "1" }] } as Partial<CatalogItem>);
    expect(linesFromCatalog(kit, [ads, visit]).map((x) => x.clientVisible)).toEqual([false, undefined]);
  });
  it("a price, or no cost written, or a cost of $0: shown as before — «Нет цены» is not swallowed; nor for who sees no costs", () => {
    expect([visit, item("x", {}), item("free", { costCents: 0 }), { ...ads, costCents: undefined }].map((it) => linesFromCatalog(it, [it])[0]!.clientVisible)).toEqual([undefined, undefined, undefined, undefined]);
    expect(newLine("service", { name: "typed", unitCostCents: 100 }).clientVisible).toBeUndefined();
  });
});

describe("2. the cost of a template's line: the catalog's, none there — the template's", () => {
  const l = line("l", { catalogItemId: "Visit", unitPriceCents: 9000 });
  it("the catalog has no cost → the template's; has one → the catalog's, $0 too", () => {
    expect(made([l], [visit], { l: 4000 })[0]).toMatchObject({ unitPriceCents: 15000, unitCostCents: 4000 });
    expect(made([l], [{ ...visit, costCents: 6000 }], { l: 4000 })[0]!.unitCostCents).toBe(6000);
    expect(made([l], [{ ...visit, costCents: 0 }], { l: 4000 })[0]!.unitCostCents).toBe(0);
    expect(made([l], [visit])[0]).not.toHaveProperty("unitCostCents");
  });
  it("who does not see costs gets none", () => expect(made([l], [visit], { l: 4000 }, false)[0]).not.toHaveProperty("unitCostCents"));
});

describe("3. a line hidden in the template stays hidden at $0", () => {
  const l = line("l", { catalogItemId: "Visit", clientVisible: false });
  it("the catalog has a price now: the client's total does not move, the cost is counted", () => {
    const r = fromTemplate(doc([line("a", { unitPriceCents: 20000 }), l]), [visit], { l: 4000 }, true);
    expect(r.doc.options[0]!.lines[1]).toMatchObject({ unitPriceCents: 0, unitCostCents: 4000, clientVisible: false });
    expect(computeCustomOption(r.doc.options[0]!, r.doc.settings).subtotal).toBe(20000);
    expect([r.unhidden, r.checkPrice]).toEqual([[], []]);
  });
  it("a line the template shows takes the catalog's price as before, and is not hidden by itself", () => {
    expect(made([line("l", { catalogItemId: "Visit" })], [visit])[0]).toMatchObject({ unitPriceCents: 15000 });
    expect(made([line("l", { catalogItemId: "Ads" })], [ads])[0]!.clientVisible).toBeUndefined();
  });
  it("the technician (no costs): hidden stays hidden", () => expect(made([l], [visit], {}, false)[0]).toMatchObject({ unitPriceCents: 0, clientVisible: false }));
});

describe("4. a cost of $0 written on purpose", () => {
  it("is kept by the save and is a cost, not «no cost»", () => {
    const free = editClean({ ...visit, costCents: 0 }, [], false);
    expect(free.costCents).toBe(0);
    expect(catalogItemEconomics(free, [free])).toEqual({ costCents: 0, priceCents: 15000, marginPct: "100.0" });
    expect(linesFromCatalog(free, [free])[0]!.unitCostCents).toBe(0);
    expect(catalogItemEconomics(visit, [visit]).costCents).toBeNull();
  });
});

describe("what exists does not change", () => {
  it("an estimate with a shown $0 line and a cost opens as it was; making one does not touch the template", () => {
    const old = doc([line("a", { unitPriceCents: 20000, unitCostCents: 9000 }), line("ads", { catalogItemId: "Ads", unitCostCents: 15000 }), line("h", { unitCostCents: 100, clientVisible: false })]);
    const copy = JSON.stringify(old);
    expect(normalizeDoc(old)).toEqual({ doc: old, unhidden: [] });
    fromTemplate(old, [ads, visit], { a: 9000 }, true);
    expect(JSON.stringify(old)).toBe(copy);
  });
});
