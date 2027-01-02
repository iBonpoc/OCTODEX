/**
 * #5569 (founder 31.12: «сохранено, но все равно не исчезает вот это вот себестоимость»): an item of the price list changed while the estimate is open —
 * its lines take the cost (none, or the list's) and the price nobody typed; what was typed by hand stays. An ordinary line and a measurement's alike.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import { costUnknown, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, DB, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { catalogUnitCost, catalogUnitPrice, linesFromCatalog, newDoc, newLine } from "../src/features/estimateDoc";
import { applyPatch } from "../src/features/estimateRows";
import { isDeviceKey } from "../src/features/deleteAccount";
import { DRAFT_DAYS, draftsKey } from "../src/features/estimateDraft";
import { cleanTrips, MAX_TRIPS, tripOf, tripsKey, withTrip } from "../src/features/estimate/catalogTrips";
import { itemMoney, putTakenBack, takeFromCatalog } from "../src/features/estimate/fromCatalogNow";
import gutters from "../src/modules/gutters/module";
import { fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { type ModuleLine } from "../src/modules/gutters/estimate";
import { pricesNowOf } from "../src/modules/gutters/estimateLink";
import { laborRows, materialRows, missingItems } from "../src/modules/gutters/prices";
import { catalogLineOf, registerModule } from "../src/modules/registry";

registerModule(gutters);

const item = (id: string, x: Partial<CatalogItem>): CatalogItem => ({ id, kind: "labor", name: id, unit: "ea", priceCents: 0, ...x });
const docOf = (...options: CustomLine[][]): EstimateDoc => ({ ...newDoc(), options: options.map((lines, i) => ({ id: `o${i}`, name: `o${i}`, lines })) });
const all = (d: EstimateDoc) => d.options.flatMap((o) => o.lines);
/** the person went from the estimate to the item `a`; now it is `b` (null — deleted) */
const go = (doc: EstimateDoc, a: CatalogItem, b: CatalogItem | null, x: { history?: CostHistoryEntry[]; typing?: string } = {}) =>
  takeFromCatalog(doc, {
    visited: [itemMoney(a)],
    catalog: b ? [b] : [], history: x.history, module: () => undefined, typing: (id) => id === x.typing,
  });

describe("an ordinary line of the price list", () => {
  const work = item("w", { priceCents: 6500 });
  const of = (it: CatalogItem, patch: Partial<CustomLine> = {}): CustomLine => ({ ...linesFromCatalog(it, [it])[0]!, ...patch });

  it("no cost, one is written into the list — the line has it, «себестоимость не вписана» goes; $0 is a cost too", () => {
    for (const costCents of [1, 0]) {
      const l = of(work);
      expect(costUnknown(l)).toBe(true);
      const r = all(go(docOf([l]), work, { ...work, costCents })!.doc)[0]!;
      expect(r).toEqual({ ...l, unitCostCents: costCents });
      expect(costUnknown(r)).toBe(false);
    }
  });
  it("the price typed by hand stays, the cost comes", () => {
    const r = all(go(docOf([of(work, { unitPriceCents: 9900 })]), work, { ...work, priceCents: 7000, costCents: 3000 })!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([9900, 3000]);
  });
  it("the cost typed by hand stays, the price of the list moves; both typed — nothing", () => {
    const priced = { ...work, costCents: 3000 }, dear = { ...work, priceCents: 7000, costCents: 3500 };
    const r = all(go(docOf([of(priced, { unitCostCents: 4242 })]), priced, dear)!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([7000, 4242]);
    expect(go(docOf([of(priced, { unitCostCents: 4242, unitPriceCents: 1 })]), priced, dear)).toBeNull();
  });
  it("a material: the cost with the supplier's tax, the price with the markup — as a line picked from the list now", () => {
    const a = item("m", { kind: "material", costCents: 1000, vendorTaxBps: 0, markupBps: 3000 });
    const b = { ...a, costCents: 2000, vendorTaxBps: 1025, markupBps: 5000 };
    const l = of(a), r = all(go(docOf([l]), a, b)!.doc)[0]!;
    expect(r).toEqual({ ...l, unitCostCents: 2205, unitPriceCents: catalogUnitPrice(b) });
    expect(r.unitPriceCents).toBe(linesFromCatalog(b, [b])[0]!.unitPriceCents);
  });
  it("every option, both lines of one item; other lines and quantities — the same objects", () => {
    const own = newLine("service", { name: "own", unitPriceCents: 100 });
    const doc = docOf([of(work, { id: "a" }), of(work, { id: "b", quantity: "7" }), own], [of(work, { id: "c" })]);
    const r = go(doc, work, { ...work, costCents: 5 })!;
    expect(all(r.doc).map((l) => l.unitCostCents)).toEqual([5, 5, undefined, 5]);
    expect(all(r.doc)[1]!.quantity).toBe("7");
    expect(all(r.doc)[2]).toBe(own);
    expect(r.lines).toHaveLength(3);
  });
  it("the item deleted, its cost or price cleared, another unit, not a number typed in the line — nothing is wiped or taken", () => {
    const priced = { ...work, costCents: 3000 }, l = of(priced);
    expect(go(docOf([l]), priced, null)).toBeNull();
    expect(go(docOf([l]), priced, { ...priced, costCents: undefined })).toBeNull();
    expect(go(docOf([l]), priced, { ...priced, priceCents: 0 })).toBeNull();
    expect(go(docOf([l]), priced, { ...priced, unit: "ft", costCents: 100 })).toBeNull();
    expect(go(docOf([of(priced, { unit: "ft" })]), priced, { ...priced, costCents: 100 })).toBeNull();
    expect(go(docOf([l]), priced, { ...priced, costCents: 1 }, { typing: l.id })).toBeNull();
  });
  it("nothing changed in the list and the line is as the list — nothing; the line is older than the list — it takes what there is", () => {
    const now = { ...work, costCents: 1 };
    expect(go(docOf([of(now)]), now, now)).toBeNull();
    expect(all(go(docOf([of(work)]), now, now)!.doc)[0]!.unitCostCents).toBe(1);
    // the sum the item cost before the one it had then
    const old = of(work, { unitCostCents: 900 }), h: CostHistoryEntry = { id: "h", itemId: "w", costCents: 900, source: "manual", at: "" };
    expect(go(docOf([old]), now, { ...now, costCents: 2 })).toBeNull();
    expect(all(go(docOf([old]), now, { ...now, costCents: 2 }, { history: [h] })!.doc)[0]!.unitCostCents).toBe(2);
  });
  it("only looked, the price's history is on the phone: the line of the older price keeps it (#5461's way is another); the cost comes; the price changed on the way — it is taken", () => {
    const now = { ...work, priceCents: 7000, costCents: 3000 }, old = of(work, { unitCostCents: 2000 });
    const h: CostHistoryEntry = { id: "h", itemId: "w", costCents: 2000, source: "manual", at: "" };
    const r = all(go(docOf([old]), now, now, { history: [h] })!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([6500, 3000]);
    // a material: its price of before is found by the history of its cost
    const m = item("m", { kind: "material", costCents: 1000, vendorTaxBps: 0, markupBps: 3000 }), dear = { ...m, costCents: 2000 };
    const mh: CostHistoryEntry = { id: "h", itemId: "m", costCents: 1000, vendorTaxBps: 0, source: "manual", at: "" };
    const looked = all(go(docOf([of(m)]), dear, dear, { history: [mh] })!.doc)[0]!;
    expect([looked.unitPriceCents, looked.unitCostCents]).toEqual([1300, 2000]);
    const more = all(go(docOf([of(m)]), dear, { ...m, costCents: 3000 }, { history: [mh] })!.doc)[0]!;
    expect([more.unitPriceCents, more.unitCostCents]).toEqual([3900, 3000]);
  });
  it("only the items the person went to: another one changed meanwhile (another phone) — its line is the same object; nowhere — nothing", () => {
    const other = item("x", { priceCents: 100 }), doc = docOf([of(work), of(other)]);
    const catalog = [{ ...work, costCents: 1 }, { ...other, priceCents: 200, costCents: 50 }];
    const r = takeFromCatalog(doc, { visited: [itemMoney(work)], catalog, module: () => undefined })!;
    expect(all(r.doc)[0]!.unitCostCents).toBe(1);
    expect(all(r.doc)[1]).toBe(all(doc)[1]);
    expect(takeFromCatalog(doc, { visited: [], catalog, module: () => undefined })).toBeNull();
  });
  it("an expense hidden from the client takes a price — shown again (a hidden line has none); «Вернуть» hides it back", () => {
    const ads = item("ads", { costCents: 500 }), l = of(ads);
    expect(l.clientVisible).toBe(false);
    const doc = docOf([l]), r = go(doc, ads, { ...ads, priceCents: 900 })!;
    expect(all(r.doc)[0]).toMatchObject({ unitPriceCents: 900, unitCostCents: 500 });
    expect([all(r.doc)[0]!.bundled, r.unhidden]).toEqual([undefined, [l.id]]);
    expect(all(r.doc)[0]!.clientVisible).toBeUndefined();
    expect(putTakenBack(r.doc, r.lines)).toEqual(doc);
  });
  it("«Вернуть»: as it was; a line whose sum was edited since stays, another quantity is kept", () => {
    const doc = docOf([of(work, { id: "a" }), of(work, { id: "b" }), of(work, { id: "c" })]);
    const r = go(doc, work, { ...work, costCents: 5, priceCents: 7000 })!;
    expect(putTakenBack(r.doc, r.lines)).toEqual(doc);
    const later = { ...r.doc, options: r.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.id === "a" ? { ...l, unitCostCents: 77 } : l.id === "b" ? { ...l, quantity: "3" } : l)) })) };
    const back = all(putTakenBack(later, r.lines));
    expect(back.map((l) => [l.unitPriceCents, l.unitCostCents, l.quantity])).toEqual([[7000, 77, "1"], [6500, undefined, "3"], [6500, undefined, "1"]]);
  });
});

describe("the trips to the price list, kept on the phone beside the drafts (never an edit)", () => {
  const w = itemMoney(item("w", { priceCents: 1 })), x = itemMoney(item("x", { priceCents: 2 }));
  const now = Date.parse("2026-12-31T12:00:00Z");
  it("an item is kept as it was the first time; back in the estimate — the place's trip goes, the others stay", () => {
    let l = withTrip([], "edit|a", w, now);
    l = withTrip(l, "edit|a", { ...w, priceCents: 9 }, now);
    l = withTrip(withTrip(l, "edit|a", x, now), "edit|b", x, now);
    expect(tripOf(l, "edit|a", now)).toEqual([w, x]);
    expect(tripOf(l, null, now)).toEqual([]);
    l = withTrip(l, "edit|a", null, now);
    expect([tripOf(l, "edit|a", now), tripOf(l, "edit|b", now)]).toEqual([[], [x]]);
    expect(withTrip(l, "edit|a", null, now)).toBe(l);
  });
  it("one list per person and company, gone with the account", () => {
    expect(tripsKey(draftsKey(true, "c1", "u1")!)).toBe("octo.trips.v1.c1.u1");
    expect(isDeviceKey(tripsKey(draftsKey(false)!))).toBe(true);
  });
  it("older than the drafts are kept — not read, and going again says how the item is now", () => {
    const day = 86_400_000, l = withTrip([], "edit|a", w, now);
    expect(tripOf(l, "edit|a", now + (DRAFT_DAYS - 1) * day)).toEqual([w]);
    expect(tripOf(l, "edit|a", now + (DRAFT_DAYS + 1) * day)).toEqual([]);
    expect(tripOf(withTrip(l, "edit|a", { ...w, priceCents: 9 }, now + (DRAFT_DAYS + 1) * day), "edit|a", now + (DRAFT_DAYS + 1) * day)).toEqual([{ ...w, priceCents: 9 }]);
  });
  it("an old one goes, no more than the limit; a broken record is dropped alone", () => {
    expect(withTrip(withTrip([], "old", w, now - 31 * 86_400_000), "new", w, now).map((t) => t.ctx)).toEqual(["new"]);
    let l = withTrip([], "0", w, now);
    for (let i = 1; i < MAX_TRIPS + 3; i++) l = withTrip(l, `${i}`, w, now);
    expect(l).toHaveLength(MAX_TRIPS);
    expect(tripOf(l, `${MAX_TRIPS + 2}`, now)).toEqual([w]);
    const good = { ctx: "a", at: new Date(now).toISOString(), items: [w] };
    expect(cleanTrips([null, { ctx: 1 }, { ...good, items: [{ id: 1 }] }, { ...good, items: [w, null] }])).toEqual([good]);
    expect(cleanTrips({})).toEqual([]);
  });
});

describe("a line of a measurement (Gutters)", () => {
  const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
  const seed = makeSeed();
  const elements = toElements(fromElements([
    { id: "r", measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: { story: 1 } },
    { id: "d", measurementId: "m1", kind: "downspout", geom: { runId: "r", atIn: 60 }, attrs: {} },
  ] as never) as never, "m1");
  const base = missingItems("11111111-1111-4111-8111-111111111111", [...materialRows({}), ...laborRows()], [], name)
    .map((it): CatalogItem => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0, markupBps: 0 } : {}) }));
  const dbOf = (catalog: CatalogItem[]) => ({ ...seed, catalog, moduleData: { gutters: { measurements: [{ id: "m1", label: null, status: "ready", propertyId: null, leadId: null }], elements } } }) as unknown as DB;
  const db0 = dbOf(base);
  const written = [...pricesNowOf(db0, "m1").values()].map((l, i) => {
    const line = { ...l, id: `l${i}` } as ModuleLine;
    return (l.unitCostCents === undefined ? line : { ...line, source: { ...line.source!, listed: true } }) as CustomLine;
  });
  const labor = written.find((l) => l.group !== "material" && l.unitCostCents === undefined)!;
  const material = written.find((l) => l.group === "material" && base.find((c) => c.id === l.catalogItemId)?.attributes?.part === "gutter")!;
  const take = (lines: CustomLine[], id: string, x: Partial<CatalogItem>, more: Partial<DB> = {}) => {
    const before = base.find((c) => c.id === id)!;
    const db = { ...dbOf(base.map((c) => (c.id === id ? { ...c, ...x } : c))), ...more } as DB;
    return takeFromCatalog(docOf(lines), { visited: [itemMoney(before)], catalog: db.catalog, history: db.costHistory, module: (l, was) => catalogLineOf(db, l, was) });
  };

  it("the founder's: a work with no cost, 1 cent in the list — every line of the item has it, marked the list's; the others are the same", () => {
    const r = take(written, labor.catalogItemId!, { costCents: 1 })!;
    for (const [i, l] of all(r.doc).entries()) {
      if (l.catalogItemId !== labor.catalogItemId) expect(l).toBe(written[i]);
      else expect(l).toEqual({ ...written[i], unitCostCents: 1, source: { ...(written[i]!.source as object), listed: true } });
    }
    expect(putTakenBack(r.doc, r.lines)).toEqual(docOf(written));
  });
  it("«Вернуть» when the change was counted twice (each count writes its own marks): as it was, by what the line says, whatever the order of its marks", () => {
    const x = { costCents: 1, priceCents: 5000 };
    const first = take(written, labor.catalogItemId!, x)!, second = take(written, labor.catalogItemId!, x)!;
    expect(putTakenBack(second.doc, first.lines)).toEqual(docOf(written));
    const turned = { ...second.doc, options: second.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.source ? { ...l, source: Object.fromEntries(Object.entries(l.source).reverse()) } : l) as CustomLine) })) };
    expect(putTakenBack(turned, first.lines)).toEqual(docOf(written));
    // the module's marks are others now (its own update came meanwhile): the line stays
    const later = { ...second.doc, options: second.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.catalogItemId === labor.catalogItemId ? { ...l, source: { ...(l.source as object), gone: true } } : l) as CustomLine) })) };
    expect(putTakenBack(later, first.lines)).toEqual(later);
  });
  it("hidden with no price, the list has one now — shown again and said, as an ordinary line; «Вернуть» hides it back; still no price — hidden", () => {
    const l = { ...labor, unitPriceCents: 0, clientVisible: false, source: { ...(labor.source as object), priceCents: 0 } } as CustomLine;
    const r = take([l], labor.catalogItemId!, { costCents: 7, priceCents: 5000 })!, now = all(r.doc)[0]!;
    expect([now.unitPriceCents, now.unitCostCents, "clientVisible" in now, "bundled" in now]).toEqual([5000, 7, false, false]);
    expect(r.unhidden).toEqual([l.id]);
    expect(putTakenBack(r.doc, r.lines)).toEqual(docOf([l]));
    const none = take([l], labor.catalogItemId!, { costCents: 7, priceCents: 0 })!;
    expect([all(none.doc)[0]!.clientVisible, all(none.doc)[0]!.bundled, none.unhidden]).toEqual([false, undefined, []]);
  });
  it("the price typed by hand stays and the cost comes; $0 too", () => {
    for (const costCents of [1, 0]) {
      const r = all(take([{ ...labor, unitPriceCents: 9999 }], labor.catalogItemId!, { costCents, priceCents: 5000 })!.doc)[0]!;
      expect([r.unitPriceCents, r.unitCostCents, (r.source as { listed?: boolean }).listed]).toEqual([9999, costCents, true]);
      expect((r.source as { priceCents: number }).priceCents).toBe(1234);
    }
  });
  it("a hand price and the list's cost of before: it follows the list", () => {
    const r = all(take([{ ...material, unitPriceCents: 9999 }], material.catalogItemId!, { costCents: 2000 })!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([9999, 2000]);
  });
  it("a material: the price and the cost of the list, with tax and markup; the cost typed by hand stays", () => {
    const x = { costCents: 2000, vendorTaxBps: 1025, markupBps: 3000 }, now = { ...base.find((c) => c.id === material.catalogItemId)!, ...x };
    const r = all(take([material], material.catalogItemId!, x)!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([catalogUnitPrice(now), catalogUnitCost(now)]);
    expect((r.source as { priceCents: number }).priceCents).toBe(r.unitPriceCents);
    const own = all(take([applyPatch(material, { unitCostCents: 55 })], material.catalogItemId!, x)!.doc)[0]!;
    expect([own.unitPriceCents, own.unitCostCents]).toEqual([catalogUnitPrice(now), 55]);
  });
  it("a part gone from the measurement, held at version 18, or a price cleared in the list: the price stays, the cost comes", () => {
    const marked = (s: object): CustomLine => ({ ...labor, source: { ...(labor.source as object), ...s } }) as CustomLine;
    for (const l of [marked({ gone: true }), marked({ held: true }), marked({ measurementId: "elsewhere" })]) {
      const r = all(take([l], labor.catalogItemId!, { costCents: 7, priceCents: 5000 })!.doc)[0]!;
      expect([r.unitPriceCents, r.unitCostCents]).toEqual([1234, 7]);
    }
    const r = all(take([labor], labor.catalogItemId!, { costCents: 7, priceCents: 0 })!.doc)[0]!;
    expect([r.unitPriceCents, r.unitCostCents]).toEqual([1234, 7]);
  });
  it("only looked, the history is on the phone: the price is as it was, a measurement's line too (its recount is #5461's); the cost comes", () => {
    const look = (l: CustomLine, x: Partial<CatalogItem>) => {
      const was = { ...base.find((c) => c.id === l.catalogItemId)!, ...x };
      const db = { ...dbOf(base.map((c) => (c.id === was.id ? was : c))), costHistory: [{ id: "h", itemId: was.id, costCents: 1234, vendorTaxBps: 0, source: "manual", at: "" }] } as DB;
      const r = takeFromCatalog(docOf([l]), { visited: [itemMoney(was)], catalog: db.catalog, history: db.costHistory, module: (a, b) => catalogLineOf(db, a, b) });
      return r && all(r.doc)[0]!;
    };
    const m = look(material, { costCents: 2000 })!;
    expect([m.unitPriceCents, m.unitCostCents]).toEqual([material.unitPriceCents, 2000]);
    expect((m.source as { priceCents: number }).priceCents).toBe((material.source as { priceCents: number }).priceCents);
    const w = look(labor, { priceCents: 5000, costCents: 7 })!;
    expect([w.unitPriceCents, w.unitCostCents]).toEqual([1234, 7]);
    expect(look(labor, { priceCents: 5000 })).toBeNull();
  });
  it("no cost in the list — nothing is wiped; a line of a module that says nothing — nothing", () => {
    expect(take([material], material.catalogItemId!, { costCents: undefined, priceCents: 0 })).toBeNull();
    expect(take([{ ...labor, source: { module: "other", key: "x" } } as CustomLine], labor.catalogItemId!, { costCents: 7 })).toBeNull();
  });
});
