/** unit:changeOrderCreditNotePdf — #4852 PR5: the change order and the credit memo on the v7 sheet (DS §19.2б, the client family);
 *  layout only — every sum is the same as before (#4319 PR-6), the key block repeats the document's total. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { changeOrderHtml, creditNoteHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditNote, DB } from "../src/data/types";

/** every money amount printed in the paper (the stylesheet left out), sorted */
const sums = (html: string) => (html.replace(/<style[\s\S]*?<\/style>/g, "").match(/[−+-]?\$[\d,]+\.\d\d/g) ?? []).sort();

function world(): { db: DB; co: ChangeOrder; cn: CreditNote } {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.customerId)!;
  db.customers = db.customers.map((x) => (x.id === job.customerId ? { ...x, name: "Rosa <Diaz> & Sons" } : x));
  const co: ChangeOrder = {
    id: "co1", jobId: job.id, seq: 2, number: "CO-0002",
    lines: [
      { id: "a", name: "Outlet install", quantity: "5", unitPriceCents: 9000, taxable: true },
      { id: "b", name: "Hidden labor", quantity: "1", unitPriceCents: 0, clientVisible: false },
      { id: "c", name: "Dimmer (not chosen)", quantity: "1", unitPriceCents: 4000, isOptional: true, selected: false },
    ],
    amountCents: 47250, taxCents: 2250, status: "approved", approvalMethod: "manual", approvedAt: "2026-12-02T20:00:00Z", reason: "Client asked for <more> outlets",
  };
  db.changeOrders = [co];
  const inv = { id: "i1", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0009", totalCents: 50_000, paidCents: 0, dueDate: "2026-12-30" } as DB["invoices"][number];
  db.invoices = [inv];
  const cn: CreditNote = {
    id: "cn1", number: "CN-0001", customerId: job.customerId!, jobId: job.id, changeOrderId: "co1", amountCents: 20000, taxCents: 1600,
    refundedCents: 5000, appliedCents: 3000, autoCredit: false, status: "open", createdAt: "2026-12-09T18:00:00Z",
  };
  db.creditNotes = [cn];
  db.creditApplications = [{ id: "a1", creditNoteId: "cn1", invoiceId: "i1", amountCents: 3000, createdAt: "2026-12-09T19:00:00Z" }];
  return { db, co, cn };
}

// the key block repeats the total (as the invoice's «Amount due»): $472.50 twice
const CO_SUMS = ["$22.50", "$450.00", "$450.00", "$472.50", "$472.50", "$90.00"];
// the «How the credit is used» column starts from the credit: $200.00 there, −$200.00 in the key block
const CN_SUMS = ["$120.00", "$16.00", "$200.00", "$30.00", "$50.00", "−$200.00"];

describe("unit:changeOrderCreditNotePdf", () => {
  it("деньги: суммы доп. работ и кредит-ноты те же, что до перехода на блоки (en/ru/es)", () => {
    const { db, co, cn } = world();
    const c = companyForPortal(db, "Acme");
    for (const lang of ["en", "ru", "es"] as const) {
      expect(sums(changeOrderHtml(db, co, c, { lang }))).toEqual(CO_SUMS);
      expect(sums(creditNoteHtml(db, cn, c, { lang }))).toEqual(CN_SUMS);
    }
  });
  it("доп. работы v7: главный блок — сумма и «как согласовано» значком и словом; клиент и работа ссылками; видимые позиции; текст экранируется", () => {
    const { db, co } = world();
    const h = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain(`<body class="sheet">`);
    expect(h).toMatch(/<h1>Extra work #2<\/h1><div class="no">CO-0002<\/div>/);
    expect(h).toMatch(/<section class="key">[\s\S]*Extra work amount[\s\S]*\$472\.50[\s\S]*class="state ok"><svg[\s\S]*Agreed verbally/);
    expect(h).toContain("<h2>Bill to</h2>");
    expect(h).toContain("<h2>Job</h2>");
    expect(h).toContain(`<dt class="g">Total</dt><dd class="g">$472.50</dd>`);
    expect(h).toContain("Outlet install");
    expect(h).not.toContain("Hidden labor");
    expect(h).not.toContain("Dimmer");
    expect(h).toContain("<h2>Reason</h2><p>Client asked for &lt;more&gt; outlets</p>");
    expect(h).toContain("Rosa &lt;Diaz&gt; &amp; Sons");
    expect(h).not.toContain(`class="cards"`);
  });
  it("доп. работы v7: «добавлено к смете» — только согласованные; отказ — «к смете» и дата отказа; минус — «Сумма уменьшения»; дата не повторяется в главном блоке", () => {
    const { db, co } = world();
    const job = db.jobs.find((j) => j.id === co.jobId)!;
    db.estimates = [...db.estimates, { ...db.estimates[0]!, id: "e-co", number: "EST-0777" }];
    db.jobs = db.jobs.map((j) => (j.id === job.id ? { ...j, estimateId: "e-co" } : j));
    const c = companyForPortal(db, "Acme");
    const yes = changeOrderHtml(db, co, c, { lang: "en" });
    expect(yes).toContain("Added to estimate EST-0777");
    expect(yes).toContain("Agreed 12/02/2026");
    expect(yes).not.toMatch(/Agreed verbally[^<]*12\/02\/2026/);
    const no = changeOrderHtml(db, { ...co, status: "declined", approvedAt: undefined, declinedAt: "2026-12-03T20:00:00Z" }, c, { lang: "en" });
    expect(no).toContain("For estimate EST-0777");
    expect(no).not.toContain("Added to estimate");
    expect(no).toContain("Declined 12/03/2026");
    expect(changeOrderHtml(db, { ...co, amountCents: -4725, taxCents: -225 }, c, { lang: "en" })).toContain("Reduction amount");
  });
  it("экранирование ячеек таблицы: название и единица строки с < и & — текст, не HTML", () => {
    const { db, co } = world();
    const h = changeOrderHtml(db, { ...co, lines: [{ ...co.lines[0]!, name: "Outlet <b>x</b> & co", unit: "ft<i>" }] }, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain("Outlet &lt;b&gt;x&lt;/b&gt; &amp; co");
    expect(h).toContain("5 ft&lt;i&gt;");
    expect(h).not.toContain("<b>x</b>");
  });
  it("доп. работы v7: отказ — значок и слово «отказ»; ждёт клиента — строка без значка; черновик — ничего", () => {
    const { db, co } = world();
    const c = companyForPortal(db, "Acme");
    const no = changeOrderHtml(db, { ...co, status: "declined", approvedAt: undefined }, c, { lang: "en" });
    expect(no).toContain(`class="state bad"`);
    expect(no).toContain("Client declined");
    const wait = changeOrderHtml(db, { ...co, status: "sent", approvedAt: undefined }, c, { lang: "en" });
    expect(wait).toContain(`<div class="due">Waiting for the client by link</div>`);
    expect(wait).not.toContain(`class="state`);
    expect(changeOrderHtml(db, { ...co, status: "draft", approvedAt: undefined }, c, { lang: "en" })).not.toMatch(/class="state|class="due"/);
  });
  it("кредит-нота v7: главный блок — −сумма, доп. работы и налог; «как использован»: возвращено, зачтено в счёт, остаток и куда он пойдёт", () => {
    const { db, cn } = world();
    const c = companyForPortal(db, "Acme");
    const h = creditNoteHtml(db, cn, c, { lang: "en" });
    expect(h).toMatch(/<h1>Credit memo<\/h1><div class="no">CN-0001<\/div>/);
    expect(h).toMatch(/<section class="key">[\s\S]*Credit amount[\s\S]*−\$200\.00[\s\S]*From Extra work #2 · CO-0002[\s\S]*Includes \$16\.00 tax/);
    expect(h).toContain("<h2>How the credit is used</h2>");
    expect(h).toContain("Applied to INV-0009");
    expect(h).toContain("Refunded");
    expect(h).toContain(`<dt class="g">Credit remaining</dt><dd class="g">$120.00</dd>`);
    expect(h).toContain("Owed to you");
    expect(h).toContain("Rosa &lt;Diaz&gt; &amp; Sons");
    expect(creditNoteHtml(db, { ...cn, autoCredit: true }, c, { lang: "en" })).toContain("Will be applied to your next invoice");
    // used up: the remaining $0.00 and no note where it goes
    const done = creditNoteHtml(db, { ...cn, refundedCents: 17000 }, c, { lang: "en" });
    expect(done).toContain(`<dd class="g">$0.00</dd>`);
    expect(done).not.toContain("Owed to you");
  });
  it("ссылки (#4852 п.2): телефон — tel:, почта — mailto:, адрес работы — карты, в обоих документах", () => {
    const { db, co, cn } = world();
    const job = db.jobs.find((j) => j.id === co.jobId)!;
    db.customers = db.customers.map((x) => (x.id === job.customerId ? { ...x, phone: "(555) 010-2030", email: "rosa@example.com" } : x));
    const c = companyForPortal(db, "Acme");
    for (const h of [changeOrderHtml(db, co, c, { lang: "en" }), creditNoteHtml(db, cn, c, { lang: "en" })]) {
      expect(h).toContain(`href="tel:+15550102030"`);
      expect(h).toContain(`href="mailto:rosa@example.com"`);
      expect(h).toContain(`href="https://www.google.com/maps/search/`);
    }
  });
  it("язык клиента и многострочная причина: по-русски — «Подытог», «Налог»; перенос строки — <br>", () => {
    const { db, co } = world();
    const c = companyForPortal(db, "Acme");
    const ru = changeOrderHtml(db, { ...co, reason: "first\nsecond" }, c, { lang: "ru" });
    expect(ru).toContain("Подытог");
    expect(ru).toContain("Налог");
    expect(ru).toContain("first<br>second");
    expect(ru).toContain("Согласовано");
  });
});
