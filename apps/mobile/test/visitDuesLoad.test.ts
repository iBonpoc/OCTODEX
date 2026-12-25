/**
 * unit:visitDuesLoad — #5095: a tech reads no credit note, so loadCompanyDB asks the server for the ready sums of his jobs
 * (public.visit_dues) and «К оплате» counts by them; nobody else asks. Test prices: the job $3,300, the stage $3,000 paid, a credit
 * note of $500 the phone never gets → $800, not $300 (db T787 the same).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
const asked: string[] = [];
let dues: { data: unknown; error: { message: string; code?: string } | null };
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => builder(t),
    rpc: (name: string) => {
      asked.push(name);
      if (name === "visit_dues") return Promise.resolve(dues);
      // #5146: this server has no readers of a technician's jobs yet — the tables (with them: test/techJobs.test.ts)
      if (name === "tech_jobs" || name === "tech_invoices") return Object.assign(builder(name), { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "no function", code: "PGRST202" } }).then(ok) });
      return name === "company_location_sharing" ? Promise.resolve({ data: false, error: null }) : builder(name);
    },
  },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { visitDueCents } from "../src/features/visitDue";

const T = "2026-12-23T18:00:00Z";
beforeEach(() => {
  asked.length = 0;
  for (const k of Object.keys(rows)) delete rows[k];
  rows.memberships = [{ user_id: "me", role: "tech", status: "active", users: { full_name: "Mike Tech" } }];
  rows.jobs = [{ id: "j1", customer_id: "c1", property_id: "p1", title: "Gutters", status: "in_progress", contract_total_cents: 330000, created_at: T }];
  rows.visits = [{ id: "v1", job_id: "j1", property_id: "p1", status: "on_site", starts_at: T, ends_at: T, created_at: T }];
  rows.invoices = [{ id: "i1", customer_id: "c1", job_id: "j1", kind: "progress", status: "sent", total_cents: 300000, paid_cents: 300000, created_at: T }];
  dues = { data: [{ job_id: "j1", invoice_id: null, amount_cents: 80000 }], error: null };
});
const due = async () => {
  const db = await loadCompanyDB("co-1", "me");
  return [visitDueCents(db, { jobId: "j1" }), db.visits[0]!.amountDueCents];
};

describe("unit:visitDuesLoad", () => {
  it("a tech: by the server's sum, on the screen and in the list", async () => {
    expect(await due()).toEqual([80000, 80000]);
  });
  it("a server before the migration: as before; another failure fails the load (never a wrong sum)", async () => {
    dues = { data: null, error: { message: "no function", code: "PGRST202" } };
    expect(await due()).toEqual([30000, 30000]);
    dues = { data: null, error: { message: "timeout", code: "57014" } };
    await expect(due()).rejects.toMatchObject({ code: "57014" });
  });
  it("#5303: a payment into an invoice on an open visit does not finish the visit; the server's «completed» does", async () => {
    rows.payments = [{ id: "p1", invoice_id: "i1", customer_id: "c1", visit_id: "v1", method: "cash", status: "succeeded", amount_cents: 5000, received_at: T }];
    const step = async (row: object) => {
      rows.visits = [{ ...rows.visits![0]!, status: "on_site", work_started_at: null, signed_at: null, ...row }];
      const v = (await loadCompanyDB("co-1", "me")).visits[0]!;
      expect(v.payment?.amountCents).toBe(5000);
      return v.step;
    };
    expect(await step({})).toBe("on_site");
    expect(await step({ work_started_at: T })).toBe("working");
    expect(await step({ work_started_at: T, signed_at: T })).toBe("signed");
    expect(await step({ status: "completed" })).toBe("paid");
  });
  it("the office does not ask: it reads the credit notes itself", async () => {
    rows.memberships![0]!.role = "office";
    await due();
    expect(asked).not.toContain("visit_dues");
  });
});
