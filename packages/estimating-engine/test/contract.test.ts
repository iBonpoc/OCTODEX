import { describe, it, expect } from "vitest";
import { visitParts, acceptPayment, canIssue, clientMoney, contractStatement, invoiceOwes, invoicesOwe, invoiceTaxShare, progressAmount, progressShare } from "../src/contract.js";
import { parseMoneyToCents } from "../src/custom.js";

describe("contract statement", () => {
  it("$3,400 contract, 10% deposit invoiced and paid", () => {
    const s = contractStatement(340000, [{ totalCents: 34000, paidCents: 34000 }]);
    expect(s).toEqual({ contract: 340000, invoiced: 34000, paid: 34000, toInvoice: 306000, due: 0, remaining: 306000 });
  });
  it("final balance invoice partially paid; void invoices ignored", () => {
    const s = contractStatement(340000, [
      { totalCents: 34000, paidCents: 34000 },
      { totalCents: 306000, paidCents: 100000 },
      { totalCents: 50000, paidCents: 0, void: true },
    ]);
    expect([s.invoiced, s.paid, s.toInvoice, s.due, s.remaining]).toEqual([340000, 134000, 0, 206000, 206000]);
  });
  it("progress invoice: 50% of $3,400 = $1,700, capped by what is left", () => {
    expect(progressAmount(340000, 34000, 5000)).toBe(170000);
    expect(progressAmount(340000, 300000, 5000)).toBe(40000);
    expect(progressAmount(333, 0, 3333)).toBe(111); // 110.99 → 111
  });
  it("payment can't exceed the balance", () => {
    expect(acceptPayment({ totalCents: 306000, paidCents: 100000 }, 300000)).toBe(206000);
    expect(acceptPayment({ totalCents: 1000, paidCents: 1000 }, 500)).toBe(0);
  });
});

describe("clientMoney (client card: owes / paid total)", () => {
  it("owes = unpaid part of live invoices; void invoices and overpaid ones add nothing", () => {
    const r = clientMoney(
      [
        { totalCents: 100_00, paidCents: 40_00 },
        { totalCents: 50_00, paidCents: 50_00 },
        { totalCents: 70_00, paidCents: 0, void: true },
        { totalCents: 20_00, paidCents: 25_00 },
      ],
      [40_00, 50_00, 25_00],
    );
    expect(r).toEqual({ owesCents: 60_00, paidTotalCents: 115_00, invoicedCents: 170_00 });
  });
  it("refunds are already netted into payments; the total never goes below zero", () => {
    expect(clientMoney([], [100_00, -30_00]).paidTotalCents).toBe(70_00);
    expect(clientMoney([], [-5_00]).paidTotalCents).toBe(0);
    expect(clientMoney([], [])).toEqual({ owesCents: 0, paidTotalCents: 0, invoicedCents: 0 });
  });
});

// the same numbers as supabase/tests/core_rls.sql T179–T180, T787 (test prices)
describe("visitParts — what a payment on a visit takes (#757, #3131, #5089, #5095)", () => {
  const dep = (paidCents: number) => ({ kind: "deposit", totalCents: 15000, paidCents });
  const fin = (paidCents: number) => ({ kind: "final", totalCents: 50000, paidCents });
  it("no invoice yet: the whole contract, a new final", () => {
    expect(visitParts(50000, [])).toEqual([{ into: "new", amountCents: 50000 }]);
  });
  it("the deposit paid: the rest", () => {
    expect(visitParts(50000, [dep(15000)])).toEqual([{ into: "new", amountCents: 35000 }]);
  });
  it("#5089: the deposit billed, not paid — the deposit AND the rest", () => {
    expect(visitParts(50000, [dep(0)])).toEqual([{ into: "invoice", index: 0, amountCents: 15000 }, { into: "new", amountCents: 35000 }]);
  });
  it("#5089: part of the deposit paid — what is left of it", () => {
    expect(visitParts(50000, [dep(10000)])[0]).toEqual({ into: "invoice", index: 0, amountCents: 5000 });
  });
  it("#5089: all billed, only the deposit is owed", () => {
    expect(visitParts(15000, [dep(0)])).toEqual([{ into: "invoice", index: 0, amountCents: 15000 }]);
  });
  it("a final issued: its balance, no second final; the rest above it is not taken", () => {
    expect(visitParts(50000, [fin(20000)])).toEqual([{ into: "final", index: 0, amountCents: 30000 }]);
    expect(visitParts(90000, [fin(20000)])).toEqual([{ into: "final", index: 0, amountCents: 30000 }]);
  });
  it("all paid (or overpaid): nothing; a void invoice does not count", () => {
    expect(visitParts(50000, [fin(50000)])).toEqual([]);
    expect(visitParts(50000, [fin(60000)])).toEqual([]);
    expect(visitParts(50000, [{ ...fin(0), void: true }])).toEqual([{ into: "new", amountCents: 50000 }]);
  });
  it("a stage, a change order's invoice and a standalone one are taken; a recurring one is not; a standalone never eats the contract's rest", () => {
    const inv = [{ kind: "progress", totalCents: 45000, paidCents: 0 }, { kind: "standalone", totalCents: 7000, paidCents: 0 }, { kind: "recurring", totalCents: 9900, paidCents: 0 }];
    expect(visitParts(50000, inv)).toEqual([{ into: "invoice", index: 0, amountCents: 45000 }, { into: "invoice", index: 1, amountCents: 7000 }, { into: "new", amountCents: 5000 }]);
  });
  it("#5089: money already on its way (ACH) is not taken a second time", () => {
    expect(visitParts(50000, [{ ...dep(0), pendingCents: 15000 }])).toEqual([{ into: "new", amountCents: 35000 }]);
    expect(visitParts(50000, [{ ...fin(0), pendingCents: 20000 }])).toEqual([{ into: "final", index: 0, amountCents: 30000 }]);
  });
  it("#5095: a job $3,300, a stage $3,000 paid, a credit note $500 — $800 is owed, not $300", () => {
    const stage = [{ kind: "progress", totalCents: 300000, paidCents: 300000 }];
    expect(visitParts(330000, stage, 50000)).toEqual([{ into: "new", amountCents: 80000 }]);
    expect(visitParts(330000, stage)).toEqual([{ into: "new", amountCents: 30000 }]);
  });
});

describe("#865: invoices of a contract — never more than the contract, the tax split inside", () => {
  it("Σ invoices never more than the contract ($10,000: $14,001 refused); void ones do not count", () => {
    const inv = [{ totalCents: 100000, paidCents: 100000 }, { totalCents: 400000, paidCents: 0 }];
    expect(canIssue(1000000, inv, 500000)).toBe(true);
    expect(canIssue(1000000, inv, 500001)).toBe(false);
    expect(canIssue(1000000, [], 1400100)).toBe(false);
    expect(canIssue(1000000, [...inv, { totalCents: 500000, paidCents: 0, void: true }], 500000)).toBe(true);
    expect(canIssue(1000000, [], 0)).toBe(false);
  });
  it("$10,950 with $950 tax: deposit 10% → $109.50 tax inside; progress; the last takes the rest — Σ tax = $950", () => {
    const C = 1095000, T = 95000;
    const inv: { totalCents: number; paidCents: number; taxCents: number }[] = [];
    const issue = (a: number) => { const tax = invoiceTaxShare(C, T, inv, a); inv.push({ totalCents: a, paidCents: 0, taxCents: tax }); return tax; };
    expect(issue(109500)).toBe(9500);
    expect(issue(333333)).toBe(28919); // 333333 × 950 / 10950 = 28919.3 → 28919
    expect(issue(C - 109500 - 333333)).toBe(T - 9500 - 28919);
    expect(inv.reduce((s, i) => s + i.taxCents, 0)).toBe(T);
    expect(inv.reduce((s, i) => s + i.totalCents, 0)).toBe(C);
  });
  it("rounding of many small invoices never runs the tax over: the last one gets what is left", () => {
    const C = 1000, T = 95;
    const inv: { totalCents: number; paidCents: number; taxCents: number }[] = [];
    for (let k = 0; k < 9; k++) inv.push({ totalCents: 111, paidCents: 0, taxCents: invoiceTaxShare(C, T, inv, 111) });
    inv.push({ totalCents: 1, paidCents: 0, taxCents: invoiceTaxShare(C, T, inv, 1) });
    expect(inv.reduce((s, i) => s + i.taxCents, 0)).toBe(T);
    expect(inv.every((i) => i.taxCents >= 0 && i.taxCents <= i.totalCents)).toBe(true);
  });
  it("no tax, no contract, a void invoice: its tax comes back to the next ones", () => {
    expect(invoiceTaxShare(1000000, 0, [], 500000)).toBe(0);
    expect(invoiceTaxShare(0, 950, [], 500)).toBe(0);
    const voided = [{ totalCents: 547500, paidCents: 0, taxCents: 47500, void: true }];
    expect(invoiceTaxShare(1095000, 95000, voided, 1095000)).toBe(95000);
  });
  it("an invoice issued before the split (no tax): the last one takes only its own share, not the whole rest", () => {
    const C = 1095000, T = 95000;
    const old = [{ totalCents: 109500, paidCents: 109500, taxCents: 0 }];
    expect(invoiceTaxShare(C, T, old, C - 109500)).toBe(85500); // 985500 × 950 / 10950 = 85500, not all 95000
    // an invoice whose own share rounds to 0 (a cent) is no mark of the old way
    expect(invoiceTaxShare(C, T, [{ totalCents: 1, paidCents: 0, taxCents: 0 }], C - 1)).toBe(95000);
  });
  // #3851: the tax came with an approved change order — the estimate had none, so its invoices of tax 0 are right, not
  // «issued before the split»; the invoice that bills the rest takes the change order's own tax (db T589–T592 the same)
  it("#3851: estimate $1,000 without tax, paid; change order $100 + $7 tax → its invoice carries all $7.00, not $0.68", () => {
    const base = { contractCents: 100000, taxCents: 0 };
    const paid = [{ totalCents: 100000, paidCents: 100000, taxCents: 0 }];
    expect(invoiceTaxShare(110700, 700, paid, 10700, base)).toBe(700);
  });
  it("#3851: the final not paid yet grows by the change order — its tax is the change order's $7.00", () => {
    const base = { contractCents: 100000, taxCents: 0 };
    const deposit = [{ totalCents: 30000, paidCents: 30000, taxCents: 0 }];
    expect(invoiceTaxShare(110700, 700, deposit, 80700, base)).toBe(700);
  });
  it("#3851: an estimate WITH tax, a change order without tax — its invoice takes no tax (the estimate's is all billed)", () => {
    const base = { contractCents: 1095000, taxCents: 95000 };
    const billed = [{ totalCents: 109500, paidCents: 109500, taxCents: 9500 }, { totalCents: 985500, paidCents: 985500, taxCents: 85500 }];
    expect(invoiceTaxShare(1105000, 95000, billed, 10000, base)).toBe(0);
  });
  it("#3851: two change orders on an estimate without tax, only the second taxed — its invoice carries its $7.00", () => {
    const base = { contractCents: 100000, taxCents: 0 };
    const inv = [{ totalCents: 100000, paidCents: 100000, taxCents: 0 }];
    // the first: $50.00 without tax — no tax
    expect(invoiceTaxShare(105000, 0, inv, 5000, base)).toBe(0);
    inv.push({ totalCents: 5000, paidCents: 0, taxCents: 0 });
    // the second: $100.00 + $7.00 tax — all $7.00
    expect(invoiceTaxShare(115700, 700, inv, 10700, base)).toBe(700);
  });
  it("#3851: an invoice before the split is still told by the estimate's own tax — a change order does not hide it", () => {
    const base = { contractCents: 1095000, taxCents: 95000 };
    const old = [{ totalCents: 109500, paidCents: 109500, taxCents: 0 }];
    // contract 1105700 with 95700 tax; the old invoice owed tax by the estimate itself → each takes its own share
    expect(invoiceTaxShare(1105700, 95700, old, 996200, base)).toBe(86223);
  });
});

describe("money rule 8 debts (#1550, #1553, #1537)", () => {
  it("#1550: what an invoice still owes — total − paid, never below 0 (the invoice PDF reads this)", () => {
    expect(invoiceOwes({ totalCents: 51000, paidCents: 20000 })).toBe(31000);
    expect(invoiceOwes({ totalCents: 51000, paidCents: 51000 })).toBe(0);
    expect(invoiceOwes({ totalCents: 51000, paidCents: 60000 })).toBe(0);
    expect(invoiceOwes({ totalCents: 0, paidCents: 0 })).toBe(0);
    // a list owes the sum of what each owes: an overpaid invoice takes nothing from the others (#1898)
    expect(invoicesOwe([{ totalCents: 51000, paidCents: 20000 }, { totalCents: 10000, paidCents: 15000 }, { totalCents: 700, paidCents: 0 }])).toBe(31700);
    expect(invoicesOwe([])).toBe(0);
  });
  it("#1553: a void invoice is not taken off the contract (invoiced, paid, to invoice, due, remaining)", () => {
    const live = { totalCents: 20000, paidCents: 20000 };
    const voided = { totalCents: 30000, paidCents: 0, void: true };
    const s = contractStatement(100000, [live, voided]);
    expect(s).toEqual({ contract: 100000, invoiced: 20000, paid: 20000, toInvoice: 80000, due: 0, remaining: 80000 });
    expect(canIssue(100000, [live, voided], 80000)).toBe(true);
    expect(canIssue(100000, [live, voided], 80001)).toBe(false);
  });
  it("#1537: a new expense's amount through the engine — «12.345» → 1235 (half up), «1,234.50» → 123450, garbage → null", () => {
    expect(parseMoneyToCents("12.345")).toBe(1235);
    expect(parseMoneyToCents("1,234.50")).toBe(123450);
    expect(parseMoneyToCents("$0.005")).toBe(1);
    expect(parseMoneyToCents("abc")).toBeNull();
    expect(parseMoneyToCents("")).toBeNull();
    // the old way (Math.round(Number(x) * 100)) lost a cent on «1.005» (1.005 * 100 = 100.49999…): the engine does not
    expect(Math.round(Number("1.005") * 100)).toBe(100);
    expect(parseMoneyToCents("1.005")).toBe(101);
  });
});

describe("#5065 progressShare: a share of the contract against what is left to bill", () => {
  it("above the rest is an error, not the rest: 80 % of $3,000 with $1,500 billed", () => {
    expect(progressShare(300000, 150000, 8000, 1)).toEqual({ cents: 0, above: true });
    expect(progressShare(300000, 150000, 10000, 1)).toEqual({ cents: 0, above: true });
    expect(progressShare(300000, 150000, 5001, 1)).toEqual({ cents: 0, above: true });
  });
  it("up to the rest goes as it is; 100 % of a contract with nothing billed is the whole of it", () => {
    expect(progressShare(300000, 150000, 4000, 1)).toEqual({ cents: 120000, above: false });
    expect(progressShare(300000, 150000, 5000, 1)).toEqual({ cents: 150000, above: false });
    for (const c of [1, 333, 10001, 299999]) expect(progressShare(c, c, 10000, 0)).toEqual({ cents: c, above: false });
  });
  it("the last stage: shares that make 100 % bill the contract to the cent, whatever each one was rounded to", () => {
    for (const shares of [[5000, 5000], [2500, 2500, 2500, 2500], [3333, 3333, 3334], [1250, 1250, 2500, 5000], Array<number>(8).fill(1250)])
      for (let c = 10000; c < 10400; c++) {
        let rest = c;
        shares.forEach((bps, n) => {
          const s = progressShare(c, rest, bps, n);
          expect(s.above, `${c} ${shares} ${n}`).toBe(false);
          rest -= s.cents;
        });
        // rounded down each time, a few cents may stay («Выставить остаток» takes them); never below zero
        expect(rest).toBeGreaterThanOrEqual(0);
        expect(rest * 2).toBeLessThanOrEqual(shares.length);
      }
  });
  it("a cent past the rounding is above; nothing left — any share is", () => {
    expect(progressShare(10000, 4999, 5000, 0)).toEqual({ cents: 0, above: true });
    expect(progressShare(10001, 5000, 5000, 1)).toEqual({ cents: 5000, above: false });
    expect(progressShare(10000, 0, 5000, 1).above).toBe(true);
    expect(progressShare(10000, 5000, 0, 1)).toEqual({ cents: 0, above: false });
  });
});

describe("#5074: a new invoice's tax counts the job's credit notes (db T786)", () => {
  // $3,630.00 with $330.00 of tax, $3,300.00 billed with $300.00, a credit note $550.00 with $50.00: $880.00 is left, $80.00 of tax
  const billed = [{ totalCents: 330000, paidCents: 330000, taxCents: 30000 }];
  const note = { cents: 55000, taxCents: 5000 };
  it("a part takes its share, the rest takes all the tax left", () => {
    expect(invoiceTaxShare(363000, 33000, billed, 44000, undefined, note)).toBe(4000);
    expect(invoiceTaxShare(363000, 33000, billed, 88000, undefined, note)).toBe(8000);
  });
});
