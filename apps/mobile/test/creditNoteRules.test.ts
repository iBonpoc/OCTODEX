/**
 * unit:creditNoteRules — #3867 (spec 82 §15.9): the phone's part of the credit note — who may, the limits of a refund and a
 * credit (the server's credit_refund_check / credit_note_apply, db T603–T609), an ordinary refund past an open note
 * refused (С19.j), the server's rows read, its words ours.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { applyCreditRefund, applyCreditToInvoice, creditApplyTargets, creditNoteError, creditRefundSources, mayCredit } from "../src/features/payments/creditNote";
import { applyRefund, refundError } from "../src/features/payments/refund";
import { CREDIT_NOTE_COLS, creditApplicationFromRow, creditNoteFromRow } from "../src/cloud/repo";
import type { CreditNote, Invoice, Payment } from "../src/data/types";

const cn = (over: Partial<CreditNote> = {}): CreditNote => ({
  id: "cn1", number: "CN-0001", customerId: "c1", jobId: "j1", changeOrderId: "co1", amountCents: 20000, taxCents: 0,
  refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-09T10:00:00Z", ...over,
});
const inv = (id: string, over: Partial<Invoice> = {}): Invoice => ({ id, customerId: "c1", jobId: "j1", totalCents: 100000, paidCents: 100000, dueDate: "2026-12-01", kind: "final", ...over });
const pay = (id: string, invoiceId: string, cents: number): Payment => ({ id, invoiceId, customerId: "c1", amountCents: cents, method: "cash", at: "2026-12-01" });
const owner = { mode: "demo" as const, appRole: "director" };
const office = { mode: "demo" as const, appRole: "dispatcher" };

describe("unit:creditNoteRules — #3867", () => {
  it("С19.f who: «Вернуть» — owner/admin; «Зачесть» — and the office; a tech — neither", () => {
    expect(mayCredit("office", "cloud")).toBe(true);
    expect(mayCredit("tech", "cloud")).toBe(false);
    expect(mayCredit("sales", "cloud")).toBe(false);
    expect((["director", "dispatcher", "sales", "tech"] as const).map((r) => mayCredit(null, "demo", r))).toEqual([true, true, false, false]);
    expect(applyCreditRefund({ payments: [pay("p1", "fin", 100000)], invoices: [inv("fin")], creditNotes: [cn()] }, "cn1", "p1", 100, office))
      .toEqual({ ok: false, error: "not_allowed" });
    expect(applyCreditRefund({ payments: [], invoices: [], creditNotes: [cn()] }, "cn1", "p1", 100, { mode: "cloud", serverRole: "owner" }))
      .toEqual({ ok: false, error: "not_allowed" }); // the cloud: the server's door only
  });
  it("С19.b by a record: the payment's money goes back, the invoice stays paid, the note closed", () => {
    const db = { payments: [pay("p1", "fin", 100000)], invoices: [inv("fin")], creditNotes: [cn()] };
    const r = applyCreditRefund(db, "cn1", "p1", 20000, owner);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payments[0]).toMatchObject({ amountCents: 80000, refundedCents: 20000 });
    expect(r.creditNotes[0]).toMatchObject({ refundedCents: 20000, status: "closed" });
    expect(applyCreditRefund({ ...db, ...r }, "cn1", "p1", 1, owner)).toEqual({ ok: false, error: "credit_note_closed" });
  });
  it("С19.e, С19.g: never more than left; a payment of another job — credit_note_other_job", () => {
    const db = { payments: [pay("p1", "fin", 100000), pay("p2", "other", 5000)], invoices: [inv("fin"), inv("other", { jobId: "j2" })], creditNotes: [cn({ appliedCents: 15000 })] };
    expect(applyCreditRefund(db, "cn1", "p1", 5001, owner)).toEqual({ ok: false, error: "credit_note_above_remaining" });
    expect(applyCreditRefund(db, "cn1", "p2", 100, owner)).toEqual({ ok: false, error: "credit_note_other_job" });
    expect(creditRefundSources(db, cn({ appliedCents: 15000 }))).toEqual([{ payment: db.payments[0], maxCents: 5000 }]);
  });
  it("С19.c «Зачесть»: the client's sent invoice, in parts; another client's — refused; the targets with their limits", () => {
    const db = { invoices: [inv("fin"), inv("b1", { jobId: "j2", kind: "standalone", totalCents: 50000, paidCents: 0 }), inv("b3", { customerId: "c9", totalCents: 50000, paidCents: 0 })], creditNotes: [cn()] };
    expect(creditApplyTargets(db, cn()).map((t) => [t.invoice.id, t.maxCents])).toEqual([["b1", 20000]]);
    expect(applyCreditToInvoice(db, "cn1", "b3", 100, office, "a1", "t")).toEqual({ ok: false, error: "credit_note_other_client" });
    expect(applyCreditToInvoice(db, "cn1", "b1", 20001, office, "a1", "t")).toEqual({ ok: false, error: "credit_note_above_remaining" });
    const r = applyCreditToInvoice(db, "cn1", "b1", 5000, office, "a1", "t");
    expect(r.ok && r.invoices.find((i) => i.id === "b1")).toMatchObject({ paidCents: 5000, creditedCents: 5000 });
    expect(r.ok && r.creditNotes[0]).toMatchObject({ appliedCents: 5000, status: "open" });
    expect(r.ok && r.creditApplications).toEqual([{ id: "a1", creditNoteId: "cn1", invoiceId: "b1", amountCents: 5000, createdAt: "t" }]);
  });
  it("С19.j an ordinary refund of a payment of a job with an open credit note — refund_credit_note_open; a closed one — as before", () => {
    const db = { payments: [pay("p1", "fin", 100000)], invoices: [inv("fin")], creditNotes: [cn()] };
    expect(applyRefund(db, "p1", 1000, owner)).toEqual({ ok: false, error: "refund_credit_note_open" });
    expect(applyRefund({ ...db, creditNotes: [cn({ status: "closed", refundedCents: 20000 })] }, "p1", 1000, owner).ok).toBe(true);
    expect(refundError("refund_credit_note_open:CN-0001")).toBe("refund_credit_note_open");
  });
  it("the server's words → ours; anything else — failed", () => {
    expect(creditNoteError("credit_note_above_remaining")).toBe("credit_note_above_remaining");
    expect(creditNoteError("credit_note_other_client")).toBe("credit_note_other_client");
    expect(creditNoteError("boom")).toBe("failed");
    expect(creditNoteError(undefined)).toBe("failed");
  });
  it("the server's rows: every mapped column is read; a status it does not know reads by the sums", () => {
    for (const col of ["number", "customer_id", "job_id", "change_order_id", "amount_cents", "tax_cents", "refunded_cents", "applied_cents", "auto_credit", "status"])
      expect(CREDIT_NOTE_COLS.split(", "), col).toContain(col);
    const row = { id: "n", number: "CN-0003", customer_id: "c", job_id: "j", property_id: null, change_order_id: "co", amount_cents: "20000",
      tax_cents: 800, refunded_cents: 5000, applied_cents: 15000, auto_credit: true, status: "closed", created_at: "2026-12-09T10:00:00Z" };
    expect(creditNoteFromRow(row)).toEqual({ id: "n", number: "CN-0003", customerId: "c", jobId: "j", changeOrderId: "co", amountCents: 20000, taxCents: 800,
      refundedCents: 5000, appliedCents: 15000, autoCredit: true, status: "closed", createdAt: "2026-12-09T10:00:00Z" });
    expect(creditNoteFromRow({ ...row, status: "weird", applied_cents: 0 }).status).toBe("open");
    expect(creditApplicationFromRow({ id: "a", credit_note_id: "n", invoice_id: "i", amount_cents: 300, created_at: "t", created_by: null }))
      .toEqual({ id: "a", creditNoteId: "n", invoiceId: "i", amountCents: 300, createdAt: "t" });
  });
});

describe("unit:creditNoteRules — review К1 tails (#3867 wave 3)", () => {
  it("п.1/п.4: the edge's and the database's refusals read as the credit note's words; «key used» — its own", () => {
    expect(creditNoteError("credit_note_closed")).toBe("credit_note_closed");
    expect(creditNoteError("refund_disputed")).toBe("refund_disputed");
    expect(creditNoteError("refund_not_refundable")).toBe("refund_not_refundable");
    expect(creditNoteError("stripe_refused")).toBe("stripe_refused");
    expect(creditNoteError("key used")).toBe("key_used");
    expect(creditNoteError("something else")).toBe("failed");
  });
  it("п.4: a payment on its way already covers its part — the credit takes only the rest of the invoice", () => {
    const targets = creditApplyTargets(
      { invoices: [inv("i2", { jobId: "j2", totalCents: 50000, paidCents: 0 })], pendingPayments: [{ invoiceId: "i2", amountCents: 40000 }] },
      cn(),
    );
    expect(targets.map((x) => x.maxCents)).toEqual([10000]);
  });
  it("refund limit: never more than the job received above its sum now (the server's credit_refund_check)", () => {
    const db = { payments: [pay("p1", "fin", 100000)], invoices: [inv("fin")], jobs: [{ id: "j1", amountCents: 85000 }] };
    expect(creditRefundSources(db, cn()).map((x) => x.maxCents)).toEqual([15000]);
  });
});

describe("unit:creditNoteRules — code review К1 Б1 (#3867)", () => {
  it("an open note holds an ordinary refund only while the job is overpaid — never stuck", async () => {
    const { creditNoteHolds } = await import("../src/features/payments/refund");
    const base = { payments: [pay("p1", "dep", 50000)], invoices: [inv("dep", { kind: "deposit", totalCents: 50000, paidCents: 50000 })], creditNotes: [cn()] };
    expect(creditNoteHolds({ ...base, jobs: [{ id: "j1", amountCents: 30000 }] }, "j1")).toBe(true);
    expect(creditNoteHolds({ ...base, jobs: [{ id: "j1", amountCents: 70000 }] }, "j1")).toBe(false);
    const r = applyRefund({ ...base, jobs: [{ id: "j1", amountCents: 70000 }] }, "p1", 10000, owner);
    expect(r.ok).toBe(true);
  });
});
