/**
 * #5482 (the founder 26.12: «стандартный налог должен стоять во всем приложении 10,25… моя закупочная цена — это себестоимость плюс налог
 * поставщика»): the purchase tax a material starts with when its first cost is typed — the supplier's, else the standard one. A material that
 * has a cost already keeps the tax it has, none too: what was typed by hand is not changed.
 */
import { describe, expect, it } from "vitest";
import type { CatalogItem, Supplier } from "../src/data/types";
import { quickPriceItem } from "../src/features/quickPrice";
import { firstPurchaseTax, STANDARD_TAX_BPS } from "../src/features/purchaseTax";

const mat = (x: Partial<CatalogItem> = {}): CatalogItem => ({ id: "m", kind: "material", name: "Bracket (test)", unit: "ea", priceCents: 500, ...x });
const sup = (taxBps?: number): Supplier => ({ id: "s", name: "S (test)", active: true, ...(taxBps === undefined ? {} : { taxBps }) });

describe("unit:purchaseTax — #5482", () => {
  it("the standard is 10.25 %", () => expect(STANDARD_TAX_BPS).toBe(1025));
  it("no supplier, or one with no rate set — the standard; a supplier with a rate — his, 0 % too; one this phone does not know — nothing said", () => {
    expect(firstPurchaseTax(mat(), undefined)).toBe(1025);
    expect(firstPurchaseTax(mat({ supplierId: "" }), undefined)).toBe(1025);
    expect(firstPurchaseTax(mat({ supplierId: "s" }), sup())).toBe(1025);
    expect(firstPurchaseTax(mat({ supplierId: "s" }), sup(800))).toBe(800);
    expect(firstPurchaseTax(mat({ supplierId: "s" }), sup(0))).toBe(0);
    expect(firstPurchaseTax(mat({ supplierId: "gone" }), undefined)).toBeUndefined();
  });
  it("a tax there already, a cost there already, not a material — nothing to put", () => {
    expect(firstPurchaseTax(mat({ vendorTaxBps: 0 }), undefined)).toBeUndefined();
    expect(firstPurchaseTax(mat({ costCents: 400 }), undefined)).toBeUndefined();
    expect(firstPurchaseTax(mat({ kind: "service" }), undefined)).toBeUndefined();
  });
  it("the quick price: the first cost $10.00 of a sample — the tax on top, the client's price $11.03; one with a cost keeps its 0 %", () => {
    expect(quickPriceItem(mat({ placeholder: true }), { costCents: 1000 }, [], false)).toMatchObject({ costCents: 1000, vendorTaxBps: 1025, priceCents: 1103, placeholder: false });
    expect(quickPriceItem(mat({ supplierId: "s" }), { costCents: 1000 }, [], false, sup(800))).toMatchObject({ vendorTaxBps: 800, priceCents: 1080 });
    expect(quickPriceItem(mat({ costCents: 900, vendorTaxBps: 0 }), { costCents: 1000 }, [], false)).toMatchObject({ vendorTaxBps: 0, priceCents: 1000 });
    // nothing typed, or who does not see our costs: no tax is written
    expect(quickPriceItem(mat({ placeholder: true }), {}, [], false).vendorTaxBps).toBeUndefined();
    expect(quickPriceItem(mat(), { priceCents: 700 }, [], true).vendorTaxBps).toBeUndefined();
  });
});
