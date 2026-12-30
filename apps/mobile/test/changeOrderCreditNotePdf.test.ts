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
import { en } from "../src/i18n/en";
import { ru } from "../src/i18n/ru";
import { es } from "../src/i18n/es";

/** every money amount printed in the paper (the stylesheet left out), sorted */
/** the paper's words, tags left out */
const text = (html: string) => html.replace(/<[^>]+>/g, "");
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
      // the change order's own sums — the paper up to the job-total block (#4918, its own test below)
      const h = changeOrderHtml(db, co, c, { lang });
      expect(sums(h.slice(0, h.lastIndexOf('<section class="block">')))).toEqual(CO_SUMS);
      expect(sums(creditNoteHtml(db, cn, c, { lang }))).toEqual(CN_SUMS);
    }
  });
  it("доп. работы v7: главный блок — сумма и «как согласовано» значком и словом; клиент и работа ссылками; видимые позиции; текст экранируется", () => {
    const { db, co } = world();
    const h = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain(`<body class="sheet">`);
    expect(h).toMatch(/<h1>Change order #2<\/h1><div class="no">CO-0002<\/div>/);
    expect(h).toMatch(/<section class="key">[\s\S]*Change order amount[\s\S]*\$472\.50[\s\S]*class="state ok"><svg[\s\S]*Agreed verbally/);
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
    expect(h).toMatch(/<section class="key">[\s\S]*Credit amount[\s\S]*−\$200\.00[\s\S]*From Change order #2 · CO-0002[\s\S]*Includes \$16\.00 tax/);
    expect(h).toContain("<h2>How the credit is used</h2>");
    expect(h).toContain("Applied to INV-0009");
    expect(h).toContain("Refund");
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

import { changeOrderTotal } from "../src/features/changeOrder/contractParts";
import { contractStatement, fmtUsd, sumCents } from "@octo/estimating-engine";
describe("unit:changeOrderCreditNotePdf — #4918 the job total on the change order (CA B&P §7159)", () => {
  /** the job with its estimate, an approved #1 (+$100), this one #2 (+$472.50) and a later approved #3 (−$50) */
  function three() {
    const { db, co } = world();
    const job = db.jobs.find((j) => j.id === co.jobId)!;
    const co1: ChangeOrder = { ...co, id: "co0", seq: 1, number: "CO-0001", amountCents: 10000, taxCents: 0, approvedAt: "2026-12-01T20:00:00Z" };
    const co3: ChangeOrder = { ...co, id: "co3", seq: 3, number: "CO-0003", amountCents: -5000, taxCents: 0, approvedAt: "2026-12-03T20:00:00Z" };
    db.changeOrders = [co1, co, co3];
    // the job's sum holds every approved change order (the server's contract_total_cents)
    const base = 250000;
    db.jobs = db.jobs.map((j) => (j.id === job.id ? { ...j, amountCents: sumCents([base, 10000, co.amountCents, -5000]) } : j));
    return { db, co, base };
  }
  it("approved: the estimate and the earlier ones, this one, the new total through it — the later ones not counted; sum of parts = total to the cent", () => {
    const { db, co, base } = three();
    const t = changeOrderTotal(db, co)!;
    expect(t.before.map((p) => (p.kind === "base" ? "base" : p.id))).toEqual(["base", "co0"]);
    expect(t.before[0]!.cents).toBe(base);
    expect(t.total).toBe(base + 10000 + 47250);
    expect(sumCents([...t.before.map((p) => p.cents), t.cents])).toBe(t.total);
  });
  it("waiting or a draft: every approved part and this one («if you approve»); declined — no block", () => {
    const { db, co, base } = three();
    const wait: ChangeOrder = { ...co, status: "sent", approvedAt: undefined };
    db.changeOrders = db.changeOrders!.map((c) => (c.id === co.id ? wait : c));
    db.jobs = db.jobs.map((j) => (j.id === co.jobId ? { ...j, amountCents: sumCents([base, 10000, -5000]) } : j));
    const t = changeOrderTotal(db, wait)!;
    expect(t.before.map((p) => (p.kind === "base" ? "base" : p.id))).toEqual(["base", "co0", "co3"]);
    expect(t.total).toBe(base + 10000 - 5000 + 47250);
    expect(sumCents([...t.before.map((p) => p.cents), t.cents])).toBe(t.total);
    const h = changeOrderHtml(db, wait, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain("New price, if approved");
    const no: ChangeOrder = { ...co, status: "declined" };
    expect(changeOrderTotal(db, no)).toBeNull();
    expect(changeOrderHtml(db, no, companyForPortal(db, "Acme"), { lang: "en" })).not.toContain("New price");
  });
  it("the paper: the parts, «New price», paid and left to pay — in the client's language, no «contract» word", () => {
    const { db, co, base } = three();
    const inv = { id: "i1", customerId: db.jobs.find((j) => j.id === co.jobId)!.customerId!, jobId: co.jobId, kind: "final", number: "INV-0009", totalCents: 100000, paidCents: 60000, dueDate: "2026-12-30" } as DB["invoices"][number];
    db.invoices = [inv];
    const total = base + 10000 + 47250;
    const paid = contractStatement(total, [inv]).paid;
    const h = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain("<h2>What the job total is made of</h2>");
    expect(h).toContain(`Change order #1 · <span class="nw">CO-0001</span>`);
    expect(h).toContain("+$100.00");
    expect(h).toContain(`<dt class="g">New price</dt><dd class="g">${fmtUsd(total)}</dd>`);
    // #1 is older (a later #3 is approved): the total is as of its approval — no payments line beside it
    expect(h).not.toContain("Paid so far");
    expect(h).not.toContain("CO-0003");
    expect(h).not.toMatch(/contract/i);
    const ru = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "ru" });
    expect(ru).toContain("Новая цена");
    expect(ru).not.toMatch(/договор/i);
  });
  it("the latest one: paid (money only — a credit applied is not paid) and left to pay; no payments — left to pay the whole", () => {
    const { db, co, base } = three();
    db.changeOrders = db.changeOrders!.filter((c) => c.id !== "co3");
    db.jobs = db.jobs.map((j) => (j.id === co.jobId ? { ...j, amountCents: sumCents([base, 10000, co.amountCents]) } : j));
    const total = base + 10000 + 47250;
    const cust = db.jobs.find((j) => j.id === co.jobId)!.customerId!;
    // $600 of the invoice is closed: $500 money, $100 a credit memo applied (#3867) — paid is $500
    db.invoices = [{ id: "i1", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0009", totalCents: 100000, paidCents: 60000, creditedCents: 10000, dueDate: "2026-12-30" } as DB["invoices"][number]];
    // the credit is of another job's note (this one has none): #5093 — it pays here, so it has its own line and is not left to pay
    db.creditNotes = [];
    const h = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain("Paid so far $500.00");
    expect(h).toContain("Applied from another job $100.00");
    expect(h).toContain(`Left to pay ${fmtUsd(total - 60000)}`);
    db.invoices = [];
    const none = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(none).not.toContain("Paid so far");
    expect(none).toContain(`Left to pay ${fmtUsd(total)}`);
  });
  it("paid more than the new total (a reduction): «Left to refund to you», never a hidden overpayment", () => {
    const { db, co, base } = three();
    const cut: ChangeOrder = { ...co, amountCents: -200000, taxCents: 0 };
    db.changeOrders = [db.changeOrders![0]!, cut];
    db.jobs = db.jobs.map((j) => (j.id === co.jobId ? { ...j, amountCents: sumCents([base, 10000, -200000]) } : j));
    const cust = db.jobs.find((j) => j.id === co.jobId)!.customerId!;
    db.invoices = [{ id: "i1", customerId: cust, jobId: co.jobId, kind: "deposit", number: "INV-0001", totalCents: 100000, paidCents: 100000, dueDate: "2026-12-30" } as DB["invoices"][number]];
    // its credit note, nothing refunded or credited yet (#5093: what is due is what is left of the note)
    const due = 100000 - (base + 10000 - 200000);
    db.creditNotes = [{ ...db.creditNotes![0]!, changeOrderId: cut.id, amountCents: due, refundedCents: 0, appliedCents: 0, status: "open" }];
    const h = changeOrderHtml(db, cut, companyForPortal(db, "Acme"), { lang: "en" });
    for (const line of ["Paid so far $1,000.00", `Left to refund to you ${fmtUsd(due)}`]) expect(h).toContain(line);
  });
  it("no number yet (made offline): «This extra work», never a second «#1»; a stale «sent» copy in the store does not count the later ones", () => {
    const { db, co, base } = three();
    const noSeq: ChangeOrder = { ...co, seq: undefined, number: undefined, status: "sent", approvedAt: undefined };
    const h = changeOrderHtml(db, noSeq, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain("<dt>This change order</dt>");
    expect(h).not.toContain("This change order #1");
    db.changeOrders = db.changeOrders!.map((c) => (c.id === co.id ? { ...c, status: "sent" as const } : c));
    expect(changeOrderTotal(db, co)!.before.map((p) => (p.kind === "base" ? "base" : p.id))).toEqual(["base", "co0"]);
    expect(changeOrderTotal(db, co)!.before[0]!.kind === "base" && base > 0).toBe(true);
  });
  it("Spanish: the block in the client's language", () => {
    const { db, co } = three();
    expect(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "es" })).toContain("Precio nuevo");
  });
});

import { changeOrderPayWay } from "../src/features/changeOrder/payWay";
describe("unit:changeOrderCreditNotePdf — #4918 how the difference is paid (the payment schedule, CA B&P §7159)", () => {
  function job() {
    const { db, co } = world();
    const j = db.jobs.find((x) => x.id === co.jobId)!;
    db.jobs = db.jobs.map((x) => (x.id === j.id ? { ...x, amountCents: 300000 } : x));
    db.changeOrders = [];
    db.creditNotes = [];
    db.pendingPayments = [];
    return { db, co, cust: j.customerId! };
  }
  const inv = (o: Partial<DB["invoices"][number]>) => ({ customerId: "", dueDate: "2099-12-30", paidCents: 0, ...o }) as DB["invoices"][number];
  it("waiting, an unpaid final: with the final invoice (its number); the paper says so in the client's language", () => {
    const { db, co, cust } = job();
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, sentAt: "2026-12-01T00:00:00Z" })];
    const wait: ChangeOrder = { ...co, status: "sent", approvedAt: undefined };
    expect(changeOrderPayWay(db, wait, "2026-12-20")).toMatchObject({ kind: "final", number: "INV-0010", pending: true, minus: false });
    expect(text(changeOrderHtml(db, wait, companyForPortal(db, "Acme"), { lang: "en" }))).toContain("If approved, the difference is paid: with the final invoice INV-0010");
    expect(text(changeOrderHtml(db, wait, companyForPortal(db, "Acme"), { lang: "ru" }))).toContain("Если согласуете, разница будет учтена в финальном счёте INV-0010");
    // what is left counts this change order too: «if you approve», never a plain «Left to pay» (crm review #4918 PR Б)
    expect(text(changeOrderHtml(db, wait, companyForPortal(db, "Acme"), { lang: "en" }))).toMatch(/Left to pay, if approved \$[\d,]+\.\d\d/);
    expect(text(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" }))).not.toContain("if approved $");
    // the number never breaks at its hyphen on the paper («INV-» / «0010»)
    expect(changeOrderHtml(db, wait, companyForPortal(db, "Acme"), { lang: "en" })).toContain('<span class="nw">INV-0010</span>');
  });
  it("waiting, the final paid in full: a separate invoice", () => {
    const { db, co, cust } = job();
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, paidCents: 300000, sentAt: "2026-12-01T00:00:00Z" })];
    expect(changeOrderPayWay(db, { ...co, status: "sent", approvedAt: undefined }, "2026-12-20")).toMatchObject({ kind: "new" });
  });
  it("waiting, a minus beyond what is left to bill: as credit to the client", () => {
    const { db, co, cust } = job();
    db.invoices = [inv({ id: "d", customerId: cust, jobId: co.jobId, kind: "deposit", number: "INV-0001", totalCents: 250000, paidCents: 250000 })];
    expect(changeOrderPayWay(db, { ...co, status: "sent", approvedAt: undefined, amountCents: -100000, taxCents: 0 }, "2026-12-20")).toMatchObject({ kind: "credit", minus: true });
  });
  it("approved: what happened — its credit memo, the invoice it made, else the final; declined or $0 — none", () => {
    const { db, co, cust } = job();
    db.invoices = [
      inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000 }),
      inv({ id: "n", customerId: cust, jobId: co.jobId, kind: "progress", number: "INV-0011", totalCents: 47250 }),
    ];
    expect(changeOrderPayWay(db, co, "2026-12-20")).toMatchObject({ kind: "final", number: "INV-0010", pending: false });
    expect(changeOrderPayWay(db, { ...co, billedInvoiceId: "n" })).toMatchObject({ kind: "new", number: "INV-0011" });
    db.creditNotes = [{ id: "cn", number: "CN-0002", customerId: cust, jobId: co.jobId, changeOrderId: co.id, amountCents: 100, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-02T20:00:00Z" }];
    expect(changeOrderPayWay(db, co)).toMatchObject({ kind: "credit", number: "CN-0002" });
    expect(text(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "es" }))).toContain("se descuenta de sus facturas o se le reembolsa (CN-0002)");
    expect(changeOrderPayWay(db, { ...co, status: "declined" })).toBeNull();
    expect(changeOrderPayWay(db, { ...co, amountCents: 0 })).toBeNull();
  });
  it("approved in the cloud, the server's answer not loaded yet (no credit memo, no invoice of its own): the same rule as the approval — the final paid in full → a separate invoice, never «with the final»", () => {
    const { db, co, cust } = job();
    db.jobs = db.jobs.map((x) => (x.id === co.jobId ? { ...x, amountCents: 300000 + co.amountCents } : x));
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, paidCents: 300000, sentAt: "2026-12-01T00:00:00Z", paidAt: "2026-12-01T12:00:00Z" })];
    expect(changeOrderPayWay(db, co, "2026-12-20")).toMatchObject({ kind: "new", pending: false });
  });
  it("#4945 review: approved into the unpaid final, the final paid (or overdue) later — still «with the final invoice», whatever the day", () => {
    const { db, co, cust } = job();
    // approved 12/02; the final paid in full on 12/10 and its due date long gone — the paper keeps what happened
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 347250, paidCents: 347250, dueDate: "2026-12-05", sentAt: "2026-12-01T00:00:00Z", paidAt: "2026-12-10T00:00:00Z" })];
    for (const day of ["2026-12-03", "2026-12-20", "2027-03-01"]) expect(changeOrderPayWay(db, co, day)).toMatchObject({ kind: "final", number: "INV-0010", pending: false });
    expect(text(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" }))).toContain("How the difference is paid: with the final invoice INV-0010");
  });
  it("#4945 review: a minus with the final paid in full and no credit — taken off what is not billed yet, never «off the final»", () => {
    const { db, co, cust } = job();
    // the job $3,000: the deposit $1,000 and the final $1,000 paid, $1,000 not billed yet; −$200 lowers only that
    db.invoices = [
      inv({ id: "d", customerId: cust, jobId: co.jobId, kind: "deposit", number: "INV-0001", totalCents: 100000, paidCents: 100000 }),
      inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 100000, paidCents: 100000, sentAt: "2026-12-01T00:00:00Z", paidAt: "2026-12-01T12:00:00Z" }),
    ];
    const cut: ChangeOrder = { ...co, status: "sent", approvedAt: undefined, amountCents: -20000, taxCents: 0 };
    expect(changeOrderPayWay(db, cut, "2026-12-20")).toMatchObject({ kind: "rest", minus: true, pending: true });
    expect(text(changeOrderHtml(db, cut, companyForPortal(db, "Acme"), { lang: "en" }))).toContain("If approved, the difference is paid: taken off the amount not billed yet");
    // approved after the final was paid, no credit memo — the same
    expect(changeOrderPayWay(db, { ...cut, status: "approved", approvedAt: "2026-12-02T20:00:00Z" })).toMatchObject({ kind: "rest", pending: false });
    expect(text(changeOrderHtml(db, { ...cut, status: "approved", approvedAt: "2026-12-02T20:00:00Z" }, companyForPortal(db, "Acme"), { lang: "ru" }))).toContain("вычетом из ещё не выставленной суммы");
  });
  it("#4945 review: a minus whose final is held whole by a payment on its way — all as credit, not «off the final»", () => {
    const { db, co, cust } = job();
    db.invoices = [
      inv({ id: "d", customerId: cust, jobId: co.jobId, kind: "deposit", number: "INV-0001", totalCents: 200000, paidCents: 200000 }),
      inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 100000, sentAt: "2026-12-01T00:00:00Z" }),
    ];
    db.pendingPayments = [{ id: "pp", invoiceId: "f", amountCents: 100000 } as NonNullable<DB["pendingPayments"]>[number]];
    expect(changeOrderPayWay(db, { ...co, status: "sent", approvedAt: undefined, amountCents: -50000, taxCents: 0 }, "2026-12-20")).toMatchObject({ kind: "credit" });
  });
  it("#4945 review: every «…N» phrase keeps the number's place in every language (the number is never dropped)", () => {
    for (const lang of [en, ru, es]) for (const [k, v] of Object.entries(lang)) if (/^doc\.co\.how\..+N$/.test(k)) expect(v, k).toContain("{n}");
  });
  it("waiting: a payment on its way on the final → a separate invoice; an overdue final → a separate invoice; no final yet → with the final", () => {
    const { db, co, cust } = job();
    const wait: ChangeOrder = { ...co, status: "sent", approvedAt: undefined };
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, sentAt: "2026-12-01T00:00:00Z" })];
    db.pendingPayments = [{ id: "pp", invoiceId: "f", amountCents: 300000 } as NonNullable<DB["pendingPayments"]>[number]];
    expect(changeOrderPayWay(db, wait, "2026-12-20")).toMatchObject({ kind: "new" });
    db.pendingPayments = [];
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, dueDate: "2026-12-01", sentAt: "2026-11-20T00:00:00Z" })];
    expect(changeOrderPayWay(db, wait, "2026-12-20")).toMatchObject({ kind: "new" });
    db.invoices = [];
    expect(changeOrderPayWay(db, wait, "2026-12-20")).toEqual({ kind: "final", minus: false, pending: true });
  });
  it("a minus that only lowers the unpaid final: «taken off the final invoice», never «paid with»; a closed job's waiting one — none", () => {
    const { db, co, cust } = job();
    db.invoices = [inv({ id: "f", customerId: cust, jobId: co.jobId, kind: "final", number: "INV-0010", totalCents: 300000, sentAt: "2026-12-01T00:00:00Z" })];
    const cut: ChangeOrder = { ...co, status: "sent", approvedAt: undefined, amountCents: -20000, taxCents: 0 };
    expect(changeOrderPayWay(db, cut, "2026-12-20")).toMatchObject({ kind: "final", minus: true });
    expect(text(changeOrderHtml(db, cut, companyForPortal(db, "Acme"), { lang: "en" }))).toContain("If approved, the difference is paid: taken off the final invoice INV-0010");
    db.jobs = db.jobs.map((x) => (x.id === co.jobId ? { ...x, status: "done" as const } : x));
    // #5522: a completed job takes it (#3860) — the money is told as before; a closed one takes none
    expect(changeOrderPayWay(db, cut, "2026-12-20")).toMatchObject({ kind: "final", minus: true });
    db.jobs = db.jobs.map((x) => (x.id === co.jobId ? { ...x, closed: true } : x));
    expect(changeOrderPayWay(db, cut, "2026-12-20")).toBeNull();
  });
});
