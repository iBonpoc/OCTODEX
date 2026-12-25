/**
 * unit:purchaseOrders — spec 37 SUP2: what a job needs to buy (the approved option + chosen add-ons, or the job's own
 * lines), only materials of the price list, summed per item, packs of the purchase unit (engine), grouped by supplier;
 * a module's line (slot S11g) replaces the core's; the moves and the status after receiving; the server rows.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, Job, PurchaseOrder } from "../src/data/types";
import { canEditOrders, canMove, canReceive, draftsForJob, fillCostsFromCatalog, jobMaterialNeeds, linesEditable, linesWithoutCost, orderTotalCents, statusAfterReceive } from "../src/features/purchaseOrders";
import { posFromRows, poLineToRow, poToRow } from "../src/features/purchaseOrderRows";

const mat = (id: string, over: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "material", name: id, unit: "ea", priceCents: 0, costCents: 37, ...over });
const line = (id: string, catalogItemId: string | undefined, quantity: string, over: object = {}) =>
  ({ id, name: id, group: "material", quantity, unit: "ea", unitPriceCents: 0, catalogItemId, ...over }) as never;

function company(): DB {
  const db = makeSeed();
  const catalog = [
    mat("hanger", { supplierId: "s1", packSize: "50", purchaseUnit: "box", supplierSku: "H-50" }),
    mat("screw", { supplierId: "s1" }),
    mat("paint", { supplierId: "s2", packSize: "1", purchaseUnit: "gal" }),
    mat("loose"),
    { id: "svc", kind: "service", name: "Install", unit: "ea", priceCents: 100 } as CatalogItem,
  ];
  const est: Estimate = {
    ...(db.estimates[0] as Estimate), id: "eP", status: "approved",
    doc: {
      settings: { tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } } as never,
      options: [
        { id: "good", name: "Good", lines: [line("x", "hanger", "10")] },
        { id: "best", name: "Best", lines: [
          line("a", "hanger", "40"), line("b", "hanger", "25"), line("c", "screw", "3.5"), line("d", "paint", "2", { optional: true }),
          line("e", "loose", "1", { optional: true }), line("f", "svc", "1", { group: "service" }), line("g", undefined, "4"),
        ] },
      ],
    },
    approval: { optionId: "best", addonIds: ["d"], signerName: "C", signature: "", at: "", channel: "on_site", totalCents: 0, depositCents: 0 },
  } as Estimate;
  const job: Job = { ...(db.jobs[0] as Job), id: "jP", estimateId: "eP" };
  return { ...db, catalog, estimates: [est, ...db.estimates], jobs: [job, ...db.jobs], purchaseOrders: [] };
}

describe("unit:purchaseOrders — what a job needs", () => {
  it("the approved option + the chosen add-on; materials of the price list only; summed per item", () => {
    expect(jobMaterialNeeds(company(), "jP")).toEqual([
      { catalogItemId: "hanger", qty: "65" },
      { catalogItemId: "screw", qty: "3.5" },
      { catalogItemId: "paint", qty: "2" },
    ]);
  });
  it("a job without an estimate: its own lines", () => {
    const db = { ...company(), jobs: [{ ...company().jobs[0]!, id: "jL", estimateId: undefined }], jobLines: [
      { id: "l1", jobId: "jL", position: 0, name: "s", catalogItemId: "screw", quantity: "2", unitPriceCents: 0, taxable: false, totalCents: 0 },
      { id: "l2", jobId: "jL", position: 1, name: "s", catalogItemId: "screw", quantity: "0.5", unitPriceCents: 0, taxable: false, totalCents: 0 },
    ] } as DB;
    expect(jobMaterialNeeds(db, "jL")).toEqual([{ catalogItemId: "screw", qty: "2.5" }]);
  });
  it("drafts by supplier, in packs: 65 hangers in boxes of 50 → 2 box; no pack size → «check the pack size»", () => {
    const g = draftsForJob(company(), "jP", [], true);
    expect(g.map((x) => x.supplierId)).toEqual(["s1", "s2"]);
    const s1 = g[0]!.lines;
    expect(s1.find((l) => l.catalogItemId === "hanger")).toMatchObject({ qty: "2", unit: "box", bomQty: "65", supplierSku: "H-50", checkPack: false, costCents: 1850 });
    expect(s1.find((l) => l.catalogItemId === "screw")).toMatchObject({ qty: "4", unit: "ea", checkPack: true, costCents: 37 });
  });
  it("who does not see costs gets no cost in the lines", () => {
    expect(draftsForJob(company(), "jP", [], false)[0]!.lines.every((l) => l.costCents === undefined)).toBe(true);
  });
  it("slot S11g: a module's line replaces the core's for the same item; packed is not divided; a new item is added", () => {
    const g = draftsForJob(company(), "jP", [
      { catalogItemId: "hanger", qty: "3", packed: true, note: "white" },
      { catalogItemId: "loose", qty: "7" },
    ], false);
    const all = g.flatMap((x) => x.lines);
    expect(all.find((l) => l.catalogItemId === "hanger")).toMatchObject({ qty: "3", note: "white" });
    // #5318: 3 packs of 50 in the item's unit — the line says what it was counted from
    expect(all.find((l) => l.catalogItemId === "hanger")!.bomQty).toBe("150");
    // an item without a supplier → the group without one (pick it in the order)
    expect(g.find((x) => !x.supplierId)!.lines[0]).toMatchObject({ catalogItemId: "loose", qty: "7", checkPack: true });
  });
  it("a module's packs are whole packs: 2.5 → 3; below 0.001 — left out (director's check of #461 №7)", () => {
    const all = draftsForJob(company(), "jP", [{ catalogItemId: "hanger", qty: "2.5", packed: true }, { catalogItemId: "loose", qty: "0.0001", packed: true }], false).flatMap((g) => g.lines);
    expect(all.find((l) => l.catalogItemId === "hanger")!.qty).toBe("3");
    expect(all.some((l) => l.catalogItemId === "loose")).toBe(false);
  });
  it("two module lines of one item are summed, their notes kept (review SUP2-а №4)", () => {
    const all = draftsForJob(company(), "jP", [
      { catalogItemId: "screw", qty: "10", note: "front" },
      { catalogItemId: "screw", qty: "5.5", note: "back" },
    ], false).flatMap((g) => g.lines);
    expect(all.find((l) => l.catalogItemId === "screw")).toMatchObject({ qty: "16", bomQty: "15.5", note: "front, back" });
  });
  it("a bad quantity of one line leaves it out, the rest of the order is made (review SUP2-а №6)", () => {
    const all = draftsForJob(company(), "jP", [{ catalogItemId: "screw", qty: "-3" }, { catalogItemId: "loose", qty: "" }], false).flatMap((g) => g.lines);
    expect(all.map((l) => l.catalogItemId).sort()).toEqual(["hanger", "paint", "screw"]);
  });
});

describe("unit:purchaseOrders — statuses and rights (map §5)", () => {
  const o = (status: PurchaseOrder["status"], lines: [string, string][]) =>
    ({ status, lines: lines.map(([qty, receivedQty], i) => ({ id: `l${i}`, position: i, name: "x", qty, unit: "ea", receivedQty, checkPack: false })) }) as PurchaseOrder;
  it("the moves as the server's status_transitions", () => {
    expect(canMove("draft", "sent")).toBe(true);
    expect(canMove("draft", "received")).toBe(false);
    expect(canMove("cancelled", "draft")).toBe(false);
    expect(canMove("received", "partially_received")).toBe(true);
    expect(linesEditable({ status: "sent" })).toBe(true);
    expect(linesEditable({ status: "partially_received" })).toBe(false);
  });
  it("after receiving (as po_receive): all → received; some → partially; every tick taken back → sent again", () => {
    expect(statusAfterReceive(o("sent", [["2", "2"], ["1", "1"]]))).toBe("received");
    expect(statusAfterReceive(o("sent", [["2", "2"], ["1", "0"]]))).toBe("partially_received");
    expect(statusAfterReceive(o("received", [["2", "1"], ["1", "1"]]))).toBe("partially_received");
    expect(statusAfterReceive(o("sent", [["2", "0"]]))).toBe("sent");
    expect(statusAfterReceive(o("received", [["2", "0"]]))).toBe("sent");
    expect(statusAfterReceive(o("partially_received", [["2", "0"]]))).toBe("sent");
  });
  it("who: the office edits; the tech receives; sales neither", () => {
    expect(canEditOrders("director") && canEditOrders("dispatcher")).toBe(true);
    expect(canEditOrders("tech") || canEditOrders("sales")).toBe(false);
    expect(canReceive("tech") && canReceive("director")).toBe(true);
    expect(canReceive("sales")).toBe(false);
  });
  it("the expected total: only when every line has a cost (engine, half up)", () => {
    const x = o("draft", [["2", "0"], ["1.5", "0"]]);
    expect(orderTotalCents({ lines: x.lines.map((l, i) => ({ ...l, costCents: [1850, 333][i] })) })).toBe(4200);
    expect(orderTotalCents(x)).toBeUndefined();
  });
});

describe("unit:purchaseOrders — server rows", () => {
  it("an order there and back (costs only when read)", () => {
    const ord: PurchaseOrder = {
      id: "o1", status: "sent", revision: 2, fulfillment: "pickup", printPrices: false, taxRatePpm: 95000, createdAt: "2026-11-08T00:00:00Z", supplierId: "s1", jobId: "j1",
      supplierName: "ABC (test)", sentAt: "2026-11-08T01:00:00Z",
      lines: [{ id: "l1", position: 0, name: "Hanger", qty: "2", unit: "box", receivedQty: "0", checkPack: false, bomQty: "65", catalogItemId: "hanger", costCents: 1850 }],
    };
    const row = poToRow(ord, "c1");
    expect(row).toMatchObject({ company_id: "c1", status: "sent", revision: 2, fulfillment: "pickup", supplier_name: "ABC (test)", deliver_to: null });
    const lr = poLineToRow(ord.lines[0]!, "o1", "c1");
    expect(lr).toMatchObject({ po_id: "o1", qty: 2, bom_qty: "65" });
    expect("received_qty" in lr).toBe(false);
    const back = posFromRows([{ ...row, created_at: ord.createdAt, number: "PO-0007" }], [{ ...lr, received_qty: "0.000" }], [{ line_id: "l1", unit_cost_cents: 1850 }]);
    expect(back).toEqual([{ ...ord, number: "PO-0007" }]);
    expect(posFromRows([{ ...row, created_at: ord.createdAt }], [{ ...lr, received_qty: 0 }], [])[0]!.lines[0]!.costCents).toBeUndefined();
  });
});

describe("unit:purchaseOrders — slot S11g in the registry", () => {
  it("an active module's lines come to the core; a switched-off or failing one adds none", async () => {
    const { registerModule, modulePurchaseKnown, modulePurchaseLines } = await import("../src/modules/registry");
    registerModule({ key: "t37mod", titleKey: "sup.title", hintKey: "sup.help", trialDays: 7, priceCentsMonthly: 0, purchaseLines: (job: { id: string }) => [{ catalogItemId: "loose", qty: "3", note: job.id }] } as never);
    registerModule({ key: "t37bad", titleKey: "sup.title", hintKey: "sup.help", trialDays: 7, priceCentsMonthly: 0, purchaseLines: () => { throw new Error("x"); } } as never);
    const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const base = company();
    const on = (keys: string[]) => ({ ...base, company: { ...base.company!, modules: Object.fromEntries(keys.map((k) => [k, { enabled: true, trialEndsAt: future, settings: {}, rowVersion: 1 }])) } }) as DB;
    expect(modulePurchaseLines(on(["t37mod", "t37bad"]), "jP")).toEqual([{ catalogItemId: "loose", qty: "3", note: "jP" }]);
    expect(modulePurchaseLines(on([]), "jP")).toEqual([]);
    // #5318: whether the module's part can be told: not when it failed, its data is not here, or it is off with parts of this job
    registerModule({ key: "t37load", titleKey: "sup.title", hintKey: "sup.help", trialDays: 7, priceCentsMonthly: 0, load: async () => ({}), purchaseLines: () => [] } as never);
    const known = (keys: string[], cloud = true, db = on(keys)) => modulePurchaseKnown(db, "jP", cloud);
    expect([known([]), known(["t37mod"]), known(["t37bad"]), known(["t37load"]), known(["t37load"], false)]).toEqual([true, true, false, false, true]);
    expect(known(["t37load"], true, { ...on(["t37load"]), moduleData: { t37load: {} } } as DB)).toBe(true);
    const off = on(["t37mod"]);
    off.company!.modules!.t37mod = { ...off.company!.modules!.t37mod!, enabled: false };
    expect(known([], true, off)).toBe(false);
    // off and its data not read: «no parts» is not known either
    const blind = on(["t37load"]);
    blind.company!.modules!.t37load = { ...blind.company!.modules!.t37load!, enabled: false };
    expect([known([], true, blind), known([], false, blind)]).toEqual([false, true]);
  });
});

describe("unit:purchaseOrders — #4900 lines with no cost", () => {
  const ln = (id: string, catalogItemId: string | undefined, costCents?: number) =>
    ({ id, name: id, catalogItemId, qty: "1", unit: "ea", receivedQty: "0", position: 0, checkPack: false, ...(costCents !== undefined ? { costCents } : {}) }) as PurchaseOrder["lines"][number];
  it("linesWithoutCost: only the lines with no cost (a cost of $0 is a cost)", () => {
    expect(linesWithoutCost([ln("a", "x", 100), ln("b", "y"), ln("c", "z", 0)]).map((l) => l.id)).toEqual(["b"]);
  });
  it("fillCostsFromCatalog: a line with no cost takes its item's pack cost; a line's own cost is never touched", () => {
    const cat = [mat("x", { costCents: 250, packSize: "4" }), mat("y", { costCents: 999 })];
    const out = fillCostsFromCatalog([ln("a", "x"), ln("b", "y", 123)], cat);
    expect(out[0]!.costCents).toBe(1000);
    expect(out[1]!.costCents).toBe(123);
  });
  it("fillCostsFromCatalog: nothing to take (no item, an item with no cost, no catalog link) — the same array, no edit", () => {
    const lines = [ln("a", "gone"), ln("b", "x"), ln("c", undefined)];
    expect(fillCostsFromCatalog(lines, [mat("x", { costCents: undefined })])).toBe(lines);
  });
});
