/**
 * unit:techJobLines — #5146 PR 2 (founder 24.12: «Прятать от мастера цены»): the technician reads the lines of his jobs
 * without prices. The server gives them through public.tech_job_line_items ((id, doc)); such a line is marked priceHidden.
 *  - repo: only a technician asks the readers; a server before the migration (PGRST202) — the table, as before; any other
 *    failure fails the load (never «позиций нет»). A technician's journal comes with the rows the reader cleaned.
 *  - a hidden price is not $0: the job's sum is not recounted from it, the tax of its invoice stays unknown (not 0), the visit
 *    still takes its money, and no change of the lines or the tax is made while they are hidden (a new line too).
 * Red before the change. Test data.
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
      return /^(tech|sales)_|^estimate_links$/.test(fn) ? builder(fn, true) : Promise.resolve({ data: null, error: null });
    },
  },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { opOnForeignDeal } from "../src/data/salesForeign";
import type { Op } from "../src/cloud/ops";
import type { DB, Invoice, Job, JobLineItem } from "../src/data/types";
import { jobPricesHidden, withJobLine, withJobTax, withoutJobLine } from "../src/features/jobLines";
import { contractInvoice, contractTaxOf, withTaxSplit } from "../src/features/contractInvoice";
import { visitDueCents } from "../src/features/visitDue";
import { workOrderData } from "../src/features/workOrderPdf";

const ME = "u-tech";
const NO_FN = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
const as = (role: string) => (rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Test Person" } }]);
const techCalls = () => called.filter((f) => f.startsWith("tech_")).sort();

beforeEach(() => {
  for (const k of Object.keys(readers)) delete readers[k];
  for (const k of Object.keys(rows)) delete rows[k];
  called.length = 0;
  as("tech");
  rows.customers = [{ id: "c-1", display_name: "Test Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Test St", address_city: "Pasadena" }];
  rows.jobs = [{ id: "j-1", property_id: "p-1", title: "Job", status: "scheduled", contract_total_cents: 54000, tax_enabled: true, tax_rate_bps: 800 }];
  readers.tech_job_line_items = {
    data: [{ id: "l-1", doc: { id: "l-1", job_id: "j-1", position: 0, name: "Gutter", description: "white", quantity: 100, unit: "ft", material: true } }],
    error: null,
  };
  readers.tech_activities = {
    data: [{ id: "a-1", doc: { id: "a-1", subject_type: "job", subject_id: "j-1", kind: "edited", body: "change_order_approved", meta: { number: "CO-1" }, at: "2026-12-20T20:00:00Z" } }],
    error: null,
  };
});

describe("repo: the lines of a technician's job", () => {
  it("come from the reader, marked; name, quantity and unit are there, the job's sum is not told from them", async () => {
    const db = await loadCompanyDB("co", ME);
    expect(db.jobLines).toEqual([expect.objectContaining({ id: "l-1", jobId: "j-1", name: "Gutter", description: "white", quantity: "100", unit: "ft", material: true, priceHidden: true })]);
    expect(db.jobs[0]).toMatchObject({ amountHidden: true }); // PR 5: test/techJobs.test.ts
  });

  it("the journal keeps the entry the table no longer gives", async () => {
    const db = await loadCompanyDB("co", ME);
    expect(db.activities?.map((a) => a.id)).toContain("a-1");
  });

  it.each(["owner", "admin", "office", "sales"])("%s: the table, no reader of a technician, no mark", async (role) => {
    as(role);
    rows.job_line_items = [{ id: "l-1", job_id: "j-1", position: 0, name: "Gutter", quantity: 100, unit_price_cents: 500, line_total_cents: 50000, taxable: true }];
    const db = await loadCompanyDB("co", ME);
    expect(techCalls()).toEqual([]);
    expect(db.jobLines![0]).toMatchObject({ unitPriceCents: 500, totalCents: 50000 });
    expect(db.jobLines![0]!.priceHidden).toBeUndefined();
  });

  it("a server before the migration (PGRST202): the table, as before", async () => {
    readers.tech_job_line_items = NO_FN;
    readers.tech_activities = NO_FN;
    rows.job_line_items = [{ id: "l-1", job_id: "j-1", position: 0, name: "Gutter", quantity: 100, unit_price_cents: 500, line_total_cents: 50000, taxable: true }];
    const db = await loadCompanyDB("co", ME);
    expect(db.jobLines![0]).toMatchObject({ unitPriceCents: 500 });
    expect(db.jobLines![0]!.priceHidden).toBeUndefined();
  });

  it.each(["tech_job_line_items", "tech_activities"])("%s fails otherwise: the load fails, never «no lines»", async (fn) => {
    readers[fn] = { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } };
    await expect(loadCompanyDB("co", ME)).rejects.toBeTruthy();
  });
});

/* ---- a hidden price is never $0 ---- */
const line = (p: Partial<JobLineItem> = {}): JobLineItem => ({ id: "l-1", jobId: "j-1", position: 0, name: "Gutter", quantity: "100", unitPriceCents: 0, taxable: false, totalCents: 0, priceHidden: true, ...p });
const job = (p: Partial<Job> = {}): Job => ({ id: "j-1", propertyId: "p-1", customerId: "c-1", title: "Job", status: "scheduled", amountCents: 54000, taxEnabled: true, taxRateBps: 800, ...p }) as Job;
const inv = (p: Partial<Invoice> = {}): Invoice => ({ id: "i-1", customerId: "c-1", jobId: "j-1", kind: "final", totalCents: 54000, paidCents: 0, dueDate: "2026-12-24", ...p }) as Invoice;
const base = (lines: JobLineItem[], j = job(), invoices: Invoice[] = []): DB =>
  ({ jobs: [j], jobLines: lines, invoices, estimates: [], customers: [{ id: "c-1", name: "Test Client" }], properties: [{ id: "p-1", customerId: "c-1" }], visits: [], catalog: [], checklists: [], notes: [], changeOrders: [], creditNotes: [] }) as unknown as DB;

describe("a hidden price is not $0", () => {
  it("jobPricesHidden: one hidden line is enough; another job's does not count", () => {
    expect(jobPricesHidden(base([line({ id: "a", priceHidden: undefined }), line()]), "j-1")).toBe(true);
    expect(jobPricesHidden(base([line({ jobId: "j-2" })]), "j-1")).toBe(false);
    expect(jobPricesHidden(base([line({ priceHidden: undefined })]), "j-1")).toBe(false);
  });

  it("the job's sum is not recounted from hidden lines (the visit still takes the money)", () => {
    const d = base([line()]);
    const fresh = { id: "l-2", jobId: "j-1", position: 1, name: "New", quantity: "1", unitPriceCents: 100, taxable: true };
    expect(withJobLine(d, fresh).jobs[0]!.amountCents).toBe(54000);
    expect(visitDueCents(withJobTax(d, "j-1", { taxEnabled: false, taxRateBps: 0 }), { jobId: "j-1" })).toBe(54000);
    expect(withJobTax(d, "j-1", { taxEnabled: false, taxRateBps: 0 }).jobs[0]!.amountCents).toBe(54000);
    expect(withoutJobLine(base([line(), line({ id: "l-2" })]), "l-2").jobs[0]!.amountCents).toBe(54000);
  });

  it("the contract's tax is unknown, not 0; switched off — a known 0; prices there — counted", () => {
    expect(contractTaxOf(base([line()]), job())).toBeNull();
    expect(contractTaxOf(base([line()], job({ taxEnabled: false })), job({ taxEnabled: false }))).toBe(0);
    expect(contractTaxOf(base([line({ priceHidden: undefined, unitPriceCents: 500, totalCents: 50000, taxable: true })]), job())).toBe(4000);
  });

  it("an invoice the phone makes keeps its tax unsaid (the server counts it), and is still refused above the contract", () => {
    const made = withTaxSplit(base([line()], job(), [inv()]), "i-1").invoices[0]!;
    expect(made.taxCents).toBeUndefined();
    expect(made.subtotalCents).toBeUndefined();
    expect(contractInvoice(base([line()]), job(), 54000)).toEqual({});
    expect(contractInvoice(base([line()]), job(), 54001)).toBeNull();
  });
});

describe("no change of a job's lines or tax while its prices are hidden", () => {
  const d = base([line()]);
  const op = (o: Record<string, unknown>) => o as unknown as Op;
  it.each([
    { k: "jobLine.save", line: { id: "l-1", jobId: "j-1" } },
    { k: "jobLine.save", isNew: true, line: { id: "l-new", jobId: "j-1" } },
    { k: "jobLine.remove", id: "l-1" },
    { k: "jobLine.restore", id: "l-1" },
    { k: "job.update", id: "j-1", taxEnabled: false, taxRateBps: 0 },
  ])("refused: %o", (o) => expect(opOnForeignDeal(d, op(o))).toBe(true));
  it.each([
    { k: "job.update", id: "j-1", description: "text" },
    { k: "visit.pay", jobId: "j-1", visitId: "v-1" },
    { k: "job.complete", id: "j-1" },
  ])("allowed: %o", (o) => expect(opOnForeignDeal(d, op(o))).toBe(false));
});

describe("«Наряд» of a technician", () => {
  it("the unit and the materials without the price list's item", () => {
    const w = workOrderData(base([line({ unit: "ft", material: true })]), "j-1", { role: "tech", mode: "cloud" as never, me: ME })!;
    expect(w.lines).toEqual([expect.objectContaining({ name: "Gutter", qty: "100", unit: "ft", material: true })]);
  });
});
