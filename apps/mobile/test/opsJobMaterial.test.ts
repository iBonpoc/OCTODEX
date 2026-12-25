/**
 * unit:opsJobMaterial — #5318 PR 90-1: what goes to the server. A decision is one upsert on the row's own key (a repeat and a second phone
 * write the same row); an order's lines with and without the colour go apart (else the client's null clears it), and a server before
 * 20261226290000 gets the order as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
type Row = Record<string, unknown>;
const srv = { noAnswer: false, noUnit: false, rows: [] as Row[], calls: [] as { table: string; rows: Row[]; onConflict?: string }[], old: false };
const from = (table: string) => {
  // the order made by this very save: a draft with nothing in it yet
  const order = table === "purchase_orders" ? { id: "po", status: "draft", row_version: 1 } : null;
  let res: unknown = { data: order ? [order] : [], error: null, status: 200 };
  const c: Row = { then: (r: (v: unknown) => unknown) => Promise.resolve(res).then(r), maybeSingle: () => Promise.resolve({ data: order, error: null, status: 200 }) };
  for (const k of ["select", "eq", "is", "in", "order", "limit", "range", "update"]) c[k] = () => c;
  c.upsert = (b: Row | Row[], o?: { onConflict?: string }) => {
    const rows = Array.isArray(b) ? b : [b];
    srv.calls.push({ table, rows, onConflict: o?.onConflict });
    if (srv.old && rows.some((r) => "variant_attr" in r || "pack_size" in r)) res = { data: null, error: { message: "no column", code: "PGRST204" }, status: 400 };
    else if (srv.noUnit && rows.some((r) => "item_unit" in r)) res = { data: null, error: { message: "no column", code: "PGRST204" }, status: 400 };
    else if (srv.noAnswer && rows.some((r) => "ordered_qty" in r || "ordered_basis" in r)) res = { data: null, error: { message: "no column", code: "PGRST204" }, status: 400 };
    else if (table === "job_materials") {
      const key = (r: Row) => o!.onConflict!.split(",").map((k) => r[k]).join("|");
      for (const r of rows) {
        const cur = srv.rows.find((x) => key(x) === key(r));
        if (cur) Object.assign(cur, r);
        else srv.rows.push({ ...r });
      }
    }
    return c;
  };
  return c;
};
vi.mock("../src/cloud/client", () => ({ supabase: { from: (t: string) => from(t) } }));
import { applyOp, type Op } from "../src/cloud/ops";
import type { JobMaterial, PurchaseOrder } from "../src/data/types";

const m = (ownQty: string, item = "i"): JobMaterial => ({ id: `j|${item}`, jobId: "j", catalogItemId: item, ownQty, skipped: false, needSeen: "10" });
const op = (save: JobMaterial | undefined, gone: JobMaterial[] = []): Op => ({ k: "job.material", jobId: "j", ...(save ? { save } : {}), gone });
const line = (id: string, over: object = {}) => ({ id, position: 0, name: id, qty: "1", unit: "ea", receivedQty: "0", checkPack: false, ...over });
const po = (...lines: ReturnType<typeof line>[]): Op => ({ k: "po.save", removedLineIds: [], order: { id: "po", status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "t", lines } as PurchaseOrder });
const lineCalls = () => srv.calls.filter((c) => c.table === "purchase_order_lines").map((c) => c.rows);
beforeEach(() => Object.assign(srv, { noAnswer: false, noUnit: false, rows: [], calls: [], old: false }));

describe("unit:opsJobMaterial", () => {
  it("a repeat after a lost answer and another phone: one row, the last decision", async () => {
    await applyOp(op(m("7")), "c", "u1");
    await applyOp(op(m("7")), "c", "u1");
    await applyOp(op(m("4")), "c", "u2");
    expect(srv.rows).toHaveLength(1);
    expect(srv.rows[0]).toMatchObject({ company_id: "c", own_qty: "4", deleted_at: null });
  });
  it("the older records of a merged item go out in the same statement", async () => {
    await applyOp(op(m("7", "old")), "c", "u1");
    srv.calls = [];
    await applyOp(op(m("4"), [m("7", "old")]), "c", "u1");
    expect(srv.calls).toHaveLength(1);
    expect(srv.rows.filter((r) => r.deleted_at === null).map((r) => r.item_id)).toEqual(["i"]);
  });
  it("taken back: the row stays with deleted_at (§4.1); decided again — the same row", async () => {
    await applyOp(op(m("7")), "c", "u1");
    await applyOp(op(undefined, [m("7")]), "c", "u1");
    expect(srv.rows).toHaveLength(1);
    expect(srv.rows[0]!.deleted_at).toEqual(expect.any(String));
    await applyOp(op(m("3")), "c", "u1");
    expect(srv.rows).toHaveLength(1);
    expect(srv.rows[0]).toMatchObject({ own_qty: "3", deleted_at: null });
  });
  it("PR 90-3: the answer about the earlier orders goes with the decision; an older phone's save, and one that does not know it, keeps it", async () => {
    await applyOp(op({ ...m("0"), ordered: { qty: "20", basis: "l1:2" } }), "c", "u1");
    expect(srv.rows[0]).toMatchObject({ ordered_qty: "20", ordered_basis: "l1:2", deleted_at: null });
    await applyOp(op(m("4")), "c", "u2");
    expect(srv.rows).toHaveLength(1);
    expect(srv.rows[0]).toMatchObject({ own_qty: "4", ordered_qty: "20", ordered_basis: "l1:2" });
  });
  it("PR 90-3: a server without the answer's columns takes the decision without it", async () => {
    srv.noAnswer = true;
    await applyOp(op({ ...m("4"), ordered: { qty: "20", basis: "l1:2" } }), "c", "u1");
    expect(srv.rows).toMatchObject([{ own_qty: "4" }]);
    expect(srv.rows[0]).not.toHaveProperty("ordered_qty");
  });
  it("lines with and without the colour are two requests", async () => {
    await applyOp(po(line("a", { variant: { attr: "color", value: "white" }, packSize: "10" }), line("b")), "c", "u");
    expect(lineCalls().map((rs) => rs.map((r) => [r.id, "variant_attr" in r]))).toEqual([[["a", true]], [["b", false]]]);
  });
  it("PR 90-3: a server without the item's unit takes the order without it only", async () => {
    srv.noUnit = true;
    await applyOp(po(line("a", { packSize: "10", itemUnit: "pc" })), "c", "u");
    expect(lineCalls()).toHaveLength(2);
    expect(lineCalls()[0]![0]).toMatchObject({ pack_size: 10, item_unit: "pc" });
    expect(lineCalls()[1]![0]).toMatchObject({ pack_size: 10 });
    expect(lineCalls()[1]![0]).not.toHaveProperty("item_unit");
  });
  it("a server without the columns: the order goes as before", async () => {
    srv.old = true;
    await applyOp(po(line("a", { packSize: "10" })), "c", "u");
    expect(lineCalls()).toHaveLength(2);
    expect("pack_size" in lineCalls()[1]![0]!).toBe(false);
  });
});
