/**
 * #4364 PR-Б: what «Создать позиции» made is said (supplier's price / sample), the sample prices left to set are found once each
 * in the rows' order, «Оставить так» keeps them by id. Pure rules of `modules/gutters/prices/makeMissing.ts`.
 */
import { describe, expect, it } from "vitest";
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { madeSummary, madeText, sampleItems, samplesKept, seriesAfterMake } from "@/modules/gutters/prices/makeMissing";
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
  it("reads the ids kept by «Оставить так», ignores junk", () => {
    expect([...samplesKept({ samplesOk: ["a", 3, "b"] })]).toEqual(["a", "b"]);
    expect(samplesKept(undefined).size).toBe(0);
    expect(samplesKept({ samplesOk: "a" }).size).toBe(0);
  });
});

describe("#4934 п.10: the toast says the price sheet opens next — only when it does", () => {
  it("all at the supplier's price and nothing else to price — no sheet, nothing said", () => {
    expect(seriesAfterMake(madeSummary([item("a"), item("b")]), 0)).toBe(false);
  });
  it("made at a sample — the sheet opens", () => {
    expect(seriesAfterMake(madeSummary([item("a"), item("b", true)]), 0)).toBe(true);
  });
  it("all at the supplier's price, but the drawing had items without a price (its labour) — the sheet opens", () => {
    expect(seriesAfterMake(madeSummary([item("a")]), 1)).toBe(true);
  });
  it("the words: short, one line — how many, then the prices one by one; the banner's hint says it beforehand", () => {
    expect(ru("mod.gutters.view.madeThen", { n: 6 })).toBe("Создано 6 · ставим цены");
    expect(ru("mod.gutters.view.madeThenOffline", { n: 6 })).toBe("Без сети · ставим цены");
    expect(ru("mod.gutters.pr.makeNHint")).toMatch(/откроем цены по очереди/);
    expect(ru("mod.gutters.pr.makeNHintAll")).not.toMatch(/по очереди/);
  });
  it("one line of the toast in every language (≤ 26 signs with a two-digit count)", () => {
    for (const lang of ["ru", "en", "es"] as const) {
      for (const k of ["mod.gutters.view.madeThen", "mod.gutters.view.madeThenOffline"] as const) expect(translate(lang, k, { n: 12 }).length).toBeLessThanOrEqual(26);
    }
  });
  it("without the network the sheet opens too — said as well (code-review #4934)", () => {
    expect(seriesAfterMake(madeSummary([item("a", true)]), 0)).toBe(true);
  });
});
