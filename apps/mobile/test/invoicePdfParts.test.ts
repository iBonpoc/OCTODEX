/** unit:invoicePdfParts — #3852 (spec 82 §14.4, С15): the invoice PDF shows the job's sum in parts — «Смета EST-… + Доп.
 *  работы №N» instead of one «Договор» line — and «Изменён: +$X (Доп. работы №N)», in the CLIENT's language (rule 7). */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { invoiceHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, DB, Invoice } from "../src/data/types";

/** a job of $1,200.00 by its estimate, a final of $1,080.00 sent 01.12 (deposit $120.00 paid); change order №1 +$450.00 */
function world(approvedAt: string, billed?: string): { db: DB; fin: Invoice } {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.estimateId && j.customerId)!;
  const est = db.estimates.find((e) => e.id === job.estimateId)!;
  est.number = "EST-0042";
  job.amountCents = 165_000;
  const dep: Invoice = { id: "dep", customerId: job.customerId!, jobId: job.id, kind: "deposit", number: "INV-0001", totalCents: 12_000, paidCents: 12_000, dueDate: "2026-11-20", sentAt: "2026-11-20T18:00:00.000Z" };
  const fin: Invoice = { id: "fin", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0002", totalCents: 153_000, paidCents: 0, dueDate: "2026-12-15", sentAt: "2026-12-01T18:00:00.000Z" };
  db.invoices = [dep, fin];
  const co: ChangeOrder = { id: "c1", jobId: job.id, seq: 1, number: "CO-0001", lines: [], amountCents: 45_000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt, ...(billed ? { billedInvoiceId: billed } : {}) };
  db.changeOrders = [co];
  return { db, fin };
}
const company = (db: DB) => companyForPortal(db, "Acme");

describe("unit:invoicePdfParts", () => {
  it("С15: части вместо «Договор» и «Изменён: +$450.00 (Доп. работы №1)» — по-русски", () => {
    const { db, fin } = world("2026-12-02T18:00:00.000Z");
    const h = invoiceHtml(db, fin, company(db), { lang: "ru" });
    expect(h).toContain("Смета EST-0042");
    expect(h).toContain("$1,200.00");
    expect(h).toContain("Доп. работы №1 · CO-0001");
    expect(h).toContain("+$450.00");
    expect(h).toContain("Смета + доп. работы");
    expect(h).toContain("$1,650.00");
    expect(h).toContain("Изменён: +$450.00 (Доп. работы №1)");
    expect(h).not.toContain(">Договор:");
  });
  it("на языке клиента: английский и испанский", () => {
    const { db, fin } = world("2026-12-02T18:00:00.000Z");
    const en = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(en).toContain("Estimate EST-0042");
    expect(en).toContain("Change order #1");
    expect(en).toContain("Changed: +$450.00 (Change order #1)");
    const es = invoiceHtml(db, fin, company(db), { lang: "es" });
    expect(es).toContain("Presupuesto EST-0042");
    expect(es).toContain("Modificada: +$450.00 (Trabajo adicional n.º 1)");
  });
  it("доп. работы одобрены до отправки счёта — части есть, «Изменён» нет", () => {
    const { db, fin } = world("2026-11-30T18:00:00.000Z");
    const h = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(h).toContain("Change order #1");
    expect(h).not.toContain("Changed:");
  });
  it("доп. работы завели свой счёт (итоговый был оплачен) — у итогового «Изменён» нет", () => {
    const { db, fin } = world("2026-12-02T18:00:00.000Z", "co-inv");
    expect(invoiceHtml(db, fin, company(db), { lang: "en" })).not.toContain("Changed:");
  });
  it("без одобренных доп. работ — одна строка «Job total» (не «Contract»: спека 82 §14, #3880), депозит — без частей", () => {
    const { db, fin } = world("2026-12-02T18:00:00.000Z");
    db.changeOrders = [];
    db.jobs = db.jobs.map((j) => (j.id === fin.jobId ? { ...j, amountCents: 120_000 } : j));
    const h = invoiceHtml(db, { ...fin, totalCents: 108_000 }, company(db), { lang: "en" });
    expect(h).toContain("Job total:");
    expect(h).not.toContain("Contract");
    expect(h).not.toContain("Change order");
    const { db: db2 } = world("2026-12-02T18:00:00.000Z");
    expect(invoiceHtml(db2, db2.invoices[0]!, company(db2), { lang: "en" })).not.toContain("Change order");
  });
});
