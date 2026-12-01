/**
 * unit:repoSentOnce — #3058 / #3162: the phone learns when an estimate last went to the client from the version the client got
 * (estimates.sent_version_id → estimate_versions.sent_at), not from the current one: after an edit the estimate is a draft with a
 * new current version that has no sent_at, and still «Изменена после отправки» / «Отправить изменения». (Was a test reading
 * repo.ts's source; #3162 — behaviour, not text.) Harness as repoLinks.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => builder(t), rpc: (fn: string) => (fn === "estimate_links" ? builder(fn) : Promise.resolve({ data: null, error: null })) },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { changedAfterSend, sentOnceAt } from "../src/features/estimateStatus";

const SENT = "2026-11-25T18:00:00.000Z";

beforeEach(() => {
  rows.memberships = [{ user_id: "u-me", role: "office", status: "active", users: { full_name: "Olga Office" } }];
  rows.customers = [{ id: "c-1", display_name: "Ann Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Elm St", address_city: "Pasadena" }];
  rows.estimate_versions = [
    { id: "v-sent", estimate_id: "e-1", sent_at: SENT },
    { id: "v-new", estimate_id: "e-1", sent_at: null },
    { id: "v-only", estimate_id: "e-2", sent_at: null },
  ];
  rows.estimates = [
    // edited after it went out: a draft, current = the new version, sent_version_id = the one the client got
    { id: "e-1", customer_id: "c-1", property_id: "p-1", title: "Gutters", status: "draft", number: "EST-1", current_version_id: "v-new", sent_version_id: "v-sent" },
    // never sent
    { id: "e-2", customer_id: "c-1", property_id: "p-1", title: "Roof", status: "draft", number: "EST-2", current_version_id: "v-only", sent_version_id: null },
  ];
});

describe("lastSentAt comes from the version the client got", () => {
  it("an estimate edited after it went out: lastSentAt is that version's sent_at — it went out once", async () => {
    const db = await loadCompanyDB("co-1", "u-me");
    const e1 = db.estimates.find((e) => e.id === "e-1")!;
    expect(e1.status).toBe("draft");
    expect(e1.lastSentAt).toBe(SENT);
    expect(sentOnceAt(e1)).toBe(SENT);
  });
  it("an estimate never sent: no lastSentAt — «Отправить», not «Отправить изменения»", async () => {
    const db = await loadCompanyDB("co-1", "u-me");
    const e2 = db.estimates.find((e) => e.id === "e-2")!;
    expect(e2.lastSentAt).toBeUndefined();
    expect(sentOnceAt(e2)).toBeUndefined();
    expect(changedAfterSend(e2)).toBe(false);
  });
});
