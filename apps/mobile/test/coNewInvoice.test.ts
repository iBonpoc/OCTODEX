/** unit:coNewInvoice — a change order's new invoice (#3865, #3866; spec 82 §14.3 Ф4, Ф5, С16, С17): when the yes makes one
 *  (the note over the step), its title in the client's language, the company's «Срок оплаты счетов». */
import { describe, expect, it } from "vitest";
import { coBillInvoices, newInvoiceCents } from "../src/features/changeOrder/changeOrderSheetRule";
import { coInvoiceTitle } from "../src/data/changeOrders";
import { companyFromDb, companyToDb, invoiceDueDaysOf } from "../src/cloud/companyMap";
import type { DB } from "../src/data/types";

const TODAY = "2026-12-09";
const db = (fin: Record<string, unknown> | null, pending = false) =>
  ({
    jobs: [{ id: "j", amountCents: 120000 }],
    invoices: fin ? [{ id: "f", jobId: "j", kind: "final", totalCents: 108000, paidCents: 0, dueDate: "2026-12-20", ...fin }] : [],
    pendingPayments: pending ? [{ id: "p", invoiceId: "f", amountCents: 108000, method: "ach", at: TODAY }] : [],
  }) as unknown as Pick<DB, "jobs" | "invoices" | "pendingPayments">;

describe("unit:coNewInvoice — the note «Новый счёт $X уйдёт клиенту»", () => {
  it("Ф3: a sent final, nothing paid, not overdue — no new invoice (it grows)", () => {
    expect(newInvoiceCents(db({}), "j", 45000, TODAY)).toBeNull();
  });
  it("Ф4: paid in part, a payment on its way, overdue — a new invoice of the change order", () => {
    expect(newInvoiceCents(db({ paidCents: 10000 }), "j", 45000, TODAY)).toBe(45000);
    expect(newInvoiceCents(db({}, true), "j", 45000, TODAY)).toBe(45000);
    expect(newInvoiceCents(db({ dueDate: "2026-12-08" }), "j", 45000, TODAY)).toBe(45000);
  });
  it("due today is not overdue (the company's day); paid in full is not overdue either", () => {
    expect(newInvoiceCents(db({ dueDate: TODAY }), "j", 45000, TODAY)).toBeNull();
    expect(coBillInvoices(db({ dueDate: "2026-12-01", paidCents: 108000 }), "j", TODAY)[0]).toMatchObject({ overdue: false });
  });
  it("Ф5: paid in full — a new invoice; a minus or no final — none", () => {
    expect(newInvoiceCents(db({ paidCents: 108000 }), "j", 45000, TODAY)).toBe(45000);
    expect(newInvoiceCents(db({ paidCents: 10000 }), "j", -5000, TODAY)).toBeNull();
    expect(newInvoiceCents(db(null), "j", 45000, TODAY)).toBeNull();
  });
});

describe("unit:coNewInvoice — the title in the client's language (the server's words)", () => {
  it("«Доп. работы №N к смете EST-…», not «CO-0001»", () => {
    expect(coInvoiceTitle("ru", 1, "EST-0007")).toBe("Изменение заказа №1 к смете EST-0007");
    expect(coInvoiceTitle("en", 2, "EST-0007")).toBe("Change order #2 to estimate EST-0007");
    expect(coInvoiceTitle("es", 1, "EST-0007")).toBe("Orden de cambio n.º 1 del presupuesto EST-0007");
    expect(coInvoiceTitle("en", 1)).toBe("Change order #1");
  });
});

describe("unit:coNewInvoice — «Срок оплаты счетов» in payment_settings", () => {
  const row = (ps: unknown) => ({ id: "c", name: "Co", payment_settings: ps });
  it("read: absent — unknown (an older company); a number, a numeric string; junk — 0; over 90 — 90", () => {
    expect(companyFromDb(row({}), undefined, [], []).payment.invoiceDueDays).toBeUndefined();
    expect(companyFromDb(row({ invoice_due_days: 15 }), undefined, [], []).payment.invoiceDueDays).toBe(15);
    expect(invoiceDueDaysOf("30")).toBe(30);
    expect(invoiceDueDaysOf("soon")).toBe(0);
    expect(invoiceDueDaysOf(-1)).toBe(0);
    expect(invoiceDueDaysOf(400)).toBe(90);
  });
  it("write: kept with the other payment settings; an older build's company (no terms) leaves the stored one", () => {
    const c = companyFromDb(row({ invoice_due_days: 30, zelle: "z@x.co" }), undefined, [], []);
    expect(companyToDb({ ...c, payment: { ...c.payment, invoiceDueDays: 15 } }, { payment_settings: { invoice_due_days: 30 } }).payment_settings).toMatchObject({ invoice_due_days: 15, zelle: "z@x.co" });
    const old = { ...c, payment: { zelle: "z@x.co" } };
    expect(companyToDb(old, { payment_settings: { invoice_due_days: 30 } }).payment_settings).toMatchObject({ invoice_due_days: 30 });
  });
});
