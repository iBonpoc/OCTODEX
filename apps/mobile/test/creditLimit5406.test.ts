/**
 * unit:creditLimit5406 — #5406 (spec 82 §15.9а): the phone offers to credit or give back no more than the server takes — the money received
 * on the job (app.job_credit_balance). The letters and the sums are those of T800 п.14 in supabase/tests/core_rls.sql: change both.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
import type { CreditNote, DB, Invoice, Payment } from "../src/data/types";
import { paymentsFromRows } from "../src/cloud/repo";
import { creditsAhead, jobCreditMoney } from "../src/features/contractKind";
import { applyCreditToInvoice, creditApplyBlocked, creditApplyTargets, creditChoiceOf, creditRefundSources, nextInvoiceCredit, withNextCredit } from "../src/features/payments/creditNote";
import { applyRefund, creditNoteHolds, refundLimit } from "../src/features/payments/refund";
import { visitDueCents } from "../src/features/visitDue";

const inv = (id: string, o: Partial<Invoice> = {}): Invoice => ({ id, customerId: "c", jobId: "j31", kind: "progress", title: "", totalCents: 300000, paidCents: 300000, dueDate: "", ...o }) as Invoice;
const pay = (id: string, invoiceId: string, amountCents: number, o: Partial<Payment> = {}): Payment => ({ id, invoiceId, customerId: "c", amountCents, method: "cash", at: "2026-12-20T00:00:00Z", ...o });
const note = (id: string, o: Partial<CreditNote> = {}): CreditNote => ({ id, number: id, customerId: "c", jobId: "j31", changeOrderId: `co-${id}`, amountCents: 50000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-21T00:00:00Z", ...o });
const job = (id: string, amountCents: number) => ({ id, amountCents, customerId: "c" }) as DB["jobs"][number];
const base = (o: Partial<DB> = {}): DB =>
  ({ jobs: [job("j31", 330000), job("j32", 50000), job("j35", 200000)], properties: [], creditApplications: [], creditNotes: [note("n")],
    invoices: [inv("b1"), inv("b3", { jobId: "j32", kind: "standalone", totalCents: 50000, paidCents: 0 })], payments: [pay("p", "b1", 300000)], ...o }) as unknown as DB;
const left = (cents: number) => [pay("p", "b1", cents, { refundedCents: 300000 - cents })];
const director = { mode: "demo", appRole: "director" } as const;
const maxes = (l: { maxCents: number }[]) => l.map((x) => x.maxCents);

describe("unit:creditLimit5406 — the same sums as the server (T800 п.14)", () => {
  it("A: $3,000.00 came, $2,700.00 went back: $300.00 to another job, not a cent more", () => {
    const db = base({ payments: left(30000) });
    expect(creditApplyTargets(db, note("n"))).toEqual([{ invoice: db.invoices[1], maxCents: 30000, byJobMoney: true }]);
    expect(applyCreditToInvoice(db, "n", "b3", 30001, director, "a", "t")).toEqual({ ok: false, error: "credit_note_above_job_money" });
    expect(applyCreditToInvoice(db, "n", "b3", 30000, director, "a", "t").ok).toBe(true);
  });
  it("B: all given back: no invoice of another job is offered, the reason is known; «to the next invoice» stays", () => {
    const db = base({ payments: [] });
    expect(creditApplyTargets(db, note("n"))).toEqual([]);
    expect(creditApplyBlocked(db, note("n"))).toBe(true);
    expect(creditApplyBlocked(base(), note("n"))).toBe(false);
    expect(creditChoiceOf(db, note("n"), { canCredit: true, canRefund: true })).toMatchObject({ chooses: true, main: "next" });
  });
  it("D: the next invoice of another job takes $100.00", () => {
    const db = base({ payments: left(10000), creditNotes: [note("n", { autoCredit: true })] });
    expect(nextInvoiceCredit(db, { customerId: "c", jobId: "j35" }, 60000).cents).toBe(10000);
  });
  it("E: two notes of one job share its money: $600.00", () => {
    const db = base({ payments: left(60000), creditNotes: [note("m", { autoCredit: true }), note("n", { autoCredit: true })] });
    expect(nextInvoiceCredit(db, { customerId: "c", jobId: "j35" }, 200000).parts).toEqual([{ creditNoteId: "m", amountCents: 50000 }, { creditNoteId: "n", amountCents: 10000 }]);
  });
  it("F: the visit: $600.00 less $100.00", () => {
    const db = base({ jobs: [job("j31", 330000), job("j35", 60000)], payments: left(10000), creditNotes: [note("n", { autoCredit: true })] });
    expect(visitDueCents(db, { jobId: "j35" })).toBe(50000);
  });
  it("G: $500.00 credited elsewhere: an ordinary refund gives $2,500.00 at most", () => {
    const db = base({ creditNotes: [note("n", { appliedCents: 50000, status: "closed" })] });
    expect(refundLimit(db, db.payments[0]!)).toBe(250000);
    expect(applyRefund(db, "p", 250001, director)).toEqual({ ok: false, error: "refund_credited_elsewhere" });
    expect(applyRefund(db, "p", 300001, director)).toEqual({ ok: false, error: "refund_above_available" });
    expect(applyRefund(db, "p", 250000, director).ok).toBe(true);
  });
  it("H: $900.00 came, the first note put $800.00 elsewhere: the second gives $100.00", () => {
    const db = base({ jobs: [job("j31", 0)], payments: [pay("p", "b1", 90000)], creditNotes: [note("m", { amountCents: 80000, appliedCents: 80000, status: "closed" }), note("n")] });
    expect(creditRefundSources(db, note("n"))).toEqual([{ payment: db.payments[0], maxCents: 10000, byJobMoney: true }]);
  });
  it("I: a cancelled job keeps its sum: not overpaid, the note gives nothing and holds nothing", () => {
    const db = base({ jobs: [], cancelledJobs: [job("j31", 330000)] });
    expect(creditRefundSources(db, note("n"))).toEqual([]);
    expect(creditNoteHolds(db, "j31")).toBe(false);
    expect(creditNoteHolds(base({ jobs: [] }), "j31")).toBe(true); // no such job here at all — as before
  });
});

describe("unit:creditLimit5406 — what the job's money is", () => {
  it("the job's own bill takes its note without the limit; its separate invoice — within it", () => {
    const db = base({ payments: [], invoices: [inv("b6", { kind: "final", totalCents: 80000, paidCents: 0 }), inv("b5", { kind: "standalone", totalCents: 30000, paidCents: 0 })] });
    expect(creditApplyTargets(db, note("n")).map((x) => [x.invoice.id, x.maxCents, x.byJobMoney])).toEqual([["b6", 50000, undefined]]);
    expect(nextInvoiceCredit(db, { customerId: "c", jobId: "j31" }, 80000).cents).toBe(50000);
    expect(nextInvoiceCredit(db, { customerId: "c", jobId: "j31", kind: "standalone" }, 80000).cents).toBe(0);
  });
  it("money on its way and money in dispute are not there; a refund on its way is gone; a separate invoice's payment is not the job's", () => {
    expect(jobCreditMoney(base({ payments: [], pendingPayments: [{ id: "x", invoiceId: "b1", amountCents: 300000, method: "ach", at: "" }] }), "j31")).toBe(0);
    expect(jobCreditMoney(base({ payments: [pay("p", "b1", 300000, { refundPendingCents: 270000 })] }), "j31")).toBe(30000);
    expect(jobCreditMoney(base({ payments: [pay("p", "b3", 50000)] }), "j32")).toBe(0);
    const disputed = base({ payments: [pay("p", "b1", 300000, { disputed: true })], jobs: [job("j31", 0)] });
    expect([jobCreditMoney(disputed, "j31"), refundLimit(disputed, disputed.payments[0]!), creditRefundSources(disputed, note("n")).length]).toEqual([0, 0, 0]);
    expect(applyRefund({ ...disputed, creditNotes: [] }, "p", 1, director)).toEqual({ ok: false, error: "refund_disputed" });
  });
  it("the server's word of a dispute: open and lost hold the money, won gives it back", () => {
    const row = (dispute_status?: string) => ({ id: "p", customer_id: "c", invoice_id: "b1", amount_cents: 100, refunded_cents: 0, status: "succeeded", method: "card", received_at: "t", dispute_status });
    expect(["open", "lost", "won", "none", undefined].map((x) => paymentsFromRows([row(x)]).payments[0]!.disputed)).toEqual([true, true, undefined, undefined, undefined]);
  });
  it("a job paid by another's note: that money may go on; a note put on its own invoice changes nothing", () => {
    const db = base({ invoices: [inv("b5", { jobId: "j32", totalCents: 50000, paidCents: 50000, creditedCents: 50000 })], payments: [], creditNotes: [note("n", { appliedCents: 50000, status: "closed" }), note("k", { jobId: "j32", amountCents: 40000, appliedCents: 40000, status: "closed" })] });
    expect(jobCreditMoney(db, "j32")).toBe(10000); // T800 п.10
    const own = base({ invoices: [inv("b1"), inv("b6", { kind: "final", totalCents: 80000, paidCents: 50000, creditedCents: 50000 })], creditNotes: [note("n", { appliedCents: 50000, status: "closed" })] });
    expect(jobCreditMoney(own, "j31")).toBe(300000);
  });
  it("within the money nothing changes: the whole note, no reason said", () => {
    expect(creditApplyTargets(base(), note("n"))).toEqual([{ invoice: base().invoices[1], maxCents: 50000 }]);
    expect(refundLimit(base(), base().payments[0]!)).toBe(300000);
    expect(maxes(creditRefundSources(base({ jobs: [job("j31", 250000)] }), note("n")))).toEqual([50000]);
  });
  it("an advance has no job: whole", () => {
    expect(refundLimit(base(), { ...pay("a", "b1", 7000), invoiceId: null })).toBe(7000);
  });
});

describe("unit:creditLimit5406 — two invoices in a row with no network", () => {
  it("the cloud's phone: the first takes $300.00 of two jobs' notes as the server will, the second — what is left", () => {
    let k = 0;
    const db0 = base({
      jobs: [job("j31", 330000), job("j33", 100000), job("j35", 200000)],
      invoices: [inv("b1"), inv("b7", { jobId: "j33", totalCents: 100000, paidCents: 100000 })],
      payments: [...left(10000), pay("q", "b7", 100000)],
      creditNotes: [note("n", { autoCredit: true }), note("m", { jobId: "j33", autoCredit: true, createdAt: "2026-12-22T00:00:00Z" })],
    });
    const issue = (db: DB, id: string, sentAt: string, totalCents: number) => withNextCredit({ ...db, invoices: [...db.invoices, inv(id, { jobId: "j35", totalCents, paidCents: 0, sentAt })] }, id, false, () => `x${++k}`, sentAt);
    const one = issue(db0, "i1", "2026-12-25T10:00:00Z", 30000);
    expect(one.invoices.find((i) => i.id === "i1")).toMatchObject({ creditHereCents: 30000 });
    expect(creditsAhead(one).creditNotes.map((n) => [n.id, n.appliedCents])).toEqual([["n", 10000], ["m", 20000]]);
    const two = issue(one, "i2", "2026-12-25T11:00:00Z", 90000);
    expect(two.invoices.find((i) => i.id === "i2")).toMatchObject({ creditHereCents: 30000 });
    expect(creditsAhead(two).creditNotes.map((n) => [n.id, n.appliedCents])).toEqual([["n", 10000], ["m", 50000]]);
  });
});
