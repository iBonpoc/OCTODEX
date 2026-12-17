/**
 * unit:repoLeadStatus — #789 / #2707: the read of a company puts a lead's database status through leadStatusFromDb, so an
 * archived won lead comes in «won», our refusal «declined», the rest «lost» (not every archived one «lost»).
 */
import { describe, expect, it, vi } from "vitest";

const lead = (id: string, extra: Record<string, unknown>) => ({ id, contact_name: id, phone: "5555550100", received_at: "2026-11-08T10:00:00Z", message: "", ...extra });
const rows: Record<string, Record<string, unknown>[]> = {
  memberships: [{ user_id: "u-me", role: "office", status: "active", users: { full_name: "Olga Office" } }],
  leads: [
    lead("l-won", { status: "archived", won_via: "manual" }),
    lead("l-ours", { status: "archived", lost_reason: "out_of_service_area" }),
    lead("l-lost", { status: "archived", lost_reason: "price_too_high" }),
    lead("l-new", { status: "contacted" }),
  ],
};
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => builder(t), rpc: (fn: string) => (fn === "estimate_links" ? builder(fn) : Promise.resolve({ data: null, error: null })) },
}));
import { loadCompanyDB } from "../src/cloud/repo";

describe("the company's read: a lead's status", () => {
  it("archived: won by won_via, declined by our reason, else lost; the rest by the map", async () => {
    const db = await loadCompanyDB("co-1", "u-me");
    const st = Object.fromEntries(db.leads.map((l) => [l.id, l.status]));
    expect(st).toMatchObject({ "l-won": "won", "l-ours": "declined", "l-lost": "lost", "l-new": "replied" });
  });
});
