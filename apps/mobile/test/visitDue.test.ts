/**
 * #857 review №1: the visit screen, its toast, the cards and payVisit read one amount (features/visitDue.ts → engine
 * visitParts) — the numbers of e2e 230 and supabase/tests T180 (test prices).
 */
import { describe, expect, it } from "vitest";
import type { Job } from "../src/data/types";
import { techNextVisit, techPayVisit, visitDueCents, visitDueParts, withVisitDues } from "../src/features/visitDue";

const job = (id: string, amountCents: number) => ({ id, amountCents }) as Job;
const inv = (jobId: string, kind: "deposit" | "final", totalCents: number, paidCents: number) =>
  ({ id: `${jobId}-${kind}`, customerId: "c", jobId, kind, totalCents, paidCents, dueDate: "2026-11-11" }) as never;

describe("visitDueCents", () => {
  it("a final invoice part paid: its balance", () => {
    expect(visitDueCents({ jobs: [job("a", 50000)], invoices: [inv("a", "final", 50000, 20000)] }, { jobId: "a" })).toBe(30000);
  });
  it("#5089: a deposit billed, not paid: the visit takes it with the rest — the whole sum, by parts", () => {
    const db = { jobs: [job("b", 50000)], invoices: [inv("b", "deposit", 15000, 0)] };
    expect(visitDueCents(db, { jobId: "b" })).toBe(50000);
    expect(visitDueParts(db, { jobId: "b" }).map((p) => [p.invoice?.id, p.amountCents])).toEqual([["b-deposit", 15000], [undefined, 35000]]);
  });
  it("#5089: the client's payment on its way is not taken a second time", () => {
    const db = { jobs: [job("b", 50000)], invoices: [inv("b", "deposit", 15000, 0)], pendingPayments: [{ id: "pp", invoiceId: "b-deposit", amountCents: 15000 }] as never };
    expect(visitDueCents(db, { jobId: "b" })).toBe(35000);
  });
  it("another job's invoices do not count; an inspection takes nothing", () => {
    expect(visitDueCents({ jobs: [job("c", 50000)], invoices: [inv("x", "final", 50000, 0)] }, { jobId: "c" })).toBe(50000);
    expect(visitDueCents({ jobs: [], invoices: [] }, { jobId: undefined })).toBe(0);
  });
  it("#3131 S12d: the final paid in full — the unpaid invoice of an approved change order is what the visit takes (any sent invoice of the job — no mark needed, #5089)", () => {
    const db = {
      jobs: [job("d", 153000)],
      invoices: [inv("d", "final", 108000, 108000), { id: "co-inv", customerId: "c", jobId: "d", kind: "progress", totalCents: 45000, paidCents: 0, dueDate: "2026-11-11" } as never],
    };
    expect(visitDueCents(db, { jobId: "d" })).toBe(45000);
  });
});

describe("withVisitDues — a tech's phone counts by the server's ready sums (#5095: no credit note, no other's payment on it)", () => {
  // the job $3,300, the stage $3,000 paid, a credit note $500 the tech does not see
  const db = () => ({ jobs: [job("k", 330000)], invoices: [{ id: "st", customerId: "c", jobId: "k", kind: "progress", totalCents: 300000, paidCents: 300000, dueDate: "2026-11-11" }] as never[], pendingPayments: [] as never[] });
  it("without the server's sums the tech sees $300; with them — $800", () => {
    expect(visitDueCents(db(), { jobId: "k" })).toBe(30000);
    expect(visitDueCents(withVisitDues(db(), [{ job_id: "k", invoice_id: null, amount_cents: 80000 }]), { jobId: "k" })).toBe(80000);
  });
  it("the job is below what is billed after the credit note (security-check): the stage $3,000 paid, −$500, then +$300 / +$100 — the server's $300 / $100, not $100 / $0", () => {
    for (const [contract, rest] of [[280000, 30000], [260000, 10000]] as const) {
      const d = withVisitDues({ ...db(), jobs: [job("k", contract)] }, [{ job_id: "k", invoice_id: null, amount_cents: rest }]);
      expect(visitDueCents(d, { jobId: "k" })).toBe(rest);
    }
  });
  it("the rest was 0 right after the credit note; +$800 signed on site before the next load — $800, not $300 (code-review)", () => {
    const d = withVisitDues({ ...db(), jobs: [job("k", 250000)] }, [{ job_id: "k", invoice_id: null, amount_cents: 0 }]);
    expect(visitDueCents(d, { jobId: "k" })).toBe(0);
    expect(visitDueCents({ ...d, jobs: [{ ...d.jobs[0]!, amountCents: 330000 }] }, { jobId: "k" })).toBe(80000);
  });
  it("a credit note made on this phone counts with the server's, not instead of it", () => {
    const d = withVisitDues(db(), [{ job_id: "k", invoice_id: null, amount_cents: 80000 }]);
    expect(visitDueCents({ ...d, creditNotes: [{ jobId: "k", amountCents: 10000 }] as never }, { jobId: "k" })).toBe(90000);
  });
  it("the sum follows what changes on the phone before the next load (the job's sum grew by an approved change order)", () => {
    const d = withVisitDues(db(), [{ job_id: "k", invoice_id: null, amount_cents: 80000 }]);
    expect(visitDueCents({ ...d, jobs: [{ ...d.jobs[0]!, amountCents: 340000 }] }, { jobId: "k" })).toBe(90000);
  });
  it("an invoice with the client's ACH on its way: only what is left of it", () => {
    const d0 = { jobs: [job("b", 50000)], invoices: [inv("b", "deposit", 15000, 0)] };
    const d = withVisitDues(d0, [{ job_id: "b", invoice_id: "b-deposit", amount_cents: 0 }, { job_id: "b", invoice_id: null, amount_cents: 35000 }]);
    expect(visitDueCents(d, { jobId: "b" })).toBe(35000);
  });
  it("no answer (an older server, the office) or a job the phone does not have — as it was", () => {
    expect(withVisitDues(db(), null)).toEqual(db());
    expect(withVisitDues(db(), [{ job_id: "zz", invoice_id: null, amount_cents: 1 }])).toEqual(db());
  });
});

describe("#5303: the visit a technician's payment into an invoice goes with (app.tech_can_record_payment)", () => {
  const v = (id: string, step: string, more: object = {}) => ({ id, jobId: "a", techId: "me", step, start: `2026-11-1${id}T10:00:00Z`, ...more });
  const db = (...visits: object[]) => ({ me: "me", visits, jobs: [{ id: "a", customerId: "c" }] }) as never;
  const of = (...visits: object[]) => techPayVisit(db(...visits), inv("a", "final", 100, 0))?.id;
  it("his own, on site or done; the newest of several", () => {
    for (const step of ["on_site", "working", "signed", "paid", "done"]) expect(of(v("1", step))).toBe("1");
    expect(of(v("1", "done"), v("3", "on_site"), v("2", "done"), v("4", "scheduled"))).toBe("3");
  });
  it("none: not started, another's visit, another job, a recurring invoice", () => {
    expect(of(v("1", "scheduled"), v("2", "en_route"))).toBeUndefined();
    expect(of(v("1", "on_site", { techId: "other" }), v("2", "on_site", { jobId: "b" }))).toBeUndefined();
    expect(techPayVisit(db(v("1", "on_site")), { jobId: "a", kind: "recurring", customerId: "c" })).toBeUndefined();
    // the server compares the payment's client with the job's
    expect(techPayVisit(db(v("1", "on_site")), { jobId: "a", kind: "final", customerId: "other" })).toBeUndefined();
  });
  it("the way to it: his nearest visit of the job still ahead", () => {
    expect(techNextVisit(db(v("3", "scheduled"), v("2", "en_route"), v("1", "done")), { jobId: "a" })?.id).toBe("2");
    expect(techNextVisit(db(v("1", "scheduled", { techId: "other" })), { jobId: "a" })).toBeUndefined();
  });
});
