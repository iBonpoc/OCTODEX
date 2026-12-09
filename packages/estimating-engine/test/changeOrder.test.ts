/** Change orders — «Доп. работы» (spec 82 §5, §9; #3131). Scenario numbers are the spec's. */
import { describe, it, expect } from "vitest";
import {
  approveChangeOrder,
  changeOrderInvoiceDue,
  changeOrderFloorCents,
  changeOrderTotals,
  jobContractCents,
  jobContractTaxCents,
  type ChangeOrderLike,
} from "../src/changeOrder.js";
import { canIssue, contractStatement } from "../src/contract.js";

const noTax = { mode: "added_on_top" as const, enabled: false, rateBps: 0 };
const tax95 = { mode: "added_on_top" as const, enabled: true, rateBps: 950 };
const outlet = (q: number, taxable = false) => ({ name: "Outlet install", quantity: q, unitPriceCents: 9000, taxable });

describe("change order totals", () => {
  it("С1: 5 × Outlet install $90.00 = +$450.00, no tax", () => {
    const t = changeOrderTotals([outlet(5)], noTax);
    expect(t.total).toBe(45000);
    expect(t.tax).toBe(0);
  });
  it("С10: tax 9.5 % on the taxable lines only, round half up", () => {
    const t = changeOrderTotals([outlet(5, true), { name: "Labor", quantity: 1, unitPriceCents: 10000 }], tax95);
    expect(t.tax).toBe(4275); // 45000 × 9.5 % = 4275
    expect(t.total).toBe(45000 + 10000 + 4275);
  });
  it("a negative change order (a removed item): negative amount and tax, rounded half away from zero", () => {
    const t = changeOrderTotals([{ name: "Downspout removed", quantity: -1, unitPriceCents: 10005, taxable: true }], tax95);
    expect(t.total).toBe(-10005 - 950); // −10005 × 9.5 % = −950.475 → −950
    expect(t.tax).toBe(-950);
  });
});

describe("job contract = base + approved change orders", () => {
  const cos: ChangeOrderLike[] = [
    { status: "approved", amountCents: 45000, taxCents: 0 },
    { status: "draft", amountCents: 99900, taxCents: 0 },
    { status: "sent", amountCents: 1000, taxCents: 0 },
    { status: "declined", amountCents: 5000, taxCents: 0 },
    { status: "approved", amountCents: -20000, taxCents: -1900 },
  ];
  it("С1: only approved ones count (+$450 − $200)", () => {
    expect(jobContractCents(120000, cos)).toBe(120000 + 45000 - 20000);
  });
  it("С10: the contract's tax = base tax + approved change orders' tax", () => {
    expect(jobContractTaxCents(11400, cos)).toBe(11400 - 1900);
  });
  it("no change orders — the base", () => {
    expect(jobContractCents(120000, [])).toBe(120000);
  });
});

describe("approve: the floor and the bills (S11c)", () => {
  const deposit = { kind: "deposit", totalCents: 12000, paidCents: 12000 };
  it("С1: deposit $120 paid, no final — +$450: contract $1,650, nothing to change; «К оплате» = contract − paid", () => {
    const r = approveChangeOrder(120000, [deposit], 45000);
    expect(r).toEqual({ ok: true, contractCents: 165000, bill: { kind: "none" } });
    expect(contractStatement(165000, [deposit]).remaining).toBe(153000);
    // the deposit is not recounted (spec 75 §5)
    expect(deposit.totalCents).toBe(12000);
  });
  it("С7: an unpaid sent final takes the new rest (same invoice, bigger)", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 0 };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toEqual({ ok: true, contractCents: 165000, bill: { kind: "final", totalCents: 153000 } });
  });
  it("С7а (engine part): a final paid in full is never changed — a new invoice of the change order's amount (visitPayment of it — PR-2 with record_visit_payment)", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 108000 };
    const r = approveChangeOrder(120000, [deposit, fin], 45000);
    expect(r).toEqual({ ok: true, contractCents: 165000, bill: { kind: "new", totalCents: 45000 } });
    // and the new invoice fits the contract (S11, canIssue)
    expect(canIssue(165000, [deposit, fin], 45000)).toBe(true);
  });
  it("С2а: −$200 on an unpaid final $1,530 (deposit $120 paid): contract $1,450, final $1,330", () => {
    const fin = { kind: "final", totalCents: 153000, paidCents: 0 };
    expect(approveChangeOrder(165000, [deposit, fin], -20000)).toEqual({ ok: true, contractCents: 145000, bill: { kind: "final", totalCents: 133000 } });
  });
  it("С2а: −$1,600 would go below what is billed and paid — refused", () => {
    const fin = { kind: "final", totalCents: 153000, paidCents: 0 };
    expect(approveChangeOrder(165000, [deposit, fin], -160000)).toEqual({ ok: false, reason: "change_order_below_billed", floorCents: 12000 });
  });
  it("С2: −$200 when $1,500 is billed in progress invoices of $1,650 — refused", () => {
    const inv = [deposit, { kind: "progress", totalCents: 138000, paidCents: 0 }];
    expect(approveChangeOrder(165000, inv, -20000)).toMatchObject({ ok: false, reason: "change_order_below_billed", floorCents: 150000 });
  });
  it("a final partly paid shrinks, never below its payments", () => {
    const fin = { kind: "final", totalCents: 153000, paidCents: 100000 };
    expect(approveChangeOrder(165000, [deposit, fin], -40000)).toEqual({ ok: true, contractCents: 125000, bill: { kind: "final", totalCents: 113000 } });
    expect(approveChangeOrder(165000, [deposit, fin], -60000)).toMatchObject({ ok: false, floorCents: 112000 });
  });
  it("a final paid in full and a negative change order: refused when the contract is all billed", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 108000 };
    expect(approveChangeOrder(120000, [deposit, fin], -10000)).toMatchObject({ ok: false, floorCents: 120000 });
  });
});

describe("the floor counts only what bills the contract", () => {
  it("void, draft and standalone invoices do not hold it", () => {
    expect(
      changeOrderFloorCents([
        { kind: "deposit", totalCents: 12000, paidCents: 0 },
        { kind: "progress", totalCents: 50000, paidCents: 0, void: true },
        { kind: "progress", totalCents: 30000, paidCents: 0, draft: true },
        { kind: "standalone", totalCents: 99000, paidCents: 99000 },
        { kind: "final", totalCents: 70000, paidCents: 5000 },
      ]),
    ).toBe(12000 + 5000);
  });

describe("review of PR-1: the final changes by the change order, not by the unbilled rest", () => {
  const deposit = { kind: "deposit", totalCents: 12000, paidCents: 12000 };
  it("an unpaid final $1,000 with $530 not billed yet: −$200 → final $800 (the client sees −$200), not $1,330", () => {
    const fin = { kind: "final", totalCents: 100000, paidCents: 0 };
    expect(approveChangeOrder(165000, [deposit, fin], -20000)).toEqual({ ok: true, contractCents: 145000, bill: { kind: "final", totalCents: 80000 } });
  });
  it("…and +$450 → final $1,450 (+$450)", () => {
    const fin = { kind: "final", totalCents: 100000, paidCents: 0 };
    expect(approveChangeOrder(165000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "final", totalCents: 145000 } });
  });
  it("a negative one larger than the final's balance: the final down to its payments, the rest from the unbilled part", () => {
    const fin = { kind: "final", totalCents: 100000, paidCents: 90000 };
    // floor = 12000 + 90000; unbilled 53000 + final balance 10000 = 63000 may go
    expect(approveChangeOrder(165000, [deposit, fin], -60000)).toEqual({ ok: true, contractCents: 105000, bill: { kind: "final", totalCents: 90000 } });
    expect(approveChangeOrder(165000, [deposit, fin], -64000)).toMatchObject({ ok: false, floorCents: 102000 });
  });
  it("a final paid in full and +$450 with an unbilled rest: the new invoice is $450, not more", () => {
    const fin = { kind: "final", totalCents: 100000, paidCents: 100000 };
    expect(approveChangeOrder(165000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "new", totalCents: 45000 } });
  });
  it("a final paid in full and a negative one within the unbilled rest: allowed, nothing re-billed (spec 82 §4.3 corrected)", () => {
    const fin = { kind: "final", totalCents: 100000, paidCents: 100000 };
    expect(approveChangeOrder(165000, [deposit, fin], -20000)).toEqual({ ok: true, contractCents: 145000, bill: { kind: "none" } });
  });
  it("a draft final takes the change order too, as the server (review of PR-2a п.2); a zero change order changes nothing", () => {
    expect(approveChangeOrder(120000, [deposit, { kind: "final", totalCents: 108000, paidCents: 0, draft: true }], 45000)).toMatchObject({ bill: { kind: "final", totalCents: 153000 } });
    // a draft final of $0 is not «paid in full»: no new invoice, the draft grows
    expect(approveChangeOrder(120000, [deposit, { kind: "final", totalCents: 0, paidCents: 0, draft: true }], 45000)).toMatchObject({ bill: { kind: "final", totalCents: 45000 } });
    expect(approveChangeOrder(120000, [deposit, { kind: "final", totalCents: 108000, paidCents: 0 }], 0)).toMatchObject({ bill: { kind: "none" } });
  });
  it("whole cents only", () => {
    expect(() => approveChangeOrder(120000, [], 0.5)).toThrow(RangeError);
  });
  it("a negative exact half cent of tax rounds away from zero: −10100 × 9.5 % = −959.5 → −960 (the server's change-order functions must use round(), not floor(x + 0.5))", () => {
    const t = changeOrderTotals([{ name: "Removed", quantity: -1, unitPriceCents: 10100, taxable: true }], tax95);
    expect(t.tax).toBe(-960);
  });
});
});

describe("mirror of the database tests (supabase/tests/core_rls.sql): the same numbers on both sides", () => {
  it("T501: 1.5 × −$3.33 + taxable −$1.00 at 9.5 % = −$6.10, tax −$0.10 (half away from zero)", () => {
    const t = changeOrderTotals([{ name: "a", quantity: 1.5, unitPriceCents: -333 }, { name: "b", quantity: 1, unitPriceCents: -100, taxable: true }], tax95);
    expect(t.tax).toBe(-10);
    expect(t.total).toBe(-610);
  });
  it("T501: 2.25 × $10.01 taxable at 9.5 % = $22.52 + $2.14 = $24.66", () => {
    const t = changeOrderTotals([{ name: "a", quantity: 2.25, unitPriceCents: 1001, taxable: true }], tax95);
    expect(t.tax).toBe(214);
    expect(t.total).toBe(2466);
  });
  it("T504: the final $1,080.00 sent, deposit $120.00 paid, contract $1,200.00, +$450.00 → final $1,530.00", () => {
    const inv = [{ kind: "deposit", totalCents: 12000, paidCents: 12000 }, { kind: "final", totalCents: 108000, paidCents: 0 }];
    expect(approveChangeOrder(120000, inv, 45000)).toEqual({ ok: true, contractCents: 165000, bill: { kind: "final", totalCents: 153000 } });
  });
  it("T504: a draft final $500.00 + $100.00 → $600.00", () => {
    expect(approveChangeOrder(120000, [{ kind: "final", totalCents: 50000, paidCents: 0, draft: true }], 10000))
      .toEqual({ ok: true, contractCents: 130000, bill: { kind: "final", totalCents: 60000 } });
  });
  it("T519: 8.875 % (ratePpm 88750) — $100.00 taxable → $8.88 (887.5 → 888); −$100.00 → −$8.88", () => {
    const t8875 = { mode: "added_on_top" as const, enabled: true, rateBps: 888, ratePpm: 88750 };
    expect(changeOrderTotals([{ name: "a", quantity: 1, unitPriceCents: 10000, taxable: true }], t8875)).toMatchObject({ tax: 888, total: 10888 });
    expect(changeOrderTotals([{ name: "a", quantity: -1, unitPriceCents: 10000, taxable: true }], t8875)).toMatchObject({ tax: -888, total: -10888 });
  });
});

describe("spec 82 §14.3 Ф4, Ф5 (#3865, #3866): the final the client is paying or that is late is never grown", () => {
  const deposit = { kind: "deposit", totalCents: 12000, paidCents: 12000 };
  it("С16: a final $1,080 paid $100 — +$450: the final stays, a new invoice $450", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 10000 };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toEqual({ ok: true, contractCents: 165000, bill: { kind: "new", totalCents: 45000 } });
  });
  it("С16: a final with a payment on its way (ACH) — a new invoice", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 0, processing: true };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "new", totalCents: 45000 } });
  });
  it("С16: an overdue final not paid at all — a new invoice (not «grown and overdue at once»)", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 0, overdue: true };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "new", totalCents: 45000 } });
  });
  it("Ф3 stays: sent, not paid, not overdue, nothing on its way — the same final grows", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 0, overdue: false, processing: false };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "final", totalCents: 153000 } });
  });
  it("Ф6 stays: a draft final grows even when its date is past (the client has not seen it)", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 0, draft: true, overdue: true };
    expect(approveChangeOrder(120000, [deposit, fin], 45000)).toMatchObject({ bill: { kind: "final", totalCents: 153000 } });
  });
  it("С20 (Ф4 minus): an overdue final paid $100 shrinks by −$200, never below its payment", () => {
    const fin = { kind: "final", totalCents: 108000, paidCents: 10000, overdue: true };
    expect(approveChangeOrder(120000, [deposit, fin], -20000)).toEqual({ ok: true, contractCents: 100000, bill: { kind: "final", totalCents: 88000 } });
  });
});

describe("the new invoice's due date (С17, #3866)", () => {
  it("Net 15 from the day of approval", () => {
    expect(changeOrderInvoiceDue("2026-12-09", 15)).toBe("2026-12-24");
  });
  it("«при получении» (0) — the same day; across a month and a year", () => {
    expect(changeOrderInvoiceDue("2026-12-09", 0)).toBe("2026-12-09");
    expect(changeOrderInvoiceDue("2026-12-20", 30)).toBe("2027-01-19");
    expect(changeOrderInvoiceDue("2028-02-20", 15)).toBe("2028-03-06");
  });
  it("junk terms count as 0; a bad day throws", () => {
    expect(changeOrderInvoiceDue("2026-12-09", -3)).toBe("2026-12-09");
    expect(() => changeOrderInvoiceDue("12/09/2026", 15)).toThrow(RangeError);
  });
});
