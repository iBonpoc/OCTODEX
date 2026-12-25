/** unit:refundConfirmWords — only a Stripe refund moves the money; cash, a check, Zelle are a record (#5374's rule): the
 *  confirmation never says «деньги уйдут клиенту» for them */
import { describe, expect, it } from "vitest";
import { refundConfirmKey } from "../src/features/payments/refund";
import { ru } from "../src/i18n/ru";

const pay = (method: string, reference?: string, invoiceId: string | null = "i1") => ({ method, reference, invoiceId }) as Parameters<typeof refundConfirmKey>[0];

describe("unit:refundConfirmWords", () => {
  it("Stripe (card, ACH): the money goes by itself", () => {
    for (const m of ["card", "ach"]) expect(refundConfirmKey(pay(m, "pi_123"))).toBe("mny.refund.irreversible");
    expect(refundConfirmKey(pay("card", "pi_123", null))).toBe("mny.refund.irreversibleAdvance");
  });
  it("a record (cash, check, a card taken outside Stripe): «give the money yourself»", () => {
    for (const p of [pay("cash"), pay("check", "1204"), pay("card", "stripe-simulated"), pay("zelle", "pi_1")]) {
      expect(refundConfirmKey(p)).toBe("mny.refund.irreversibleRecord");
      expect(ru[refundConfirmKey(p)]).not.toMatch(/деньги уйдут/i);
    }
    expect(refundConfirmKey(pay("cash", undefined, null))).toBe("mny.refund.irreversibleAdvanceRecord");
    expect(ru["mny.refund.irreversibleAdvanceRecord"]).toContain("отдайте деньги клиенту сами");
  });
});
