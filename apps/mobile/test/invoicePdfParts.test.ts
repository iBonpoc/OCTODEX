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
import type { ChangeOrder, CreditNote, DB, Invoice } from "../src/data/types";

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
    expect(h).toContain("Изменение заказа №1 · CO-0001");
    expect(h).toContain("+$450.00");
    expect(h).toContain("Новая цена");
    expect(h).toContain("$1,650.00");
    expect(h).toContain("Изменён: +$450.00 (Изменение заказа №1)");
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
    expect(es).toContain("Modificada: +$450.00 (Orden de cambio n.º 1)");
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

/** #5140 (spec 82 §15.9а): the credit notes bill the job back, so the rest of the job is billed again — the final's rows must say it */
describe("unit:invoicePdfParts — #5140: a final after a credit note adds up", () => {
  const CO = { jobId: "", lines: [], taxCents: 0, status: "approved" as const, approvalMethod: "manual" as const };
  /** $3,800 by the estimate, −$500 by change order №1 → $3,300; $3,000 billed and paid; the note of $500 → the final $800 */
  const after = (o: { note?: Partial<CreditNote> | null; more?: Invoice[]; final?: Partial<Invoice>; co?: boolean } = {}) => {
    const db = makeSeed();
    const job = db.jobs.find((j) => j.estimateId && j.customerId)!;
    job.amountCents = 330_000;
    const inv = (x: Partial<Invoice>): Invoice => ({ id: "x", customerId: job.customerId!, jobId: job.id, kind: "progress", totalCents: 300_000, paidCents: 0, dueDate: "2026-12-15", sentAt: "2026-11-01T18:00:00.000Z", ...x }) as Invoice;
    const fin = inv({ id: "fin", kind: "final", number: "INV-0009", totalCents: 80_000, sentAt: "2026-12-01T18:00:00.000Z", ...o.final });
    db.invoices = [inv({ id: "p1", number: "INV-0001", paidCents: 300_000 }), ...(o.more ?? []).map((x) => inv(x)), fin];
    db.changeOrders = o.co === false ? [] : [{ ...CO, jobId: job.id, id: "c1", seq: 1, number: "CO-0001", amountCents: -50_000, approvedAt: "2026-11-20T18:00:00.000Z" } as ChangeOrder];
    db.creditNotes = o.note === null ? [] : [{ id: "n1", number: "CN-0001", customerId: job.customerId!, jobId: job.id, changeOrderId: "c1", amountCents: 50_000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-11-20T18:00:00.000Z", ...o.note } as CreditNote];
    return { db, fin };
  };
  /** the sums of the work table: after the job's sum every row is added; the last one is the invoice's total */
  const table = (h: string) => {
    const work = h.slice(0, h.indexOf("Invoice total") + 200);
    const rows = [...work.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => m[1]!.replace(/<[^>]+>/g, "|"));
    const cents = (r: string) => {
      const m = r.match(/([−+]?)\$([\d,]+\.\d\d)/);
      return m ? (m[1] === "−" ? -1 : 1) * Math.round(Number(m[2]!.replace(/,/g, "")) * 100) : NaN;
    };
    const from = rows.findIndex((r) => /\$3,300\.00/.test(r));
    const to = rows.findIndex((r) => /Invoice total/.test(r));
    return { sum: rows.slice(from, to).reduce((n, r) => n + cents(r), 0), total: cents(rows[to]!) };
  };
  it("$3,300 − INV $3,000 + the credit $500 = $800; in the client's words and language", () => {
    const { db, fin } = after();
    const h = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(table(h)).toEqual({ sum: 80_000, total: 80_000 });
    expect(h).toMatch(/Taken off earlier invoices.*?\+\$500\.00/s);
    expect(invoiceHtml(db, fin, company(db), { lang: "ru" })).toMatch(/Снято с прежних счетов.*?\+\$500\.00/s);
    expect(invoiceHtml(db, fin, company(db), { lang: "es" })).toMatch(/Descontado de facturas anteriores.*?\+\$500\.00/s);
  });
  it("#5161: with the parts, rows that cannot give the invoice are not printed (a change order's own invoice was voided) — the parts alone, as the screen", () => {
    const { db, fin } = after({ final: { totalCents: 90_000 } });
    const h = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(h).toContain("New price");
    expect(h).not.toMatch(/Less INV-|Taken off earlier invoices/);
    // no change orders: the invoices before it are still said
    const plain = after({ co: false, final: { totalCents: 90_000 } });
    expect(invoiceHtml(plain.db, plain.fin, company(plain.db), { lang: "en" })).toMatch(/Less INV-/);
  });
  it("one «Job total» line instead of the parts — it adds up too", () => {
    const { db, fin } = after({ co: false });
    expect(table(invoiceHtml(db, fin, company(db), { lang: "en" }))).toEqual({ sum: 80_000, total: 80_000 });
  });
  it("the credit put on another invoice of this job: that invoice is taken off, the credit added — $300", () => {
    const { db, fin } = after({ note: { appliedCents: 50_000, status: "closed" }, more: [{ id: "p2", number: "INV-0002", totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000 } as Invoice], final: { totalCents: 30_000 } });
    expect(table(invoiceHtml(db, fin, company(db), { lang: "en" }))).toEqual({ sum: 30_000, total: 30_000 });
  });
  it("the note came after the final and its job's sum went up and down by a later invoice: the rows added up without the line — no line", () => {
    // $3,000 + the final $300 paid; +$500 on its own invoice, then −$500 → a note of $500: the job is $3,300 again
    const { db, fin } = after({ final: { totalCents: 30_000, paidCents: 30_000 }, more: [{ id: "late", number: "INV-0010", totalCents: 50_000, paidCents: 50_000, sentAt: "2026-12-05T18:00:00.000Z" } as Invoice], note: { createdAt: "2026-12-06T18:00:00.000Z" } });
    const h = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(h).not.toContain("Taken off earlier invoices");
    expect(table(h)).toEqual({ sum: 30_000, total: 30_000 });
  });
  it("the note after a paid final: the job's sum is lower, the final's is not — the line makes them agree", () => {
    const { db, fin } = after({ final: { totalCents: 80_000, paidCents: 80_000 }, note: { createdAt: "2026-12-06T18:00:00.000Z" } });
    // the money itself is on the phone: without it nothing is promised, the rows stay as issued
    db.payments = [["p1", 300_000], ["fin", 80_000]].map(([id, c]) => ({ id: `pay-${id}`, invoiceId: id as string, customerId: fin.customerId, amountCents: c as number, method: "check" as const, at: "2026-12-02T18:00:00.000Z" }));
    // #5205: the client reads the new price, the rows still give it: $3,300 − $3,000 = $300; paid $800 — $500 is still his
    const h = invoiceHtml(db, fin, company(db), { lang: "en" }).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(h).toMatch(/New price: .* \$3,300\.00 Less INV-0001 −\$3,000\.00 This invoice at the new price \$300\.00/);
    expect(h).toMatch(/New price \$300\.00 Paid to date \$800\.00 Still owed to you \$500\.00/);
  });
  it("#5161: a change order billed on its own invoice after the final — that invoice is taken off, the final is still $300", () => {
    const { db, fin } = after({ note: null, final: { totalCents: 30_000, paidCents: 30_000 }, more: [{ id: "own", number: "INV-0011", totalCents: 20_000, sentAt: "2026-12-05T18:00:00.000Z" } as Invoice] });
    const job = db.jobs.find((j) => j.id === fin.jobId)!;
    db.changeOrders = [...db.changeOrders!, { ...CO, jobId: job.id, id: "c2", seq: 2, number: "CO-0002", amountCents: 20_000, approvedAt: "2026-12-05T18:00:00.000Z", billedInvoiceId: "own" } as ChangeOrder];
    db.jobs = db.jobs.map((j) => (j.id === job.id ? { ...j, amountCents: 350_000 } : j));
    const h = invoiceHtml(db, fin, company(db), { lang: "en" });
    expect(h).toMatch(/Less INV-0011.*?−\$200\.00/s);
    const rows = [...h.slice(0, h.indexOf("Invoice total")).matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => m[1]!.replace(/<[^>]+>/g, "|"));
    const cents = (r: string) => { const m = r.match(/([−+]?)\$([\d,]+\.\d\d)/); return m ? (m[1] === "−" ? -1 : 1) * Math.round(Number(m[2]!.replace(/,/g, "")) * 100) : 0; };
    expect(rows.slice(rows.findIndex((r) => /\$3,500\.00/.test(r))).reduce((n, r) => n + cents(r), 0)).toBe(30_000);
  });
  it("no credit note, or a progress invoice — no such line", () => {
    const none = after({ note: null, final: { totalCents: 30_000 } });
    expect(invoiceHtml(none.db, none.fin, company(none.db), { lang: "en" })).not.toContain("Taken off earlier invoices");
    const { db } = after();
    expect(invoiceHtml(db, db.invoices[0]!, company(db), { lang: "en" })).not.toContain("Taken off earlier invoices");
  });
});
