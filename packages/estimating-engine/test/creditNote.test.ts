/** The credit note — «Кредит-нота» (spec 82 §15, #3867). Scenario numbers are the spec's §15.9; the db tests T602–T616 the same. */
import { describe, it, expect } from "vitest";
import { approveChangeOrder, approveChangeOrderCredit } from "../src/changeOrder.js";
import { canIssue, contractStatement, visitParts } from "../src/contract.js";
import {
  autoApplyOrder,
  creditApplyLimit,
  creditNoteRemaining,
  creditNoteStatement,
  creditNoteTaxCents,
  creditRefundLimit,
  nextInvoiceDeduct,
} from "../src/creditNote.js";

describe("approveChangeOrderCredit — the minus after payment", () => {
  it("С19.a: final $1,000.00 paid, nothing unbilled; −$200.00 → the final unchanged, contract $800.00, CN $200.00", () => {
    const r = approveChangeOrderCredit(100000, [{ kind: "final", totalCents: 100000, paidCents: 100000 }], -20000);
    expect(r).toEqual({ ok: true, contractCents: 80000, bill: { kind: "none" }, creditCents: 20000, autoApplied: [] });
    // before the credit note the same change order was refused
    expect(approveChangeOrder(100000, [{ kind: "final", totalCents: 100000, paidCents: 100000 }], -20000).ok).toBe(false);
  });
  it("С19.d: unbilled $100 + unpaid part of the final $50, −$300 → (1) $100, (2) $50, (3) CN $150", () => {
    // contract $1,100; the final $1,000 of which $950 paid
    const r = approveChangeOrderCredit(110000, [{ kind: "final", totalCents: 100000, paidCents: 95000 }], -30000);
    expect(r.ok && r.creditCents).toBe(15000);
    expect(r.ok && r.bill).toEqual({ kind: "final", totalCents: 95000 });
    expect(r.ok && r.contractCents).toBe(80000);
  });
  it("С19.g: unpaid sent progress $300 + paid final; −$500 → CN $500: $300 pay the progress at once, $200 wait", () => {
    const inv = [
      { kind: "progress", totalCents: 30000, paidCents: 0 },
      { kind: "final", totalCents: 70000, paidCents: 70000 },
    ];
    const r = approveChangeOrderCredit(100000, inv, -50000);
    expect(r.ok && r.creditCents).toBe(50000);
    expect(r.ok && r.autoApplied).toEqual([{ index: 0, cents: 30000 }]);
    // what waits for the office — and the most it may refund
    expect(creditNoteRemaining({ amountCents: 50000, refundedCents: 0, appliedCents: 30000 })).toEqual({ remainingCents: 20000, status: "open" });
    expect(creditRefundLimit(20000, 70000, 70000)).toBe(20000);
  });
  it("3а: the oldest unpaid first; a payment on its way and a draft, a void, a standalone are not paid by the credit", () => {
    const inv = [
      { kind: "deposit", totalCents: 10000, paidCents: 10000 },
      { kind: "progress", totalCents: 20000, paidCents: 5000, pendingCents: 10000 },
      { kind: "progress", totalCents: 20000, paidCents: 0, draft: true },
      { kind: "progress", totalCents: 20000, paidCents: 0, void: true },
      { kind: "standalone", totalCents: 20000, paidCents: 0 },
      { kind: "progress", totalCents: 30000, paidCents: 0 },
      { kind: "final", totalCents: 40000, paidCents: 40000 },
    ];
    // contract $1,000, billed (sent, live, contract) 100+200+300 + final paid 400 = $1,000; −$600 → CN $600
    const r = approveChangeOrderCredit(100000, inv, -60000);
    expect(r.ok && r.creditCents).toBe(60000);
    expect(r.ok && r.autoApplied).toEqual([{ index: 1, cents: 5000 }, { index: 5, cents: 30000 }]);
  });
  it("С19.l: a job of only a paid deposit $500, contract $1,200, −$900 → CN $200 (the $700 unbilled first)", () => {
    const r = approveChangeOrderCredit(120000, [{ kind: "deposit", totalCents: 50000, paidCents: 50000 }], -90000);
    expect(r.ok && r.creditCents).toBe(20000);
    expect(r.ok && r.contractCents).toBe(30000);
  });
  it("no credit note when the minus fits; a minus larger than the whole job is refused (the old code)", () => {
    const r = approveChangeOrderCredit(100000, [{ kind: "final", totalCents: 100000, paidCents: 0 }], -20000);
    expect(r.ok && r.creditCents).toBe(0);
    expect(r.ok && r.bill).toEqual({ kind: "final", totalCents: 80000 });
    expect(approveChangeOrderCredit(100000, [], -100001)).toEqual({ ok: false, reason: "change_order_below_billed", floorCents: 0 });
    expect(approveChangeOrderCredit(100000, [], -100000).ok).toBe(true);
    expect(() => approveChangeOrderCredit(100000, [], -0.5)).toThrow(RangeError);
  });
  it("a second minus after a credit note: only its own amount is credited (the earlier note already lowered the floor)", () => {
    // the final $1,530.00 paid $1,400.00 + a paid deposit $120.00, contract $1,650.00: −$200.00 → the final $1,400.00, CN $70.00
    const inv = [{ kind: "deposit", totalCents: 12000, paidCents: 12000 }, { kind: "final", totalCents: 153000, paidCents: 140000 }];
    const first = approveChangeOrderCredit(165000, inv, -20000);
    expect(first.ok && [first.creditCents, first.contractCents]).toEqual([7000, 145000]);
    const after = [inv[0]!, { kind: "final", totalCents: 140000, paidCents: 140000 }];
    const second = approveChangeOrderCredit(145000, after, -5000, 7000);
    expect(second.ok && [second.creditCents, second.contractCents, second.bill.kind]).toEqual([5000, 140000, "none"]);
    // a plus in between not billed yet is taken first by the next minus (no final: what is not billed)
    const third = approveChangeOrderCredit(150000, after, -30000, 12000);
    expect(third.ok && third.creditCents).toBe(20000);
    // … billed as a new invoice (Ф5) and unpaid: the minus is credited wholly and pays that invoice first (db T613)
    const billed = [...after, { kind: "progress", totalCents: 10000, paidCents: 0 }];
    const fourth = approveChangeOrderCredit(150000, billed, -30000, 12000);
    expect(fourth.ok && [fourth.creditCents, fourth.autoApplied]).toEqual([30000, [{ index: 2, cents: 10000 }]]);
  });
  it("a payment on its way on the final holds it (db T604 ACH): −$300.00 → the final stays $1,000.00, CN $300.00", () => {
    const r = approveChangeOrderCredit(100000, [{ kind: "final", totalCents: 100000, paidCents: 0, pendingCents: 100000 }], -30000);
    expect(r.ok && [r.creditCents, r.bill]).toEqual([30000, { kind: "final", totalCents: 100000 }]);
    // part on its way: $600 paid + $400 on its way of $1,000 — the same
    const p = approveChangeOrderCredit(100000, [{ kind: "final", totalCents: 100000, paidCents: 60000, pendingCents: 40000 }], -30000);
    expect(p.ok && p.creditCents).toBe(30000);
  });
  it("a positive change order never makes a credit note", () => {
    const r = approveChangeOrderCredit(100000, [{ kind: "final", totalCents: 100000, paidCents: 100000 }], 20000);
    expect(r).toEqual({ ok: true, contractCents: 120000, bill: { kind: "new", totalCents: 20000 }, creditCents: 0, autoApplied: [] });
  });
});

describe("credit note money", () => {
  it("С19.h: −$216.00 with tax −$16.00 wholly in the CN → tax $16.00; a part — in proportion, half up", () => {
    expect(creditNoteTaxCents(21600, -21600, -1600)).toBe(1600);
    expect(creditNoteTaxCents(10000, -21600, -1600)).toBe(741); // 10000 × 16 / 216 = 740.74 → 741
    expect(creditNoteTaxCents(1, -300, -100)).toBe(0); // 0.33 → 0
    expect(creditNoteTaxCents(10000, -21600, 0)).toBe(0);
    expect(creditNoteTaxCents(0, -21600, -1600)).toBe(0);
  });
  it("С19.c, С19.e: never more than what is left, what the invoice owes, what the payment and the job can give back", () => {
    expect(creditApplyLimit(20000, 50000)).toBe(20000);
    expect(creditApplyLimit(20000, 5000)).toBe(5000);
    expect(creditApplyLimit(0, 5000)).toBe(0);
    expect(creditRefundLimit(20000, 15000, 90000)).toBe(15000);
    expect(creditRefundLimit(20000, 90000, 10000)).toBe(10000);
    expect(creditRefundLimit(20000, -5, 10000)).toBe(0);
  });
  it("closed when nothing is left; the statement line", () => {
    expect(creditNoteRemaining({ amountCents: 20000, refundedCents: 15000, appliedCents: 5000 })).toEqual({ remainingCents: 0, status: "closed" });
    expect(creditNoteStatement({ amountCents: 20000, refundedCents: 5000, appliedCents: 10000 })).toEqual({
      minusCents: -20000, refundedCents: 5000, appliedCents: 10000, waitingCents: 5000,
    });
  });
  it("С19.c: the credit goes first to the same job, then the same address, then any — the oldest first", () => {
    const inv = [
      { id: "a", jobId: "j2", propertyId: "p2" },
      { id: "b", jobId: "j3", propertyId: "p1" },
      { id: "c", jobId: "j1", propertyId: "p1" },
      { id: "d", jobId: null, propertyId: null },
      { id: "e", jobId: "j1", propertyId: "p1" },
    ];
    expect(autoApplyOrder(inv, { jobId: "j1", propertyId: "p1" })).toEqual(["c", "e", "b", "a", "d"]);
    expect(autoApplyOrder(inv, {})).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("what is left to bill after a credit note (the server's app.job_contract_billed)", () => {
  it("С19.l on: a deposit $500 paid, CN $200, the sum $300; +$400 → $700: $400 left to bill, not $200", () => {
    const inv = [{ kind: "deposit", totalCents: 50000, paidCents: 50000 }];
    expect(contractStatement(70000, inv, 20000).toInvoice).toBe(40000);
    expect(contractStatement(70000, inv).toInvoice).toBe(20000); // without the note — the bug the review found
    expect(canIssue(70000, inv, 40000, 20000)).toBe(true);
    expect(canIssue(70000, inv, 40001, 20000)).toBe(false);
    expect(canIssue(30000, inv, 1, 20000)).toBe(false); // the final after the minus alone: still none
    expect(visitParts(70000, inv, 20000)).toEqual([{ into: "new", amountCents: 40000 }]);
  });
});

describe("nextInvoiceDeduct — what a new invoice takes by itself (#5161 part 4)", () => {
  const note = (id: string, over: object = {}) => ({ id, jobId: "j", createdAt: "2026-12-01T10:00:00Z", amountCents: 50000, refundedCents: 0, appliedCents: 0, ...over });
  it("the invoice $800 takes $500; $200 given back already — $300; an invoice less than the note — all of it, the rest waits", () => {
    expect(nextInvoiceDeduct([note("a")], "j", 80000)).toEqual([{ id: "a", cents: 50000 }]);
    expect(nextInvoiceDeduct([note("a", { refundedCents: 20000 })], "j", 80000)).toEqual([{ id: "a", cents: 30000 }]);
    expect(nextInvoiceDeduct([note("a")], "j", 30000)).toEqual([{ id: "a", cents: 30000 }]);
  });
  it("given back as money, closed, another job without the office's choice — nothing", () => {
    expect(nextInvoiceDeduct([note("a", { payBack: true }), note("b", { appliedCents: 50000 }), note("c", { jobId: "x" })], "j", 80000)).toEqual([]);
  });
  it("the job's own first, then the others, the oldest first, then by id", () => {
    const at = (d: number) => ({ createdAt: `2026-12-0${d}T10:00:00Z`, amountCents: 1000 });
    const notes = [note("x1", { ...at(1), jobId: "x", autoCredit: true }), note("j3", at(3)), note("j2b", at(2)), note("j2a", at(2)), note("x0", { ...at(2), jobId: "x", autoCredit: true })];
    expect(nextInvoiceDeduct(notes, "j", 4500)).toEqual([{ id: "j2a", cents: 1000 }, { id: "j2b", cents: 1000 }, { id: "j3", cents: 1000 }, { id: "x1", cents: 1000 }, { id: "x0", cents: 500 }]);
  });
  it("#5406: another job's notes share the money received on it, the job's own are not held; a separate invoice — all within it (T800)", () => {
    const x = (id: string, day: number, jobId = "x") => note(id, { jobId, autoCredit: true, createdAt: `2026-12-0${day}T10:00:00Z` });
    const money = (sums: Record<string, number>) => ({ moneyOf: (job: string | null) => sums[job ?? ""] ?? 0 });
    expect(nextInvoiceDeduct([x("a", 1), x("b", 2)], "j", 200000, money({ x: 60000 }))).toEqual([{ id: "a", cents: 50000 }, { id: "b", cents: 10000 }]);
    expect(nextInvoiceDeduct([x("a", 1), x("b", 2, "y")], "j", 200000, money({ y: 20000 }))).toEqual([{ id: "b", cents: 20000 }]);
    expect(nextInvoiceDeduct([note("own"), x("a", 1)], "j", 200000, money({ x: -5 }))).toEqual([{ id: "own", cents: 50000 }]);
    expect(nextInvoiceDeduct([note("own")], "j", 200000, { ...money({ j: 100 }), separate: true })).toEqual([{ id: "own", cents: 100 }]);
  });
});
