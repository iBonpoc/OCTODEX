/**
 * #5146 (founder 23.12: «Hidden hanger with screw. Вот у них нет себестоимости… Но написано только, что без цены»): a material the founder's
 * price list has no row for is made with a sample PRICE only — its cost is not known and the estimate says so. Before, the sample price
 * (or $0) was written as the cost, and the estimate counted it as a known one.
 */
import { describe, expect, it } from "vitest";
import { catalogCost, computeGutterParts } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { companyMarkupBps, markupCandidates, withCompanyMarkup } from "../src/data/companyMarkup";
import { editOk, editPrice } from "../src/features/catalogEdit";
import { quickKeeps, quickNeed } from "../src/features/quickPrice";
import { lineProblems } from "../src/features/estimate/lineProblems";
import { linesFromParts, resyncLines } from "../src/modules/gutters/estimate";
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
  it("новая позиция: цена-образец есть, себестоимости, налога и наценки нет; из прайса — закупка и налог 10.25 % (#5482)", () => {
    expect(samples.length).toBeGreaterThan(0);
    for (const x of samples) expect([x.costCents, x.vendorTaxBps, x.markupBps]).toEqual([undefined, undefined, undefined]);
    expect(listed.length).toBeGreaterThan(0);
    for (const x of listed) expect([x.vendorTaxBps, x.priceCents]).toEqual([1025, catalogCost(x.costCents!, 1025)]);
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
  it("быстрая цена в серии: образец без себестоимости можно оставить как есть; наценка без закупки и $0 — спросит закупку", () => {
    const x = { ...samples[0]!, priceCents: 1500 };
    expect(quickKeeps(x, {}, false)).toBe(true);
    expect([quickKeeps(x, { markupBps: 2000 }, false), quickNeed(x, { markupBps: 2000 }, false)]).toEqual([false, "cost"]);
    expect([quickKeeps(x, { costCents: 1000 }, false), quickNeed(x, { costCents: 1000 }, false)]).toEqual([false, null]);
    expect(quickKeeps({ ...x, priceCents: 0 }, {}, false)).toBe(false);
    // #5457: работа без цены — в прайсе серия идёт дальше, в замере цену просит; материал без цены просит всегда
    const work = { ...x, kind: "labor" as const, priceCents: 0 };
    expect([quickKeeps(work, {}, false, true), quickKeeps(work, {}, false), quickKeeps({ ...x, priceCents: 0 }, {}, false, true)]).toEqual([true, false, false]);
  });
});

describe("#5146 «Обновить смету» и себестоимость, вписанная в строку", () => {
  const ids = new Set(samples.map((x) => x.id));
  const next = linesFromParts(parts, made, name, uid);
  const at = next.findIndex((l) => ids.has(l.catalogItemId ?? ""));
  it("вписанная в строку себестоимость остаётся (ревью А14 №1)", () => {
    for (const cents of [500, 0]) {
      const typed = next.map((l, i) => (i === at ? { ...l, unitCostCents: cents } : l));
      expect(resyncLines(typed, linesFromParts(parts, made, name, uid), () => false, made)[at]!.unitCostCents).toBe(cents);
    }
  });
  it("у строки без позиции в прайсе вписанная себестоимость остаётся: позиции всё ещё нет или её создали образцом", () => {
    const bare = linesFromParts(parts, [], name, uid);
    const i = bare.findIndex((l) => l.source!.key === next[at]!.source!.key);
    const typed = bare.map((l, k) => (k === i ? { ...l, unitCostCents: 500 } : l));
    for (const catalog of [[], made]) expect(resyncLines(typed, linesFromParts(parts, catalog, name, uid), () => false, catalog)[i]!.unitCostCents).toBe(500);
  });
  it("выдуманная прежней сборкой уходит; позиция убрана из прайса — себестоимость прайса уходит, а строки без отметки остаётся (#5461: могла быть вписана)", () => {
    const item = old.find((x) => x.id === next[at]!.catalogItemId)!;
    const was = next.map((l, i) => (i === at ? { ...l, unitCostCents: item.costCents } : l));
    expect(resyncLines(was, linesFromParts(parts, old, name, uid), () => false, old)[at]!.unitCostCents).toBeUndefined();
    const gone = old.filter((x) => x.id !== item.id);
    const of = (ls: typeof was) => resyncLines(ls, linesFromParts(parts, gone, name, uid), () => false, gone)[at]!.unitCostCents;
    expect(of(was.map((l) => ({ ...l, source: { ...l.source!, listed: true as const } })))).toBeUndefined();
    expect(of(was)).toBe(item.costCents);
  });
  it("себестоимость у позиции уже убрана в базе: старая выдуманная в строке уходит (и с налогом поставщика), вписанная и $0 остаются", () => {
    const item = made.find((x) => x.id === next[at]!.catalogItemId)!;
    for (const [tax, was, want] of [[0, item.priceCents, undefined], [1025, Math.round(item.priceCents * 1.1025), undefined], [0, item.priceCents + 1, item.priceCents + 1], [0, 0, 0]] as const) {
      const catalog = made.map((x) => (x.id === item.id ? { ...x, vendorTaxBps: tax, markupBps: 1500, markupFromCompany: true } : x));
      const lines = next.map((l, i) => (i === at ? { ...l, unitCostCents: was } : l));
      expect(resyncLines(lines, linesFromParts(parts, catalog, name, uid), () => false, catalog)[at]!.unitCostCents).toBe(want);
    }
  });
  it("закупку вписали в прайс — «Обновить смету» берёт её", () => {
    const real = made.map((x) => (x.id === next[at]!.catalogItemId ? { ...x, placeholder: false, costCents: 700, markupBps: 1500 } : x));
    expect(resyncLines(next, linesFromParts(parts, real, name, uid), () => false, real)[at]!.unitCostCents).toBe(700);
  });
});
