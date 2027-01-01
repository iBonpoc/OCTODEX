/**
 * #537 (founder 18.12, answer А; spec 33-gutters-estimate П23.8г): the price list changed, the drawing did not — a DRAFT estimate of the
 * measurement says how many lines the price list prices otherwise now, and «Обновить цены» puts the new prices on the module's lines
 * nobody priced by hand. Quantities, hand prices, own lines, «gone» lines stay; a sent or signed estimate is never touched; a changed
 * drawing says «Замер изменился» instead (its «Обновить» takes the new prices too).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { DEFAULT_TAX, GUTTER_PARTS_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import { resyncLines, type ModuleLine } from "../src/modules/gutters/estimate";
import { sendIssues } from "../src/features/estimateDoc";
import { pricesNowOf, repriceRun, repricedDoc, stalePriceCount } from "../src/modules/gutters/estimateLink";
import { markUndo } from "../src/data/undo";
import gutters from "../src/modules/gutters/module";
import { laborRows, materialRows, missingItems, testPriceCents } from "../src/modules/gutters/prices";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
const M = "m1";
const list = (cents: number): CatalogItem[] =>
  missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: cents, ...(it.kind === "material" ? { costCents: cents, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const elements = [{ id: "x", measurementId: M, kind: "run", geom: { a: [0, 0], b: [240, 0] }, attrs: {} }];
const data = (status: "ready" | "draft" = "ready") => ({ gutters: { measurements: [{ id: M, status, leadId: "l1", propertyId: null }], elements } });
// the estimate as «Смета» wrote it with the OLD price list ($12.34), the parts version of now
const oldLines = (): ModuleLine[] =>
  [...pricesNowOf({ moduleData: data() as never, catalog: list(1234) }, M).values()].map((l, i) => ({ ...l, id: `l${i}`, source: { ...l.source, engineVersion: GUTTER_PARTS_VERSION } }));
const est = (lines: readonly (ModuleLine | CustomLine)[], status: Estimate["status"] = "draft"): Estimate =>
  ({ id: "e1", status, customerId: "c1", doc: { options: [{ id: "o1", name: "O", lines: lines as CustomLine[] }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } } as EstimateDoc }) as unknown as Estimate;
const dbOf = (e: Estimate, cents: number, status: "ready" | "draft" = "ready") => ({ customers: [], properties: [], leads: [{ id: "l1", customerId: e.customerId, propertyId: e.propertyId }], estimates: [e], moduleData: data(status), catalog: list(cents) }) as never;

describe("«Обновить цены» on a draft from a drawing (#537)", () => {
  it("С1: the price list changed: the draft says how many lines, «Обновить цены» puts the new prices, quantities stay", () => {
    const ls = oldLines();
    expect(ls.length).toBeGreaterThan(2);
    const e = est(ls);
    const db = dbOf(e, 2000);
    expect(stalePriceCount(db, e)).toBe(ls.length);
    const d = repricedDoc(db, e)!;
    const out = d.options[0]!.lines as unknown as ModuleLine[];
    for (const l of out) {
      expect(l.unitPriceCents).toBe(2000);
      expect(l.source!.priceCents).toBe(2000); // the module's price now: the next update knows it is not a hand price
      expect(String(l.quantity)).toBe(String(ls.find((x) => x.id === l.id)!.quantity));
    }
    // nothing more to say after it
    expect(stalePriceCount(dbOf(est(out), 2000), est(out))).toBe(0);
  });

  it("С2: a price typed by hand, an own line and a «gone» line stay as they are", () => {
    const ls = oldLines();
    const hand = { ...ls[0]!, unitPriceCents: 9999 };
    const gone = { ...ls[1]!, source: { ...ls[1]!.source!, gone: true as const } };
    const own = { id: "own", name: "Haul away", group: "service" as const, quantity: "1", unit: "ea", unitPriceCents: 5000 };
    const e = est([hand, gone, ...ls.slice(2), own]);
    const db = dbOf(e, 2000);
    expect(stalePriceCount(db, e)).toBe(ls.length - 2);
    const out = repricedDoc(db, e)!.options[0]!.lines;
    expect(out.find((l) => l.id === hand.id)!.unitPriceCents).toBe(9999);
    expect(out.find((l) => l.id === gone.id)!.unitPriceCents).toBe(1234);
    expect(out.find((l) => l.id === "own")).toEqual(own);
  });

  it("#5571: a line hidden from the client at $0 stays at $0 and hidden when the list has a price for it now; shown, it takes the price", () => {
    const ls = oldLines();
    const free = { ...ls[0]!, unitPriceCents: 0, clientVisible: false as const, source: { ...ls[0]!.source!, priceCents: 0 } };
    // «Обновить цены»
    const e = est([free, ...ls.slice(1)]), db = dbOf(e, 2000);
    const once = repricedDoc(db, e)!, kept = once.options[0]!.lines[0]!;
    expect(kept).toEqual({ ...free, unitCostCents: kept.unitCostCents, source: { ...kept.source } });
    expect([kept.unitPriceCents, kept.clientVisible, kept.source!.priceCents]).toEqual([0, false, 0]);
    // nothing more to say after it
    expect(repricedDoc(dbOf(est(once.options[0]!.lines), 2000), est(once.options[0]!.lines))).toBeNull();
    // the count of the drawing anew
    const next = [...pricesNowOf({ moduleData: data() as never, catalog: list(2000) }, M).values()];
    const synced = resyncLines([free, ...ls.slice(1)], next, () => false, list(2000));
    const at = (id: string) => synced.find((l) => l.id === id)!;
    expect([at(free.id).unitPriceCents, at(free.id).clientVisible, at(free.id).source!.priceCents]).toEqual([0, false, 0]);
    expect(at(ls[1]!.id).unitPriceCents).toBe(2000);
    // shown: the next count gives it the price
    const { clientVisible: _v, ...seen } = at(free.id);
    expect(resyncLines([seen], next, () => false, list(2000)).find((l) => l.id === free.id)!.unitPriceCents).toBe(2000);
  });

  it("#5571: a hidden line of «нет цены» waits for nothing when the list has its price: the estimate goes out; shown before the count, it is «нет цены» again", () => {
    const ls = oldLines();
    const bare = { ...ls[0]!, unitPriceCents: 0, clientVisible: false as const, source: { ...ls[0]!.source!, priceCents: 0, noPrice: true as const } };
    const db = dbOf(est([bare, ...ls.slice(1)]), 2000);
    const byButton = repricedDoc(db, est([bare, ...ls.slice(1)]))!.options[0]!.lines;
    const byCount = resyncLines([bare, ...ls.slice(1)], [...pricesNowOf({ moduleData: data() as never, catalog: list(2000) }, M).values()], () => false, list(2000)) as CustomLine[];
    for (const lines of [byButton, byCount]) {
      const doc = est(lines).doc!, l = lines.find((x) => x.id === bare.id)!;
      expect([l.unitPriceCents, l.clientVisible]).toEqual([0, false]);
      expect(sendIssues(doc).noPrice).toEqual([]);
      const { clientVisible: _v, ...seen } = l;
      expect(sendIssues(est([seen]).doc!).noPrice.map((x) => x.lineId)).toEqual([bare.id]);
      // the next count gives it the price, the mark goes
      const got = repricedDoc(dbOf(est([seen]), 2000), est([seen]))!.options[0]!.lines[0]!;
      expect([got.unitPriceCents, (got.source as { free?: true }).free]).toEqual([2000, undefined]);
      expect(sendIssues(est([got]).doc!).noPrice).toEqual([]);
    }
  });

  it("С3: a sent or signed estimate is never repriced", () => {
    for (const status of ["sent", "approved"] as const) {
      const e = est(oldLines(), status);
      expect(stalePriceCount(dbOf(e, 2000), e), status).toBe(0);
      expect(repricedDoc(dbOf(e, 2000), e), status).toBeNull();
    }
  });

  it("С4: the drawing changed — no word on prices («Замер изменился» says it; its «Обновить» takes the new prices)", () => {
    const e = est(oldLines());
    expect(stalePriceCount(dbOf(e, 2000, "draft"), e)).toBe(0);
  });

  it("С5: the same prices — nothing to say, nothing written", () => {
    const e = est(oldLines());
    expect(stalePriceCount(dbOf(e, 1234), e)).toBe(0);
    expect(repricedDoc(dbOf(e, 1234), e)).toBeNull();
  });

  it("С1: the press reads the store of now: saves the repriced draft and gives its «Вернуть»; nothing to change — said, nothing saved", () => {
    const e = est(oldLines());
    const saved: { doc: EstimateDoc }[] = [];
    const undo = markUndo(() => true);
    const store = { db: dbOf(e, 2000), saveEstimate: (x: { doc: EstimateDoc }) => (saved.push(x), undo) } as never;
    expect(repriceRun("e1")(store)).toEqual({ saidKey: "mod.gutters.est.pricesDone", undo });
    expect((saved[0]!.doc.options[0]!.lines[0] as ModuleLine).unitPriceCents).toBe(2000);
    const same = { db: dbOf(e, 1234), saveEstimate: () => { throw new Error("no save"); } } as never;
    expect(repriceRun("e1")(same)).toEqual({ refusedKey: "mod.gutters.est.pricesNone" });
  });

});

describe("«Обновить цены» — the marks a line carries (code review #537)", () => {
  const linesWith = (cat: CatalogItem[]): ModuleLine[] =>
    [...pricesNowOf({ moduleData: data() as never, catalog: cat }, M).values()].map((l, i) => ({ ...l, id: `l${i}`, source: { ...l.source, engineVersion: GUTTER_PARTS_VERSION } }));

  it("С1: «нет цены» → the list has the item now: the price, the item and no «нет цены»", () => {
    const ls = linesWith([]);
    expect(ls.every((l) => l.source!.noPrice && l.unitPriceCents === 0 && !l.catalogItemId)).toBe(true);
    const e = est(ls);
    const out = repricedDoc(dbOf(e, 2000), e)!.options[0]!.lines as unknown as ModuleLine[];
    for (const l of out) {
      expect(l.unitPriceCents).toBe(2000);
      expect(l.source!.noPrice).toBeUndefined();
      expect(l.catalogItemId).toBeTruthy();
    }
  });

  it("С1: a sample price of the list (placeholder) keeps its «тестовая» mark; the cost of now goes with the price", () => {
    const e = est(oldLines());
    const sample = { ...(dbOf(e, 2000) as { catalog: CatalogItem[] }), catalog: list(2000).map((it) => ({ ...it, placeholder: true })) };
    const out = repricedDoc({ ...(dbOf(e, 2000) as object), catalog: sample.catalog } as never, e)!.options[0]!.lines as unknown as ModuleLine[];
    // #5470: the fabrication has a line only by the company's own price — a sample reprices nothing
    expect(out.filter((l) => !l.source!.key.includes("work=fabricate")).every((l) => l.source!.testPrice)).toBe(true);
    const mat = (repricedDoc(dbOf(e, 2000), e)!.options[0]!.lines as unknown as ModuleLine[]).find((l) => l.unitCostCents !== undefined);
    expect(mat?.unitCostCents).toBe(2000);
  });

  it("С1: the list gives no costs (who does not see them): the line keeps its own cost", () => {
    const ls = oldLines().map((l) => ({ ...l, unitCostCents: 777 }));
    const e = est(ls);
    const noCosts = list(2000).map(({ costCents: _c, ...it }) => ({ ...it, kind: "service" as const }));
    const out = repricedDoc({ estimates: [e], moduleData: data(), catalog: noCosts } as never, e);
    for (const l of (out?.options[0]!.lines ?? []) as unknown as ModuleLine[]) expect(l.unitCostCents).toBe(777);
  });

  it("С1: the colour of the line is the item's of now (the supplier order reads it)", () => {
    const ls = oldLines().map((l) => ({ ...l, source: { ...l.source!, variant: { attr: "color", value: "brown" } } }));
    const e = est(ls);
    const now = pricesNowOf(dbOf(e, 2000) as never, M);
    const out = repricedDoc(dbOf(e, 2000), e)!.options[0]!.lines as unknown as ModuleLine[];
    for (const l of out) expect(l.source!.variant).toEqual(now.get(l.source!.key)!.source.variant);
  });

  it("an older parts rule that would change nothing here (#1776: no «Расчёт изменился») — the prices are said", () => {
    const ls = oldLines().map((l) => ({ ...l, source: { ...l.source!, engineVersion: "0.0.1" } }));
    const e = est(ls);
    const notes = gutters.estimateNotes!(e, { ...(dbOf(e, 2000) as object), company: { modules: {} } } as never, undefined);
    expect(notes.map((x) => x.id)).toEqual(["prices"]);
    expect(stalePriceCount(dbOf(e, 2000), e)).toBe(ls.length);
  });

  it("the tech: refused, nothing written (he sets no prices)", () => {
    const e = est(oldLines());
    const store = { role: "tech", db: dbOf(e, 2000), saveEstimate: () => { throw new Error("no save"); } } as never;
    expect(repriceRun("e1")(store)).toEqual({ refusedKey: "mod.gutters.est.pricesTech" });
  });

  it("the module's notes: «Цены в прайсе изменились» with its in-place button; a changed drawing — only «Замер изменился»", () => {
    const e = est(oldLines());
    const notes = gutters.estimateNotes!(e, { ...(dbOf(e, 2000) as object), company: { modules: {} } } as never, undefined);
    const n = notes.find((x) => x.id === "prices");
    expect(n?.run?.id).toBe("prices-update");
    expect(n?.action).toBeUndefined();
    const changed = gutters.estimateNotes!(e, { ...(dbOf(e, 2000, "draft") as object), company: { modules: {} } } as never, undefined);
    expect(changed.map((x) => x.id)).toEqual(["stale"]);
  });
});

describe("#5146 «Обновить цены»: a made-up cost of an older build", () => {
  it("цена стала другой, позиция всё ещё образец — выдуманная себестоимость уходит, вписанная в строку остаётся", () => {
    // every material is a sample made by an older build: its cost $10, the company's 15 % — $11.50 now; the draft was written at $10
    const catalog = list(1000).map((x) => (x.kind === "material" ? { ...x, placeholder: true, markupBps: 1500 } : x));
    const now = [...pricesNowOf({ moduleData: data() as never, catalog }, M).values()].filter((l) => l.group === "material");
    expect(now.length).toBeGreaterThan(1);
    const lines = now.map((l, i) => ({ ...l, id: `l${i}`, unitPriceCents: 1000, unitCostCents: i ? 1000 : 444, source: { ...l.source, priceCents: 1000, engineVersion: GUTTER_PARTS_VERSION } }));
    const e = est(lines);
    const out = repricedDoc({ estimates: [e], moduleData: data(), catalog } as never, e)!.options[0]!.lines;
    expect(out.map((l) => l.unitPriceCents)).toEqual(lines.map(() => 1150));
    expect(out.map((l) => l.unitCostCents)).toEqual(lines.map((_, i) => (i ? undefined : 444)));
  });
  it("позиция уже очищена в базе: выдуманная сумма уходит по цене-образцу детали, вписанная остаётся", () => {
    // the items as migration 20261226180000 leaves them: a sample with no cost; the draft has the old sample price and the made-up cost
    const catalog = list(2000).map((x) => (x.kind === "material" ? { ...x, placeholder: true, costCents: undefined, priceCents: 2000 } : x));
    const now = [...pricesNowOf({ moduleData: data() as never, catalog }, M).values()].filter((l) => l.group === "material");
    const sample = (l: (typeof now)[number]) => testPriceCents({ section: l.source.section as never, unit: l.unit as never, attrs: catalog.find((x) => x.id === l.catalogItemId)!.attributes });
    const paid = now.filter((l) => sample(l) > 0);
    expect(paid.length).toBeGreaterThan(1);
    const lines = paid.map((l, i) => ({ ...l, id: `l${i}`, unitPriceCents: 1000, unitCostCents: i ? sample(l) : 444, source: { ...l.source, priceCents: 1000, engineVersion: GUTTER_PARTS_VERSION } }));
    const e = est(lines);
    const out = repricedDoc({ estimates: [e], moduleData: data(), catalog } as never, e)!.options[0]!.lines;
    expect(out.map((l) => l.unitCostCents)).toEqual(lines.map((_, i) => (i ? undefined : 444)));
  });
});
