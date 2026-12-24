/**
 * unit:techChangeOrders — #5146 PR 3 (founder 24.12: «Прятать от мастера цены»): a technician reads the change orders of his jobs
 * without prices. The server gives them through public.tech_change_orders ((id, doc)): `priceHidden`, and `amountHidden` once there
 * is nothing left for the client to sign (#3744: the client signs a sum they see).
 *  - repo: only a technician asks the reader; a server before the migration (PGRST202) — the table; another failure fails the load.
 *  - a hidden sum is not $0: the job's sum and its parts are not counted from it, the tax of an invoice stays unknown, nobody
 *    agrees to it (the visit would close without the money), the office's prices are never sent back from such a phone.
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
import { changeOrderApproveOp, changeOrderSave, changeOrderTax } from "../src/data/changeOrders";
import type { ChangeOrder, DB, Invoice, Job } from "../src/data/types";
import { keepQueuedRecords } from "../src/data/recordOverlay";
import { cardSteps, signCents } from "../src/features/changeOrder/changeOrderSheetRule";
import { contractParts, hasChangeOrderParts, invoiceChanges } from "../src/features/changeOrder/contractParts";
import { jobChangeOrdersView } from "../src/features/changeOrder/jobChangeOrders";
import { contractInvoice, withTaxSplit } from "../src/features/contractInvoice";
import { missingCredit } from "../src/features/contractKind";
import { jobLineOf } from "../src/features/job/jobLine";
import { withJobLine } from "../src/features/jobLines";
import { visitDueCents } from "../src/features/visitDue";

const ME = "u-tech";
const as = (role: string) => (rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Test Person" } }]);
const doc = (p: Record<string, unknown> = {}) => ({
  id: "co-1", job_id: "j-1", number: "CO-0001", seq: 1, reason: "More outlets", status: "draft", amount_cents: 10800, row_version: 3,
  doc: { lines: [{ id: "a", name: "Outlet", quantity: "2", unit: "ea" }] }, ...p,
});
const gives = (...docs: Record<string, unknown>[]) => (readers.tech_change_orders = { data: docs.map((d) => ({ id: d.id, doc: d })), error: null });

beforeEach(() => {
  for (const k of Object.keys(readers)) delete readers[k];
  for (const k of Object.keys(rows)) delete rows[k];
  called.length = 0;
  as("tech");
  rows.customers = [{ id: "c-1", display_name: "Test Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Test St", address_city: "Pasadena" }];
  rows.jobs = [{ id: "j-1", property_id: "p-1", title: "Job", status: "scheduled", contract_total_cents: 54000 }];
  gives(doc());
});

describe("repo: a technician's change orders", () => {
  it("come from the reader, marked; the sum to sign is there, the version too", async () => {
    const db = await loadCompanyDB("co", ME);
    expect(db.changeOrders).toEqual([expect.objectContaining({ id: "co-1", jobId: "j-1", number: "CO-0001", seq: 1, reason: "More outlets", status: "draft", amountCents: 10800, rowVersion: 3, priceHidden: true })]);
    expect(db.changeOrders![0]!.lines).toEqual([expect.objectContaining({ id: "a", name: "Outlet", quantity: "2", unit: "ea" })]);
    expect(db.changeOrders![0]!.amountHidden).toBeUndefined();
  });

  it("his own draft nobody else saved comes with his prices: opened again, it is saved with them", async () => {
    gives(doc({ own: true, tax_cents: 800, doc: { lines: [{ id: "a", name: "Outlet", quantity: "2", unitPriceCents: 5000, taxable: true }] } }));
    const db = await loadCompanyDB("co", ME);
    const co = db.changeOrders![0]!;
    expect(co).toMatchObject({ amountCents: 10800, taxCents: 800, lines: [{ unitPriceCents: 5000, taxable: true }] });
    expect(co.priceHidden).toBeUndefined();
    const tax = { mode: "added_on_top" as const, enabled: true, rateBps: 800 };
    expect(changeOrderSave(co, { id: co.id, jobId: co.jobId, lines: co.lines.map((l) => ({ ...l, quantity: "3" })) }, tax, false)).toMatchObject({ ok: true, op: { expectedCents: 16200, rowVersion: 3 } });
  });

  it("no sum in the answer — «not known», not $0; the client's signature is known", async () => {
    gives(doc({ status: "approved", approval_method: "manual", signed_via: "on_site", approved_at: "2026-12-20T20:00:00Z", amount_cents: undefined }));
    const co = (await loadCompanyDB("co", ME)).changeOrders![0]!;
    expect(co).toMatchObject({ status: "approved", approvalMethod: "manual", signed: true, signedVia: "on_site", priceHidden: true, amountHidden: true });
  });

  const table = () => (rows.change_orders = [doc({ tax_cents: 800, doc: { lines: [{ id: "a", name: "Outlet", quantity: "2", unitPriceCents: 5000, taxable: true }] } })]);
  it.each(["owner", "admin", "office", "sales"])("%s: the table with the prices, no reader, no mark", async (role) => {
    as(role);
    table();
    const co = (await loadCompanyDB("co", ME)).changeOrders![0]!;
    expect(called).not.toContain("tech_change_orders");
    expect(co).toMatchObject({ amountCents: 10800, taxCents: 800, lines: [{ unitPriceCents: 5000 }] });
    expect(co.priceHidden).toBeUndefined();
  });

  it("a server before the migration (PGRST202): the table, as before", async () => {
    readers.tech_change_orders = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
    table();
    const co = (await loadCompanyDB("co", ME)).changeOrders![0]!;
    expect(co).toMatchObject({ lines: [{ unitPriceCents: 5000 }] });
    expect(co.priceHidden).toBeUndefined();
  });

  it("the reader fails otherwise: the load fails, never «no change orders»", async () => {
    readers.tech_change_orders = { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } };
    await expect(loadCompanyDB("co", ME)).rejects.toBeTruthy();
  });
});

/* ---- a hidden sum is never $0 ---- */
const order = (p: Partial<ChangeOrder> = {}): ChangeOrder => ({
  id: "co-1", jobId: "j-1", seq: 1, number: "CO-0001", status: "approved", approvalMethod: "on_site", approvedAt: "2026-12-20T20:00:00Z", rowVersion: 3,
  lines: [{ id: "a", name: "Outlet", quantity: "2", unitPriceCents: 0 }], amountCents: 0, taxCents: 0, priceHidden: true, amountHidden: true, ...p,
});
const job = (p: Partial<Job> = {}): Job => ({ id: "j-1", propertyId: "p-1", customerId: "c-1", title: "Job", status: "scheduled", amountCents: 54000, taxEnabled: true, taxRateBps: 800, ...p }) as Job;
const inv = (p: Partial<Invoice> = {}): Invoice => ({ id: "i-1", customerId: "c-1", jobId: "j-1", kind: "final", totalCents: 54000, paidCents: 0, dueDate: "2026-12-24", sentAt: "2026-12-10T20:00:00Z", ...p }) as Invoice;
const base = (changeOrders: ChangeOrder[], more: Partial<DB> = {}): DB =>
  ({ jobs: [job()], jobLines: [], invoices: [], payments: [], expenses: [], estimates: [], customers: [{ id: "c-1", name: "Test Client" }], properties: [], visits: [], catalog: [], changeOrders, creditNotes: [], ...more }) as unknown as DB;

describe("a hidden sum is not $0", () => {
  const fresh = { id: "l-1", jobId: "j-1", position: 0, name: "New", quantity: "1", unitPriceCents: 100, taxable: true };
  it("the job's sum is not recounted while an approved part of it is not known: the visit still takes the money", () => {
    const d = withJobLine(base([order()]), fresh);
    expect(d.jobs[0]!.amountCents).toBe(54000);
    expect(visitDueCents(d, { jobId: "j-1" })).toBe(54000);
    // the sum known — counted, as before
    expect(withJobLine(base([order({ amountCents: 9000, priceHidden: undefined, amountHidden: undefined })]), fresh).jobs[0]!.amountCents).toBe(9108);
  });

  it("the tax of an invoice stays unsaid — of a hidden sum and of a known sum with its tax hidden", () => {
    for (const co of [order(), order({ amountCents: 10800, amountHidden: undefined })]) {
      const d = base([co], { jobs: [job({ contractTaxCents: 4000 })], invoices: [inv()] });
      expect(contractInvoice({ ...d, invoices: [] }, d.jobs[0]!, 54000)).toEqual({});
      expect(withTaxSplit(d, "i-1").invoices[0]!.taxCents).toBeUndefined();
    }
  });

  it("the parts of the job's sum: one part, never «+$0» nor the hidden sum put on the estimate", () => {
    const d = base([order(), order({ id: "co-2", seq: 2, amountCents: 700, amountHidden: undefined })]);
    expect(hasChangeOrderParts(contractParts(d, "j-1"))).toBe(false);
    expect(contractParts(d, "j-1")).toEqual([{ kind: "base", cents: 54000 }]);
    expect(invoiceChanges(d, inv())).toEqual([expect.objectContaining({ id: "co-2", cents: 700 })]);
    expect(jobLineOf(d, "j-1", true).steps.find((s) => s.id === "changeOrder:co-1")!.cents).toBeUndefined();
    expect(jobChangeOrdersView(d.changeOrders!, { canWrite: true, showMoney: true })).toMatchObject({ kind: "list", sum: null });
  });

  it("a minus approved here after a hidden one: its credit is counted from the job's sum the server gave", () => {
    const paid = inv({ paidCents: 54000, paidAt: "2026-12-11T20:00:00Z" });
    const minus = order({ id: "co-2", seq: 2, amountCents: -4000, amountHidden: undefined, approvedAt: "2026-12-21T20:00:00Z" });
    const d = base([order(), minus], { jobs: [job({ amountCents: 50000 })], invoices: [paid] });
    expect(missingCredit(d, d.jobs[0]!)).toMatchObject({ noteCents: 4000, of: { "co-2": { noteCents: 4000, earlierCents: 0 } } });
    // a plus before the hidden one: the server answered it too — its invoice is not «on its way» again
    const plus = order({ id: "co-0", seq: 0, amountCents: 3000, amountHidden: undefined, approvedAt: "2026-12-19T20:00:00Z" });
    expect(missingCredit({ ...d, changeOrders: [plus, order(), minus] }, d.jobs[0]!)).toMatchObject({ noteCents: 4000, invoiceCents: 0 });
  });
});

describe("what a phone without the prices does with a change order", () => {
  const draft = (p: Partial<ChangeOrder> = {}) => order({ status: "draft", approvalMethod: undefined, approvedAt: undefined, amountCents: 10800, amountHidden: undefined, ...p });
  it("never saves it: the office's prices would go back as $0", () => {
    const tax = changeOrderTax(base([]), "j-1");
    const input = { id: "co-1", jobId: "j-1", lines: [{ id: "a", name: "Outlet", quantity: "3", unitPriceCents: 0 }] };
    expect(changeOrderSave(draft(), input, tax, false)).toEqual({ ok: false, reason: "locked" });
    expect(changeOrderSave(draft({ priceHidden: undefined }), input, tax, false)).toMatchObject({ ok: true });
  });

  it("the client signs the sum the server gave, by its version (#3744)", () => {
    expect(changeOrderApproveOp(draft(), "on_site", "<svg/>", false)).toMatchObject({ ok: true, op: { expectedCents: 10800, rowVersion: 3 } });
    const byWord = draft({ status: "approved", approvalMethod: "manual" });
    expect(changeOrderApproveOp(byWord, "on_site", "<svg/>", false)).toMatchObject({ ok: true, signatureOnly: true, op: { expectedCents: 10800 } });
  });

  it.each(["draft", "sent"] as const)("a %s one whose sum is not known: nobody agrees to it or signs it", (status) => {
    const co = draft({ status, amountCents: 0, amountHidden: true });
    expect(changeOrderApproveOp(co, "manual", undefined, false)).toEqual({ ok: false, reason: "locked" });
    expect(changeOrderApproveOp(co, "on_site", "<svg/>", false)).toEqual({ ok: false, reason: "locked" });
    const steps = cardSteps({ status, role: "tech", canWrite: true, showMoney: false, sumUnknown: true });
    expect([steps.main, ...steps.more]).not.toContain("sign");
    expect([steps.main, ...steps.more]).not.toContain("agree");
  });

  it("the sum over the signature: the server's; not known — no sheet, never «+$0.00»", () => {
    expect(signCents(draft())).toBe(10800);
    expect(signCents(draft({ amountCents: 0, amountHidden: true }))).toBeNull();
  });

  it("agreed by word, the sum not known: no signature under it; signed — a replay, nothing sent", () => {
    const co = order({ approvalMethod: "manual" });
    expect(changeOrderApproveOp(co, "on_site", "<svg/>", false)).toEqual({ ok: false, reason: "locked" });
    expect(cardSteps({ status: "approved", approvalMethod: "manual", role: "tech", canWrite: true, showMoney: false, sumUnknown: true })).toEqual({ main: null, more: [] });
    expect(changeOrderApproveOp({ ...co, signed: true }, "on_site", "<svg/>", false)).toEqual({ ok: true, op: null });
  });
});

describe("a reload while the technician's own change waits in the queue", () => {
  const mine = order({ status: "approved", approvalMethod: "on_site", amountCents: 9000, lines: [{ id: "a", name: "Outlet", quantity: "2", unitPriceCents: 4500 }], priceHidden: undefined, amountHidden: undefined, local: true });
  const phone = base([mine], { jobs: [job({ amountCents: 63000 })] });
  const who = { userId: ME, companyId: "co" };
  const waiting = [{ id: "q-1", at: "2026-12-24T20:00:00Z", owner: who, touched: { changeOrders: { "co-1": "keep" }, jobs: { "j-1": "keep" } }, op: { k: "co.approve", id: "co-1", jobId: "j-1", method: "on_site", expectedCents: 9000 } }];
  const queue = waiting as unknown as Parameters<typeof keepQueuedRecords>[2];
  it("its sum and the job's stay the phone's (the visit takes the whole); gone from the queue — the server's record, without prices", () => {
    // the read was taken before the approval arrived: a draft, the job without it
    const early = base([order({ status: "draft", approvalMethod: undefined, amountCents: 9000, amountHidden: undefined })]);
    const kept = keepQueuedRecords(early, phone, queue, who as never);
    expect(kept.changeOrders![0]).toMatchObject({ status: "approved", amountCents: 9000 });
    expect(visitDueCents(kept, { jobId: "j-1" })).toBe(63000);
    const later = base([order()], { jobs: [job({ amountCents: 63000 })] });
    const done = keepQueuedRecords(later, kept, [], who as never);
    expect(done.changeOrders![0]).toMatchObject({ priceHidden: true, amountHidden: true });
    expect(visitDueCents(done, { jobId: "j-1" })).toBe(63000);
  });
});
