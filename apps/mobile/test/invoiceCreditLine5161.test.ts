/** unit:invoiceCreditLine5161 — #5161 (spec 82 §15.9а): after a credit note the final invoice's rows (the invoice's screen, the PDF) and the
 *  client's page add up: the job's sum − the invoices before + the credit = this invoice; the job's sum + the credit = what was invoiced */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { contractFromRaw } from "../src/cloud/portal";
import { billedAgainCents, finalLess } from "../src/features/contractKind";
import type { CreditNote, Invoice, Job } from "../src/data/types";

const job = { id: "j", amountCents: 330_000 } as Job;
const inv = (x: Partial<Invoice>): Invoice => ({ id: "p1", customerId: "c", jobId: "j", kind: "progress", number: "INV-1", totalCents: 300_000, paidCents: 0, dueDate: "2026-12-15", sentAt: "2026-11-01T18:00:00.000Z", ...x }) as Invoice;
const note = (cents: number) => ({ id: "n", jobId: "j", customerId: "c", changeOrderId: "c1", amountCents: cents, taxCents: 0 }) as CreditNote;
const final = (x: Partial<Invoice> = {}) => inv({ id: "fin", kind: "final", totalCents: 80_000, sentAt: "2026-12-01T18:00:00.000Z", ...x });
/** what the screen's rows give: the parts (= the job's sum) − the invoices before + the credit */
const adds = (r: { prior: Invoice[]; creditCents: number }) => job.amountCents - r.prior.reduce((n, i) => n + i.totalCents, 0) + r.creditCents;

describe("unit:invoiceCreditLine5161 — the final's rows", () => {
  it("$3,300 − $3,000 + $500 = $800", () => {
    const fin = final();
    const r = finalLess({ invoices: [inv({}), fin], creditNotes: [note(50_000)] }, fin, job);
    expect(r.prior.map((i) => i.id)).toEqual(["p1"]);
    expect(r.creditCents).toBe(50_000);
    expect(adds(r)).toBe(80_000);
  });
  it("no credit note: only the invoices before it — $300", () => {
    const fin = final({ totalCents: 30_000 });
    const r = finalLess({ invoices: [inv({}), fin], creditNotes: [] }, fin, job);
    expect(r.creditCents).toBe(0);
    expect(adds(r)).toBe(30_000);
  });
  it("the note answers a later invoice — no line; an older final with no kind counts as a final", () => {
    const fin = final({ kind: undefined, totalCents: 30_000 });
    const late = inv({ id: "late", totalCents: 50_000, sentAt: "2026-12-05T18:00:00.000Z" });
    const r = finalLess({ invoices: [inv({}), fin, late], creditNotes: [note(50_000)] }, fin, job);
    expect(r).toMatchObject({ creditCents: 0 });
    expect(r.prior.map((i) => i.id)).toEqual(["p1"]);
  });
  it("a standalone invoice is not taken off; a progress or deposit invoice has no such rows", () => {
    const fin = final();
    const own = inv({ id: "own", kind: "standalone", totalCents: 9_900 });
    expect(finalLess({ invoices: [inv({}), own, fin], creditNotes: [note(50_000)] }, fin, job).prior.map((i) => i.id)).toEqual(["p1"]);
    expect(finalLess({ invoices: [inv({}), fin], creditNotes: [note(50_000)] }, inv({}), job)).toEqual({ prior: [], creditCents: 0 });
    expect(finalLess({ invoices: [inv({ kind: "deposit" }), fin], creditNotes: [note(50_000)] }, inv({ kind: "deposit" }), job)).toEqual({ prior: [], creditCents: 0 });
  });
});

describe("unit:invoiceCreditLine5161 — the client's page", () => {
  const p1 = { kind: "progress", totalCents: 300_000 };
  const fin = { kind: "final", totalCents: 80_000 };
  it("the job $3,300, invoiced $3,800 — $500 was billed again", () => {
    expect(billedAgainCents(330_000, [p1, fin], 50_000)).toBe(50_000);
  });
  it("not yet billed again, or no note — nothing; never more than the notes or than what the page lacks", () => {
    expect(billedAgainCents(330_000, [p1], 50_000)).toBe(0);
    expect(billedAgainCents(330_000, [p1, fin], 0)).toBe(0);
    expect(billedAgainCents(330_000, [p1, fin], 20_000)).toBe(20_000);
    expect(billedAgainCents(330_000, [p1, { kind: "final", totalCents: 40_000 }], 50_000)).toBe(10_000);
  });
  it("a standalone invoice is outside the job's sum", () => {
    expect(billedAgainCents(330_000, [p1, { kind: "standalone", totalCents: 50_000 }], 50_000)).toBe(0);
  });
  it("the server's sum of the notes is read; an older server or a bad value — none", () => {
    const raw = { contract_total: 330_000, change_orders: [{ seq: 1, number: "CO-1", cents: -50_000 }] };
    expect(contractFromRaw({ ...raw, credit_notes_total: 50_000 })?.creditCents).toBe(50_000);
    expect(contractFromRaw(raw)?.creditCents).toBeUndefined();
    expect(contractFromRaw({ ...raw, credit_notes_total: "x" as never })?.creditCents).toBeUndefined();
    expect(contractFromRaw({ ...raw, credit_notes_total: -5 })?.creditCents).toBeUndefined();
  });
});
