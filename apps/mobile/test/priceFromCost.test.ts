/**
 * unit:priceFromCost — #1807 (53-0б-2, spec 53 §5.3б п.4): the server counts a material's price from its cost.
 * - Who does not see our costs reads that price and cannot change it (the field is read-only, the words tell why with no
 *   number); a save keeps the price the phone read.
 * - The office gets one reason in «Требует внимания» per material whose sent price the server replaced: who sent what and
 *   what stayed, the last of 7 days; a tech and who does not see costs — none.
 * - The cloud row: price_from_cost → priceFromCost; catalog_price_recalc → priceRecalc.
 */
import { describe, expect, it } from "vitest";
import { editClean, priceLocked } from "../src/features/catalogEdit";
import { quickChanged, quickPriceItem } from "../src/features/quickPrice";
import { attentionHref, buildAttention, priceRecalcItems, PRICE_RECALC_DAYS } from "../src/features/attention";
import { makeSeed } from "../src/data/seed";
import { ACKED_UNTIL } from "../src/features/attentionSnooze";

import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import type { CatalogItem, DB } from "../src/data/types";

import { registerModule, type ModuleDef } from "../src/modules/registry";

const NOW = Date.parse("2026-11-17T20:00:00Z");
// a module tells two items of one name apart (ModuleDef.apart); the core keeps no trade words
registerModule({ key: "apart_test", apart: (it: CatalogItem) => ({ size: it.attributes?.size ?? "" }) } as unknown as ModuleDef);
const mat = (o: Partial<CatalogItem> = {}): CatalogItem => ({ id: "m1", kind: "material", name: "Coil", unit: "ft", priceCents: 6000, ...o });

describe("unit:priceFromCost — the price counted by the server (#1807)", () => {
  it("locked only for a material counted from the cost, for who does not see our costs", () => {
    expect(priceLocked(mat({ priceFromCost: true }), true)).toBe(true);
    expect(priceLocked(mat({ priceFromCost: true }), false)).toBe(false);
    expect(priceLocked(mat({ priceFromCost: false }), true)).toBe(false);
    expect(priceLocked(mat({}), true)).toBe(false);
    expect(priceLocked(mat({ kind: "labor", priceFromCost: true }), true)).toBe(false);
  });

  it("a save of a locked item keeps the price the phone read (another typed one is not sent)", () => {
    const stored = mat({ priceFromCost: true });
    const edited = { ...stored, name: "Coil white", priceCents: 6500 };
    expect(editClean(edited, [stored], true).priceCents).toBe(6000);
    // not locked (sales on a hand-priced material): the typed price, as before
    const hand = mat({ priceFromCost: false });
    expect(editClean({ ...hand, priceCents: 6500 }, [hand], true).priceCents).toBe(6500);
  });

  it("the quick price sheet: a locked price is no change — no save, no «saved», the sample mark stays (review of 53-0б-2)", () => {
    const stored = mat({ priceFromCost: true, placeholder: true });
    expect(quickChanged(stored, { priceCents: 6500 }, true)).toBe(false);
    expect(quickPriceItem(stored, { priceCents: 6500 }, [stored], true)).toMatchObject({ priceCents: 6000, placeholder: true });
    // not locked: the typed price, as before
    const hand = mat({ priceFromCost: false });
    expect(quickChanged(hand, { priceCents: 6500 }, true)).toBe(true);
  });

  it("the words of the lock tell why, with no number, in every language", () => {
    for (const d of [ru, en, es]) {
      expect(d["price.fromCost.locked"]).toBeTruthy();
      expect(d["price.fromCost.locked"]).not.toMatch(/\d|\$/);
      expect(d["price.fromCost.locked"]).not.toMatch(/не удалось|ошибк|сбой/i);
    }
  });

  const db = (o: Partial<DB> = {}): DB => {
    const s = makeSeed();
    return {
      ...s,
      catalog: [...s.catalog, mat({ priceFromCost: true })],
      members: [...s.members, { id: "u-sam", name: "Sam Sales", initials: "SS", kind: "employee", roles: ["sales"] }],
      priceRecalc: [
        { id: "r1", itemId: "m1", sentCents: 6500, serverCents: 6000, by: "u-sam", at: "2026-11-17T10:00:00Z" },
        { id: "r0", itemId: "m1", sentCents: 6400, serverCents: 6000, by: "u-sam", at: "2026-11-16T10:00:00Z" },
        { id: "r9", itemId: "m1", sentCents: 1, serverCents: 2, at: "2026-11-01T10:00:00Z" },
      ],
      ...o,
    };
  };

  it("one reason per material: the last note of 7 days — who sent what, what stayed; opens the item", () => {
    const items = priceRecalcItems(db(), "director", NOW);
    expect(items).toHaveLength(1);
    const it0 = items[0]!;
    expect(it0).toMatchObject({ id: "recalc-r1", kind: "priceRecalc", refId: "m1", name: "Coil", status: "info", label: "price.recalc.att" });
    expect(it0.params).toMatchObject({ who: "Sam Sales", sent: "$65.00", kept: "$60.00" });
    expect(attentionHref(it0)).toBe("/catalog/m1");
    expect(buildAttention(db(), "director", NOW).some((x) => x.id === "recalc-r1")).toBe(true);
  });

  it("older than 7 days — gone by itself; a sender not in the team — the words without a name", () => {
    expect(priceRecalcItems(db(), "director", NOW + PRICE_RECALC_DAYS * 864e5)).toHaveLength(0);
    const one = priceRecalcItems(db({ priceRecalc: [{ id: "r1", itemId: "m1", sentCents: 6500, serverCents: 6000, at: "2026-11-17T10:00:00Z" }] }), "dispatcher", NOW);
    expect(one[0]!.params.who).toBe("");
  });

  it("a tech, who does not see our costs, no notes, an item gone from the list — no reason", () => {
    expect(priceRecalcItems(db(), "tech", NOW)).toHaveLength(0);
    expect(priceRecalcItems(db({ costsVisible: false }), "sales", NOW)).toHaveLength(0);
    expect(priceRecalcItems(db({ priceRecalc: [] }), "director", NOW)).toHaveLength(0);
    expect(priceRecalcItems(db({ catalog: makeSeed().catalog }), "director", NOW)).toHaveLength(0);
  });

  const note = (o: Partial<NonNullable<DB["priceRecalc"]>[number]> = {}) => ({ id: "r1", itemId: "m1", sentCents: 6500, serverCents: 6000, at: "2026-11-17T10:00:00Z", ...o });
  const withPrice = (priceCents: number) => [...makeSeed().catalog, mat({ priceFromCost: true, priceCents })];

  it("#5505 С1: a difference of one cent is a rounding — no reason; two cents are one", () => {
    expect(priceRecalcItems(db({ priceRecalc: [note({ sentCents: 234, serverCents: 233 })], catalog: withPrice(233) }), "director", NOW)).toHaveLength(0);
    expect(priceRecalcItems(db({ priceRecalc: [note({ sentCents: 235, serverCents: 233 })], catalog: withPrice(233) }), "director", NOW)).toHaveLength(1);
  });

  it("#5505 С2: the price was changed after that — the reason goes by itself", () => {
    expect(priceRecalcItems(db({ catalog: withPrice(257) }), "director", NOW)).toHaveLength(0);
  });

  it("#5505 С3: «Понятно» puts it away for good; a newer note of the same item is a new reason", () => {
    const acked = db({ attentionSnoozes: [{ itemId: "recalc-r1", until: ACKED_UNTIL }] });
    const has = (d: DB, now: number) => buildAttention(d, "director", now).filter((x) => x.kind === "priceRecalc").map((x) => x.id);
    expect(has(acked, NOW)).toEqual([]);
    expect(has(acked, NOW + 5 * 864e5)).toEqual([]);
    expect(has({ ...acked, priceRecalc: [note({ id: "r2", at: "2026-11-17T12:00:00Z" }), ...acked.priceRecalc!] }, NOW)).toEqual(["recalc-r2"]);
  });

  it("#5505 С4: two items of one name are told apart", () => {
    const two = [mat({ id: "m1", name: "Outlet", attributes: { part: "outlet", size: "2x3" } }), mat({ id: "m2", name: "Outlet", attributes: { part: "outlet", size: "3x4" } })];
    const items = priceRecalcItems(db({ catalog: two, priceRecalc: [note(), note({ id: "r2", itemId: "m2" })] }), "director", NOW);
    expect(new Set(items.map((x) => x.name)).size).toBe(2);
    for (const x of items) expect(x.params.name).toBe(x.name);
  });

  it("#5505 С8: an item another took over is not in the price list — no reason", () => {
    const gone = [mat({ priceFromCost: true, attributes: { mergedInto: "m2" } }), mat({ id: "m2" })];
    expect(priceRecalcItems(db({ catalog: gone }), "director", NOW)).toHaveLength(0);
  });

  it("the reason's words in every language, with every place-holder", () => {
    for (const d of [ru, en, es]) {
      for (const p of ["{sent}", "{kept}"]) expect(d["price.recalc.att"]).toContain(p);
      for (const p of ["{who}", "{sent}"]) expect(d["price.recalc.whyWho"]).toContain(p);
      expect(d["price.recalc.why"]).toBeTruthy();
      expect(d["price.recalc.chip"]).toBeTruthy();
    }
  });
});
