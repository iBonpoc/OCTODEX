/**
 * #4178 «Заменить образцы ценами прайса» (the leader's «да» 13.12, spec 33 П23.17): `founderSwaps` — what the button writes.
 * Only samples the founder's list prices; the company's own prices and the work never; the item's markup kept (В1); a price group —
 * only when all of it is samples, else skipped and counted (В2).
 */
import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../src/data/types";
import { founderSwaps } from "../src/modules/gutters/founderPrices";

const gutter = { part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027" };
const item = (id: string, over: Partial<CatalogItem> = {}, attrs: Record<string, string> = gutter): CatalogItem =>
  ({ id, companyId: "c", kind: "material", name: id, unit: "ft", priceCents: 300, costCents: 300, vendorTaxBps: 0, markupBps: 0, placeholder: true, attributes: attrs, ...over }) as CatalogItem;

describe("#4178: founderSwaps", () => {
  it("С1 ДАНО образец жёлоба; КОГДА замена; ТОГДА себестоимость прайса $1.68, налог 0, наценка позиции, цена из них, не образец", () => {
    const r = founderSwaps([item("a", { markupBps: 1500, vendorTaxBps: 825 })]);
    expect(r.n).toBe(1);
    expect(r.items[0]).toMatchObject({ id: "a", costCents: 168, vendorTaxBps: 0, markupBps: 1500, priceCents: 193, placeholder: false }); // $1.68 × 1.15 = $1.932 → $1.93 (the engine rounds the price)
  });
  it("С2 ДАНО позиция с ценой компании, работа, медь; КОГДА замена; ТОГДА ничего не пишется", () => {
    const r = founderSwaps([
      item("own", { placeholder: false }),
      item("work", { kind: "labor", unit: "ft" }, { work: "install", story: "1" }),
      item("copper", {}, { ...gutter, material: "copper" }),
    ]);
    expect(r).toEqual({ items: [], groups: [], n: 0, kept: 0 });
  });
  it("С3 ДАНО ценовая группа из одних образцов; КОГДА замена; ТОГДА одна запись цены группы, считаются все её позиции", () => {
    const r = founderSwaps([item("w", {}, { ...gutter, color: "white", priceGroup: "g1" }), item("b", {}, { ...gutter, color: "brown", priceGroup: "g1" })]);
    expect(r.items).toEqual([]);
    expect(r.groups).toEqual([{ itemId: "w", price: { priceCents: 168, placeholder: false, costCents: 168, vendorTaxBps: 0, markupBps: 0 } }]);
    expect(r.n).toBe(2);
  });
  it("С4 ДАНО в группе есть позиция с ценой компании; КОГДА замена; ТОГДА группа пропущена, образцы её посчитаны в kept", () => {
    const r = founderSwaps([item("w", {}, { ...gutter, color: "white", priceGroup: "g1" }), item("b", { placeholder: false, priceCents: 500 }, { ...gutter, color: "brown", priceGroup: "g1" })]);
    expect(r).toEqual({ items: [], groups: [], n: 0, kept: 1 });
  });
});
