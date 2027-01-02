/**
 * Spec 51 §14 (#3321, founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем»): «Поставщики по группам».
 * С1 a group's choice is written into its items, «Вернуть» takes it all back; С2 the core's supplier order then gives one draft per
 * supplier; С3 an item with its own other supplier is not moved silently; С4 «Создать позиции сразу» gives new items the group's.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate, Job, Supplier } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { catalogUnitPrice } from "../src/features/estimateDoc";
import { withSuppliers } from "../src/modules/gutters/prices/makeMissing";
import { draftsForJob } from "../src/features/purchaseOrders";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { materialRows, missingItems } from "../src/modules/gutters/prices";
import { atTax, transitionGroups, transitionWrites } from "../src/modules/gutters/prices/groups";
import { groupItems, groupOf, groupSupplier, itemGroup, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier } from "../src/modules/gutters/prices/suppliers";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => p.key;
const sup = (id: string, taxBps?: number): Supplier => ({ id, name: id.toUpperCase(), active: true, ...(taxBps !== undefined ? { taxBps } : {}) }) as Supplier;
const GS = sup("gs"), COIL = sup("coil", 825), FAST = sup("fast"), LOCAL = sup("local");

/** the company's price list as «Создать позиции сразу» makes it for the module's default job */
const rows = materialRows(undefined);
const made = missingItems(C, rows, [], name);
const group = (g: (typeof SUPPLIER_GROUPS)[number], cat: readonly CatalogItem[] = made) => groupItems(cat).get(g)!;
/** the screen's path: the group's supplier as the row shows it is what a new choice replaces */
const choose = (g: (typeof SUPPLIER_GROUPS)[number], cat: readonly CatalogItem[], s: Supplier | null, chosen?: string, all?: boolean) =>
  supplierWrites(group(g, cat), s, { was: groupSupplier(group(g, cat), chosen), all });
const put = (cat: readonly CatalogItem[], w: readonly CatalogItem[]) => cat.map((it) => w.find((x) => x.id === it.id) ?? it);

describe("unit:gutterSupplierGroups — the groups", () => {
  it("every engine section but labor has its group; the downspout's bottom goes with the adapters", () => {
    expect(groupOf("ds_bottom")).toBe("adapters");
    expect(groupOf("labor")).toBeNull();
    for (const g of SUPPLIER_GROUPS) expect(groupOf(g)).toBe(g);
  });
  it("every material item «Создать позиции сразу» makes has its group (the part table knows every part of the default job)", () => {
    const lost = made.filter((it) => it.kind !== "labor" && !itemGroup(it)).map((it) => it.attributes);
    expect(lost).toEqual([]);
  });
  it("an item of the module outside the sample job is in its group too (a 6″ half-round gutter; code review №2)", () => {
    const six = { ...group("gutter")[0]!, id: "six", attributes: { part: "gutter", profile: "half_round", size: "6", material: "copper" } };
    expect(group("gutter", [...made, six]).map((x) => x.id)).toContain("six");
    // labor, a kit, a merged item, a core item without a part — none
    expect(itemGroup({ ...six, kind: "labor" })).toBeNull();
    expect(itemGroup({ ...six, kind: "kit" })).toBeNull();
    expect(itemGroup({ ...six, attributes: { ...six.attributes, mergedInto: "one" } })).toBeNull();
    expect(itemGroup({ ...six, attributes: {} })).toBeNull();
  });
  it("the default job's items fall into the groups, each item once", () => {
    const all = SUPPLIER_GROUPS.flatMap((g) => group(g));
    expect(group("gutter").length).toBeGreaterThan(0);
    expect(group("fasteners").length).toBeGreaterThan(0);
    expect(group("corners_caps").length).toBeGreaterThan(0);
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
  });
  it("the settings keep only known groups and a string id; the rest of the settings stay", () => {
    expect(readSuppliers({ suppliers: { gutter: "coil", labor: "x", guards: 5, fasteners: " " } })).toEqual({ gutter: "coil" });
    expect(readSuppliers(undefined)).toEqual({});
    const s = withSupplier({ lenFormat: "ft_in", suppliers: { gutter: "coil" } }, "guards", "gs");
    expect(s).toEqual({ lenFormat: "ft_in", suppliers: { gutter: "coil", guards: "gs" } });
    expect(withSupplier(s, "gutter", null)).toEqual({ lenFormat: "ft_in", suppliers: { guards: "gs" } });
  });
});

describe("unit:gutterSupplierGroups — С1: a group's supplier goes into its items", () => {
  it("items without a supplier take it, with the supplier's name and tax as the core's own pick gives them", () => {
    const { write, own } = supplierWrites(group("gutter"), COIL);
    expect(own).toEqual([]);
    expect(write.length).toBe(group("gutter").length);
    for (const it of write) expect([it.supplierId, it.vendor]).toEqual(["coil", "COIL"]);
    // #5157: the supplier's tax at once, as the server puts it (t94); #5482: the list's cost is without the tax — it stays, the price follows
    expect(write.every((x) => x.vendorTaxBps === 825)).toBe(true);
    write.forEach((x) => expect([x.costCents, catalogUnitPrice(x)], x.name).toEqual([168, 182])); // $1.68 × 1.0825 = $1.8186
    // a supplier without a tax of his own leaves the item's as it was
    expect(supplierWrites(group("gutter"), FAST).write.map((x) => [x.vendorTaxBps, x.costCents])).toEqual(group("gutter").map((x) => [x.vendorTaxBps, x.costCents]));
  });
  it("only the group's items are touched", () => {
    const { write } = supplierWrites(group("guards"), GS);
    const other = new Set(group("gutter").map((x) => x.id));
    expect(write.some((x) => other.has(x.id))).toBe(false);
  });
  it("another supplier for the group moves the items that had the group's one; «Не задан» takes it off them", () => {
    const cat = put(made, supplierWrites(group("fasteners"), FAST).write);
    const was = groupSupplier(group("fasteners", cat), undefined);
    expect(was).toBe("fast");
    const moved = supplierWrites(group("fasteners", cat), LOCAL, { was });
    expect(moved.own).toEqual([]);
    expect(moved.write.every((x) => x.supplierId === "local")).toBe(true);
    const off = supplierWrites(group("fasteners", cat), null, { was });
    expect(off.write.length).toBe(group("fasteners").length);
    expect(off.write.every((x) => x.supplierId === "")).toBe(true);
  });
  it("the same supplier again writes nothing (no empty «Вернуть»)", () => {
    const cat = put(made, supplierWrites(group("gutter"), COIL).write);
    expect(supplierWrites(group("gutter", cat), COIL, { was: "coil" }).write).toEqual([]);
  });
});

describe("unit:gutterSupplierGroups — С3: an item with its own supplier is not moved silently (the screen's path)", () => {
  const [first, ...rest] = group("fasteners");
  // «Hidden hanger» is at «Local Depot», the rest of the group has none, nothing chosen for the group
  const cat = put(made, [{ ...first!, supplierId: "local" }]);
  it("the group shows no supplier (not «the most items' one»): one item's own supplier is not the group's (code review №1)", () => {
    expect(groupSupplier(group("fasteners", cat), undefined)).toBeUndefined();
  });
  it("choosing «Fastener Inc»: the item stays at Local Depot, the rest take it; the sheet lists it as «со своим поставщиком»", () => {
    const { write, own } = choose("fasteners", cat, FAST);
    expect(own.map((x) => x.id)).toEqual([first!.id]);
    expect(write.map((x) => x.id)).toEqual(rest.map((x) => x.id));
    const after = put(cat, write);
    expect(after.find((x) => x.id === first!.id)!.supplierId).toBe("local");
    expect(ownSupplier(group("fasteners", after), "fast").map((x) => x.id)).toEqual([first!.id]);
  });
  it("a 2:1 split is not «the group's» either: the minority and the majority both stay", () => {
    const [a, b, c] = group("fasteners");
    if (!c) return;
    const two = put(made, [{ ...a!, supplierId: "local" }, { ...b!, supplierId: "local" }, { ...c, supplierId: "gs" }]);
    const { write, own } = choose("fasteners", two, FAST);
    expect(own.map((x) => x.id).sort()).toEqual([a!.id, b!.id, c.id].sort());
    expect(write.every((x) => ![a!.id, b!.id, c.id].includes(x.id))).toBe(true);
  });
  it("«Поставить и им» moves it too", () => {
    const after = put(cat, choose("fasteners", cat, FAST, "fast").write);
    const { write, own } = choose("fasteners", after, FAST, "fast", true);
    expect(own).toEqual([]);
    expect(write.map((x) => x.id)).toEqual([first!.id]);
  });
  it("«Без поставщика» takes the group's off, never an item's own", () => {
    const after = put(cat, choose("fasteners", cat, FAST, "fast").write);
    const off = choose("fasteners", after, null, "fast");
    expect(off.write.map((x) => x.id).sort()).toEqual(rest.map((x) => x.id).sort());
    expect(off.write.every((x) => x.supplierId === "")).toBe(true);
  });
  it("a group set by hand before (every item at one supplier) shows it, and a new choice moves them all", () => {
    const all = put(made, group("fasteners").map((x) => ({ ...x, supplierId: "local" })));
    expect(groupSupplier(group("fasteners", all), undefined)).toBe("local");
    const { write, own } = choose("fasteners", all, FAST);
    expect(own).toEqual([]);
    expect(write.length).toBe(group("fasteners").length);
  });
});

describe("unit:gutterSupplierGroups — С4: «Создать позиции сразу» gives new items their group's supplier", () => {
  it("a new item takes the supplier of its part's group; labor and the other groups take none", () => {
    const chosen = { guards: "gs" } as const;
    const fresh = missingItems(C, rows, [], name, (p) => (groupOf(p.section) === "guards" ? chosen.guards : undefined));
    const guards = new Set(group("guards").map((x) => x.id));
    expect(guards.size).toBeGreaterThan(0);
    for (const it of fresh) expect(it.supplierId).toBe(guards.has(it.id) ? "gs" : undefined);
  });
});

describe("unit:gutterSupplierGroups — #5157: a supplier chosen never moves the client's price, and nothing is asked (the founder 23.12)", () => {
  const TAXED = sup("taxed", 1025);
  /** the issue's example: the cost $100, no tax, markup 0 % */
  const one = (x: Partial<CatalogItem> = {}): CatalogItem => ({ ...group("gutter")[0]!, id: "g1", costCents: 10000, priceCents: 10000, vendorTaxBps: 0, markupBps: 0, supplierId: undefined, attributes: { part: "gutter" }, ...x });
  const put = (items: CatalogItem[], s = TAXED, all = false) => supplierWrites(items, s, { all });
  it("$100 and 10.25 %: $90.70 + the tax — $100 as before; $100 + 8 % → $97.96 + 10.25 % — $108 as before", () => {
    for (const [tax, cost, price] of [[0, 9070, 10000], [800, 9796, 10800]] as const) {
      const was = one({ vendorTaxBps: tax });
      const [w] = put([was]).write;
      expect([w!.supplierId, w!.vendorTaxBps, w!.costCents, catalogUnitPrice(w!), catalogUnitPrice(was)]).toEqual(["taxed", 1025, cost, price, price]);
    }
  });
  it("to a supplier with 0 % too; one without a tax of its own, the same tax, no cost — nothing but the link", () => {
    expect(put([one({ vendorTaxBps: 1025 })], sup("zero", 0)).write[0]).toMatchObject({ vendorTaxBps: 0, costCents: 11025 });
    expect(put([one({ vendorTaxBps: 800 })], FAST).write[0]).toMatchObject({ vendorTaxBps: 800, costCents: 10000 });
    expect(put([one({ vendorTaxBps: 1025 })]).write[0]).toMatchObject({ vendorTaxBps: 1025, costCents: 10000 });
    expect(put([one({ costCents: undefined })]).write[0]).toMatchObject({ priceCents: 10000, costCents: undefined });
  });
  it("any cost and markup: the price within one cent of the cost (whole cents, #1926), never more", () => {
    for (let cost = 1; cost < 3000; cost += 7) for (const markup of [0, 1500, 10000]) {
      const was = one({ costCents: cost, markupBps: markup });
      const d = Math.abs(catalogUnitPrice(put([was]).write[0]!) - catalogUnitPrice(was));
      expect(d, `${cost} + ${markup}`).toBeLessThanOrEqual(Math.ceil((1.1025 * (1 + markup / 10000)) / 2));
    }
  });
  it("#5182 С3: the price kept on the phone is the one the server counts from the new cost — $1.44 × 2: $2.88 was, $2.89 there (red before)", () => {
    const was = one({ costCents: 144, markupBps: 10000, priceCents: 288 });
    const w = put([was]).write[0]!;
    expect([w.costCents, w.priceCents, catalogUnitPrice(w)]).toEqual([131, 289, 289]);
  });
  it("#5482: a cost from the supplier's price list is always without the tax — it stays, the supplier's tax goes on top, never into it (the outlet 2×3 went to $1.92; red before)", () => {
    const outlet = (x: Partial<CatalogItem>) => one({ unit: "ea", attributes: { part: "outlet", shape: "rect", size: "2x3" }, costCents: 212, priceCents: 212, ...x });
    expect(put([outlet({})]).write[0]).toMatchObject({ supplierId: "taxed", costCents: 212, vendorTaxBps: 1025, priceCents: 234 });
    expect(put([outlet({ vendorTaxBps: 1025, priceCents: 234 })], sup("s8", 800)).write[0]).toMatchObject({ costCents: 212, vendorTaxBps: 800, priceCents: 229 });
    // typed by hand, not the list's: what is paid in all stays, as before
    expect(put([outlet({ costCents: 220, priceCents: 220 })]).write[0]).toMatchObject({ costCents: 200, priceCents: 221 });
  });
  it("#5482: «Одна цена на все цвета» never cuts it either: white $1.68 + 10.25 %, brown $1.68 with no tax — both $1.68 + 10.25 % = $1.85 (brown's $1.68 made the cost $1.52; red before)", () => {
    const a = { part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted" };
    const cat = [one({ id: "w", costCents: 168, vendorTaxBps: 1025, priceCents: 185, supplierId: "taxed", attributes: { ...a, color: "white" } }), one({ id: "b", costCents: 168, priceCents: 168, attributes: { ...a, color: "brown" } })];
    const [g] = transitionGroups(cat, (it) => (it.supplierId === "taxed" ? 1025 : undefined));
    expect(g!.options.map((o) => [o.costCents, o.vendorTaxBps, o.priceCents])).toEqual([[168, 1025, 185]]);
    expect(transitionWrites(g!, 0, true).every((x) => x.costCents === 168 && x.vendorTaxBps === 1025)).toBe(true);
  });
  it("#5182: a cost of $0.00 stays $0.00 with any tax", () => {
    expect(put([one({ costCents: 0, priceCents: 0 })]).write[0]).toMatchObject({ costCents: 0, vendorTaxBps: 1025 });
    expect(atTax(one({ costCents: 0, priceCents: 0 }), 1025)).toMatchObject({ costCents: 0, priceCents: 0, vendorTaxBps: 1025 });
  });
  describe("colours of one part share a cost (price group)", () => {
    const g = { ...group("gutter")[0]!.attributes, priceGroup: "gg" };
    const white = one({ id: "white", attributes: g });
    const brown = (x: Partial<CatalogItem> = {}) => one({ id: "brown", attributes: g, supplierId: "local", ...x });
    const ids = (xs: CatalogItem[]) => xs.map((x) => x.id);
    it("one has its own supplier: «Только остальным» leaves both, «Поставить всем» moves both, the prices the same", () => {
      const r = put([white, brown()]);
      expect([ids(r.write), ids(r.own), ids(r.held)]).toEqual([[], ["brown"], ["white"]]);
      const all = put([white, brown()], TAXED, true).write;
      expect(all.map((x) => [x.costCents, catalogUnitPrice(x)])).toEqual([[9070, 10000], [9070, 10000]]);
      // a supplier whose tax changes nothing is set as before
      expect(ids(put([white, brown()], FAST).write)).toEqual(["white"]);
    });
    it("another tax on one of them, or this supplier there already: one cost cannot keep both prices — held, said by the screen", () => {
      expect(ids(put([white, brown({ vendorTaxBps: 800 })], TAXED, true).held)).toEqual(["white", "brown"]);
      const r = put([white, brown({ supplierId: "taxed", vendorTaxBps: 1025 })]);
      expect([ids(r.write), ids(r.held)]).toEqual([[], ["white"]]);
    });
    it("#5182 С1: their costs or markups differ already ($100 and $120): the server would put one cost on both — left as they are, «one price» first (red before)", () => {
      for (const x of [{ costCents: 12000, priceCents: 12000 }, { markupBps: 2000, priceCents: 12000 }, { costCents: undefined }]) {
        const r = supplierWrites([white, brown({ supplierId: undefined, ...x })], TAXED, { onePrice: new Set(["gg"]) });
        expect([ids(r.write), ids(r.held), ids(r.uneven)]).toEqual([[], ["white", "brown"], ["white", "brown"]]);
      }
      // «not set» is not 0 %: a supplier with 0 % is a write of the tax too — white's cost would go to brown, $120 → $100 (review)
      const unset = put([one({ id: "white", attributes: g, vendorTaxBps: undefined }), brown({ supplierId: undefined, vendorTaxBps: undefined, costCents: 12000 })], sup("zero", 0));
      expect([ids(unset.write), ids(unset.held)]).toEqual([[], ["white", "brown"]]);
      // the tax does not change: nothing is written to the cost — the link alone
      expect(ids(put([white, brown({ supplierId: undefined, costCents: 12000 })], FAST).write)).toEqual(["white", "brown"]);
      // one price, another cost under it (or none): no price to choose — the cost is what differs, said so
      for (const x of [{ costCents: 8000, markupBps: 2500 }, { costCents: undefined }]) {
        expect(ids(put([white, brown({ supplierId: undefined, ...x })]).costs)).toEqual(["white", "brown"]);
      }
      // the screen does not offer one price for them: held, not «uneven»
      expect(put([white, brown({ vendorTaxBps: 800 })], TAXED, true)).toMatchObject({ write: [], uneven: [], costs: [] });
    });
    it("«Создать позиции»: a new colour takes the supplier of the part that is there, its cost and tax untouched", () => {
      const fresh = one({ id: "new", attributes: g, supplierId: "taxed", vendorTaxBps: 0 });
      const db = (x: Partial<CatalogItem>) => ({ suppliers: [TAXED, LOCAL], catalog: [brown(x)] }) as unknown as DB;
      expect(withSuppliers(db({}), [fresh])[0]).toMatchObject({ supplierId: "local", vendor: "LOCAL", costCents: 10000, vendorTaxBps: 0 });
      expect(withSuppliers(db({ supplierId: undefined }), [fresh])[0]!.supplierId).toBeUndefined();
    });
  });
  it("«Создать позиции»: made at a final price — with the supplier's tax the client's price is the same (± 1 ¢)", () => {
    const fresh = made.filter((it) => it.kind === "material").map((it) => ({ ...it, supplierId: "taxed" }));
    const out = withSuppliers({ suppliers: [TAXED], catalog: [] } as unknown as DB, fresh);
    expect(out.length).toBeGreaterThan(0);
    out.forEach((it, i) => {
      expect(it.vendorTaxBps).toBe(1025);
      expect(Math.abs(catalogUnitPrice(it) - catalogUnitPrice(fresh[i]!))).toBeLessThanOrEqual(1);
    });
  });
});

/** an approved estimate of a job with these lines (the supplier order reads it) — as gutterVariants.test */
function company(lines: ModuleLine[], catalog: CatalogItem[]): DB {
  const db = makeSeed();
  const est = {
    ...(db.estimates[0] as Estimate), id: "eS", status: "approved",
    doc: { settings: { tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } } as never, options: [{ id: "o", name: "O", lines }] },
    approval: { optionId: "o", addonIds: [], signerName: "C", signature: "", at: "", channel: "on_site", totalCents: 0, depositCents: 0 },
  } as unknown as Estimate;
  const job: Job = { ...(db.jobs[0] as Job), id: "jS", estimateId: "eS" };
  return { ...db, catalog, suppliers: [GS, COIL, FAST], estimates: [est, ...db.estimates], jobs: [job, ...db.jobs], purchaseOrders: [] };
}

describe("unit:gutterSupplierGroups — С2: three groups, three suppliers → three orders", () => {
  it("«Заказ поставщику» of a job from the measurement gives one draft per supplier, each only with its group's items", () => {
    let cat: CatalogItem[] = made;
    cat = put(cat, supplierWrites(group("guards", cat), GS).write);
    cat = put(cat, supplierWrites(group("gutter", cat), COIL).write);
    cat = put(cat, supplierWrites(group("fasteners", cat), FAST).write);
    let n = 0;
    const parts = rows.map((r) => r.part).filter((p) => ["guards", "gutter", "fasteners"].includes(groupOf(p.section) ?? ""));
    const lines = linesFromParts(parts, cat, name, () => `l${++n}`);
    const drafts = draftsForJob(company(lines, cat), "jS", [], false);
    expect(drafts.map((d) => d.supplierId).sort()).toEqual(["coil", "fast", "gs"]);
    const ids = (g: Parameters<typeof group>[0]) => new Set(group(g, cat).map((x) => x.id));
    const of = (s: string) => drafts.find((d) => d.supplierId === s)!.lines.map((l) => l.catalogItemId);
    expect(of("gs").every((id) => ids("guards").has(id!))).toBe(true);
    expect(of("coil").every((id) => ids("gutter").has(id!))).toBe(true);
    expect(of("fast").every((id) => ids("fasteners").has(id!))).toBe(true);
  });
});
