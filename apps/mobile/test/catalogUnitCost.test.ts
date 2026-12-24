import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../src/data/types";
import { catalogUnitCost } from "../src/features/estimateDoc";

const item = (over: Partial<CatalogItem>): CatalogItem => ({ id: "i", kind: "material", name: "x", unit: "ea", priceCents: 0, costCents: 6000, vendorTaxBps: 1025, ...over });

describe("#5146: the supplier's tax belongs to a material only", () => {
  it("a material's cost is with the tax", () => expect(catalogUnitCost(item({}))).toBe(6615));
  it("a labour or a service that kept a tax from being a material — its cost as typed", () => {
    expect(catalogUnitCost(item({ kind: "service" }))).toBe(6000);
    expect(catalogUnitCost(item({ kind: "labor" }))).toBe(6000);
  });
});
