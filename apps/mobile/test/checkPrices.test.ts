/** unit:checkPrices — #5428 «Проверьте цены»: what a row is, what «Сохранить» saves, makes and takes as it is. */
import { describe, expect, it } from "vitest";
import { catalogPrice, type CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { checkLocked, checkNeed, checkNext, checkPlan, checkRows, syncPriced, unpricedItems, type Asked } from "../src/features/checkPrices";
import { workLabel } from "../src/modules/gutters/prices/workLabel";
import { translate } from "../src/i18n/translate";

const mat = (id: string, o: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "material", name: id, unit: "ft", priceCents: 193, costCents: 168, markupBps: 1500, vendorTaxBps: 0, placeholder: true, ...o });
const work = (id: string, o: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "labor", name: id, unit: "ft", priceCents: 300, placeholder: true, ...o });
const rows = (items: CatalogItem[], o: Partial<Parameters<typeof checkRows>[0]> = {}) => checkRows({ items, catalog: items, groupApplies: true, noCosts: false, markupBps: 1500, ...o });

describe("the rows", () => {
  it("one row a price group (one field for every colour); not in the demo, where the group is not applied", () => {
    const a = mat("white", { attributes: { priceGroup: "g" } });
    const b = mat("brown", { attributes: { priceGroup: "g" } });
    expect(rows([a, b]).map((r) => r.ids)).toEqual([["white", "brown"]]);
    expect(rows([a, b], { groupApplies: false }).map((r) => r.ids)).toEqual([["white"], ["brown"]]);
  });
  it("no price stands first; a kit is not priced here", () => {
    expect(rows([work("a"), work("b", { priceCents: 0 }), mat("k", { kind: "kit" })]).map((r) => r.item.id)).toEqual(["b", "a"]);
  });
  it("a draft material takes the company's markup, as «Создать» puts it on; not for who sees no cost", () => {
    const d = mat("d", { costCents: 1000, priceCents: 1000, markupBps: 0, placeholder: false });
    expect(rows([], { drafts: [d] })[0]).toMatchObject({ draft: true, item: { markupBps: 1500, priceCents: 1150 } });
    expect(rows([], { drafts: [d], noCosts: true })[0]!.item.markupBps).toBe(0);
  });
});

describe("«Сохранить»", () => {
  const items = [work("w"), mat("m"), mat("own", { placeholder: false })];
  const r = rows(items);
  it("saves what was changed, takes the untouched samples as they are, leaves a company's own price alone", () => {
    const plan = checkPlan(r, { w: { priceCents: 350 } }, items, false);
    expect(plan.changed).toMatchObject([{ id: "w", priceCents: 350, placeholder: false }]);
    expect(plan.accepted).toEqual(["m"]);
    expect(plan.drafts).toEqual([]);
  });
  it("a cost typed: the client's price is the engine's", () => {
    expect(checkNext(r[1]!, { costCents: 190 }, items, false).priceCents).toBe(catalogPrice(190, 0, 1500));
  });
  it("the same number typed is not a change", () => {
    expect(checkPlan(r, { w: { priceCents: 300 }, m: { costCents: 168 } }, items, false).changed).toEqual([]);
  });
  it("a draft is made whether it was changed or not", () => {
    const d = work("d", { priceCents: 0 });
    const x = rows([], { drafts: [d] });
    expect(checkPlan(x, { d: { priceCents: 400 } }, [d], false)).toMatchObject({ drafts: [{ id: "d" }], changed: [{ id: "d", priceCents: 400 }], accepted: [] });
  });
  it("a price not written stops it; a price cleared stops it", () => {
    const x = rows([work("z", { priceCents: 0 })]);
    expect(checkNeed(x[0]!, undefined, [x[0]!.item], false)).toBe("price");
    expect(checkNeed(r[0]!, { priceCents: 0 }, items, false)).toBe("price");
    expect(checkNeed(r[0]!, undefined, items, false)).toBeNull();
  });
});

describe("who does not see costs", () => {
  it("types the client price, the cost is not touched", () => {
    const items = [mat("m")];
    const [row] = rows(items, { noCosts: true });
    expect(checkNext(row!, { priceCents: 250 }, items, true)).toMatchObject({ priceCents: 250, costCents: 168 });
  });
  it("a price the server counts from the cost is shown only: no change, no stop", () => {
    const items = [mat("m", { priceFromCost: true })];
    const [row] = rows(items, { noCosts: true });
    expect(checkLocked(row!, items, true)).toBe(true);
    expect(checkNeed(row!, { priceCents: 0 }, items, true)).toBeNull();
    expect(checkPlan([row!], { m: { priceCents: 999 } }, items, true).changed).toEqual([]);
  });
});

describe("back to the estimate", () => {
  const line = { id: "n", title: "Gutter", quantity: "10", unit: "ft", unitPriceCents: 0, catalogItemId: "m", source: { module: "gutters", key: "gutter", noPrice: true } } as unknown as CustomLine;
  it("only the lines without a price whose item has none", () => {
    expect(unpricedItems([line], new Set(["n"]), [mat("m", { priceCents: 0 })])).toEqual(["m"]);
    expect(unpricedItems([line], new Set(["n"]), [mat("m")])).toEqual([]);
    expect(unpricedItems([line], new Set(), [mat("m", { priceCents: 0 })])).toEqual([]);
  });
  it("the line takes the price and the cost, and gives them back when the price is taken back", () => {
    const asked: Asked = new Map([["n", { was: line }]]);
    expect(syncPriced([line], asked, [mat("m", { priceCents: 0 })])).toBeNull();
    const [got] = syncPriced([line], asked, [mat("m", { placeholder: false })])!;
    expect(got).toMatchObject({ unitPriceCents: 193, unitCostCents: 168, quantity: "10" });
    expect((got!.source as { noPrice?: boolean }).noPrice).toBeUndefined();
    const [back] = syncPriced([got!], asked, [mat("m", { priceCents: 0 })])!;
    expect(back).toEqual(line);
  });
  it("a price the person then typed in the line stays", () => {
    const asked: Asked = new Map([["n", { was: line, put: 193 }]]);
    expect(syncPriced([{ ...line, unitPriceCents: 500 }], asked, [mat("m", { priceCents: 0 })])).toBeNull();
  });
});

describe("the work's name", () => {
  const ru = (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) => translate("ru", k, p);
  it("by its attributes, never «st 1»", () => {
    expect(workLabel(work("Gutter install · st 1", { attributes: { work: "install", story: "1" } }), ru)).toBe("Монтаж gutter · 1 этаж");
    expect(workLabel(mat("m"), ru)).toBeUndefined();
  });
});
