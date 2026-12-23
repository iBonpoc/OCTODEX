/**
 * unit:creditNoteContract — #3867 (review К1 п.2): the job's credit notes bill it back — «осталось выставить», a new
 * invoice's limit and a visit's payment count net of them (the server's app.job_contract_billed).
 */
import { describe, expect, it } from "vitest";
import { contractToInvoiceCents, jobCreditCents } from "../src/features/contractKind";
import { contractInvoice, withTaxSplit } from "../src/features/contractInvoice";
import { clientNextStep, clientToBill, jobStatement } from "../src/features/client/nextStep";
import { newInvoiceCents, removeLimitCents } from "../src/features/changeOrder/changeOrderSheetRule";
import { lineChangeRefusal } from "../src/features/jobLines";
import { makeSeed } from "../src/data/seed";
import type { CreditNote, DB, Estimate, Invoice, Job } from "../src/data/types";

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

/**
 * unit:creditNoteToBill — #5074: ONE rest to invoice everywhere — the price − the contract's invoices + the job's credit notes
 * (the server's app.job_contract_billed / app.invoice_tax_split). Before: the statement, the client's next step, a new
 * invoice's tax, the floor of the job's lines and the limit of a minus did not count the notes.
 */
describe("unit:creditNoteToBill — #5074", () => {
  const job = { id: "j1", title: "J", status: "scheduled", estimateId: "e1", amountCents: 330000 } as Job;
  const est = { id: "e1", status: "approved", savedAt: "2026-12-01T10:00:00Z" } as Estimate;
  const billed: Invoice = { id: "p1", customerId: "c1", jobId: "j1", kind: "progress", totalCents: 300000, paidCents: 300000, dueDate: "2026-12-01" };
  const cn: CreditNote = { ...note, amountCents: 50000, refundedCents: 50000 };

  it("ДАНО сумма $3,300, выставлено $3,000, кредит-нота $500. ТОГДА осталось выставить $800 — в выписке, у следующего шага, в «Ещё выставить» и как предел нового счёта", () => {
    const invoices = [billed];
    const creditNotes = [cn];
    expect(contractToInvoiceCents({ invoices, creditNotes }, job)).toBe(80000);
    expect(jobStatement(job, invoices, creditNotes).toInvoice).toBe(80000);
    // «Осталось получить» beside it: the note went back to the client, all of the $800 is still to come (was $300)
    expect(jobStatement(job, invoices, creditNotes).remaining).toBe(80000);
    expect(clientNextStep({ estimates: [est], jobs: [job], invoices, creditNotes, role: "director" })).toMatchObject({ kind: "bill", toInvoiceCents: 80000 });
    expect(clientToBill([est], [job], invoices, creditNotes)).toBe(80000);
    const d = { ...makeSeed(), jobs: [job], invoices, creditNotes, changeOrders: [] } as DB;
    expect(contractInvoice(d, job, 80000)).not.toBeNull();
    expect(contractInvoice(d, job, 80001)).toBeNull();
  });
  it("минус одобрен без сети: сумма уже $2,500, выставлено $3,000, кредит-ноты ещё нет — «Осталось получить» $2,500, как и после синхронизации", () => {
    const low = { ...job, amountCents: 250000 };
    expect(jobStatement(low, [{ ...billed, paidCents: 0 }], undefined).remaining).toBe(250000);
    // the server's note, credited to the same invoice at once
    expect(jobStatement(low, [{ ...billed, paidCents: 50000, creditedCents: 50000 }], [{ ...cn, refundedCents: 0, appliedCents: 50000 }]).remaining).toBe(250000);
  });
  it("кредит-нота другой работы остаток не меняет", () => {
    expect(jobStatement(job, [billed], [{ ...cn, jobId: "j2" }]).toInvoice).toBe(30000);
  });

  // the numbers of db T786: $3,630.00 with $330.00 of tax, $3,300.00 billed with $300.00, a credit note $550.00 with $50.00
  const taxed = { ...job, amountCents: 363000, contractTaxCents: 33000 } as Job;
  const taxedDb = (invoices: Invoice[] = []) =>
    ({
      ...makeSeed(), jobs: [taxed], changeOrders: [],
      invoices: [{ ...billed, totalCents: 330000, paidCents: 330000, subtotalCents: 300000, taxCents: 30000 }, ...invoices],
      creditNotes: [{ ...cn, amountCents: 55000, taxCents: 5000 }],
    }) as DB;
  it("налог нового счёта — как у сервера (T786): этап $440.00 берёт $40.00, остаток $880.00 — весь оставшийся налог $80.00", () => {
    expect(contractInvoice(taxedDb(), taxed, 44000)).toEqual({ subtotalCents: 40000, taxCents: 4000 });
    expect(contractInvoice(taxedDb(), taxed, 88000)).toEqual({ subtotalCents: 80000, taxCents: 8000 });
    const fin: Invoice = { id: "f1", customerId: "c1", jobId: "j1", kind: "final", totalCents: 88000, paidCents: 0, dueDate: "2026-12-20" };
    expect(withTaxSplit(taxedDb([fin]), "f1").invoices.find((i) => i.id === "f1")).toMatchObject({ subtotalCents: 80000, taxCents: 8000 });
  });
  it("предел минуса доп. работ: сумма $3,300, оплачено $3,000, кредит-нота $500 — снять можно $800, дальше новая кредит-нота", () => {
    expect(removeLimitCents({ jobs: [job], invoices: [billed], creditNotes: [cn] }, "j1")).toBe(80000);
  });
  it("предел минуса: платёж в пути держит итоговый (как стор и сервер) — $3,000 в пути, снять без кредит-ноты нечего", () => {
    const fin: Invoice = { ...billed, id: "f1", kind: "final", paidCents: 0 };
    const pendingPayments = [{ id: "pp1", invoiceId: "f1", amountCents: 300000 }] as DB["pendingPayments"];
    expect(removeLimitCents({ jobs: [{ ...job, amountCents: 300000 }], invoices: [fin], pendingPayments }, "j1")).toBe(0);
  });
  it("«Новый счёт $100 уйдёт клиенту» сказано и после кредит-ноты: итоговый $3,000 оплачен, нота $500, сумма $2,500, доп. работы +$100", () => {
    const d = { jobs: [{ ...job, amountCents: 250000 }], invoices: [{ ...billed, kind: "final" as const }], creditNotes: [cn] };
    expect(newInvoiceCents(d, "j1", 10000)).toBe(10000);
  });
  it("строки работы без сметы: ниже выставленного за вычетом кредит-нот нельзя (сервер tg_job_total_floor)", () => {
    const own = { ...job, estimateId: undefined } as Job;
    const d = { ...makeSeed(), jobs: [own], invoices: [billed], creditNotes: [cn] } as DB;
    const to = (amountCents: number) => ({ ...d, jobs: [{ ...own, amountCents }] }) as DB;
    expect(lineChangeRefusal(d, to(250000), "j1")).toBeNull();
    expect(lineChangeRefusal(d, to(249999), "j1")).toBe("belowInvoiced");
  });
});
