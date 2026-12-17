/**
 * #495 (б): a downspout of a drawing made before the kind was asked (no `dsStyle` — the demo's example, an old drawing) is plain, as the
 * canvas shows it. Its price: a plain (or kind-less) item first, never the corrugated one picked by name; only when the company has nothing
 * else the corrugated one still prices it (as before). The founder's list prices it as plain. Its key and properties never change (rule 16).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { findItem, findPriced, matchAttrs, matchKey, missingItems } from "../src/modules/gutters/prices";
import { asPlainDs, founderCostCents, founderSwaps } from "../src/modules/gutters/founderPrices";

const C = "11111111-1111-4111-8111-111111111111";
const ds = (dsStyle?: string): PartQty =>
  ({ key: `ds.rect.2x3${dsStyle ? `.${dsStyle}` : ""}.aluminum.-`, section: "downspouts", qty: "20", unit: "ft", use: "estimate", kind: "material", attrs: { part: "downspout", shape: "rect", size: "2x3", ...(dsStyle ? { dsStyle } : {}), material: "aluminum" } }) as unknown as PartQty;
const item = (id: string, name: string, priceCents: number, dsStyle?: string): CatalogItem => ({
  id, kind: "material", name, unit: "ft", priceCents, costCents: priceCents, vendorTaxBps: 0, markupBps: 0, placeholder: false,
  attributes: { part: "downspout", shape: "rect", size: "2x3", ...(dsStyle ? { dsStyle } : {}), material: "aluminum" },
});
// «A…» sorts first by name: before #495 (б) a kind-less part took it
const corrugated = item("corr", "A 2x3 corrugated downspout", 600, "corrugated");
const plain = item("plain", "B 2x3 plain downspout", 400, "plain");

describe("unit:gutterDsNoStyle — a downspout without its kind is plain (#495 б)", () => {
  it("of a plain and a corrugated item, the kind-less downspout takes the plain one (was: the corrugated, by name)", () => {
    expect(findItem([corrugated, plain], ds())?.id).toBe("plain");
    expect(findPriced([corrugated, plain], ds()).it?.id).toBe("plain");
  });
  it("a downspout with its own kind takes its own item, as before", () => {
    expect(findItem([corrugated, plain], ds("corrugated"))?.id).toBe("corr");
    expect(findItem([corrugated, plain], ds("plain"))?.id).toBe("plain");
  });
  it("a kind-less item (no dsStyle) is as good as a plain one; the company's only corrugated item still prices it (no «Без цены» on an old estimate)", () => {
    const none = item("none", "C 2x3 downspout", 500);
    expect(findItem([corrugated, none], ds())?.id).toBe("none");
    expect(findItem([corrugated], ds())?.id).toBe("corr");
  });
  it("the key and the properties of the part never change (rule 16)", () => {
    expect(matchAttrs(ds()).dsStyle).toBeUndefined();
    expect(matchKey(ds())).not.toContain("plain");
  });
  it("the founder's list prices it as plain: a kind-less downspout's item is made at the plain pipe's cost, not a sample", () => {
    expect(founderCostCents(matchAttrs(ds()), "ft")).toBeUndefined();
    const plainCost = founderCostCents(asPlainDs(matchAttrs(ds())), "ft");
    expect(plainCost).toBe(founderCostCents(matchAttrs(ds("plain")), "ft"));
    const [made] = missingItems(C, [{ key: matchKey(ds()), part: ds() }], [], () => "2x3 downspout");
    expect(made).toMatchObject({ costCents: plainCost, placeholder: false });
    expect(made!.attributes?.dsStyle).toBeUndefined();
  });
  it("«Заменить образцы ценами прайса» prices a kind-less sample downspout too", () => {
    const sample = { ...item("s", "2x3 downspout", 1035), placeholder: true };
    const sw = founderSwaps([sample]);
    expect(sw.n).toBe(1);
    expect(sw.items[0]!.costCents).toBe(founderCostCents(asPlainDs(sample.attributes!), "ft"));
  });
  it("only a downspout is looked up as plain: an elbow (its rows have no kind) as it is", () => {
    expect(asPlainDs({ part: "elbow", shape: "rect", size: "2x3" })).toEqual({ part: "elbow", shape: "rect", size: "2x3" });
  });
});
