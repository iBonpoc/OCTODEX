/**
 * unit:salesForeign — #4986 (founder 20.12, #2116/#2121): a salesman sees other people's estimates and jobs without money
 * and does not change, send or sign them.
 *  - repo: the rows the tables no longer give him come from public.sales_foreign_* ((id, doc) without the money keys); the
 *    table's own row wins; the record is marked moneyHidden (show «—», never $0). Nobody else calls the readers. A server
 *    before the migration (PGRST202): none, as before; any other failure fails the load.
 *  - opOnForeignDeal: a change of such a record is not made (store.mutate) — the server would refuse it or write 0 rows.
 * Red before the fix: the readers were not read, the records were not marked. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
const readers: Record<string, { data: unknown; error: { message: string; code?: string } | null }> = {};
const called: string[] = [];
function builder(name: string, rpc = false) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) =>
    Promise.resolve(rpc ? (readers[name] ?? { data: [], error: null }) : { data: rows[name] ?? [], error: null }).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => builder(t),
    rpc: (fn: string) => {
      called.push(fn);
      return /^(sales_foreign|tech)_/.test(fn) || fn === "estimate_links" ? builder(fn, true) : Promise.resolve({ data: null, error: null });
    },
  },
}));
import { loadCompanyDB, mergeForeign } from "../src/cloud/repo";
import { opOnForeignDeal } from "../src/data/salesForeign";
import type { Op } from "../src/cloud/ops";
import type { DB } from "../src/data/types";

const ME = "u-sam";
const doc = (r: Record<string, unknown>) => ({ id: String(r.id ?? `${r.job_id}:${r.tag_id}`), doc: r });
beforeEach(() => {
  for (const k of Object.keys(readers)) delete readers[k];
  called.length = 0;
  rows.memberships = [{ user_id: ME, role: "sales", status: "active", users: { full_name: "Sam Sales" } }];
  rows.customers = [{ id: "c-1", display_name: "Ann Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Elm St", address_city: "Pasadena" }];
  rows.leads = [{ id: "l-mine", contact_name: "Lead", assigned_to: ME }];
  // his estimate (made by him), one of his lead (made by the office), another's
  rows.estimates = [
    { id: "e-mine", customer_id: "c-1", property_id: "p-1", title: "Mine", status: "sent", number: "EST-1", created_by: ME, current_version_id: "v-mine" },
    { id: "e-lead", customer_id: "c-1", property_id: "p-1", title: "Of my lead", status: "draft", number: "EST-2", created_by: "u-office", lead_id: "l-mine" },
    { id: "e-other", customer_id: "c-1", property_id: "p-1", title: "Another's", status: "sent", number: "EST-3", created_by: "u-office", current_version_id: "v-other" },
  ];
  rows.estimate_versions = [{ id: "v-mine", estimate_id: "e-mine", totals: { total: 111100 }, row_version: 1 }];
  rows.jobs = [{ id: "j-mine", property_id: "p-1", title: "My job", status: "scheduled", estimate_id: "e-mine", contract_total_cents: 111100 }];
  readers.sales_foreign_estimate_versions = { data: [doc({ id: "v-other", estimate_id: "e-other", scope_text: "Another's scope", row_version: 3 })], error: null };
  readers.sales_foreign_jobs = { data: [doc({ id: "j-other", property_id: "p-1", title: "Another's job", status: "scheduled", estimate_id: "e-other" })], error: null };
  readers.sales_foreign_job_line_items = { data: [doc({ id: "jl-other", job_id: "j-other", position: 0, name: "Downspout", quantity: 3 })], error: null };
  readers.sales_foreign_job_tags = { data: [doc({ job_id: "j-other", tag_id: "t-1" })], error: null };
  readers.sales_foreign_activities = { data: [doc({ id: "a-other", subject_type: "job", subject_id: "j-other", kind: "status", meta: { number: "CO-1" }, at: "2026-12-10T20:00:00Z" })], error: null };
});

describe("repo: a salesman's view of other people's deals", () => {
  it("another's job and estimate come from the readers, marked moneyHidden; his own deal is not", async () => {
    const db = await loadCompanyDB("co-1", ME);
    const job = db.jobs.find((j) => j.id === "j-other")!;
    expect(job).toBeDefined();
    expect(job.moneyHidden).toBe(true);
    expect(job.title).toBe("Another's job");
    expect(job.tagIds).toEqual(["t-1"]);
    expect((db.jobLines ?? []).some((l) => l.id === "jl-other" && l.jobId === "j-other")).toBe(true);
    expect(db.jobs.find((j) => j.id === "j-mine")!.moneyHidden).toBeUndefined();
    expect(db.jobs.find((j) => j.id === "j-mine")!.amountCents).toBe(111100);
    const est = (id: string) => db.estimates.find((e) => e.id === id)!;
    expect(est("e-other").moneyHidden).toBe(true);
    expect(est("e-other").serverVersion?.versionId).toBe("v-other");   // its version is known: nothing «new» is made
    expect(est("e-mine").moneyHidden).toBeUndefined();
    expect(est("e-mine").totalCents).toBe(111100);
    expect(est("e-lead").moneyHidden).toBeUndefined();                  // of his lead — his deal (sales_deal_estimate)
    expect(db.activities.some((a) => a.id === "a-other")).toBe(true);
  });
  it("an estimate of his lead the office put in the trash: still his (the server's rule does not look at the trash) — not marked", async () => {
    rows.leads = [];   // the lead is in the trash: live() does not read it
    rows.estimate_versions = [...rows.estimate_versions!, { id: "v-lead", estimate_id: "e-lead", totals: { total: 5000 }, row_version: 1 }];
    rows.estimates = rows.estimates!.map((e) => (e.id === "e-lead" ? { ...e, current_version_id: "v-lead" } : e));
    const db = await loadCompanyDB("co-1", ME);
    const e = db.estimates.find((x) => x.id === "e-lead")!;
    expect(e.moneyHidden).toBeUndefined();
    expect(e.totalCents).toBe(5000);
  });
  it("a tech never calls the readers either", async () => {
    rows.memberships = [{ user_id: ME, role: "tech", status: "active", users: { full_name: "Ted Tech" } }];
    await loadCompanyDB("co-1", ME);
    expect(called.filter((f) => f.startsWith("sales_foreign_"))).toEqual([]);
  });
  it("the office never calls the readers (they give it nothing anyway)", async () => {
    rows.memberships = [{ user_id: ME, role: "office", status: "active", users: { full_name: "Olga Office" } }];
    const db = await loadCompanyDB("co-1", ME);
    expect(called.filter((f) => f.startsWith("sales_foreign_"))).toEqual([]);
    expect(db.estimates.every((e) => !e.moneyHidden)).toBe(true);
  });
  it("a server before the migration (PGRST202): no reader rows, the load goes on", async () => {
    for (const k of Object.keys(readers)) if (k.startsWith("sales_foreign_")) readers[k] = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
    const db = await loadCompanyDB("co-1", ME);
    expect(db.jobs.map((j) => j.id)).toEqual(["j-mine"]);
    // the tables still give him the money then: nothing is «without money», nothing is locked
    expect(db.estimates.every((e) => !e.moneyHidden)).toBe(true);
  });
  it("any other failure of a reader fails the load (never a list that quietly lacks the others' deals)", async () => {
    readers.sales_foreign_jobs = { data: null, error: { message: "TypeError: Failed to fetch", code: "" } };
    await expect(loadCompanyDB("co-1", ME)).rejects.toBeTruthy();
  });
});

describe("mergeForeign", () => {
  it("adds the reader's rows; the table's own row (same key) wins", () => {
    const to = [{ id: "a", v: 1 }];
    mergeForeign(to, [{ id: "a", v: 2 }, { id: "b", v: 3 }]);
    expect(to).toEqual([{ id: "a", v: 1 }, { id: "b", v: 3 }]);
  });
});

describe("opOnForeignDeal: a change of another's deal is not made", () => {
  const db = {
    estimates: [{ id: "e-other", moneyHidden: true }, { id: "e-mine" }],
    jobs: [{ id: "j-other", moneyHidden: true }, { id: "j-mine" }],
    jobLines: [{ id: "jl-other", jobId: "j-other" }],
    customFieldValues: [{ id: "cv-other", entityId: "j-other", fieldId: "f", value: "x" }],
    visits: [{ id: "v-other", jobId: "j-other" }],
    invoices: [{ id: "i-other", jobId: "j-other" }, { id: "i-mine", jobId: "j-mine" }],
  } as unknown as DB;
  const op = (o: Record<string, unknown>) => o as unknown as Op;
  it.each([
    [{ k: "estimate.save", id: "e-other" }],
    [{ k: "estimate.send", id: "e-other" }],
    [{ k: "estimate.sign", id: "e-other", svg: "x" }],
    [{ k: "estimate.remind", estimateId: "e-other" }],
    [{ k: "job.update", id: "j-other" }],
    [{ k: "job.cancel", jobId: "j-other", reason: "x" }],
    [{ k: "job.tags", id: "j-other", tagIds: [] }],
    [{ k: "jobLine.save", line: { jobId: "j-other" }, isNew: true }],
    [{ k: "jobLine.remove", id: "jl-other" }],
    [{ k: "co.save", id: "co-1", jobId: "j-other" }],
    [{ k: "invoice.issue", id: "i-1", jobId: "j-other" }],
    [{ k: "customFieldValue.save", value: { entityId: "j-other" }, isNew: true }],
    [{ k: "customFieldValue.remove", id: "cv-other" }],
    [{ k: "visit.sign", visitId: "v-other", svg: "x" }],
    [{ k: "visit.pay", visitId: "v-other", jobId: "j-other" }],
    [{ k: "invoice.void", id: "i-2", jobId: "j-other", reason: "x" }],
    [{ k: "expense.add", id: "x-1", jobId: "j-other" }],
    [{ k: "expense.update", id: "x-3", set: { jobId: "j-other" }, was: { jobId: null } }],
    [{ k: "payment.record", id: "p-1", invoiceId: "i-other" }],
    [{ k: "invoice.pay", invoiceId: "i-other" }],
    [{ k: "invoice.remind", invoiceId: "i-other" }],
  ])("refused: %o", (o) => expect(opOnForeignDeal(db, op(o))).toBe(true));
  it.each([
    [{ k: "estimate.save", id: "e-mine" }],
    [{ k: "job.update", id: "j-mine" }],
    [{ k: "job.create", id: "j-new" }],
    [{ k: "co.save", id: "j-other", jobId: "j-mine" }],   // a change order's own id is not a job's
    [{ k: "expense.add", id: "x-2", jobId: null }],
    [{ k: "expense.update", id: "x-2", set: { amountCents: 1200 }, was: { amountCents: 12000 } }],
    [{ k: "payment.record", id: "p-2", invoiceId: "i-mine" }],
    [{ k: "visit.inspection", jobId: "j-other" }],   // sales book an inspection on any job (T394) — not money
    [{ k: "activity.call", subjectId: "j-other" }],
  ])("allowed: %o", (o) => expect(opOnForeignDeal(db, op(o))).toBe(false));
});
