/** unit:invoiceReceiptPdf — #4852 PR2 (DS §19.2б): the invoice and the receipt in the one v7 look; every sum is the one the
 *  engine and `invoiceOwes` give — the same figures as before v7, only placed in the v7 blocks. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {}, Image: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { invoiceHtml, receiptHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, DB, Invoice } from "../src/data/types";

/** every money amount printed on the paper, sorted */
const sums = (html: string) => (html.replace(/<style[\s\S]*?<\/style>/g, "").match(/[−+-]?\$[\d,]+\.\d\d/g) ?? []).sort();
const PAY = "https://example.test/p/7KQ2M";
const BEFORE_DUE = Date.parse("2026-12-10T20:00:00Z");
const AFTER_DUE = Date.parse("2026-12-20T20:00:00Z");

function world(): { db: DB; fin: Invoice } {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.estimateId && j.customerId)!;
  const est = db.estimates.find((e) => e.id === job.estimateId)!;
  est.number = "EST-0042";
  job.amountCents = 165_000;
  const dep: Invoice = { id: "dep", customerId: job.customerId!, jobId: job.id, kind: "deposit", number: "INV-0001", totalCents: 12_000, paidCents: 12_000, dueDate: "2026-11-20", sentAt: "2026-11-20T18:00:00.000Z" };
  const fin: Invoice = { id: "fin", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0002", totalCents: 153_000, paidCents: 50_000, dueDate: "2026-12-15", sentAt: "2026-12-01T18:00:00.000Z" };
  db.invoices = [dep, fin];
  db.payments = [{ id: "p1", invoiceId: "fin", customerId: job.customerId!, amountCents: 50_000, method: "check", at: "2026-12-05T18:00:00.000Z", receiptNumber: "RCP-0007" } as DB["payments"][number]];
  const co: ChangeOrder = { id: "c1", jobId: job.id, seq: 1, number: "CO-0001", lines: [], amountCents: 45_000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: "2026-12-02T18:00:00.000Z" };
  db.changeOrders = [co];
  return { db, fin };
}

// the invoice: amount due 1,030 (the key block); the work — estimate 1,200, change order +450, their sum 1,650, less the deposit
// −120, the invoice total 1,530, «changed +450»; the payments — 500, paid to date 500, balance due 1,030
const INV_SUMS = ["$1,030.00", "$1,030.00", "$1,200.00", "$1,530.00", "$1,650.00", "$500.00", "$500.00", "+$450.00", "+$450.00", "−$120.00"];
// the receipt: received 500 (the key block), the balance left 1,030 (key block and totals), the history row 500, the invoice
// total 1,530, paid to date 500
const RCP_SUMS = ["$1,030.00", "$1,030.00", "$1,530.00", "$500.00", "$500.00", "$500.00"];

describe("unit:invoiceReceiptPdf", () => {
  it("деньги: суммы счёта и квитанции — из движка и invoiceOwes, те же числа, что до v7", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    expect(sums(invoiceHtml(db, fin, co, { lang: "en", now: BEFORE_DUE }))).toEqual(INV_SUMS);
    expect(sums(receiptHtml(db, db.payments[0]!, co, { lang: "en" }))).toEqual(RCP_SUMS);
  });
  it("язык клиента: счёт и квитанция по-русски и по-испански — те же суммы, свои слова", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    for (const lang of ["ru", "es"] as const) {
      const h = invoiceHtml(db, fin, co, { lang, now: BEFORE_DUE });
      expect(sums(h)).toEqual(INV_SUMS);
      expect(h).toContain(`lang="${lang}"`);
      expect(h).not.toContain("Amount due");
      expect(sums(receiptHtml(db, db.payments[0]!, co, { lang }))).toEqual(RCP_SUMS);
    }
  });
  it("счёт v7: главный блок «Amount due» и срок, «Pay online: …» строкой-ссылкой, блоки Bill to / Job / Work / Payments / How to pay", () => {
    const { db, fin } = world();
    const h = invoiceHtml(db, fin, companyForPortal(db, "Acme"), { lang: "en", payUrl: PAY, now: BEFORE_DUE });
    expect(h).toContain(`<section class="key">`);
    expect(h).toContain("Amount due");
    expect(h).toContain("Due by <b>12/15/2026</b>");
    expect(h).toContain(`<div class="go">Pay online: <a href="${PAY}">example.test/p/7KQ2M</a></div>`);
    for (const title of ["Bill to", "Job", "Work", "Payments", "How to pay"]) expect(h).toContain(`<h2>${title}</h2>`);
    expect(h).toContain(`<tr class="tot"><td>Invoice total</td>`);
    // no buttons in any document (DS §19.2б п.3)
    expect(h).not.toMatch(/<button|class="btn|role="button"/);
  });
  it("просрочен — значок и слово, ссылка оплаты остаётся; оплачен полностью — «Paid in full on …», без «How to pay»", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    const late = invoiceHtml(db, fin, co, { lang: "en", payUrl: PAY, now: AFTER_DUE });
    expect(late).toContain(`<div class="state bad">`);
    expect(late).toContain("Overdue since 12/15/2026");
    expect(late).toContain("Pay online:");
    fin.paidCents = fin.totalCents;
    const paid = invoiceHtml(db, fin, co, { lang: "en", payUrl: PAY, now: AFTER_DUE });
    expect(paid).toContain(`<div class="state ok">`);
    expect(paid).toContain("Paid in full on 12/05/2026");
    expect(paid).not.toContain("<h2>How to pay</h2>");
    expect(paid).not.toContain("Pay online:");
    expect(paid).not.toContain("Overdue");
  });
  it("QR — только при ссылке оплаты и только она; без ссылки — Zelle и чек строками, QR нет", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    db.company!.payment = { ...(db.company!.payment ?? {}), zelle: "pay@acme.test", checkPayableTo: "Acme <Inc>" } as NonNullable<DB["company"]>["payment"];
    const withLink = invoiceHtml(db, fin, co, { lang: "en", payUrl: PAY, now: BEFORE_DUE });
    expect(withLink).toContain(`<a href="${PAY}"><svg class="qr"`);
    expect(withLink).toContain(`<dt>Zelle</dt><dd><a href="mailto:pay@acme.test">pay@<wbr>acme.test</a></dd>`);
    expect(withLink).toContain("Payable to Acme &lt;Inc&gt;");
    const noLink = invoiceHtml(db, fin, co, { lang: "en", now: BEFORE_DUE });
    expect(noLink).not.toContain(`class="qr"`);
    expect(noLink).not.toContain("Pay online");
    expect(noLink).toContain("<h2>How to pay</h2>");
    db.company!.payment = {} as NonNullable<DB["company"]>["payment"];
    // nothing to pay with — no empty «How to pay»
    expect(invoiceHtml(db, fin, co, { lang: "en", now: BEFORE_DUE })).not.toContain("<h2>How to pay</h2>");
  });
  it("ничего не потеряно: Less, изменено доп. работами, тестовый режим, экранирование", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    db.customers.find((c) => c.id === fin.customerId)!.name = "Smith & <Sons>";
    const h = invoiceHtml(db, fin, co, { lang: "en", now: BEFORE_DUE });
    expect(h).toContain("Less INV-0001");
    expect(h).toContain(`<p class="changed">`);
    expect(h).toContain("Smith &amp; &lt;Sons&gt;");
    expect(h).not.toContain("<Sons>");
    db.payments[0]!.reference = "stripe-simulated";
    const r = receiptHtml(db, db.payments[0]!, co, { lang: "en" });
    expect(r).toContain("INV-0002");
    expect(r).not.toContain("stripe-simulated");
  });
  it("квитанция v7: «Payment received», остаток по счёту, история оплат с отмеченной «This receipt», спасибо", () => {
    const { db } = world();
    db.payments.push({ id: "p0", invoiceId: "fin", customerId: db.payments[0]!.customerId, amountCents: 10_000, method: "zelle", at: "2026-12-02T18:00:00.000Z", receiptNumber: "RCP-0006" } as DB["payments"][number]);
    const r = receiptHtml(db, db.payments[0]!, companyForPortal(db, "Acme"), { lang: "en" });
    expect(r).toContain("Payment received");
    expect(r).toContain("Balance remaining");
    expect(r).toContain("<h2>Payment history, invoice INV-0002</h2>");
    expect(r).toContain("<h2>Received from</h2>");
    expect((r.match(/<tr class="me">/g) ?? []).length).toBe(1);
    expect(r).toContain(`<span class="tag">This receipt</span>`);
    // oldest first: the earlier payment's row stands above this receipt's
    expect(r.indexOf("RCP-0006")).toBeLessThan(r.indexOf(`<tr class="me">`));
    expect(r).toContain("Thank you for your payment.");
  });
});
