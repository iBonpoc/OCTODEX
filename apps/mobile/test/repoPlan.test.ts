/**
 * unit:repoPlan — #4725: the company's plan as loadCompanyDB reads it (company_plans). A row → Company.plan; no table yet
 * (PGRST205 / 42P01) → no plan, no mark (an older server: the company writes); any other failure → no plan and planUnread
 * (the store keeps the plan it knew — never «no plan», which would let the parked changes go). Harness as
 * test/repoPendingPayments.test.ts. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {
  memberships: [{ user_id: "u-me", role: "owner", status: "active", users: { full_name: "Owen Owner" } }],
  companies: [{ id: "co-1", name: "Test Co" }],
};
let planAnswer: { data: unknown; error: unknown } = { data: [], error: null };
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: { data: unknown; error: unknown }) => unknown, bad?: (e: unknown) => unknown) =>
    Promise.resolve(table === "company_plans" ? planAnswer : { data: rows[table] ?? [], error: null }).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => builder(t), rpc: (fn: string) => (fn === "estimate_links" ? builder(fn) : Promise.resolve({ data: null, error: null })) },
}));
import { loadCompanyDB } from "../src/cloud/repo";

beforeEach(() => {
  planAnswer = { data: [], error: null };
});

describe("unit:repoPlan — #4725", () => {
  it("a row → Company.plan, no mark", async () => {
    planAnswer = { data: [{ status: "read_only", read_only_since: "2026-12-01T00:00:00Z", source: "web", row_version: 3 }], error: null };
    const db = await loadCompanyDB("co-1", "u-me");
    expect(db.company?.plan).toMatchObject({ status: "read_only", rowVersion: 3 });
    expect(db.company).not.toHaveProperty("planUnread");
  });
  it("no table yet (an older server) → no plan, no mark: the company writes", async () => {
    planAnswer = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.company_plans'" } };
    const db = await loadCompanyDB("co-1", "u-me");
    expect(db.company).not.toHaveProperty("plan");
    expect(db.company).not.toHaveProperty("planUnread");
  });
  it("any other failure → no plan and planUnread (the store keeps the plan it knew)", async () => {
    planAnswer = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
    const db = await loadCompanyDB("co-1", "u-me");
    expect(db.company).not.toHaveProperty("plan");
    expect(db.company?.planUnread).toBe(true);
  });
});
