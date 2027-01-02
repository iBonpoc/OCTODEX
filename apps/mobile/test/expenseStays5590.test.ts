/**
 * #5590: an expense a person put in the place of a line of the drawing («Заменить») is theirs: no count and no price list takes its item, price, cost, name
 * or description — only the quantity follows the drawing. Its price is $0 as the module's was, so «price as written» says nothing of it.
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { forgotPrice, linesFromCatalog } from "../src/features/estimateDoc";
import { applyPatch, replaceLine, setHidden } from "../src/features/estimateRows";
import { planServices } from "../src/modules/gutters/removalLine";
import { resyncLines, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";

const item = (x: Partial<CatalogItem>): CatalogItem => ({ kind: "service", name: "Ads", unit: "ea", priceCents: 0, ...x }) as CatalogItem;
const ADS = item({ id: "ads", costCents: 5000 }), ADS2 = item({ id: "ads2", name: "Fuel", costCents: 700 }), PAID = item({ id: "paid", name: "Lift", priceCents: 9900, costCents: 4000 });
const PART = item({ id: "part", kind: "material", name: "Splash block", costCents: 1000, priceCents: 1200 });
const catalog = [ADS, ADS2, PAID, PART];
/** the line the module writes for the part: with no price, or at $12.00 */
const part = (qty: string, priced: boolean, x: Partial<LineSource> = {}): ModuleLine => ({
  id: "new", name: "Splash block", group: "material", quantity: qty, unit: "ea", unitPriceCents: priced ? 1200 : 0, ...(priced ? { unitCostCents: 1000, catalogItemId: "part" } : {}), description: "gray",
  source: { module: "gutters", key: "ea|part=splash_block", section: "ds_bottom", qty, priceCents: priced ? 1200 : 0, name: "Splash block", description: "gray", unit: "ea", ...(priced ? { listed: true as const } : { noPrice: true as const }), measurementId: "m1", ...x },
});
const old = (qty = "3"): ModuleLine => ({ ...part(qty, false), id: "a" });
const put = (it: CatalogItem, l: ModuleLine = old()): ModuleLine => replaceLine(l as CustomLine, linesFromCatalog(it, catalog)[0]!) as ModuleLine;
const says = (l: ModuleLine) => [l.id, l.name, String(l.quantity), l.unitPriceCents, l.unitCostCents, l.catalogItemId, l.description, l.clientVisible];
const count = (l: ModuleLine, n: ModuleLine) => { const out = resyncLines([l], [n], undefined, catalog); expect(resyncLines(out, [n], undefined, catalog)).toEqual(out); return out; };

describe("unit:#5590 an expense in the place of a line of the drawing", () => {
  it("the part has no price still, or has one now: the expense stays, its quantity is the drawing's; nothing says «нет цены»", () => {
    for (const priced of [false, true]) for (const qty of ["3", "5"]) {
      const l = put(ADS), out = count(l, part(qty, priced));
      expect(out.map(says), `${priced} ${qty}`).toEqual([["a", "Ads", qty, 0, 5000, "ads", undefined, false]]);
      expect([out[0]!.source!.priceCents, out[0]!.source!.noPrice, forgotPrice(out[0]! as CustomLine, catalog)], `${priced} ${qty}`).toEqual([0, undefined, false]);
    }
  });
  it("shown to the client by the person; with a cost of their own; another expense after it; of the very name of the part — the same", () => {
    const shown = (setHidden([put(ADS) as CustomLine], "a", "show") as ModuleLine[])[0]!;
    expect(count(shown, part("3", true)).map(says)).toEqual([says(shown)]);
    const typed = applyPatch(put(ADS) as CustomLine, { unitCostCents: 6100 }) as ModuleLine;
    expect(count(typed, part("3", true)).map(says)).toEqual([says(typed)]);
    const second = put(ADS2, put(ADS));
    expect(count(second, part("3", true)).map(says)).toEqual([says(second)]);
    const same = put({ ...ADS, name: "Splash block" });
    expect(count(same, part("3", true)).map(says)).toEqual([says(same)]);
  });
  it("its quantity typed by hand stays; the part gone from the drawing — kept and marked, as any line of a person", () => {
    const typed = { ...put(ADS), quantity: "9" };
    expect(count(typed, part("5", true)).map(says)).toEqual([says(typed)]);
    for (const it of [ADS, { ...ADS, name: "Splash block", description: "gray" } as CatalogItem]) {
      const out = resyncLines([put(it)], [], undefined, catalog);
      expect(out.map((l) => [l.catalogItemId, l.source!.gone])).toEqual([["ads", true]]);
    }
  });
  it("a price typed into it — it stays with its item; a thing with a price in the place — as before", () => {
    const priced = applyPatch(put(ADS) as CustomLine, { unitPriceCents: 2500 }) as ModuleLine;
    expect(count(priced, part("3", true)).map(says)).toEqual([says(priced)]);
    const lift = put(PAID);
    expect(count(lift, part("5", true)).map(says)).toEqual([["a", "Lift", "5", 9900, 4000, "paid", lift.description, undefined]]);
  });
  it("replaced again by the part's own item: an ordinary line — it takes the price of the list", () => {
    const back = { ...put(ADS), catalogItemId: undefined, name: "Splash block", unitCostCents: undefined } as ModuleLine;
    expect(count(back, part("3", true)).map((l) => [l.unitPriceCents, l.catalogItemId])).toEqual([[0, "part"]]); // (hidden: at $0 till it is shown, #5571)
    expect(count(old(), part("3", true)).map((l) => [l.unitPriceCents, l.catalogItemId])).toEqual([[1200, "part"]]);
  });
  it("in the place of the old system's removal, one of a storey (version 18) too: the one line of the service stays that expense", () => {
    for (const key of ["ea|work=system_removal", "ea|story=2|work=system_removal"]) {
      const l = put(ADS, { ...old("1"), source: { ...old("1").source!, key, name: "Removal" } });
      const mine = part("1", false, { key: "ea|work=system_removal", name: "Removal" });
      const o = { id: "o", name: "", lines: [l as CustomLine] } as never as { id: string; lines: CustomLine[] };
      const plan = planServices(o as never, "m1", [mine], catalog);
      const lines = resyncLines((plan.option as unknown as typeof o).lines as ModuleLine[], plan.next, plan.other, catalog);
      const after = (plan.after({ ...o, lines } as never) as unknown as typeof o).lines as ModuleLine[];
      expect(after.map(says), key).toEqual([says(l)]);
      expect(after[0]!.source!.key, key).toBe("ea|work=system_removal");
    }
  });
  it("the service was the person's own line once, and the drawing needs it no more: it is their line again with that expense, its cost too", () => {
    for (const catalogItemId of ["paid", undefined]) {
      const src = { ...old("1").source!, key: "ea|work=system_removal", name: "Removal", was: { name: "Removal", quantity: "1", unit: "ea", group: "service" as const, unitPriceCents: 0, ...(catalogItemId ? { catalogItemId } : {}) } };
      const l = put(ADS, { ...old("1"), source: src });
      const o = { id: "o", name: "", lines: [l as CustomLine] };
      const plan = planServices(o as never, "m1", [part("3", true)], catalog);
      const [line] = (plan.option as unknown as typeof o).lines as ModuleLine[];
      expect(says(line!), catalogItemId).toEqual(says(l));
      expect(line!.source, catalogItemId).toBeUndefined();
    }
  });
  it("the line waited for a choice: the expense waits for nothing", () => {
    const l = put(ADS, { ...old(), source: { ...old().source!, open: ["color"] } });
    expect(count(l, part("3", false, { open: ["color"] }))[0]!.source!.open).toBeUndefined();
  });
});
