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
  it("«do not order» takes the line out, also one with a number of his own; back — the whole need (С3)", () => {
    let db = company([["hanger", "10"], ["box", "10"]]);
    db = setLine(apply(db, plan(db)), "hanger", { qty: "5" });
    const skipped = { ...db, jobMaterials: [dec("hanger", { skipped: true })] };
    const off = apply(skipped, plan(skipped));
    expect(lines(off)).toEqual([["draft", "box", "1"]]);
    const on = { ...off, jobMaterials: [] };
    expect(lines(apply(on, plan(on)))).toEqual([["draft", "box", "1"], ["draft", "hanger", "10"]]);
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
    // …and one whose name does not say it: left as it is, nothing added beside it
    const odd = setLine(old, "coil · white", { name: "Coil from the office" });
    expect(lines(apply(odd, plan(odd)))).toEqual([["draft", "Coil from the office", "30"], ["draft", "hanger", "5"]]);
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
    expect(back).toMatchObject({ ok: true, save: { ownQty: "0", ordered: { qty: "20", lineIds: ["old-l"] } }, gone: [] });
  });
  it("the answer holds for those lines only: another unclear order — asked again; none left, or foreign ids — counts for nothing", () => {
    const said = answer(db, "20");
    expect(coil({ ...said, purchaseOrders: [old(), old({}, "old2")] })).toMatchObject({ ready: false, ordered: "0" });
    expect(coil({ ...said, purchaseOrders: [] })).toMatchObject({ ready: true, ordered: "0", order: "30" });
    expect(coil({ ...said, purchaseOrders: [{ ...old(), jobId: "other" }] })).toMatchObject({ ready: true, ordered: "0" });
    const foreign = { ...said, jobMaterials: [{ ...said.jobMaterials[0]!, ordered: { qty: "20", lineIds: ["old-l", "foreign"] } }] };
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
