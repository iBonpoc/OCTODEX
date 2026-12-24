/** unit:invoiceCreditLine5161 — #5161 (spec 82 §15.9а): after a credit note the final invoice's rows (the invoice's screen, the PDF) and the
 *  client's page add up: the job's sum − the invoices before + the credit = this invoice; the job's sum + the credit = what was invoiced */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { contractFromRaw } from "../src/cloud/portal";
import { billedAgainCents, finalLess, invoicedInTotal } from "../src/features/contractKind";
import type { ChangeOrder, CreditNote, Invoice, Job } from "../src/data/types";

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
    expect(finalLess({ invoices: [inv({}), fin], creditNotes: [note(50_000)] }, inv({}), job)).toMatchObject({ prior: [], creditCents: 0, adds: false });
    expect(finalLess({ invoices: [inv({ kind: "deposit" }), fin], creditNotes: [note(50_000)] }, inv({ kind: "deposit" }), job)).toMatchObject({ prior: [], creditCents: 0, adds: false });
  });
});

describe("unit:invoiceCreditLine5161 — change orders after the final", () => {
  const J = (cents: number) => ({ id: "j", amountCents: cents }) as Job;
  const at = (n: number) => `2026-12-0${n}T18:00:00.000Z`;
  const dep = inv({ id: "dep", kind: "deposit", totalCents: 30_000, paidCents: 30_000 });
  const fin = final({ totalCents: 70_000, paidCents: 70_000, paidAt: at(1) } as Partial<Invoice>);
  const own = inv({ id: "own", totalCents: 30_000, sentAt: at(5) });
  const co = (x: Partial<ChangeOrder>) => ({ id: "c2", jobId: "j", seq: 2, status: "approved", lines: [], taxCents: 0, amountCents: 30_000, approvedAt: at(5), ...x }) as ChangeOrder;
  const gives = (r: ReturnType<typeof finalLess>, cents: number) => cents - r.prior.reduce((n, i) => n + i.totalCents, 0) + r.creditCents;
  it("(а) a change order with its own invoice after the final: that invoice is taken off too — $1,300 − $300 − $300 = $700", () => {
    const r = finalLess({ invoices: [dep, fin, own], changeOrders: [co({ billedInvoiceId: "own" })] }, fin, J(130_000));
    expect(r.prior.map((i) => i.id)).toEqual(["dep", "own"]);
    expect([gives(r, 130_000), r.adds]).toEqual([70_000, true]);
  });
  it("(б) the same with a note of $200 before it — $1,100 − $300 − $300 + $200 = $700", () => {
    const r = finalLess({ invoices: [dep, fin, own], creditNotes: [note(20_000)], changeOrders: [co({ billedInvoiceId: "own" }), co({ id: "c1", seq: 1, amountCents: -20_000, approvedAt: at(3) })] }, fin, J(110_000));
    expect(r.creditCents).toBe(20_000);
    expect([gives(r, 110_000), r.adds]).toEqual([70_000, true]);
  });
  it("a minus approved offline, its note not here yet — the credit it will be: $800 − $300 + $200 = $700", () => {
    const r = finalLess({ invoices: [dep, fin], creditNotes: [], changeOrders: [co({ id: "c1", amountCents: -20_000, approvedAt: at(3) })] }, fin, J(80_000));
    expect([r.creditCents, r.adds]).toEqual([20_000, true]);
  });
  it("the change order's own invoice was voided (it is not in the list): the rows do not add up — said so", () => {
    expect(finalLess({ invoices: [dep, fin], changeOrders: [co({ billedInvoiceId: "own" })] }, fin, J(130_000)).adds).toBe(false);
  });
  it("two notes; the rows that do not give the invoice say so (a plus approved offline, its invoice not here yet)", () => {
    const two = finalLess({ invoices: [inv({}), final({ totalCents: 90_000 })], creditNotes: [note(50_000), note(10_000)] }, final({ totalCents: 90_000 }), job);
    expect([two.creditCents, two.adds]).toEqual([60_000, true]);
    expect(finalLess({ invoices: [dep, fin], changeOrders: [co({})] }, fin, J(130_000)).adds).toBe(false);
  });
});

describe("unit:invoiceCreditLine5161 — the word of the credit's row", () => {
  const at = (x: string) => ({ ...note(20_000), createdAt: x }) as CreditNote;
  it("the reduction came before this invoice — «taken off earlier invoices»; after it, or with no invoice before it — «reduced after invoicing»", () => {
    const fin = final();
    expect(finalLess({ invoices: [inv({}), fin], creditNotes: [at("2026-11-20T00:00:00Z")] }, fin, job).word).toBe("c5161.takenOff");
    expect(finalLess({ invoices: [inv({}), fin], creditNotes: [at("2026-12-20T00:00:00Z")] }, fin, job).word).toBe("c5161.takenAfter");
    // the only invoice, $1,000 paid, then −$200: $800 + $200 = $1,000 — there is no earlier invoice to name
    const only = final({ totalCents: 100_000 });
    const r = finalLess({ invoices: [only], creditNotes: [at("2026-12-20T00:00:00Z")] }, only, { id: "j", amountCents: 80_000 });
    expect(r).toMatchObject({ prior: [], creditCents: 20_000, adds: true, word: "c5161.takenAfter" });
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
  it("the total of the invoices is said only when it is the whole list below: a standalone one there — no total", () => {
    expect(invoicedInTotal(330_000, [p1, fin], 50_000)).toBe(380_000);
    expect(invoicedInTotal(330_000, [p1, fin, { kind: "standalone", totalCents: 9_900 }], 50_000)).toBeNull();
    expect(invoicedInTotal(330_000, [p1, fin], 20_000)).toBeNull();
    expect(invoicedInTotal(380_000, [p1, fin], 0)).toBeNull();
  });
  it("the server's sum of the notes is read; an older server or a bad value — none", () => {
    const raw = { contract_total: 330_000, change_orders: [{ seq: 1, number: "CO-1", cents: -50_000 }] };
    expect(contractFromRaw({ ...raw, credit_notes_total: 50_000 })?.creditCents).toBe(50_000);
    expect(contractFromRaw(raw)?.creditCents).toBeUndefined();
    expect(contractFromRaw({ ...raw, credit_notes_total: "x" as never })?.creditCents).toBeUndefined();
    expect(contractFromRaw({ ...raw, credit_notes_total: -5 })?.creditCents).toBeUndefined();
    // whole cents only (rule 8)
    for (const bad of [100.5, true, [500], "500", Infinity]) expect(contractFromRaw({ ...raw, credit_notes_total: bad as never })?.creditCents).toBeUndefined();
  });
});
