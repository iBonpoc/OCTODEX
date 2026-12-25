/**
 * #4364 PR-Б: what «Создать позиции» made is said (supplier's price / sample), the sample prices left to set are found once each
 * in the rows' order, the ones taken as the company's own are kept by id. Pure rules of `modules/gutters/prices/makeMissing.ts`.
 */
import { describe, expect, it } from "vitest";
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { madeSummary, madeText, sampleItems, samplesKept } from "@/modules/gutters/prices/makeMissing";
import { translate } from "@/i18n/translate";

const item = (id: string, placeholder?: boolean): CatalogItem => ({ id, kind: "material", name: id, unit: "ft", priceCents: 100, placeholder }) as CatalogItem;
const part = (key: string) => ({ part: { key } as PartQty });
const ru = (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) => translate("ru", k, p);

describe("madeSummary", () => {
  it("counts the supplier's prices and the samples", () => {
    expect(madeSummary([item("a"), item("b", true), item("c", false), item("d", true)])).toEqual({ n: 4, priced: 2, sample: 2 });
    expect(madeSummary([])).toEqual({ n: 0, priced: 0, sample: 0 });
  });
});

describe("madeText", () => {
  it("says which prices and where they are", () => {
    expect(madeText(ru, { n: 3, priced: 2, sample: 1 }, "list", true)).toBe("Создано 3 (ниже): 2 с ценой поставщика, образцов: 1");
    expect(madeText(ru, { n: 2, priced: 2, sample: 0 }, "prices", true)).toBe("Создано 2 (в прайсе), все по цене поставщика");
    expect(madeText(ru, { n: 2, priced: 0, sample: 2 }, "list", true)).toContain("все с ценой-образцом");
  });
  it("offline: the count, and that it goes when online (rule 6)", () => {
    expect(madeText(ru, { n: 5, priced: 3, sample: 2 }, "list", false)).toBe("Создано 5 — без сети, отправится, когда будет сеть");
  });
});

describe("sampleItems", () => {
  const cat: Record<string, CatalogItem> = { a: item("A"), b: item("B", true), c: item("B", true), d: item("D", true) };
  it("only the samples, once each, in the rows' order", () => {
    const got = sampleItems([part("d"), part("a"), part("b"), part("c"), part("x")], (p) => cat[p.key]);
    expect(got.map((it) => it.id)).toEqual(["D", "B"]);
  });
  it("none — nothing to set", () => {
    expect(sampleItems([part("a")], (p) => cat[p.key])).toEqual([]);
  });
});

describe("samplesKept", () => {
  it("reads the ids taken as the company's own, ignores junk", () => {
    expect([...samplesKept({ samplesOk: ["a", 3, "b"] })]).toEqual(["a", "b"]);
    expect(samplesKept(undefined).size).toBe(0);
    expect(samplesKept({ samplesOk: "a" }).size).toBe(0);
  });
});
