/**
 * unit:repoJobMaterials — #5318 PR 90-1: the decisions about a job's materials and the snapshot of an order's line as loadCompanyDB reads
 * them, also from a server before 20261226290000 (no columns, no table). Harness as test/repoPlan.test.ts. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { data: unknown; error: { code: string; message: string } | null };
const rows: Record<string, Record<string, unknown>[]> = {
  memberships: [{ user_id: "u-me", role: "owner", status: "active", users: { full_name: "Owen Owner" } }],
  companies: [{ id: "co-1", name: "Test Co" }],
  purchase_orders: [{ id: "po-1", job_id: "j-1", status: "sent", revision: 1, created_at: "2026-12-24T00:00:00Z", row_version: 2 }],
};
const LINE = { id: "l-1", po_id: "po-1", position: 0, catalog_item_id: "i-1", name: "Coil (test)", qty: "2.000", unit: "roll", received_qty: "0", check_pack: false };
const srv = { noAnswer: false, noUnit: false, noColumns: null as string | null, materials: null as Answer | null, lineReads: [] as string[] };
function builder(table: string) {
  const b: Record<string, unknown> = {};
  let cols = "";
  b.select = (c?: string) => ((cols = c ?? "*"), b);
  for (const m of ["eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  const answer = (): Answer => {
    if (table === "job_materials" && srv.noAnswer && cols.includes("ordered_qty")) return { data: null, error: { code: "42703", message: "no column" } };
    if (table === "job_materials" && srv.materials) return srv.materials;
    if (table === "purchase_order_lines") {
      srv.lineReads.push(cols);
      if (srv.noColumns && cols.includes("pack_size")) return { data: null, error: { code: srv.noColumns, message: "no column" } };
      if (srv.noUnit && cols.includes("item_unit")) return { data: null, error: { code: "42703", message: "no column" } };
      return { data: [cols.includes("pack_size") ? { ...LINE, variant_attr: "color", variant_value: "white", pack_size: "50.0000", ...(cols.includes("item_unit") ? { item_unit: "ft" } : {}) } : LINE], error: null };
    }
    return { data: rows[table] ?? [], error: null };
  };
  b.then = (ok: (r: Answer) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve().then(answer).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => builder(t), rpc: (fn: string) => (fn === "estimate_links" ? builder(fn) : Promise.resolve({ data: null, error: null })) },
}));
import { loadCompanyDB } from "../src/cloud/repo";

beforeEach(() => Object.assign(srv, { noAnswer: false, noUnit: false, noColumns: null, materials: null, lineReads: [] }));

describe("unit:repoJobMaterials — #5318", () => {
  it("the decisions, the variant and the pack are read", async () => {
    srv.materials = { data: [{ id: "x", job_id: "j-1", item_id: "i-1", variant_attr: "color", variant_value: "white", own_qty: "7.0000", skipped: false, need_seen: "10.0000" }], error: null };
    const db = await loadCompanyDB("co-1", "u-me");
    expect(db.jobMaterials).toEqual([{ id: "j-1|i-1|color=white", jobId: "j-1", catalogItemId: "i-1", variant: { attr: "color", value: "white" }, ownQty: "7", skipped: false, needSeen: "10" }]);
    expect(db).not.toHaveProperty("jobMaterialsLegacy");
    expect(db.purchaseOrders?.[0]?.lines[0]).toMatchObject({ variant: { attr: "color", value: "white" }, packSize: "50" });
  });
  it("the answer about the earlier orders is read; a server without its columns — the decisions as before", async () => {
    const row = { id: "x", job_id: "j-1", item_id: "i-1", variant_attr: "", variant_value: "", own_qty: "0", skipped: false, need_seen: "10", ordered_qty: "20.0000", ordered_basis: "l-1:2" };
    srv.materials = { data: [row], error: null };
    expect((await loadCompanyDB("co-1", "u-me")).jobMaterials?.[0]?.ordered).toEqual({ qty: "20", basis: "l-1:2" });
    const { ordered_qty: _q, ordered_basis: _l, ...old } = row;
    srv.noAnswer = true;
    srv.materials = { data: [old], error: null };
    const db = await loadCompanyDB("co-1", "u-me");
    expect(db.jobMaterials).toHaveLength(1);
    expect(db.jobMaterials![0]).not.toHaveProperty("ordered");
    expect(db).not.toHaveProperty("jobMaterialsLegacy");
  });
  it("a server without the columns: the orders are read as before, their lines without the variant and the pack", async () => {
    for (const code of ["42703", "PGRST204"]) {
      Object.assign(srv, { noColumns: code, lineReads: [] });
      const db = await loadCompanyDB("co-1", "u-me");
      expect(srv.lineReads, code).toHaveLength(3);
      expect(db, code).not.toHaveProperty("purchaseOrdersLegacy");
      expect(db.purchaseOrders?.[0]?.lines, code).toEqual([{ id: "l-1", position: 0, catalogItemId: "i-1", name: "Coil (test)", qty: "2", unit: "roll", receivedQty: "0", checkPack: false }]);
    }
  });
  it("PR 90-3: the item's unit is read; a server without that column only — the variant and the pack as before", async () => {
    expect((await loadCompanyDB("co-1", "u-me")).purchaseOrders?.[0]?.lines[0]).toMatchObject({ packSize: "50", itemUnit: "ft" });
    Object.assign(srv, { noUnit: true, lineReads: [] });
    const l = (await loadCompanyDB("co-1", "u-me")).purchaseOrders?.[0]?.lines[0];
    expect(srv.lineReads).toHaveLength(2);
    expect(l).toMatchObject({ packSize: "50", variant: { attr: "color", value: "white" } });
    expect(l).not.toHaveProperty("itemUnit");
  });
  it("a server without the table: no decisions, and none are written", async () => {
    for (const code of ["42P01", "PGRST205"]) {
      srv.materials = { data: null, error: { code, message: "no table" } };
      const db = await loadCompanyDB("co-1", "u-me");
      expect(db, code).toMatchObject({ jobMaterials: [], jobMaterialsLegacy: true });
    }
  });
  it("any other failure fails the read: never «nothing was decided»", async () => {
    srv.materials = { data: null, error: { code: "57014", message: "statement timeout" } };
    await expect(loadCompanyDB("co-1", "u-me")).rejects.toBeTruthy();
    Object.assign(srv, { materials: null, noColumns: "57014" });
    await expect(loadCompanyDB("co-1", "u-me")).rejects.toBeTruthy();
  });
});
