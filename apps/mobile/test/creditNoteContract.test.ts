/**
 * unit:creditNoteContract — #3867 (review К1 п.2): the job's credit notes bill it back — «осталось выставить», a new
 * invoice's limit and a visit's payment count net of them (the server's app.job_contract_billed).
 */
import { describe, expect, it } from "vitest";
import { contractToInvoiceCents, jobCreditCents } from "../src/features/contractKind";
import type { CreditNote, Invoice } from "../src/data/types";

const fin: Invoice = { id: "fin", customerId: "c1", jobId: "j1", kind: "final", totalCents: 100000, paidCents: 100000, dueDate: "2026-12-01" };
const note: CreditNote = {
  id: "cn1", number: "CN-0001", customerId: "c1", jobId: "j1", changeOrderId: "co1", amountCents: 20000, taxCents: 0,
  refundedCents: 20000, appliedCents: 0, autoCredit: false, status: "closed", createdAt: "2026-12-09T10:00:00Z",
};

describe("unit:creditNoteContract — #3867", () => {
  it("ДАНО оплачено $1,000.00, кредит-нота $200.00 (сумма работы $800.00). КОГДА доп. работы +$300.00 (сумма $1,100.00). ТОГДА выставить осталось $300.00, а не $100.00", () => {
    expect(jobCreditCents({ creditNotes: [note] }, "j1")).toBe(20000);
    expect(contractToInvoiceCents({ invoices: [fin], creditNotes: [note] }, { id: "j1", amountCents: 110000 })).toBe(30000);
    expect(contractToInvoiceCents({ invoices: [fin] }, { id: "j1", amountCents: 110000 })).toBe(10000);
  });
  it("а другой работы кредит-нота не считается", () => {
    expect(jobCreditCents({ creditNotes: [{ ...note, jobId: "j2" }] }, "j1")).toBe(0);
  });
});
