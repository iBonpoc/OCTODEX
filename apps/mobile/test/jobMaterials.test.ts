/**
 * unit:jobMaterials — #5318 PR 90-1 (docs/specs/90): what is decided about a job's materials and what is left to order. No decision — the
 * order is exactly as before (С13); a merged item is the item it went into; an older line of an order is never subtracted silently.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, Job, JobMaterial, PurchaseOrder, PurchaseOrderLine } from "../src/data/types";
import { decide, jobMaterialRows } from "../src/features/jobMaterials";
import { decisionsOf, jobMaterialFromRow, jobMaterialId, jobMaterialToRow } from "../src/features/jobMaterialRecord";
import { draftsForJob } from "../src/features/purchaseOrders";
import { bySameColumns, poLineToRow, posFromRows } from "../src/features/purchaseOrderRows";

const WHITE = { attr: "color", value: "white" };
const BRONZE = { attr: "color", value: "bronze" };
const mat = (id: string, over: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "material", name: id, unit: "ea", priceCents: 0, supplierId: "s1", packSize: "1", ...over });
const COIL = mat("coil", { unit: "ft", variants: { color: { white: { sku: "W" }, bronze: { sku: "B" } } } });
const est = (id: string, itemId: string, quantity: string, variant?: string) =>
  ({ id, name: id, group: "material", quantity, unit: "ea", unitPriceCents: 0, catalogItemId: itemId, ...(variant ? { source: { module: "m", key: id, variant: { attr: "color", value: variant } } } : {}) }) as never;
function company(lines: unknown[], over: Partial<DB> = {}): DB {
  const db = makeSeed();
  const e = { ...(db.estimates[0] as Estimate), id: "eM", status: "approved", doc: { settings: {} as never, options: [{ id: "o", name: "O", lines }] }, approval: { optionId: "o", addonIds: [] } } as unknown as Estimate;
  const job = { ...(db.jobs[0] as Job), id: "jM", estimateId: "eM" };
  return { ...db, catalog: [COIL, mat("hanger"), mat("box", { packSize: "50", purchaseUnit: "box" })], estimates: [e], jobs: [job], purchaseOrders: [], jobMaterials: [], ...over };
}
const dec = (itemId: string, over: Partial<JobMaterial> = {}, jobId = "jM"): JobMaterial =>
  ({ id: jobMaterialId(jobId, itemId, over.variant), jobId, catalogItemId: itemId, ownQty: "0", skipped: false, needSeen: "10", ...over });
const order = (status: PurchaseOrder["status"], lines: Partial<PurchaseOrderLine>[], id = "po"): PurchaseOrder =>
  ({ id, jobId: "jM", status, revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t", lines: lines.map((l, i) => ({ id: `${id}-${i}`, position: i, name: "x", qty: "1", unit: "ea", receivedQty: "0", checkPack: false, ...l })) }) as PurchaseOrder;
const row = (db: DB, key: string) => jobMaterialRows(db, "jM", []).find((r) => r.key === key)!;
const qtys = (db: DB, mod: Parameters<typeof draftsForJob>[2] = []) => Object.fromEntries(draftsForJob(db, "jM", mod, false).flatMap((g) => g.lines.map((l) => [l.name, l.qty])));

describe("unit:jobMaterials — the order", () => {
  it("С13: no decision on this job — the drafts are the same, whatever is decided on another job", () => {
    const db = company([est("a", "hanger", "10"), est("b", "coil", "100", "white"), est("c", "box", "65")]);
    const { jobMaterials: _none, ...old } = db;
    const before = draftsForJob(old as DB, "jM", [], true);
    expect(before.flatMap((g) => g.lines.map((l) => [l.name, l.qty, l.bomQty]))).toEqual([["box", "2", "65"], ["coil · white", "100", "100"], ["hanger", "10", "10"]]);
    expect(draftsForJob({ ...db, jobMaterials: [dec("hanger", { ownQty: "7" }, "other"), dec("box", { skipped: true }, "other")] }, "jM", [], true)).toEqual(before);
  });
  it("С1/С2: our own is taken off before packs; the line remembers the whole need; all our own — no line", () => {
    const db = company([est("a", "hanger", "14"), est("c", "box", "65")], { jobMaterials: [dec("hanger", { ownQty: "6" }), dec("box", { ownQty: "20" })] });
    expect(qtys(db)).toEqual({ hanger: "8", box: "1" });
    expect(draftsForJob(db, "jM", [], false).flatMap((g) => g.lines).find((l) => l.name === "hanger")!.bomQty).toBe("14");
    expect(qtys({ ...db, jobMaterials: [dec("hanger", { ownQty: "14" })] })).toEqual({ box: "2" });
  });
  it("«do not order» leaves the line out; С3: back — the whole need again", () => {
    const db = company([est("a", "hanger", "10")], { jobMaterials: [dec("hanger", { skipped: true })] });
    expect(draftsForJob(db, "jM", [], false)).toEqual([]);
    const back = decide(db, "jM", [], { catalogItemId: "hanger" }, { skipped: false })!;
    expect(qtys({ ...db, jobMaterials: [back.save] })).toEqual({ hanger: "10" });
  });
  it("a colour's decision is that colour's only: another colour is ordered whole", () => {
    const db = company([est("a", "coil", "10", "white"), est("b", "coil", "10", "bronze")], { jobMaterials: [dec("coil", { variant: WHITE, ownQty: "7" })] });
    expect(qtys(db)).toEqual({ "coil · white": "3", "coil · bronze": "10" });
  });
  it("a module's packs: our own is in the item's unit (30 ft in 10 ft pieces, 12 ft our own — 2 pieces)", () => {
    const db = company([], { catalog: [mat("pipe", { unit: "ft", packSize: "10" })], jobMaterials: [dec("pipe", { ownQty: "12" })] });
    const mod = [{ catalogItemId: "pipe", qty: "3", packed: true }];
    expect(qtys({ ...db, jobMaterials: [] }, mod)).toEqual({ pipe: "3" });
    expect(qtys(db, mod)).toEqual({ pipe: "2" });
    expect(jobMaterialRows(db, "jM", mod)[0]).toMatchObject({ need: "30", own: "12", order: "18", packs: "2" });
  });
});

describe("unit:jobMaterials — a merged item", () => {
  const OLD = mat("old", { unit: "ft", attributes: { mergedInto: "coil", color: "White" } });
  const catalog = [COIL, OLD];
  it("a decision kept under the old item counts for the one it went into", () => {
    const db = company([est("a", "coil", "10", "white")], { catalog, jobMaterials: [dec("old", { ownQty: "7" })] });
    expect(row(db, "coil|color=white")).toMatchObject({ own: "7", order: "3" });
    expect(qtys(db)).toEqual({ "coil · white": "3" });
  });
  it("both had one: our own is summed; «do not order» only when both say so", () => {
    const both = (a: Partial<JobMaterial>, b: Partial<JobMaterial>) => {
      const db = company([est("a", "coil", "5", "white"), est("b", "old", "5")], { catalog, jobMaterials: [dec("old", a), dec("coil", { variant: WHITE, ...b })] });
      return row(db, "coil|color=white");
    };
    expect(both({ ownQty: "2" }, { ownQty: "3" })).toMatchObject({ need: "10", own: "5", order: "5" });
    expect(both({ skipped: true }, { ownQty: "3" })).toMatchObject({ skipped: false, order: "7" });
    expect(both({ skipped: true }, { skipped: true })).toMatchObject({ skipped: true, order: "0" });
  });
  it("a new decision takes the old one's place: counted once", () => {
    const db = company([est("a", "coil", "10", "white")], { catalog, jobMaterials: [dec("old", { ownQty: "7" })] });
    const d = decide(db, "jM", [], { catalogItemId: "coil", variant: WHITE }, { ownQty: "4" })!;
    expect(d.save).toMatchObject({ catalogItemId: "coil", variant: WHITE, ownQty: "4", needSeen: "10" });
    expect(d.gone.map((m) => m.catalogItemId)).toEqual(["old"]);
    expect(row({ ...db, jobMaterials: [d.save] }, "coil|color=white").own).toBe("4");
  });
  it("an order's line of the old item is that colour's", () => {
    const db = company([est("a", "coil", "10", "white")], { catalog, purchaseOrders: [order("sent", [{ catalogItemId: "old", qty: "4", packSize: "1" }])] });
    expect(row(db, "coil|color=white")).toMatchObject({ ordered: "4", order: "6", checkOrderIds: [] });
  });
});

describe("unit:jobMaterials — ordered already", () => {
  const need = [est("a", "coil", "10", "white")];
  const of = (o: PurchaseOrder) => row(company(need, { purchaseOrders: [o] }), "coil|color=white");
  it("sent and received count, a cancelled one does not, a draft is only named", () => {
    const l = { catalogItemId: "coil", variant: WHITE, qty: "4", packSize: "1" };
    for (const s of ["sent", "partially_received", "received"] as const) expect(of(order(s, [l])), s).toMatchObject({ ordered: "4", order: "6" });
    expect(of(order("cancelled", [l]))).toMatchObject({ ordered: "0", order: "10", draftIds: [] });
    expect(of(order("draft", [l]))).toMatchObject({ ordered: "0", order: "10", draftIds: ["po"] });
  });
  it("another colour's order is not this one's", () => {
    expect(of(order("sent", [{ catalogItemId: "coil", variant: BRONZE, qty: "10", packSize: "1" }]))).toMatchObject({ order: "10", checkOrderIds: [] });
  });
  it("§6.7: the pack changed after the order — counted by the line's own", () => {
    const db = company([est("a", "box", "200")], { purchaseOrders: [order("sent", [{ catalogItemId: "box", qty: "2", packSize: "25" }])] });
    expect(row(db, "box")).toMatchObject({ ordered: "50", order: "150", packs: "3" });
  });
  it("§4.1: a line from before (no colour, or no pack) — «check the earlier order», nothing subtracted silently", () => {
    expect(of(order("sent", [{ catalogItemId: "coil", qty: "10", packSize: "1" }]))).toMatchObject({ ordered: "0", order: "10", checkOrderIds: ["po"] });
    expect(of(order("sent", [{ catalogItemId: "coil", variant: WHITE, qty: "10" }]))).toMatchObject({ ordered: "0", order: "10", checkOrderIds: ["po"] });
    // «check the pack» was said then: a pack is one unit
    expect(of(order("sent", [{ catalogItemId: "coil", variant: WHITE, qty: "4", checkPack: true }]))).toMatchObject({ ordered: "4", order: "6", checkOrderIds: [] });
  });
});

describe("unit:jobMaterials — what is not a decision", () => {
  const db = company([est("a", "hanger", "10")]);
  it("a material the job does not need, more than needed, not a quantity — nothing", () => {
    expect(decide(db, "jM", [], { catalogItemId: "box" }, { ownQty: "1" })).toBeNull();
    expect(decide(db, "other", [], { catalogItemId: "hanger" }, { ownQty: "1" })).toBeNull();
    for (const q of ["10.5", "-1", "abc", "", "1.23456"]) expect(decide(db, "jM", [], { catalogItemId: "hanger" }, { ownQty: q }), q).toBeNull();
    expect(decide(db, "jM", [], { catalogItemId: "hanger" }, { ownQty: "10" })?.save.ownQty).toBe("10");
  });
});

describe("unit:jobMaterials — server rows", () => {
  it("there and back; two phones' records of one material have one id; no variant is '', never null", () => {
    const m = dec("coil", { variant: WHITE, ownQty: "2.5" });
    expect(jobMaterialFromRow({ id: "the-server's", ...jobMaterialToRow(m, "c1"), own_qty: "2.5000", need_seen: "10.0000" })).toEqual(m);
    expect(jobMaterialToRow(dec("hanger"), "c1")).toMatchObject({ company_id: "c1", variant_attr: "", variant_value: "", deleted_at: null });
    expect("id" in jobMaterialToRow(m, "c1")).toBe(false);
  });
  it("the decision of a job only", () => {
    expect(decisionsOf(company([], { jobMaterials: [dec("hanger", {}, "other")] }), "jM").size).toBe(0);
  });
  it("an order's line: the colour and the pack there and back; a line without them does not name the columns", () => {
    const l: PurchaseOrderLine = { id: "l", position: 0, name: "x", qty: "2", unit: "ft", receivedQty: "0", checkPack: false, variant: WHITE, packSize: "2.6" };
    const r = poLineToRow(l, "o", "c");
    expect(r).toMatchObject({ variant_attr: "color", variant_value: "white", pack_size: 2.6 });
    expect(posFromRows([{ id: "o" }], [{ ...r, received_qty: 0, pack_size: "2.6000" }], [])[0]!.lines[0]).toEqual(l);
    const { variant: _v, packSize: _p, ...old } = l;
    const o = poLineToRow(old, "o", "c");
    expect(Object.keys(o).some((k) => /variant|pack_size/.test(k))).toBe(false);
    expect(bySameColumns([r, o, r])).toEqual([[r, r], [o]]);
  });
  it("what the server would refuse never stops the order: a colour too long is left out", () => {
    const l: PurchaseOrderLine = { id: "l", position: 0, name: "x", qty: "2", unit: "ft", receivedQty: "0", checkPack: false, variant: { attr: "color", value: "a".repeat(121) }, packSize: "0" };
    expect(Object.keys(poLineToRow(l, "o", "c")).some((k) => /variant|pack_size/.test(k))).toBe(false);
  });
});
