/**
 * unit:gutterRename5487 — review of #5487: a renaming of the module's parts changes words only. What is kept as a text under the names of before
 * (an approved change, a draft of an order) is still the same item; which item a property search takes is as before; where two read the same, the
 * list says what differs; the search finds by words and by the name of before.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, ChangeOrder, DB, Estimate, Job, PurchaseOrder, PurchaseOrderLine } from "../src/data/types";
import { catalogMatch } from "../src/features/catalogMatch";
import { itemFound, listNames } from "../src/features/itemName";
import { jobMaterialRows } from "../src/features/jobMaterials";
import { rowOfLine } from "../src/features/jobMaterialsView";
import { approvedChanges } from "../src/features/jobNeedChanges";
import { planJobOrders } from "../src/features/jobOrderPlan";
import { poMessage } from "../src/features/poSend";
import { tFor } from "../src/i18n/translate";
import { registerModule, withModuleNames, type ModuleDef } from "../src/modules/registry";
import { autoApart, autoItemName, autoItemNames } from "../src/modules/gutters/autoNames";
import { missingItems, matchAttrs, matchKey, partName, sampleJob } from "../src/modules/gutters/prices";
import { ownStandsFor } from "../src/modules/gutters/removalLine";
import { nameBefore } from "../src/modules/gutters/prices/legacyNames";

registerModule({ key: "gutters", itemName: autoItemName, formerNames: autoItemNames, apart: autoApart } as unknown as ModuleDef);
const en = tFor("en");
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const parts = computeGutterParts(sampleJob({})).parts;
const partWhere = (f: (a: Record<string, string>) => boolean): PartQty => parts.find((p) => f(p.attrs as Record<string, string>))!;
const CAP = partWhere((a) => a.part === "end_cap"), COIL = partWhere((a) => a.buy === "coil");
const thick = (p: PartQty, gauge: string): PartQty => ({ ...p, attrs: { ...p.attrs, gauge } });
/** an item of the price list as an older build made it */
const oldItem = (p: PartQty, id: string, over: Partial<CatalogItem> = {}): CatalogItem => ({ ...missingItems("co", [{ key: matchKey(p), part: p }], [], (x) => nameBefore("en", x, "ftin"))[0]!, id, supplierId: "s1", ...over });

const job = (estimate?: Estimate) => ({ ...(makeSeed().jobs[0] as Job), id: "jM", ...(estimate ? { estimateId: estimate.id } : {}) });
const estOf = (lines: [item: string, qty: string, color?: string][]): Estimate => ({
  ...(makeSeed().estimates[0] as Estimate), id: "eM", status: "approved", approval: { optionId: "o", addonIds: [] },
  doc: { settings: {}, options: [{ id: "o", name: "O", lines: lines.map(([i, quantity, value], n) => ({ id: `n${n}`, name: i, group: "material", quantity, unit: "ea", unitPriceCents: 0, catalogItemId: i, ...(value ? { source: { module: "m", key: `n${n}`, variant: { attr: "color", value } } } : {}) })) }] },
}) as unknown as Estimate;
const company = (catalog: CatalogItem[], lines: Parameters<typeof estOf>[0], orderLines: Partial<PurchaseOrderLine>[] = []): DB => {
  const est = estOf(lines);
  const order = { id: "o1", jobId: "jM", status: "draft", revision: 0, supplierId: "s1", fulfillment: "delivery", printPrices: false, createdAt: "t", lines: orderLines.map((l, i) => ({ id: `l${i}`, position: i, qty: "10", unit: "ea", receivedQty: "0", checkPack: false, itemUnit: "ea", packSize: "1", bomQty: "10", ...l })) } as PurchaseOrder;
  return { ...makeSeed(), catalog: withModuleNames(catalog), estimates: [est], jobs: [job(est)], purchaseOrders: orderLines.length ? [order] : [], jobMaterials: [] };
};
const O = { withCosts: false, newId: () => "new" };

describe("unit:gutterRename5487", () => {
  it("an approved change written by the item's name of before is still of that item (the need: 58 → 78 and back)", () => {
    const cap = oldItem(CAP, "cap");
    const co = { id: "c", jobId: "jM", status: "approved", lines: [{ id: "x", name: cap.name, quantity: "20", unit: "ea", unitPriceCents: -100 }] } as unknown as ChangeOrder;
    const db = { ...company([cap], [["cap", "78"]]), changeOrders: [co] };
    expect(db.catalog[0]!.name).not.toBe(cap.name);
    expect(approvedChanges(db, "jM").changes.map((c) => [c.item.id, c.qty.toString()])).toEqual([["cap", "-20"]]);
  });

  it("a draft of an order made before colours were kept: opening it after the renaming doubles nothing", () => {
    const colourless = { ...CAP, attrs: matchAttrs(CAP) as PartQty["attrs"] };
    delete (colourless.attrs as Record<string, string>).color;
    const cap = oldItem(colourless, "cap", { variants: { color: { white: { sku: "W" }, bronze: { sku: "B" } } } });
    const db = company([cap], [["cap", "10", "white"]], [{ catalogItemId: "cap", name: `${cap.name} · white` }]);
    const p = planJobOrders(db, "jM", [], O);
    expect(p.make).toEqual([]);
    expect(p.change.flatMap((c) => c.order.lines.map((l) => l.qty))).toEqual(["10"]);
    const rows = jobMaterialRows(db, "jM", []);
    expect(rowOfLine(db, rows, db.purchaseOrders![0]!.lines[0]!)?.item.id).toBe("cap");
  });

  it("only the module's words differ — the draft is not rewritten; a person's own name of the item — it is", () => {
    const coil = oldItem(COIL, "coil", { unit: "ft" });
    const line = { catalogItemId: "coil", name: coil.name, unit: "ft", itemUnit: "ft", checkPack: true, note: "Coil 5″ K-Style · runs 34′" };
    const need = [{ catalogItemId: "coil", qty: "10", note: "Coil · 5″ · runs 34′" }];
    const db = company([coil], [], [line]);
    expect(planJobOrders(db, "jM", need, O).change).toEqual([]);
    const mine = company([{ ...coil, name: "My coil" }], [], [line]);
    expect(planJobOrders(mine, "jM", need, O).change[0]!.order.lines[0]!.name).toBe("My coil");
    // the runs changed: written, under the words of now
    expect(plain(planJobOrders(db, "jM", [{ ...need[0]!, note: "Coil · 5″ · runs 40′" }], O).change[0]!.order.lines[0]!.note!)).toBe("Coil · 5″ · runs 40′");
  });

  it("#5483: a draft of before is written once with the coil's name — its quantity, price and id stay; then nothing; a line changed by hand and a sent order stay", () => {
    const coil = oldItem(COIL, "coil", { unit: "ft" });
    const line = { catalogItemId: "coil", name: coil.name, unit: "ft", itemUnit: "ft", checkPack: true, note: "Coil · 5″ · runs 34′", bomQty: "10", costCents: 168 };
    const need = [{ catalogItemId: "coil", qty: "10", name: "Coil 11 7/8″ · White", note: "for 5″ gutter · runs 34′" }];
    const [c] = planJobOrders(company([coil], [], [line]), "jM", need, O).change;
    expect(c!.order.lines[0]).toMatchObject({ id: "l0", name: "Coil 11 7/8″ · White", qty: "10", costCents: 168, note: "for 5″ gutter · runs 34′" });
    expect(planJobOrders({ ...company([coil], [], [line]), purchaseOrders: [c!.order] }, "jM", need, O).change).toEqual([]);
    expect(planJobOrders(company([coil], [], [{ ...line, qty: "12" }]), "jM", need, O).change.flatMap((x) => x.order.lines.map((l) => [l.name, l.qty]))).toEqual([]);
    const db = company([coil], [], [line]);
    expect(planJobOrders({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, status: "sent" as const })) }, "jM", need, O).change).toEqual([]);
  });

  it("two items alike for a property search: the one taken is the one taken before the renaming", () => {
    const list = [oldItem(thick(CAP, ".032"), "b", { priceCents: 900 }), oldItem(thick(CAP, ".027"), "a", { priceCents: 500 })];
    const want = { part: "end_cap", size: "5" };
    expect(catalogMatch(list, want)[0]!.priceCents).toBe(500);
    const shown = withModuleNames(list);
    expect(shown[0]!.name).toBe(shown[1]!.name);
    expect(catalogMatch(shown, want)[0]!.priceCents).toBe(500);
  });

  it("where two read the same, the list and the supplier's order say what differs — elsewhere nothing is added", () => {
    const elbow = (style: string, id: string) => oldItem({ ...CAP, key: "e", attrs: { part: "elbow", size: "2x3", shape: "rect", dsStyle: "plain", style, material: "aluminum", color: "white", gauge: ".027" } } as unknown as PartQty, id);
    const catalog = withModuleNames([oldItem(thick(CAP, ".027"), "a"), oldItem(thick(CAP, ".032"), "b"), elbow("A", "ea"), elbow("B", "eb"), oldItem(COIL, "coil")]);
    const name = listNames(catalog, en);
    const said = catalog.map((it) => plain(name(it)).replace(plain(it.name), "").replace(" · ", ""));
    expect(said).toEqual(["0.027″", "0.032″", "A", "B", ""]);
    const db = company(catalog, [], [{ catalogItemId: "a", name: catalog[0]!.name }, { catalogItemId: "b", name: catalog[1]!.name, note: "runs 2" }, { catalogItemId: "coil", name: catalog[4]!.name }]);
    const body = poMessage(db, db.purchaseOrders![0]!, "Co", false).body;
    expect(body).toContain("\n  0.027″\n");
    expect(body).toContain("\n  runs 2, 0.032″\n");
    expect(body.split("0.0").length).toBe(4); // the two words and the coil's own name
  });

  it("the search: every word in any order, a hyphen as a space, by the name of before too", () => {
    const [cap] = withModuleNames([oldItem(CAP, "a")]);
    for (const q of ["end cap", "k style cap", "K-Style End", "aluminum 5″ cap", oldItem(CAP, "a").name, "5″ K-Style End Cap"]) expect(itemFound(cap!, q, en), q).toBe(true);
    for (const q of ["gutter", "6″ cap"]) expect(itemFound(cap!, q, en), q).toBe(false);
  });
});

describe("unit:gutterRename5487 — the whole-job removal (#5491)", () => {
  it("a line with no item, named by the module before the renaming or now, is that service: no second one beside it", () => {
    const part = (s: string) => ({ key: `labor.system_removal.story${s}`, kind: "labor", unit: "ea", qty: "1", section: "labor", use: "estimate", attrs: { work: "system_removal", story: s } }) as unknown as PartQty;
    expect(nameBefore("en", part("2"), "ftin")).toBe("Old gutter system removal · st 2");
    for (const name of [nameBefore("en", part("2"), "ftin"), nameBefore("ru", part("2"), "ftin"), partName(en, part("2")), plain(partName(en, part("2"))), "Old gutter system removal", "Демонтаж старой системы"]) {
      const option = { id: "o", name: "O", sections: [], lines: [{ id: "typed", name, group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000 }] } as unknown as Parameters<typeof ownStandsFor>[0];
      expect(ownStandsFor(option, "ea|work=system_removal", []), name).toBe(true);
    }
  });
});
