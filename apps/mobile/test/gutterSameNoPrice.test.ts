/** #4541: «Сделать одинаковыми» — вид без цены в прайсе помечен «Без цены» (та же проверка, что «Без цены в смете»); мастеру — нет. */
import { describe, expect, it } from "vitest";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { variantNoPrice } from "../src/modules/gutters/draw/checksPrice";

const C = "11111111-1111-4111-8111-111111111111";
const parts = computeGutterParts(sampleJob({})).parts; // a K 5″ gutter, a rect 2×3 plain downspout
const name = (p: PartQty) => p.key;
// every part priced (a real price, not a sample)
const priced = (): CatalogItem[] =>
  missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 500, ...(it.kind === "material" ? { costCents: 500, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const without = (part: (a: Record<string, string>) => boolean) => priced().filter((it) => !part(it.attributes ?? {}));

describe("#4541: вид без цены в «Сделать одинаковыми»", () => {
  it("всё в прайсе — ни один вид не помечен", () => {
    expect(variantNoPrice("director", parts, priced(), "mixed_gutter", "k:5")).toBe(false);
    expect(variantNoPrice("director", parts, priced(), "mixed_ds", "rect:plain:2x3")).toBe(false);
  });
  it("нет цены на сам желоб — помечен вид желоба, водосток — нет", () => {
    const cat = without((a) => a.part === "gutter");
    expect(variantNoPrice("director", parts, cat, "mixed_gutter", "k:5")).toBe(true);
    expect(variantNoPrice("director", parts, cat, "mixed_ds", "rect:plain:2x3")).toBe(false);
  });
  it("нет цены на колено этого вида водостока — помечен вид водостока, желоб — нет", () => {
    const cat = without((a) => a.part === "elbow");
    expect(variantNoPrice("director", parts, cat, "mixed_ds", "rect:plain:2x3")).toBe(true);
    expect(variantNoPrice("director", parts, cat, "mixed_gutter", "k:5")).toBe(false);
  });
  it("мастер цен не видит — пометки нет; вида нет в чертеже — пометки нет", () => {
    const cat = without((a) => a.profile === "k");
    expect(variantNoPrice("tech", parts, cat, "mixed_gutter", "k:5")).toBe(false);
    expect(variantNoPrice("director", parts, cat, "mixed_gutter", "half:6")).toBe(false);
  });
});
