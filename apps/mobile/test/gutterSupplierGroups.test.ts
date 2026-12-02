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
import { draftsForJob } from "../src/features/purchaseOrders";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { materialRows, missingItems } from "../src/modules/gutters/prices";
import { groupItems, groupOf, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier } from "../src/modules/gutters/prices/suppliers";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => p.key;
const sup = (id: string, taxBps?: number): Supplier => ({ id, name: id.toUpperCase(), active: true, ...(taxBps !== undefined ? { taxBps } : {}) }) as Supplier;
const GS = sup("gs"), COIL = sup("coil", 825), FAST = sup("fast"), LOCAL = sup("local");

/** the company's price list as «Создать позиции сразу» makes it for the module's default job */
const rows = materialRows(undefined);
const made = missingItems(C, rows, [], name);
const group = (g: (typeof SUPPLIER_GROUPS)[number], cat: readonly CatalogItem[] = made) => groupItems(cat, rows).get(g)!;
const put = (cat: readonly CatalogItem[], w: readonly CatalogItem[]) => cat.map((it) => w.find((x) => x.id === it.id) ?? it);

describe("unit:gutterSupplierGroups — the groups", () => {
  it("every engine section but labor has its group; the downspout's bottom goes with the adapters", () => {
    expect(groupOf("ds_bottom")).toBe("adapters");
    expect(groupOf("labor")).toBeNull();
    for (const g of SUPPLIER_GROUPS) expect(groupOf(g)).toBe(g);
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
    for (const it of write) expect([it.supplierId, it.vendor, it.vendorTaxBps]).toEqual(["coil", "COIL", 825]);
    // the cost is kept as typed (no question in a group's write)
    expect(write.map((x) => x.costCents)).toEqual(group("gutter").map((x) => x.costCents));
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

describe("unit:gutterSupplierGroups — С3: an item with its own supplier is not moved silently", () => {
  const [first, ...rest] = group("fasteners");
  const cat = put(made, [{ ...first!, supplierId: "local" }]);
  it("it stays at its supplier and is counted as «со своим поставщиком»", () => {
    const { write, own } = supplierWrites(group("fasteners", cat), FAST);
    expect(own.map((x) => x.id)).toEqual([first!.id]);
    expect(write.map((x) => x.id)).toEqual(rest.map((x) => x.id));
    const after = put(cat, write);
    expect(groupSupplier(group("fasteners", after), "fast")).toBe("fast");
    expect(ownSupplier(group("fasteners", after), "fast").map((x) => x.id)).toEqual([first!.id]);
  });
  it("«Поставить и им» moves it too", () => {
    const { write, own } = supplierWrites(group("fasteners", cat), FAST, { all: true });
    expect(own).toEqual([]);
    expect(write.map((x) => x.id)).toContain(first!.id);
  });
  it("«Не задан» never takes off an item's own supplier", () => {
    const after = put(cat, supplierWrites(group("fasteners", cat), FAST).write);
    const off = supplierWrites(group("fasteners", after), null, { was: "fast" });
    expect(off.write.map((x) => x.id)).not.toContain(first!.id);
  });
  it("the group shows the supplier most of its items have; none set — the module's choice", () => {
    const after = put(cat, supplierWrites(group("fasteners", cat), FAST).write);
    expect(groupSupplier(group("fasteners", after), undefined)).toBe("fast");
    expect(groupSupplier(group("guards"), "gs")).toBe("gs");
    expect(groupSupplier(group("guards"), undefined)).toBeUndefined();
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
