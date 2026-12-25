/**
 * unit:salesCoSignature — #5354: a salesman's change order agreed by word and then signed by the client reads as signed.
 *  - a salesman: his reader (public.sales_change_order_signatures: id, channel), never the approvals table;
 *  - the office: the table, never the reader;
 *  - a server before the migration (PGRST202): not known to be signed, the load goes on; any other failure fails the load.
 * Red before the fix: the reader was not called, the change order stayed «agreed by word». Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
let reader: { data: unknown; error: { message: string; code?: string } | null };
const called: string[] = [];
const asked: unknown[] = [];
const READER = "sales_change_order_signatures";
function builder(answer: () => unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => {
      called.push(t);
      return builder(() => ({ data: rows[t] ?? [], error: null }));
    },
    rpc: (fn: string, args: unknown) => {
      called.push(fn);
      if (fn === READER) asked.push(args);
      return builder(() => (fn === READER ? reader : { data: [], error: null }));
    },
  },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { coSignedVia } from "../src/data/changeOrders";

const ME = "u-sam";
const as = (role: string) => { rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Sam" } }]; };
const signed = async () => {
  const db = await loadCompanyDB("co-1", ME);
  return Object.fromEntries((db.changeOrders ?? []).map((c) => [c.id, coSignedVia(c)]));
};
beforeEach(() => {
  called.length = 0;
  asked.length = 0;
  as("sales");
  rows.jobs = [{ id: "j-1", property_id: "p-1", title: "Job", status: "scheduled", created_by: ME }];
  const co = { job_id: "j-1", amount_cents: 1000, tax_cents: 0, status: "approved", approval_method: "manual", doc: { lines: [] } };
  rows.change_orders = [{ ...co, id: "co-signed" }, { ...co, id: "co-word" }];
  rows.change_order_approvals = [];   // RLS: the salesman reads none
  reader = { data: [{ id: "co-signed", channel: "portal" }], error: null };
});

describe("repo: the client's signature on a salesman's change order (#5354)", () => {
  it("С1: agreed by word, then signed by the link — signed; the one only agreed by word is not", async () => {
    expect(await signed()).toEqual({ "co-signed": "portal", "co-word": undefined });
    expect(called).not.toContain("change_order_approvals");
    // by the function's own argument: a wrong name is PGRST202 too, and would read as «no migration yet»
    expect(asked).toEqual([{ p_company_id: "co-1" }]);
  });
  it("nothing approved: the reader is not called", async () => {
    rows.change_orders = rows.change_orders!.map((c) => ({ ...c, status: "sent", approval_method: null }));
    await signed();
    expect(called).not.toContain(READER);
  });
  it("the office reads the table as before", async () => {
    as("office");
    rows.change_order_approvals = [{ id: "a-1", change_order_id: "co-word", channel: "on_site" }];
    expect(await signed()).toEqual({ "co-signed": undefined, "co-word": "on_site" });
    expect(called).not.toContain(READER);
  });
  it("a server before the migration (PGRST202): not known to be signed, the load goes on", async () => {
    reader = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
    expect(await signed()).toEqual({ "co-signed": undefined, "co-word": undefined });
  });
  it("any other failure fails the load (never quietly «agreed by word»)", async () => {
    reader = { data: null, error: { message: "TypeError: Failed to fetch", code: "" } };
    await expect(loadCompanyDB("co-1", ME)).rejects.toBeTruthy();
  });
});
