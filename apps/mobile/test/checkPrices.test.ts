/** unit:checkPrices — #5428 «Впишите цены»: an example is no price, what a row is, what «Сохранить» writes, the way to an estimate and back. */
import { describe, expect, it, vi } from "vitest";
import { catalogPrice, computeGutterParts, type CustomLine } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "../src/data/types";
import { checkExample, checkFilled, checkLocked, checkNext, checkPlan, checkRows, pricesWay, syncPriced, type Asked } from "../src/features/checkPrices";
import { linesFromCatalog, mayForce, sendIssues } from "../src/features/estimateDoc";
import { exampleLine } from "../src/features/sendEstimate";
import { linesFromParts, measurementTotal, resyncLines } from "../src/modules/gutters/estimate";
import { founderSwaps } from "../src/modules/gutters/founderPrices";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { exampleItem, itemExample, ownCatalog } from "../src/modules/gutters/prices/makeMissing";
import { workLabel } from "../src/modules/gutters/prices/workLabel";
import { toRulesOverride } from "../src/modules/gutters/settings";
import { translate } from "../src/i18n/translate";
import gutters from "../src/modules/gutters/module";
import { registerModule } from "../src/modules/registry";

registerModule(gutters);
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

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

describe("an old draft on an example price (#5428 п.2)", () => {
  const line = { id: "a", name: "Gutter", group: "material", quantity: "10", unit: "ft", unitPriceCents: 193, catalogItemId: "m", source: { module: "gutters", key: "k", testPrice: true, priceCents: 193 } } as unknown as CustomLine;
  const doc = { options: [{ id: "o", name: "A", lines: [line] }] } as unknown as EstimateDoc;
  const attributes = { part: "gutter" };
  it("the send is closed, «Всё равно» too; the price stays in the line", () => {
    const i = sendIssues(doc, { example: exampleLine({ catalog: [mat("m", { attributes })] }) });
    expect(i.testPrice).toHaveLength(1);
    expect(mayForce(i)).toBe(false);
    expect(doc.options[0]!.lines[0]!.unitPriceCents).toBe(193);
  });
  it("the company's own since (written, or `samplesOk`) — goes; typed into the line by hand — goes", () => {
    const own = exampleLine({ catalog: [mat("m", { attributes, placeholder: false })] });
    expect(sendIssues(doc, { example: own }).testPrice).toEqual([]);
    const kept = exampleLine({ catalog: [mat("m", { attributes })], company: { modules: { gutters: { settings: { samplesOk: ["m"] } } } } as never });
    expect(sendIssues(doc, { example: kept }).testPrice).toEqual([]);
    const typed = { options: [{ id: "o", name: "A", lines: [{ ...line, unitPriceCents: 500 }] }] } as unknown as EstimateDoc;
    expect(sendIssues(typed, { example: exampleLine({ catalog: [mat("m", { attributes })] }) }).testPrice).toEqual([]);
  });
  it("«Обновить смету» does not erase it", () => {
    const fresh = { ...line, id: "b", unitPriceCents: 0, source: { module: "gutters", key: "k", qty: "10", priceCents: 0, name: "Gutter", noPrice: true } } as never;
    const old = { ...line, source: { ...(line.source as object), qty: "10", name: "Gutter" } } as never;
    expect(resyncLines([old], [fresh])[0]).toMatchObject({ unitPriceCents: 193, source: { testPrice: true, priceCents: 193 } });
  });
});

describe("#5440: the company's prices stay as they are; a new company gets examples only", () => {
  const C = "co-5440";
  const name = (p: { key: string }) => p.key;
  let n = 0;
  const uid = () => `u${++n}`;
  const parts = computeGutterParts(sampleJob({}), toRulesOverride({})).parts;
  // the company's list: everything written (`placeholder: false`), one material left as a sample and accepted (`samplesOk`)
  const written = missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((x, i): CatalogItem => ({ ...x, placeholder: false, priceCents: 500 + i, ...(x.kind === "material" ? { costCents: 400 + i, vendorTaxBps: 0, markupBps: 2500 } : {}) }));
  const priced = linesFromParts(parts, written, name, uid);
  const kept = priced.find((l) => l.group === "material")!.catalogItemId!;
  const list = written.map((x) => (x.id === kept ? { ...x, placeholder: true } : x));
  const settings = { samplesOk: [kept] };
  const shape = (ls: typeof priced) => ls.map((l) => [l.catalogItemId, l.quantity, l.unitPriceCents, l.unitCostCents, l.source!.noPrice, l.source!.testPrice]);
  const total = (ls: typeof priced) => ls.reduce((s, l) => s + Math.round(Number(l.quantity) * l.unitPriceCents), 0);
  it("prices, costs and the sum are the same; «Впишите цены» does not ask", () => {
    const after = linesFromParts(parts, ownCatalog(list, settings), name, uid);
    // the kept sample's cost stays unknown, as it was before (#5146); every other number is the company's
    const before = priced.map((l) => (l.catalogItemId === kept ? { ...l, unitCostCents: undefined } : l));
    expect(shape(after)).toEqual(shape(before));
    expect(total(after)).toBe(total(priced));
    expect(measurementTotal(parts, ownCatalog(list, settings)).noPrice).toBe(0);
    expect(list.filter((x) => exampleItem(x, settings))).toEqual([]);
    expect(founderSwaps(ownCatalog(list, settings)).n).toBe(0);
  });
  it("a new company with an empty list: every line without a price", () => {
    const made = missingItems(C, [...materialRows({}), ...laborRows()], [], name);
    const lines = linesFromParts(parts, made, name, uid);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.unitPriceCents === 0 && l.unitCostCents === undefined && l.source!.noPrice)).toBe(true);
    expect(linesFromParts(parts, [], name, uid).every((l) => l.unitPriceCents === 0 && l.source!.noPrice)).toBe(true);
  });
});

describe("the named examples (#5457)", () => {
  it("rain chain, downspout strap, splash guard, corner cut, guard installation", () => {
    const of = (attributes: Record<string, string>) => itemExample({ attributes });
    expect([of({ part: "rain_chain" }), of({ part: "ds_strap" }), of({ part: "splash_guard" }), of({ work: "corner_cut" }), of({ work: "guard_install" }), of({ part: "gutter" })]).toEqual([4000, 200, 1200, 2000, 200, undefined]);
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

