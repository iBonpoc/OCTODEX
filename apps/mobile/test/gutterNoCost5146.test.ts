/**
 * #5146 (founder 23.12: «Hidden hanger with screw. Вот у них нет себестоимости… Но написано только, что без цены»): a material the founder's
 * price list has no row for is made with a sample PRICE only — its cost is not known and the estimate says so. Before, the sample price
 * (or $0) was written as the cost, and the estimate counted it as a known one.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { companyMarkupBps, markupCandidates, withCompanyMarkup } from "../src/data/companyMarkup";
import { editOk, editPrice } from "../src/features/catalogEdit";
import { lineProblems } from "../src/features/estimate/lineProblems";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { laborRows, makeItems, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { toRulesOverride } from "../src/modules/gutters/settings";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: { key: string }) => p.key;
let n = 0;
const uid = () => `l${++n}`;
const parts = computeGutterParts(sampleJob({}), toRulesOverride({})).parts;
const made = missingItems(C, [...materialRows({}), ...laborRows()], [], name);
const samples = made.filter((x) => x.kind === "material" && x.placeholder);
const listed = made.filter((x) => x.kind === "material" && !x.placeholder);
/** the items as builds before this one made them: the sample price as the cost, on the company's 15 % */
const old = made.map((x): CatalogItem => (x.kind === "material" && x.placeholder ? withCompanyMarkup({ ...x, costCents: x.priceCents, vendorTaxBps: 0 }, 1500) : x));

describe("#5146 материал без строки в прайсе: себестоимость неизвестна", () => {
  it("новая позиция: цена-образец есть, себестоимости, налога и наценки нет; из прайса — как раньше", () => {
    expect(samples.length).toBeGreaterThan(0);
    for (const x of samples) expect([x.costCents, x.vendorTaxBps, x.markupBps]).toEqual([undefined, undefined, undefined]);
    expect(listed.length).toBeGreaterThan(0);
    for (const x of listed) expect(x.costCents).toBe(x.priceCents);
  });
  it.each([["новые позиции", made], ["созданные прежней сборкой", old]] as const)("смета говорит «нет себестоимости» — %s", (_w, catalog) => {
    const ids = new Set(samples.map((x) => x.id));
    const lines = linesFromParts(parts, catalog, name, uid);
    const mine = lines.filter((l) => ids.has(l.catalogItemId ?? ""));
    expect(mine.length).toBeGreaterThan(0);
    for (const l of mine) {
      expect(l.unitCostCents).toBeUndefined();
      expect(lineProblems(l, { costsVisible: true })).toContain("noCost");
      expect(lineProblems(l, { costsVisible: false })).not.toContain("noCost");
    }
    const known = lines.filter((l) => listed.some((x) => x.id === l.catalogItemId));
    expect(known.length).toBeGreaterThan(0);
    for (const l of known) expect(l.unitCostCents).toBeGreaterThan(0);
  });
  it("$0, вписанный человеком, — известная себестоимость", () => {
    const typed = made.map((x) => (samples.includes(x) ? { ...x, placeholder: false, costCents: 0 } : x));
    const ids = new Set(samples.map((x) => x.id));
    for (const l of linesFromParts(parts, typed, name, uid).filter((x) => ids.has(x.catalogItemId ?? ""))) expect(l.unitCostCents).toBe(0);
  });
  it("наценка компании ставится и на позицию без себестоимости: вписали закупку — цена с наценкой, а не по закупке", () => {
    const asked: string[] = [];
    makeItems({ saveCatalogItems: () => () => false, applyCompanyMarkup: (ids?: string[]) => (asked.push(...(ids ?? [])), { n: 0, undo: () => false }), undoTogether: () => () => false } as never, made);
    const got = markupCandidates(made, new Set(asked)).map((x) => x.id);
    for (const x of samples) expect(got).toContain(x.id);
    const co = withCompanyMarkup(samples[0]!, companyMarkupBps(undefined));
    expect([co.markupFromCompany, co.markupBps, co.priceCents]).toEqual([true, 1500, samples[0]!.priceCents]);
    expect(editPrice({ ...co, costCents: 1000 }, [], false)).toBe(1150);
    // «применить ко всем» в настройках спрашивает, как раньше, только о материалах с себестоимостью
    expect(markupCandidates(made).some((x) => samples.includes(x))).toBe(false);
  });
  it("карточка позиции без себестоимости показывает её цену, не $0; сохранить без себестоимости нельзя", () => {
    const x = { ...samples[0]!, priceCents: 1500 };
    expect(editPrice(x, [], false)).toBe(1500);
    expect(editOk(x, false)).toBe(false);
  });
});
