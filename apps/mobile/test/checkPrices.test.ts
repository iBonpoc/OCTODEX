/** unit:checkPrices — #5428 «Впишите цены»: an example is no price, what a row is, what «Сохранить» writes, the way to an estimate and back. */
import { describe, expect, it } from "vitest";
import { catalogPrice, computeGutterParts, type CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { checkExample, checkFilled, checkLocked, checkNext, checkPlan, checkRows, pricesWay, syncPriced, type Asked } from "../src/features/checkPrices";
import { linesFromCatalog, sendIssues, type EstimateDoc } from "../src/features/estimateDoc";
import { measurementTotal } from "../src/modules/gutters/estimate";
import { founderSwaps } from "../src/modules/gutters/founderPrices";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { exampleItem, ownCatalog } from "../src/modules/gutters/prices/makeMissing";
import { workLabel } from "../src/modules/gutters/prices/workLabel";
import { toRulesOverride } from "../src/modules/gutters/settings";
import { translate } from "../src/i18n/translate";

const mat = (id: string, o: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "material", name: id, unit: "ft", priceCents: 193, costCents: 168, markupBps: 1500, vendorTaxBps: 0, placeholder: true, ...o });
const work = (id: string, o: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "labor", name: id, unit: "ft", priceCents: 300, placeholder: true, ...o });
const rows = (items: CatalogItem[], o: Partial<Parameters<typeof checkRows>[0]> = {}) => checkRows({ items, catalog: items, groupApplies: true, noCosts: false, markupBps: 1500, ...o });

const parts = computeGutterParts(sampleJob(undefined), toRulesOverride(undefined)).parts;
const made = missingItems("11111111-1111-4111-8111-111111111111", [...laborRows(), ...materialRows(undefined)], [], (p) => p.key);

describe("an example is not the company's price", () => {
  it("every item the app makes is an example, the founder's list too", () => {
    expect(made.length).toBeGreaterThan(3);
    expect(made.every((it) => it.placeholder)).toBe(true);
    expect(made.some((it) => it.costCents !== undefined)).toBe(true);
  });
  it("no sum takes it: every line without a price; written — in the sum", () => {
    const none = measurementTotal(parts, made);
    expect(none.totalCents).toBe(0);
    expect(none.noPrice).toBe(none.lines);
    const all = measurementTotal(parts, made.map((it) => ({ ...it, placeholder: false })));
    expect(all.noPrice).toBeLessThan(all.lines);
    expect(all.totalCents).toBeGreaterThan(0);
  });
  it("a price the company had before is not asked again: its own, or accepted (`samplesOk`)", () => {
    const own = mat("own", { placeholder: false, attributes: { part: "gutter" } });
    const kept = mat("kept", { attributes: { part: "gutter" } });
    expect(exampleItem(own, undefined)).toBe(false);
    expect(exampleItem(kept, { samplesOk: ["kept"] })).toBe(false);
    expect(ownCatalog([own, kept], { samplesOk: ["kept"] }).map((it) => !!it.placeholder)).toEqual([false, false]);
    expect(exampleItem(mat("core"), undefined)).toBe(false); // not the module's item
  });
  it("«Взять цены из прайса» never writes an example in for the company", () => {
    expect(founderSwaps(made).n).toBe(0);
  });
  it("picked by hand into an estimate — the line waits, and the send stops", () => {
    const it0 = mat("m", { attributes: { part: "gutter" } });
    const [line] = linesFromCatalog(it0, [it0], "10", (x) => exampleItem(x, undefined));
    expect(line).toMatchObject({ unitPriceCents: 0, catalogItemId: "m" });
    expect(line!.unitCostCents).toBeUndefined();
    const doc = { options: [{ id: "o", name: "A", lines: [line!] }] } as unknown as EstimateDoc;
    expect(sendIssues(doc).noPrice).toHaveLength(1);
  });
});

describe("the rows", () => {
  it("one row a price group; not in the demo, where the group is not applied; a kit is not priced here", () => {
    const a = mat("white", { attributes: { priceGroup: "g" } });
    const b = mat("brown", { attributes: { priceGroup: "g" } });
    expect(rows([a, b]).map((r) => r.ids)).toEqual([["white", "brown"]]);
    expect(rows([a, b], { groupApplies: false }).map((r) => r.ids)).toEqual([["white"], ["brown"]]);
    expect(rows([mat("k", { kind: "kit" })])).toEqual([]);
  });
  it("the example under the empty field is of the same kind: the cost where the cost is asked", () => {
    const [w, m] = rows([work("w"), mat("m")]);
    expect(checkExample(w!, false)).toBe(300);
    expect(checkExample(m!, false)).toBe(168);
    expect(checkExample(m!, true)).toBe(193);
  });
});

describe("«Сохранить»", () => {
  const items = [work("w"), mat("m")];
  const r = rows(items);
  it("writes only what the person wrote; the rest stays to be written", () => {
    const plan = checkPlan(r, { w: { priceCents: 350 } }, items, false);
    expect(plan.changed).toMatchObject([{ id: "w", priceCents: 350, placeholder: false }]);
    expect(checkPlan(r, {}, items, false)).toEqual({ drafts: [], changed: [] });
  });
  it("the example's number typed by the person is theirs", () => {
    expect(checkPlan(r, { m: { costCents: 168 } }, items, false).changed).toMatchObject([{ id: "m", placeholder: false, costCents: 168 }]);
  });
  it("a cost typed: the client's price is the engine's", () => {
    expect(checkNext(r[1]!, { costCents: 190 }, items, false).priceCents).toBe(catalogPrice(190, 0, 1500));
  });
  it("the items not in the list are made as examples, only with something written", () => {
    const d = work("d", { priceCents: 0 });
    const e = work("e");
    const x = rows([], { drafts: [d, e] });
    const plan = checkPlan(x, { d: { priceCents: 400 } }, [d, e], false);
    expect(plan.drafts.map((i) => [i.id, i.placeholder])).toEqual([["d", true], ["e", true]]);
    expect(plan.changed).toMatchObject([{ id: "d", priceCents: 400, placeholder: false }]);
  });
  it("who does not see costs types the client price; a price counted by the server is not written", () => {
    const [row] = rows([mat("m")], { noCosts: true });
    expect(checkNext(row!, { priceCents: 250 }, [mat("m")], true)).toMatchObject({ priceCents: 250, costCents: 168 });
    const locked = mat("m", { priceFromCost: true });
    const [l] = rows([locked], { noCosts: true });
    expect(checkLocked(l!, [locked], true)).toBe(true);
    expect(checkFilled(l!, { priceCents: 999 }, [locked], true)).toBe(false);
  });
});

describe("from an estimate to the prices and back", () => {
  const line = { id: "n", title: "Gutter", quantity: "10", unit: "ft", unitPriceCents: 0, catalogItemId: "m", source: { module: "x", key: "gutter", noPrice: true } } as unknown as CustomLine;
  it("the way: the items behind the lines; a module's own screen goes first; a typed line has none", () => {
    expect(pricesWay([line], new Set(["n"]), [mat("m", { priceCents: 0 })])?.href).toBe("/catalog/edit?ids=m");
    expect(pricesWay([line], new Set(["n"]), [mat("m")], { example: () => true })?.href).toBe("/catalog/edit?ids=m");
    expect(pricesWay([line], new Set(["n"]), [mat("m")], { moduleHref: () => "/module/gutters/check?m=1" })?.href).toBe("/module/gutters/check?m=1");
    expect(pricesWay([line], new Set(["n"]), [mat("m", { placeholder: false })])).toBeUndefined();
    expect(pricesWay([line], new Set(), [mat("m", { priceCents: 0 })])).toBeUndefined();
  });
  it("the line takes the price and the cost, and gives them back when the price is taken back", () => {
    const asked: Asked = new Map([["n", { was: line }]]);
    expect(syncPriced([line], asked, [mat("m")])).toBeNull(); // still an example
    const [got] = syncPriced([line], asked, [mat("m", { placeholder: false })])!;
    expect(got).toMatchObject({ unitPriceCents: 193, unitCostCents: 168, quantity: "10" });
    expect((got!.source as { noPrice?: boolean }).noPrice).toBeUndefined();
    const [back] = syncPriced([got!], asked, [mat("m")])!;
    expect(back).toEqual(line);
  });
  it("a price the person then typed in the line stays", () => {
    const asked: Asked = new Map([["n", { was: line, put: 193 }]]);
    expect(syncPriced([{ ...line, unitPriceCents: 500 }], asked, [mat("m")])).toBeNull();
  });
});

describe("the work's name", () => {
  const ru = (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) => translate("ru", k, p);
  it("by its attributes, never «st 1»", () => {
    expect(workLabel(work("Gutter install · st 1", { attributes: { work: "install", story: "1" } }), ru)).toBe("Монтаж gutter · 1 этаж");
    expect(workLabel(mat("m"), ru)).toBeUndefined();
  });
});

