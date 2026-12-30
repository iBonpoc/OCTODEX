/**
 * #5533: a completed job, the client agreed to 20 more hangers since (#3860): the purchase is open for these 20 — not for what was never ordered before,
 * not for a change of before the job was completed; a closed job stays closed.
 */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, ChangeOrder, DB, Estimate, Job, JobMaterial, PurchaseOrder } from "../src/data/types";
import { withJobDone } from "../src/features/jobDone";
import { decide, jobMaterialRows, type Decided } from "../src/features/jobMaterials";
import { materialsBlock, orderAfter } from "../src/features/jobMaterialsView";
import { planJobOrders } from "../src/features/jobOrderPlan";
import { lateMaterials, purchaseClosed } from "../src/features/jobPurchaseOpen";

const DONE = "2026-12-20T18:00:00.000Z", BEFORE = "2026-12-10T10:00:00.000Z", AFTER = "2026-12-22T10:00:00.000Z";
const item = (id: string, over: Partial<CatalogItem> = {}): CatalogItem => ({ id, name: `Item ${id}`, kind: "material", unit: "ea", priceCents: 100, supplierId: "s1", active: true, ...over }) as CatalogItem;
let n = 0;
const co = (id: string, quantity: string, over: Partial<ChangeOrder> = {}, out = false): ChangeOrder => ({ id: `co${n++}`, jobId: "J", amountCents: 1, taxCents: 0, status: "approved", approvedAt: AFTER,
  lines: [{ id: "a", name: `Item ${id}`, quantity, unitPriceCents: out ? -100 : 100, item: { id, unit: "ea", ...(out ? { out: true as const } : {}) } }], ...over });
const order = (id: string, qty: string, over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({ id: `po${n++}`, jobId: "J", supplierId: "s1", status: "sent", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: BEFORE,
  lines: [{ id: `pl${n++}`, position: 0, catalogItemId: id, name: `Item ${id}`, qty, bomQty: qty, unit: "ea", itemUnit: "ea", packSize: "1", receivedQty: "0", checkPack: false }], ...over }) as PurchaseOrder;
/** 58 of «h» and 10 of «x» in the signed estimate */
const db = (over: Partial<DB> = {}, job: Partial<Job> = {}): DB => {
  const seed = makeSeed();
  const line = (id: string, quantity: string) => ({ id: `l-${id}`, name: `Item ${id}`, group: "material", unit: "ea", quantity, unitPriceCents: 100, catalogItemId: id });
  return { ...seed, catalog: [item("h"), item("x"), item("new")], purchaseOrders: [], jobMaterials: [], changeOrders: [],
    estimates: [{ ...seed.estimates[0]!, id: "E", status: "approved", doc: { settings: {} as never, options: [{ id: "o", name: "O", lines: [line("h", "58"), line("x", "10")] }] }, approval: { optionId: "o", addonIds: [] } } as unknown as Estimate],
    jobs: [{ ...seed.jobs[0]!, id: "J", estimateId: "E", status: "done", completedAt: DONE, ...job }], ...over } as DB;
};
const jobOf = (d: DB) => d.jobs[0]!;
const orderOf = (d: DB) => Object.fromEntries(jobMaterialRows(d, "J", []).map((r) => [r.item.id, [r.need, r.order]]));
const plan = (d: DB) => planJobOrders(d, "J", [], { withCosts: false, newId: () => `n${n++}` });
const put = (d: DB, x: Decided): DB => {
  if (!x.ok) throw new Error(x.reason);
  const gone = new Set([...x.gone.map((m) => m.id), ...(x.save ? [x.save.id] : [])]);
  return { ...d, jobMaterials: [...(d.jobMaterials ?? []).filter((m) => !gone.has(m.id)), ...(x.save ? [x.save] : [])] };
};

describe("unit:jobPurchaseLate5533", () => {
  it("20 more agreed after the job was completed: open, 20 to order and nothing else", () => {
    for (const purchaseOrders of [[order("h", "58"), order("x", "10")], []]) {
      const d = db({ changeOrders: [co("h", "20")], purchaseOrders });
      expect(materialsBlock(d, jobOf(d), false)).toBeNull();
      expect(orderOf(d)).toEqual({ h: ["78", "20"], x: ["10", "0"] });
      expect(plan(d).make.flatMap((g) => g.lines.map((l) => [l.catalogItemId, l.qty]))).toEqual([["h", "20"]]);
    }
  });
  it("…ordered: nothing more; a second change — only its own", () => {
    const sent = [order("h", "20", { createdAt: AFTER })];
    expect(orderOf(db({ changeOrders: [co("h", "20")], purchaseOrders: sent }))).toMatchObject({ h: ["78", "0"] });
    expect(orderOf(db({ changeOrders: [co("h", "20"), co("h", "5")], purchaseOrders: sent }))).toMatchObject({ h: ["83", "5"] });
  });
  it("a material the job had not at all", () => {
    expect(orderOf(db({ changeOrders: [co("new", "4")] }))).toEqual({ h: ["58", "0"], x: ["10", "0"], new: ["4", "4"] });
  });
  it("a draft of before stays whole and takes the difference; more ordered then than needed goes into it", () => {
    const d = db({ changeOrders: [co("h", "20")], purchaseOrders: [order("h", "58", { status: "draft" })] });
    expect(plan(d).change.flatMap((c) => c.order.lines.map((l) => l.qty))).toEqual(["78"]);
    expect(orderOf(db({ changeOrders: [co("h", "20")], purchaseOrders: [order("h", "70")] }))).toMatchObject({ h: ["78", "8"] });
  });
  it("closed: nothing agreed since, agreed before, not agreed, a minus, a work, a closed job, not known when", () => {
    const shut = (d: DB) => { expect(purchaseClosed(d, jobOf(d))).toBe(true); expect(materialsBlock(d, jobOf(d), false)).toBe("job_closed"); };
    shut(db());
    shut(db({ changeOrders: [co("h", "20", { approvedAt: BEFORE })] }));
    for (const status of ["draft", "sent", "declined"] as const) shut(db({ changeOrders: [co("h", "20", { status })] }));
    shut(db({ changeOrders: [co("h", "20", {}, true)] }));
    shut(db({ changeOrders: [co("h", "20"), co("h", "20", {}, true)] }));
    shut(db({ changeOrders: [co("h", "20")], catalog: [item("h", { kind: "service" }), item("x")] }));
    shut(db({ changeOrders: [co("h", "20")] }, { closed: true }));
    shut(db({ changeOrders: [co("h", "20")] }, { completedAt: undefined }));
  });
  it("a job that is going on is bought for whole, as before", () => {
    const d = db({ changeOrders: [co("h", "20")] }, { status: "in_progress", completedAt: undefined });
    expect(lateMaterials(d, jobOf(d))).toEqual([]);
    expect(orderOf(d)).toEqual({ h: ["78", "78"], x: ["10", "10"] });
  });
  it("our own said before was of the job then; said since — of the difference; the window says the same number", () => {
    const own = (ownQty: string, needSeen: string): JobMaterial => ({ id: "J|h", jobId: "J", catalogItemId: "h", ownQty, skipped: false, needSeen });
    expect(orderOf(db({ changeOrders: [co("h", "20")], purchaseOrders: [order("h", "46")], jobMaterials: [own("12", "58")] }))).toMatchObject({ h: ["78", "20"] });
    const d = db({ changeOrders: [co("h", "20")] });
    expect(orderAfter(jobMaterialRows(d, "J", []).find((r) => r.item.id === "h")!, "own", "5")).toBe("15");
    expect(orderOf(put(d, decide(d, "J", [], { catalogItemId: "h" }, { ownQty: "5" })))).toMatchObject({ h: ["78", "15"] });
  });
  it("«do not order» a part of before is not of the difference; said of the difference — nothing to order", () => {
    const skip: JobMaterial = { id: "J|h", jobId: "J", catalogItemId: "h", ownQty: "0", skipped: false, skipQty: "10", needSeen: "58" };
    const d = db({ changeOrders: [co("h", "20")], purchaseOrders: [order("h", "48")], jobMaterials: [skip] });
    expect(orderOf(d)).toMatchObject({ h: ["78", "20"] });
    expect(orderOf(put(d, decide(d, "J", [], { catalogItemId: "h" }, { skipped: true })))).toMatchObject({ h: ["78", "0"] });
  });
  it("when it was completed: written here, read from the server", () => {
    const d = withJobDone(db({}, { status: "in_progress", completedAt: undefined }), "J", DONE);
    expect(jobOf(d)).toMatchObject({ status: "done", completedAt: DONE });
    expect(Date.parse(jobOf(withJobDone(d, "J")).completedAt!)).toBeGreaterThan(0);
  });
});
