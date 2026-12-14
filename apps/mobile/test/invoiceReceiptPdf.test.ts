/** unit:invoiceReceiptPdf — #4319 PR-4: the invoice and the receipt on the document's blocks; layout only — every sum is the same as before. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { invoiceHtml, receiptHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, DB, Invoice } from "../src/data/types";

/** every money amount printed in the paper, in order of appearance */
const sums = (html: string) => (html.replace(/<style[\s\S]*?<\/style>/g, "").match(/[−+-]?\$[\d,]+\.\d\d/g) ?? []).sort();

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

const INV_SUMS = ["$1,030.00", "$1,200.00", "$1,530.00", "$1,650.00", "+$450.00", "+$450.00", "−$120.00", "−$500.00"];
const RCP_SUMS = ["$1,030.00", "$500.00"];

describe("unit:invoiceReceiptPdf", () => {
  it("деньги: суммы счёта и квитанции те же, что до перехода на блоки (только вёрстка)", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    expect(sums(invoiceHtml(db, fin, co, { lang: "en" }))).toEqual(INV_SUMS);
    expect(sums(receiptHtml(db, db.payments[0]!, co, { lang: "en" }))).toEqual(RCP_SUMS);
  });
  it("счёт на блоках: карточки «клиент / адрес / работа», итоги — docTotals, без голого <table> итогов", () => {
    const { db, fin } = world();
    const h = invoiceHtml(db, fin, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain(`class="cards"`);
    expect(h).toContain(`class="sums"`);
    expect(h).toContain(`<tr class="tot">`);
  });
  it("квитанция на блоках: карточки «получено от / за счёт», сумма и остаток — итогами", () => {
    const { db } = world();
    const h = receiptHtml(db, db.payments[0]!, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain(`class="cards"`);
    expect(h).toContain(`class="sums"`);
    expect(h).toContain("Thank you for your payment!");
  });
  it("язык клиента: счёт и квитанция по-русски и по-испански — те же суммы", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    for (const lang of ["ru", "es"] as const) {
      expect(sums(invoiceHtml(db, fin, co, { lang }))).toEqual(INV_SUMS);
      expect(sums(receiptHtml(db, db.payments[0]!, co, { lang }))).toEqual(RCP_SUMS);
    }
  });
  it("ничего не потеряно: Less, оплачено полностью, Zelle и чек, тестовый режим, остаток, экранирование", () => {
    const { db, fin } = world();
    const co = companyForPortal(db, "Acme");
    db.company!.payment = { ...(db.company!.payment ?? {}), zelle: "pay@acme.test", checkPayableTo: "Acme <Inc>" } as NonNullable<DB["company"]>["payment"];
    db.customers.find((c) => c.id === fin.customerId)!.name = "Smith & <Sons>";
    const h = invoiceHtml(db, fin, co, { lang: "en" });
    expect(h).toContain("Less INV-0001");
    expect(h).toContain("Zelle: pay@acme.test");
    expect(h).toContain("Acme &lt;Inc&gt;");
    expect(h).toContain("Smith &amp; &lt;Sons&gt;");
    expect(h).not.toContain("<Sons>");
    expect(h).not.toContain("✓ Paid in full");
    fin.paidCents = fin.totalCents;
    expect(invoiceHtml(db, fin, co, { lang: "en" })).toContain(`class="ok"`);
    db.payments[0]!.reference = "stripe-simulated";
    const r = receiptHtml(db, db.payments[0]!, co, { lang: "en" });
    expect(r).toContain("INV-0002");
    expect(r).not.toContain("stripe-simulated");
    expect((r.match(/12\/05\/2026/g) ?? []).length).toBe(1);
  });
});
