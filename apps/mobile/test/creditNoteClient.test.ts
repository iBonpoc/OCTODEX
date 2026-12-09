/**
 * unit:creditNoteClient — #3867 (spec 82 §15.7): what goes to the client about a credit note — in THEIR language (rule 7):
 * the page /p/ reads the server's `credit_note` (junk — nothing), the PDF «Credit memo CN-…» and the SMS / email text.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { fromServer } from "../src/cloud/changeOrderPortal";
import { creditNoteHtml, creditNoteMessage } from "../src/features/docPdf";
import { makeSeed } from "../src/data/seed";
import type { CreditNote } from "../src/data/types";

const page = (credit: unknown) => fromServer({ status: "approved", lines: [], amount_cents: -20000, tax_cents: 0, doc_language: "es", company: { name: "Co" }, credit_note: credit });
const note: CreditNote = {
  id: "cn1", number: "CN-0001", customerId: "c1", jobId: "j1", changeOrderId: "co1", amountCents: 20000, taxCents: 1600,
  refundedCents: 5000, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-09T18:00:00Z",
};
const company = { name: "Bright Home", contacts: [], licenses: [] } as never;

describe("unit:creditNoteClient — #3867", () => {
  it("the page reads the credit note; junk or none — nothing", () => {
    expect(page({ number: "CN-0001", amount_cents: 20000, refunded_cents: 0, applied_cents: 5000, remaining_cents: 15000, auto_credit: false, applied_to: ["INV-0042", 7] })?.creditNote)
      .toEqual({ number: "CN-0001", amountCents: 20000, refundedCents: 0, appliedCents: 5000, remainingCents: 15000, autoCredit: false, appliedTo: ["INV-0042"] });
    expect(page(null)?.creditNote).toBeUndefined();
    expect(page({ number: 5 })?.creditNote).toBeUndefined();
  });
  it("the PDF in the client's language: the title, −$200.00, its tax, what was refunded and what is owed", () => {
    const db = { ...makeSeed(), creditNotes: [note] };
    const es = creditNoteHtml(db, note, company, { lang: "es" });
    expect(es).toContain("Nota de crédito CN-0001");
    expect(es).toContain("−$200.00");
    expect(es).toContain("$16.00");
    expect(es).toContain("Reembolsado");
    const en = creditNoteHtml(db, { ...note, autoCredit: true }, company, { lang: "en" });
    expect(en).toContain("Credit memo CN-0001");
    expect(en).toContain("Will be applied to your next invoice");
    expect(en).not.toMatch(/contract/i);
  });
  it("the message in the client's language with the sums", () => {
    const ru = creditNoteMessage(note, company, "ru");
    expect(ru.subject).toBe("Кредит-нота CN-0001");
    expect(ru.text).toContain("$200.00");
    expect(ru.text).toContain("$150.00");
    expect(creditNoteMessage(note, company, "en").subject).toBe("Credit memo CN-0001");
  });
});
