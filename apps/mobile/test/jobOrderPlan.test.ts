/**
 * unit:jobOrderPlan — #5318 PR 90-3 (docs/specs/90 §3.1, §3.9): what the drafts of a job become when the need, a decision or another order
 * changed; a person's own number is never touched; a sent order never changes; two drafts of one material become one.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, Job, JobMaterial, PurchaseOrder, PurchaseOrderLine } from "../src/data/types";
import { answerEarlier, decide, jobMaterialRows } from "../src/features/jobMaterials";
import { jobMaterialId } from "../src/features/jobMaterialRecord";
import { lineOfItem } from "../src/features/purchaseOrders";
import { droppedNeeds, needsKnown, planJobOrders, settledLine, type JobOrderPlan } from "../src/features/jobOrderPlan";
import { poLineToRow, posFromRows, poToRow } from "../src/features/purchaseOrderRows";

const mat = (id: string, over: Partial<CatalogItem> = {}): CatalogItem => ({ id, kind: "material", name: id, unit: "ea", priceCents: 0, supplierId: "s1", packSize: "1", ...over });
const COIL = mat("coil", { unit: "ft", variants: { color: { white: { sku: "W" }, bronze: { sku: "B" } } } });
const WHITE = { attr: "color", value: "white" };
type NeedOf = [item: string, qty: string, color?: string];
const estOf = (needs: NeedOf[]): Estimate => ({
  ...(makeSeed().estimates[0] as Estimate), id: "eM", status: "approved", approval: { optionId: "o", addonIds: [] },
  doc: { settings: {}, options: [{ id: "o", name: "O", lines: needs.map(([i, quantity, value], n) => ({ id: `n${n}`, name: i, group: "material", quantity, unit: "ea", unitPriceCents: 0, catalogItemId: i, ...(value ? { source: { module: "m", key: `n${n}`, variant: { attr: "color", value } } } : {}) })) }] },
}) as unknown as Estimate;
function company(needs: NeedOf[], over: Partial<DB> = {}): DB {
  const db = makeSeed();
  return { ...db, catalog: [COIL, mat("hanger"), mat("box", { packSize: "50", purchaseUnit: "box" }), mat("paint", { supplierId: "s2" })], estimates: [estOf(needs)], jobs: [{ ...(db.jobs[0] as Job), id: "jM", estimateId: "eM" }], purchaseOrders: [], jobMaterials: [], ...over };
}
let n = 0;
const O = { withCosts: false, newId: () => `new-${n++}` };
const plan = (db: DB) => planJobOrders(db, "jM", [], O);
/** what the store does with a plan; the orders then read back from the server's rows, as another phone sees them */
const apply = (db: DB, p: JobOrderPlan, at = "t1"): DB => {
  const changed = new Map(p.change.map((c) => [c.order.id, c.order]));
  const made = p.make.map((g) => ({ id: O.newId(), jobId: "jM", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: at, ...(g.supplierId ? { supplierId: g.supplierId } : {}), lines: g.lines.map((l, i) => ({ ...l, id: O.newId(), position: i })) }) as PurchaseOrder);
  const all = [...(db.purchaseOrders ?? []).map((o) => changed.get(o.id) ?? o), ...made];
  return { ...db, purchaseOrders: posFromRows(all.map((o) => ({ ...poToRow(o, "c"), created_at: o.createdAt })), all.flatMap((o) => o.lines.map((l) => ({ ...poLineToRow(l, o.id, "c"), received_qty: l.receivedQty }))), []) };
};
const need = (db: DB, needs: NeedOf[]): DB => ({ ...db, estimates: [estOf(needs)] });
const lines = (db: DB) => (db.purchaseOrders ?? []).filter((o) => o.status !== "cancelled").flatMap((o) => o.lines.map((l) => [o.status, l.name, l.qty]));
const quiet = (db: DB) => { const p = plan(db); expect([p.change, p.make, p.behind]).toEqual([[], [], []]); };
const setLine = (db: DB, name: string, over: Partial<PurchaseOrderLine>): DB => ({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, lines: o.lines.map((l) => (l.name === name ? { ...l, ...over } : l)) })) });
const send = (db: DB, over: Partial<PurchaseOrder> = {}): DB => ({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => (o.status === "draft" ? { ...o, status: "sent" as const, revision: 1, number: "PO-0001", ...over } : o)) });
const dec = (itemId: string, over: Partial<JobMaterial> = {}): JobMaterial => ({ id: jobMaterialId("jM", itemId, over.variant), jobId: "jM", catalogItemId: itemId, ownQty: "0", skipped: false, needSeen: "10", ...over });

describe("unit:jobOrderPlan — the drafts follow the need", () => {
  it("made once; asked again — nothing changes (also after the server's rows are read)", () => {
    const db = apply(company([["hanger", "10"], ["box", "65"], ["paint", "2"], ["coil", "30", "white"]]), plan(company([["hanger", "10"], ["box", "65"], ["paint", "2"], ["coil", "30", "white"]])));
    expect(lines(db)).toEqual([["draft", "box", "2"], ["draft", "coil · white", "30"], ["draft", "hanger", "10"], ["draft", "paint", "2"]]);
    quiet(db);
    expect(plan(db).open).toHaveLength(2);
  });
  it("С4: need 10 → 14 with 7 of our own: the draft 3 → 7; less, a new material, one not needed — the same drafts", () => {
    let db = company([["hanger", "10"]], { jobMaterials: [dec("hanger", { ownQty: "7" })] });
    db = apply(db, plan(db));
    expect(lines(db)).toEqual([["draft", "hanger", "3"]]);
    const id = db.purchaseOrders![0]!.lines[0]!.id;
    db = need(db, [["hanger", "14"]]);
    db = apply(db, plan(db));
    expect(lines(db)).toEqual([["draft", "hanger", "7"]]);
    expect(db.purchaseOrders![0]!.lines[0]!.id).toBe(id);
    db = need(db, [["hanger", "9"], ["box", "10"]]);
    db = apply(db, plan(db));
    expect(lines(db)).toEqual([["draft", "hanger", "2"], ["draft", "box", "1"]]);
    db = need(db, [["box", "10"]]);
    const p = plan(db);
    expect(p.gone).toEqual(["hanger"]);
    expect(p.change[0]!.removed).toEqual([id]);
    db = apply(db, p);
    expect(lines(db)).toEqual([["draft", "box", "1"]]);
    quiet(db);
  });
  it("the colour changed: the draft's line becomes the new colour's; a sent one stays and is named", () => {
    let db = company([["coil", "30", "white"]]);
    db = apply(db, plan(db));
    const bronze = apply(need(db, [["coil", "30", "bronze"]]), plan(need(db, [["coil", "30", "bronze"]])));
    expect(lines(bronze)).toEqual([["draft", "coil · bronze", "30"]]);
    const sent = need(send(db), [["coil", "30", "bronze"]]);
    const p = plan(sent);
    expect(p.extra).toMatchObject([{ number: "PO-0001", name: "coil · white", qty: "30" }]);
    expect(p.change).toEqual([]);
    expect(p.make[0]!.lines.map((l) => [l.name, l.qty])).toEqual([["coil · bronze", "30"]]);
  });
  it("«do not order» takes the counted line out; back — the whole need (С3)", () => {
    let db = company([["hanger", "10"], ["box", "10"]]);
    db = apply(db, plan(db));
    const skipped = { ...db, jobMaterials: [dec("hanger", { skipped: true })] };
    const off = apply(skipped, plan(skipped));
    expect(lines(off)).toEqual([["draft", "box", "1"]]);
    const on = { ...off, jobMaterials: [] };
    expect(lines(apply(on, plan(on)))).toEqual([["draft", "box", "1"], ["draft", "hanger", "10"]]);
  });
  it("№3: «do not order» or all of it is our own, and the line is a person's (his number, or added by him): it stays, «0 now» is said; «update» takes it out, «keep» — quiet", () => {
    const db = apply(company([["hanger", "10"], ["box", "10"]]), plan(company([["hanger", "10"], ["box", "10"]])));
    for (const hand of [{ qty: "5" }, { bomQty: undefined }]) for (const say of [{ skipped: true }, { ownQty: "10" }]) {
      const now = { ...setLine(db, "hanger", hand), jobMaterials: [dec("hanger", say)] };
      const p = plan(now);
      expect([p.change, p.make]).toEqual([[], []]);
      expect(p.behind).toMatchObject([{ name: "hanger", qty: hand.qty ?? "10", now: "0" }]);
      const b = p.behind[0]!;
      const put = (how: "update" | "keep") => ({ ...now, purchaseOrders: [settledLine(now, "jM", [], O, b.orderId, b.lineId, how)!.order] });
      expect(lines(put("update"))).toEqual([["draft", "box", "1"]]);
      quiet(put("keep"));
    }
  });
  it("№2: another pack and no price to be seen: the old pack's price does not stay — a new line without one; the same pack keeps it", () => {
    const db = setLine(apply(company([["box", "65"]]), plan(company([["box", "65"]]))), "box", { costCents: 700 });
    const id = db.purchaseOrders![0]!.lines[0]!.id;
    const p = plan({ ...db, catalog: db.catalog.map((c) => (c.id === "box" ? { ...c, packSize: "10" } : c)) });
    const l = p.change[0]!.order.lines[0]!;
    expect([l.qty, l.packSize, l.costCents]).toEqual(["7", "10", undefined]);
    expect(l.id).not.toBe(id);
    expect(p.change[0]!.removed).toEqual([id]);
    expect(plan(need(db, [["box", "165"]])).change[0]!.order.lines[0]).toMatchObject({ id, qty: "4", costCents: 700 });
  });
  it("an order's supplier picked by hand, a draft made before the variant was kept: the same material is not added again", () => {
    let db = company([["coil", "30", "white"], ["hanger", "5"]]);
    db = apply(db, plan(db));
    const moved = { ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, supplierId: "s9" })) };
    quiet(moved);
    const old = setLine(db, "coil · white", { variant: undefined, packSize: undefined });
    const p = plan(old);
    expect(p.make).toEqual([]);
    expect(lines(apply(old, p))).toEqual(lines(db));
    // …and one whose name does not say it: left as it is and said (№1); the needed colour is added
    const odd = setLine(old, "coil · white", { name: "Coil from the office" });
    expect(lines(apply(odd, plan(odd)))).toEqual([["draft", "Coil from the office", "30"], ["draft", "hanger", "5"], ["draft", "coil · white", "30"]]);
  });
  it("the item has no pack size any more: the line is replaced once, not written for ever", () => {
    let db = company([["box", "65"]]);
    db = apply(db, plan(db));
    const id = db.purchaseOrders![0]!.lines[0]!.id;
    db = { ...db, catalog: db.catalog.map((c) => (c.id === "box" ? { ...c, packSize: undefined } : c)) };
    const p = plan(db);
    expect(p.change[0]!.removed).toEqual([id]);
    db = apply(db, p);
    expect(lines(db)).toEqual([["draft", "box", "65"]]);
    quiet(db);
  });
});

describe("unit:jobOrderPlan — a person's number", () => {
  const base = () => { const db = company([["box", "65"]]); return setLine(apply(db, plan(db)), "box", { qty: "5" }); };
  it("changed by hand: stays, and nothing is said while the need is the same", () => {
    quiet(base());
  });
  it("the need changed: said, not touched; «update» takes the new number, «keep» — his, until the need changes again", () => {
    const db = need(base(), [["box", "165"]]);
    const p = plan(db);
    expect(p.change).toEqual([]);
    expect(p.behind).toMatchObject([{ name: "box", qty: "5", now: "4", unit: "box" }]);
    const b = p.behind[0]!;
    const put = (how: "update" | "keep") => { const r = settledLine(db, "jM", [], O, b.orderId, b.lineId, how)!; return { ...db, purchaseOrders: [r.order] }; };
    expect(lines(put("update"))).toEqual([["draft", "box", "4"]]);
    quiet(put("update"));
    const kept = put("keep");
    expect(lines(kept)).toEqual([["draft", "box", "5"]]);
    quiet(kept);
    expect(plan(need(kept, [["box", "10"]])).behind).toMatchObject([{ qty: "5", now: "1" }]);
    expect(settledLine(kept, "jM", [], O, b.orderId, b.lineId, "update")).toBeNull();
  });
  it("not needed at all: his line stays and is said; «update» takes it out", () => {
    const db = need(base(), [["hanger", "1"]]);
    const b = plan(db).behind[0]!;
    expect(b).toMatchObject({ qty: "5", now: "0" });
    expect(settledLine(db, "jM", [], O, b.orderId, b.lineId, "update")).toMatchObject({ removed: [b.lineId], order: { lines: [] } });
    const kept = settledLine(db, "jM", [], O, b.orderId, b.lineId, "keep")!;
    expect(plan({ ...db, purchaseOrders: [kept.order] }).behind).toEqual([]);
  });
  it("added by hand: never changed; beside the counted line — not asked about; alone — the need is said, no second line", () => {
    const own = { id: "own", position: 9, catalogItemId: "box", name: "box", qty: "1", unit: "box", receivedQty: "0", checkPack: false, packSize: "50" };
    const with_ = (db: DB): DB => ({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, lines: [...o.lines, own] })) });
    const db = company([["box", "65"]]);
    quiet(with_(apply(db, plan(db))));
    const alone = with_({ ...db, purchaseOrders: [{ id: "d", jobId: "jM", supplierId: "s1", status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "t", lines: [] }] });
    const p = plan(alone);
    expect([p.change, p.make]).toEqual([[], []]);
    expect(p.behind).toMatchObject([{ lineId: "own", qty: "1", now: "2" }]);
  });
  it("the basket: a material taken out of its only draft is «do not order»; a spare second line of it is not", () => {
    const db = apply(company([["box", "65"], ["hanger", "10"]]), plan(company([["box", "65"], ["hanger", "10"]])));
    const o = db.purchaseOrders![0]!;
    const without = (name: string) => ({ ...o, lines: o.lines.filter((l) => l.name !== name) });
    expect(droppedNeeds(db, "jM", [], o, without("hanger"))).toEqual([{ catalogItemId: "hanger" }]);
    expect(droppedNeeds(db, "jM", [], { ...o, lines: [...o.lines, { ...o.lines[0]!, id: "2nd" }] }, o)).toEqual([]);
    expect(droppedNeeds(need(db, [["box", "65"]]), "jM", [], o, without("hanger"))).toEqual([]);
  });
});

describe("unit:jobOrderPlan — ordered already", () => {
  it("sent: nothing to order again; needed more — the rest in a new draft; less — «too much», the order as it was", () => {
    let db = company([["hanger", "10"]]);
    db = send(apply(db, plan(db)));
    quiet(db);
    expect(plan(db).rows[0]).toMatchObject({ order: "0", ready: true, inOrders: [{ number: "PO-0001", qty: "10" }] });
    const more = plan(need(db, [["hanger", "14"]]));
    expect(more.change).toEqual([]);
    expect(more.make[0]!.lines.map((l) => l.qty)).toEqual(["4"]);
    const less = plan(need(db, [["hanger", "8"]]));
    expect([less.change, less.make]).toEqual([[], []]);
    expect(less.rows[0]).toMatchObject({ over: "2", order: "0" });
  });
  it("two phones, an older app: two drafts of one material become one, the same on every phone", () => {
    const db = company([["hanger", "10"], ["box", "65"]]);
    const a = apply(db, plan(db), "t1").purchaseOrders!;
    const b = apply(db, plan(db), "t2").purchaseOrders!;
    for (const purchaseOrders of [[...a, ...b], [...b, ...a]]) {
      const p = plan({ ...db, purchaseOrders });
      expect(p.change.map((c) => [c.order.id, c.order.status, c.order.lines.length])).toEqual([[b[0]!.id, "cancelled", 0]]);
      expect(p.open).toEqual([a[0]!.id]);
    }
    // his number on one of them stands, the counted one goes
    const his = setLine({ ...db, purchaseOrders: b }, "hanger", { qty: "6" }).purchaseOrders!;
    const both = { ...db, purchaseOrders: [...a, ...his] };
    expect(lines(apply(both, plan(both))).sort()).toEqual([["draft", "box", "2"], ["draft", "hanger", "6"]]);
    // one of them was sent already: the other phone's draft has nothing left to order
    const sent = { ...db, purchaseOrders: [...send({ ...db, purchaseOrders: a }).purchaseOrders!, ...b] };
    const after = apply(sent, plan(sent));
    expect(lines(after)).toEqual([["sent", "box", "2"], ["sent", "hanger", "10"]]);
    quiet(after);
  });
});

describe("unit:jobOrderPlan — an earlier order nobody answered about", () => {
  const old = (over: Partial<PurchaseOrderLine> = {}, id = "old"): PurchaseOrder => ({ id, jobId: "jM", supplierId: "s1", status: "received", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t0", lines: [{ id: `${id}-l`, position: 0, catalogItemId: "coil", name: "coil · white", qty: "2", unit: "roll", receivedQty: "2", checkPack: true, bomQty: "20", ...over }] });
  const db = company([["coil", "30", "white"], ["hanger", "5"]], { purchaseOrders: [old()] });
  const answer = (d: DB, qty: string) => {
    const r = answerEarlier(d, "jM", [], { catalogItemId: "coil", variant: WHITE }, qty);
    if (!r.ok) throw new Error(r.reason);
    return { ...d, jobMaterials: [r.save!] };
  };
  const coil = (d: DB) => jobMaterialRows(d, "jM", []).find((r) => r.item.id === "coil")!;
  it("no number until it is answered; the rest is ordered", () => {
    expect(coil(db)).toMatchObject({ ready: false, checkOrderIds: ["old"], checkLineIds: ["old-l"] });
    expect(plan(db).make.flatMap((g) => g.lines.map((l) => l.name))).toEqual(["hanger"]);
  });
  it("«count 20» — 10 more; «do not count» — the whole need; the decision beside it stays", () => {
    expect(coil(answer(db, "20"))).toMatchObject({ ready: true, ordered: "20", order: "10" });
    expect(coil(answer(db, "0"))).toMatchObject({ ready: true, ordered: "0", order: "30" });
    const own = { ...db, jobMaterials: [dec("coil", { variant: WHITE, ownQty: "7" })] };
    expect(coil(answer(own, "20"))).toMatchObject({ own: "7", order: "3" });
    // taken back «our own» — the answer is not asked for again: the record stays
    const back = decide(answer(own, "20"), "jM", [], { catalogItemId: "coil", variant: WHITE }, { ownQty: "0" });
    expect(back).toMatchObject({ ok: true, save: { ownQty: "0", ordered: { qty: "20", basis: "old-l:2" } }, gone: [] });
  });
  it("the answer holds for those lines only: another unclear order — asked again; none left, or foreign ids — counts for nothing", () => {
    const said = answer(db, "20");
    expect(coil({ ...said, purchaseOrders: [old(), old({}, "old2")] })).toMatchObject({ ready: false, ordered: "0" });
    expect(coil({ ...said, purchaseOrders: [] })).toMatchObject({ ready: true, ordered: "0", order: "30" });
    expect(coil({ ...said, purchaseOrders: [{ ...old(), jobId: "other" }] })).toMatchObject({ ready: true, ordered: "0" });
    const foreign = { ...said, jobMaterials: [{ ...said.jobMaterials[0]!, ordered: { qty: "20", basis: "foreign:1,old-l:2" } }] };
    expect(coil(foreign)).toMatchObject({ ready: false, ordered: "0" });
  });
  it("nothing to answer about, not a quantity — refused", () => {
    expect(answerEarlier(db, "jM", [], { catalogItemId: "hanger" }, "1")).toEqual({ ok: false, reason: "not_needed" });
    for (const q of ["", "-1", "NaN", "1.23456"]) expect(answerEarlier(db, "jM", [], { catalogItemId: "coil", variant: WHITE }, q)).toEqual({ ok: false, reason: "bad_quantity" });
  });
  it("what is in the draft stays while it is not answered", () => {
    const made = company([["coil", "30", "white"]]);
    const d = apply(made, plan(made));
    quiet(need({ ...d, purchaseOrders: [...d.purchaseOrders!, old()] }, [["coil", "40", "white"]]));
  });
});

describe("unit:jobOrderPlan — when the need cannot be told", () => {
  it("no estimate on the phone, or no option chosen — unknown; a job without an estimate is told by its lines", () => {
    const db = company([["hanger", "1"]]);
    expect(needsKnown(db, "jM")).toBe(true);
    expect(needsKnown({ ...db, estimates: [] }, "jM")).toBe(false);
    const e = db.estimates[0]!;
    const two = { ...e, approval: undefined, doc: { ...e.doc!, options: [e.doc!.options[0]!, { ...e.doc!.options[0]!, id: "o2" }] } } as Estimate;
    expect(needsKnown({ ...db, estimates: [two] }, "jM")).toBe(false);
    expect(needsKnown({ ...db, jobs: [{ ...db.jobs[0]!, estimateId: undefined }], estimates: [] }, "jM")).toBe(true);
    expect(needsKnown(db, "none")).toBe(false);
  });
});

describe("unit:jobOrderPlan — the review of #5351", () => {
  const draftOf = (ls: Partial<PurchaseOrderLine>[], over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
    id: "d1", jobId: "jM", supplierId: "s1", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: "t0", ...over,
    lines: ls.map((l, i) => ({ id: `${over.id ?? "d1"}-${i}`, position: i, name: "x", qty: "1", unit: "ea", receivedQty: "0", checkPack: false, ...l })),
  });
  const cat = (db: DB, id: string, o: Partial<CatalogItem>): DB => ({ ...db, catalog: db.catalog.map((c) => (c.id === id ? { ...c, ...o } : c)) });
  const drafted = (db: DB): DB => apply(db, plan(db));
  const row = (db: DB, id = "hanger") => jobMaterialRows(db, "jM", []).find((r) => r.item.id === id)!;

  it("№1: a line of no colour never stands for the colours needed: they are added, it is told apart", () => {
    const db = company([["coil", "30", "white"], ["coil", "40", "bronze"]], { purchaseOrders: [draftOf([{ catalogItemId: "coil", name: "coil", unit: "ft" }])] });
    const p = plan(db);
    expect(p.noVariant).toEqual([{ orderId: "d1", lineId: "d1-0", catalogItemId: "coil", name: "coil", qty: "1", unit: "ft", attr: "color", values: ["white", "bronze"] }]);
    expect(lines(apply(db, p))).toEqual([["draft", "coil", "1"], ["draft", "coil · bronze", "40"], ["draft", "coil · white", "30"]]);
    expect(plan(apply(db, p))).toMatchObject({ change: [], make: [], noVariant: [{ lineId: "d1-0" }] });
  });
  it("№1: «Add an item»: the only colour is written, several are asked, none — no question", () => {
    expect(lineOfItem(COIL, false)).toMatchObject({ line: { name: "coil", itemUnit: "ft" }, ask: { attr: "color", values: ["white", "bronze"] } });
    expect(lineOfItem(COIL, false).line).not.toHaveProperty("variant");
    const chosen = lineOfItem(COIL, false, WHITE);
    expect(chosen).toEqual({ line: expect.objectContaining({ name: "coil · white", variant: WHITE, supplierSku: "W", packSize: "1" }) });
    expect(lineOfItem(mat("c1", { variants: { color: { white: { sku: "W" } } } }), false)).toMatchObject({ line: { variant: WHITE, supplierSku: "W" } });
    expect(lineOfItem(mat("p", { supplierSku: "P", costCents: 10, packSize: "50", purchaseUnit: "box" }), true)).toEqual({ line: { catalogItemId: "p", name: "p", qty: "1", unit: "box", receivedQty: "0", checkPack: false, itemUnit: "ea", packSize: "50", supplierSku: "P", costCents: 500 } });
    expect(lineOfItem(mat("r", { packSize: undefined, purchaseUnit: "roll" }), false).line).not.toHaveProperty("packSize");
  });

  it("№3: the answer holds while the unclear lines hold what they held (cancelled — what came)", () => {
    const old = draftOf([{ catalogItemId: "coil", name: "coil · white", qty: "2", unit: "roll", checkPack: true }], { id: "old", status: "sent" });
    const db = company([["coil", "30", "white"]], { purchaseOrders: [old] });
    const r = answerEarlier(db, "jM", [], { catalogItemId: "coil", variant: WHITE }, "20");
    if (!r.ok) throw new Error(r.reason);
    expect(r.save!.ordered).toEqual({ qty: "20", basis: "old-0:2" });
    const said = (o: PurchaseOrder) => row({ ...db, jobMaterials: [r.save!], purchaseOrders: [o] }, "coil");
    expect(said(old)).toMatchObject({ ready: true, order: "10" });
    expect(said({ ...old, status: "partially_received", lines: [{ ...old.lines[0]!, receivedQty: "1" }] })).toMatchObject({ ready: true, order: "10" });
    expect(said({ ...old, lines: [{ ...old.lines[0]!, qty: "5" }] })).toMatchObject({ ready: false, ordered: "0" });
    expect(said({ ...old, status: "cancelled", lines: [{ ...old.lines[0]!, receivedQty: "1" }] })).toMatchObject({ ready: false, ordered: "0" });
  });
  it("№3: more unclear lines than one answer holds: not kept, asked", () => {
    const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const db = company([["coil", "30", "white"]], { purchaseOrders: [draftOf(Array.from({ length: 220 }, (_, i) => ({ id: id(i), catalogItemId: "coil", name: "coil", unit: "ft", packSize: "1" })), { id: "old", status: "sent" })] });
    expect(answerEarlier(db, "jM", [], { catalogItemId: "coil", variant: WHITE }, "20")).toEqual({ ok: false, reason: "too_many" });
  });

  it("№5: no pack size, bought in the item's unit: 65 sent — 0 to order; 80 — 15 more; a pack put in later changes nothing", () => {
    const bare = (qty: string) => cat(company([["hanger", qty]]), "hanger", { packSize: undefined });
    const db = send(drafted(bare("65")));
    expect(db.purchaseOrders![0]!.lines[0]).toMatchObject({ qty: "65", packSize: "1", checkPack: true, itemUnit: "ea" });
    expect(row(db)).toMatchObject({ ready: true, ordered: "65", order: "0" });
    expect(plan(need(db, [["hanger", "80"]])).make[0]!.lines[0]).toMatchObject({ qty: "15" });
    expect(row(cat(db, "hanger", { packSize: "50", purchaseUnit: "box" }))).toMatchObject({ ordered: "65", order: "0" });
  });
  it("№5: a «roll» of no known size is asked about; an older line — by what it says", () => {
    const roll = send(drafted(cat(company([["hanger", "65"]]), "hanger", { packSize: undefined, purchaseUnit: "roll" })));
    expect(roll.purchaseOrders![0]!.lines[0]).not.toHaveProperty("packSize");
    expect(row(roll)).toMatchObject({ ready: false, checkOrderIds: [roll.purchaseOrders![0]!.id] });
    const sent = (l: Partial<PurchaseOrderLine>) => row({ ...company([["hanger", "65"]]), purchaseOrders: [draftOf([{ catalogItemId: "hanger", qty: "65", ...l }], { status: "sent" })] });
    expect(sent({ checkPack: true, unit: " EA" })).toMatchObject({ ready: true, order: "0" });
    expect(sent({ checkPack: true, unit: "box" })).toMatchObject({ ready: false });
    expect(sent({ checkPack: false })).toMatchObject({ ready: false });
  });

  it("№5: rolls of no known size in a draft, then the size is put in: the line is still ours and is counted again", () => {
    const db = cat(company([["hanger", "2"]]), "hanger", { packSize: undefined, purchaseUnit: "roll" });
    const packed = [{ catalogItemId: "hanger", qty: "2", packed: true }];
    const d = apply(db, planJobOrders(db, "jM", packed, O));
    expect(d.purchaseOrders![0]!.lines[0]).toMatchObject({ qty: "2", unit: "roll", bomQty: "2" });
    const p = planJobOrders(cat(d, "hanger", { packSize: "50" }), "jM", packed, O);
    expect(p.behind).toEqual([]);
    expect(p.change[0]!.order.lines[0]).toMatchObject({ qty: "2", packSize: "50", bomQty: "100" });
  });

  it("№6: which draft stays goes by the id, not by a time each phone has its own", () => {
    const db = company([["hanger", "10"]]);
    const a = drafted(db).purchaseOrders![0]!;
    const b = drafted(db).purchaseOrders![0]!;
    const keep = [a.id, b.id].sort()[0];
    for (const [ta, tb] of [["t1", "t2"], ["t2", "t1"]]) {
      const p = plan({ ...db, purchaseOrders: [{ ...a, createdAt: ta! }, { ...b, createdAt: tb! }] });
      expect(p.open).toEqual([keep]);
    }
  });

  describe("№7: the item is another supplier's now", () => {
    const at1 = (over: Partial<CatalogItem> = {}) => cat(company([["hanger", "10"], ["box", "50"]]), "hanger", { supplierSku: "S1", costCents: 100, ...over });
    const W = { ...O, withCosts: true };
    const to2 = (db: DB) => cat(db, "hanger", { supplierId: "s2", supplierSku: "S2", costCents: 70 });
    const first = () => { const db = at1(); return apply(db, planJobOrders(db, "jM", [], W)); };
    it("the line goes whole: his draft, his code, his price; a person's number goes with it", () => {
      const db = first();
      const p = planJobOrders(to2(db), "jM", [], { ...W, noNew: true });
      expect(p.make).toMatchObject([{ supplierId: "s2", lines: [{ name: "hanger", qty: "10", supplierSku: "S2", costCents: 70 }] }]);
      expect(p.change[0]!.order.lines.map((l) => l.name)).toEqual(["box"]);
      const his = planJobOrders(to2(setLine(db, "hanger", { qty: "25" })), "jM", [], { ...W, noNew: true });
      expect(his.make[0]!.lines[0]).toMatchObject({ qty: "25", bomQty: "10", supplierSku: "S2" });
      quiet(apply(to2(setLine(db, "hanger", { qty: "25" })), his));
    });
    it("into his draft when there is one", () => {
      const db = first();
      const with2 = { ...db, purchaseOrders: [...db.purchaseOrders!, draftOf([{ catalogItemId: undefined, name: "tape" }], { id: "z2", supplierId: "s2" })] };
      const p = planJobOrders(to2(with2), "jM", [], W);
      expect(p.make).toEqual([]);
      expect(p.change.find((c) => c.order.id === "z2")!.order.lines.map((l) => l.name)).toEqual(["tape", "hanger"]);
    });
    it("a person chose the order's supplier (the item's code is the same): left there and said; «move» moves it", () => {
      const db = first();
      const chosen = { ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, supplierId: "s9" })) };
      const p = plan(chosen);
      expect([p.change, p.make]).toEqual([[], []]);
      const id = chosen.purchaseOrders![0]!.lines.find((l) => l.name === "hanger")!.id;
      expect(p.elsewhere).toContainEqual({ orderId: chosen.purchaseOrders![0]!.id, lineId: id, name: "hanger", supplierId: "s1" });
      expect(planJobOrders(chosen, "jM", [], { ...O, noNew: true, move: id }).make).toMatchObject([{ supplierId: "s1", lines: [{ name: "hanger" }] }]);
    });
  });

  it("№8: the second draft's note and date go to the one that stays; both say something — both stay, and that is said", () => {
    const db = company([["hanger", "10"]]);
    const [a, b] = [drafted(db).purchaseOrders![0]!, drafted(db).purchaseOrders![0]!].sort((x, y) => (x.id < y.id ? -1 : 1)) as [PurchaseOrder, PurchaseOrder];
    const with_ = (x: Partial<PurchaseOrder>, y: Partial<PurchaseOrder>) => plan({ ...db, purchaseOrders: [{ ...a, ...x }, { ...b, ...y }] });
    const moved = with_({}, { note: "Gate 12", neededOn: "2026-12-30" });
    expect(moved.change.map((c) => [c.order.id, c.order.status, c.order.note, c.order.neededOn])).toEqual([[a.id, "draft", "Gate 12", "2026-12-30"], [b.id, "cancelled", "Gate 12", "2026-12-30"]]);
    expect(moved.change[1]!.after).toEqual({ orderId: a.id, note: "Gate 12", neededOn: "2026-12-30" });
    for (const [x, y] of [[{ note: "Call first" }, { note: "Gate 12" }], [{ neededOn: "2026-12-29" }, { neededOn: "2026-12-30" }], [{}, { fulfillment: "pickup" }]] as Partial<PurchaseOrder>[][]) {
      const p = with_(x!, y!);
      expect(p.spare).toEqual([{ orderId: b.id, other: a.id }]);
      expect(p.change.map((c) => [c.order.id, c.order.status, c.order.lines.length])).toEqual([[b.id, "draft", 0]]);
    }
  });

  it("№9: a quantity that cannot be read: the draft's line stays as it is, and it is said", () => {
    for (const q of ["", "abc", "-5"]) {
      const db = need(drafted(company([["hanger", "10"], ["box", "60"]])), [["hanger", q], ["box", "60"]]);
      const p = plan(db);
      expect([p.change, p.make, p.behind, p.gone], q).toEqual([[], [], [], []]);
      expect(p.unreadable, q).toEqual(["hanger"]);
    }
    const none = need(drafted(company([["hanger", "10"], ["box", "60"]])), [["hanger", "0"], ["box", "60"]]);
    expect(plan(none)).toMatchObject({ gone: ["hanger"], unreadable: [] });
  });

  it("№10: the item is counted in another unit now: the earlier order is asked about; its unit not known — counted as before", () => {
    const pc = send(drafted(cat(company([["box", "100"]]), "box", { unit: "pc" })));
    expect(pc.purchaseOrders![0]!.lines[0]).toMatchObject({ qty: "2", unit: "box", packSize: "50", itemUnit: "pc" });
    expect(row(cat(pc, "box", { unit: " PC " }), "box")).toMatchObject({ ready: true, ordered: "100" });
    expect(row(cat(pc, "box", { unit: "ft" }), "box")).toMatchObject({ ready: false, ordered: "0", checkLineIds: [pc.purchaseOrders![0]!.lines[0]!.id] });
    const older = setLine(pc, "box", { itemUnit: undefined });
    expect(row(cat(older, "box", { unit: "ft" }), "box")).toMatchObject({ ready: true, ordered: "100" });
    // …only what is seen: 40 «pc» of an item now in «ft»
    const one = setLine(send(drafted(cat(company([["hanger", "40"]]), "hanger", { unit: "pc" }))), "hanger", { itemUnit: undefined });
    expect(row(cat(one, "hanger", { unit: "ft" }))).toMatchObject({ ready: false });
  });

  it("№12: the price of a draft's line stays when its quantity changes; another pack — the pack's price", () => {
    const W = { ...O, withCosts: true };
    const db0 = cat(company([["box", "65"]]), "box", { costCents: 10 });
    const db = setLine(apply(db0, planJobOrders(db0, "jM", [], W)), "box", { costCents: 777 });
    const cost = (d: DB) => planJobOrders(d, "jM", [], W).change[0]!.order.lines[0]!;
    expect(cost(need(db, [["box", "165"]]))).toMatchObject({ qty: "4", costCents: 777 });
    expect(cost(cat(db, "box", { packSize: "25" }))).toMatchObject({ qty: "3", costCents: 250 });
  });
});
