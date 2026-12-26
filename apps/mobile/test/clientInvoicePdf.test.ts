/**
 * unit:clientInvoicePdf — #5205: the invoice's paper for the client (/p/) and the office's — one paper: a refund is said, a credit is not
 * money, nothing false is called «Other payments», the simulated card is marked, the client's language. The rows add up.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { clientInvoiceHtml, invoiceHtml, receiptHtml, receiptMessage } from "../src/features/docPdf";
import { companyForPortal, fromRaw } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { DB, Invoice, Payment } from "../src/data/types";

type P = { at: string; method: string; cents: number; refunded?: number; note?: number; way?: number; demo?: boolean; label?: string; rcpt?: string; days?: { at: string; cents: number; on_way: boolean }[] };
const raw = (o: { total: number; paid: number; credited?: number; closed?: string; due?: string; pays?: P[]; credits?: { at: string; cents: number }[]; kind?: string; title?: string }) => ({
  id: "i1", number: "INV-0002", title: o.title ?? "Final balance", kind: o.kind ?? "final", total: o.total, paid: o.paid, due_date: o.due ?? "2026-12-31", sent_at: "2026-12-01T18:00:00Z", closed_at: o.closed ?? null, credited: o.credited ?? 0,
  payments: (o.pays ?? []).map((p) => ({ at: p.at, method: p.method, method_label: p.label ?? null, receipt_number: p.rcpt ?? "RCT-0001", cents: p.cents, refunded: p.refunded ?? 0, refunded_note: p.note ?? 0, refund_on_way: p.way ?? 0, refunds: p.days ?? [], demo: !!p.demo })),
  credits: o.credits ?? [],
});
const page = (invoices: object[], more: object = {}) =>
  fromRaw({ status: "approved", title: "Interior painting", company: { name: "Acme Co", phone: "(626) 555-0100", timezone: "America/Los_Angeles" }, customer: { name: "Ann Lee" }, property: { address: "12 Oak St", city: "Pasadena" }, company_today: "2026-12-25", contract_total: 100000, pay_ways: [{ kind: "zelle", handle: "pay@acme.test" }], invoices, ...more } as never);
const text = (html: string | null) => html!.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const client = (inv: object, lang: "en" | "es" | "ru" = "en", more: object = {}) => text(clientInvoiceHtml(page([inv], more), "i1", { lang, payUrl: "https://gorix.app/p/tok" }));
/** the figures of the payments' table, signed; and «paid to date» */
const moneyRows = (html: string | null) => {
  const t = html!.match(/<h2>(?:Payments|Pagos)<\/h2>(<table[\s\S]*?<\/table>)/)?.[1] ?? "";
  return [...t.matchAll(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*<td[^>]*>([−]?\$[\d,.]+)<\/td><\/tr>/g)].map((m) => Math.round(Number(m[1]!.replace(/[$,]/g, "").replace("−", "-")) * 100));
};
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
const PART: P = { at: "2026-12-05T18:00:00Z", method: "check", cents: 40000 };

describe("unit:clientInvoicePdf — #5205", () => {
  it("С1 paid in part: what is due, until when, the payment by its day, where to pay", () => {
    const h = client(raw({ total: 100000, paid: 40000, pays: [PART] }));
    for (const w of ["Amount due $600.00", "Due by 12/31/2026", "12/05/2026 Check · RCT-0001 $400.00", "Paid to date $400.00", "Balance due $600.00", "gorix.app/p/tok", "acme.test", "Ann Lee", "Acme Co", "INV-0002", "Issued 12/01/2026"]) expect(h).toContain(w);
    expect(h).not.toMatch(/Other payments|Refund|Credit/);
  });
  it("С2 paid: the day it was closed; overdue is by the company's day", () => {
    expect(client(raw({ total: 40000, paid: 40000, closed: PART.at, pays: [PART] }))).toMatch(/Amount paid \$400\.00.*Paid in full on 12\/05\/2026/);
    expect(client(raw({ total: 100000, paid: 0, due: "2026-12-24" }))).toContain("Overdue since 12/24/2026");
    expect(client(raw({ total: 100000, paid: 0, due: "2026-12-25" }))).toContain("Due by 12/25/2026");
  });
  it("С3 a part refunded: the payment as it came and the refund under it; it is due again; one on its way is said so", () => {
    const html = clientInvoiceHtml(page([raw({ total: 100000, paid: 30000, pays: [{ ...PART, cents: 30000, refunded: 10000 }] })]), "i1", { lang: "en" });
    expect(text(html)).toMatch(/Check · RCT-0001 \$400\.00 Refunded −\$100\.00 Paid to date \$300\.00 Balance due \$700\.00/);
    expect(moneyRows(html)).toEqual([40000, -10000]);
    expect(client(raw({ total: 100000, paid: 30000, pays: [{ ...PART, cents: 30000, refunded: 10000, way: 4000 }] }))).toMatch(/Refunded −\$60\.00 Refund on its way −\$40\.00/);
    expect(client(raw({ total: 100000, paid: 0, pays: [{ ...PART, cents: 0, refunded: 40000 }] }))).toMatch(/\$400\.00 Refunded −\$400\.00 Paid to date \$0\.00 Balance due \$1,000\.00/);
  });
  it("С3а each refund by its day, on the company's clock; an old one without a record — without a day; the rows add up", () => {
    const pay: P = { ...PART, cents: 30000, refunded: 10000, way: 4000, days: [{ at: "2026-12-07T03:00:00Z", cents: 5000, on_way: false }, { at: "2026-12-09T18:00:00Z", cents: 4000, on_way: true }] };
    const html = clientInvoiceHtml(page([raw({ total: 100000, paid: 30000, pays: [pay] })]), "i1", { lang: "en" });
    expect(text(html)).toMatch(/\$400\.00 Refunded −\$10\.00 12\/06\/2026 Refunded −\$50\.00 12\/09\/2026 Refund on its way −\$40\.00 Paid to date \$300\.00/);
    expect(sum(moneyRows(html))).toBe(30000);
    // days that give another sum are not believed: the sums stand, without them
    expect(client(raw({ total: 100000, paid: 30000, pays: [{ ...pay, way: 0 }] }))).toMatch(/\$400\.00 Refunded −\$100\.00 Paid to date/);
  });
  it("С4 refunded through a credit memo: the invoice stays closed, the money is not called paid, no «Other payments»", () => {
    const h = client(raw({ total: 100000, paid: 100000, closed: PART.at, pays: [{ ...PART, cents: 90000, refunded: 10000, note: 10000 }] }));
    expect(h).toMatch(/Amount paid \$900\.00.*Price reduction −\$100\.00/);
    expect(h).toMatch(/\$1,000\.00 Refunded −\$100\.00 Invoice total \$1,000\.00 Price reduction −\$100\.00 Paid to date \$900\.00 Balance due \$0\.00/);
    expect(h).not.toContain("Other payments");
  });
  it("С5 closed by a credit alone: nobody paid it", () => {
    const h = client(raw({ total: 20000, paid: 20000, credited: 20000, closed: "2026-12-07T18:00:00Z", kind: "standalone", title: "Gate repair", credits: [{ at: "2026-12-07T18:00:00Z", cents: 20000 }] }));
    expect(h).toMatch(/Amount due \$0\.00.*No balance due Bill to/);
    // #5205: said once, with its day; nobody paid: no «Paid to date $0.00»
    expect(h.match(/Credit applied/gi)).toHaveLength(1);
    expect(h).toMatch(/Payments Invoice total \$200\.00 Credit applied 12\/07\/2026 −\$200\.00 Balance due \$0\.00/);
    expect(h).not.toContain("Paid to date");
    expect(h).not.toMatch(/Amount paid|Paid in full/);
    expect(h).toMatch(/Gate repair \$200\.00/);
  });
  it("С6 marked paid by hand (no record of the money): «Other payments», no day; a demo card and a named way", () => {
    const h = client(raw({ total: 100000, paid: 100000, pays: [{ ...PART, method: "card", demo: true }, { ...PART, method: "other", label: "Binance", cents: 10000 }] }));
    expect(h).toContain("Card · Demo · no charge");
    expect(h).toContain("Binance");
    expect(h).toContain("Other payments $500.00");
    expect(h).toContain("Paid in full ");
    expect(h).not.toContain("Paid in full on");
  });
  it("С7 the client's language: no English words of the paper in Spanish, no Spanish or Russian ones missing", () => {
    const inv = raw({ total: 100000, paid: 100000, credited: 5000, closed: PART.at, pays: [{ ...PART, cents: 85000, refunded: 14000, note: 10000, way: 4000 }], credits: [{ at: "2026-12-06T18:00:00Z", cents: 5000 }] });
    expect(client(inv, "es")).toMatch(/Reembolsado −\$100\.00 Reembolso en camino −\$40\.00/);
    expect(client(inv, "es")).not.toMatch(/Refund|Paid|Credit|Price|Balance/);
    expect(client(inv, "ru")).toMatch(/Возвращено −\$100\.00 Возврат отправлен −\$40\.00/);
  });
  it("С8 the job's arithmetic only when it gives this invoice; else its title", () => {
    const dep = { ...raw({ total: 20000, paid: 20000, kind: "deposit", title: "Deposit" }), id: "d", number: "INV-0001", sent_at: "2026-11-20T18:00:00Z" };
    const fin = raw({ total: 80000, paid: 0 });
    const of = (more: object) => text(clientInvoiceHtml(page([dep, fin], more), "i1", { lang: "en" }));
    expect(of({})).toMatch(/Job total: Interior painting \$1,000\.00 Less INV-0001 Deposit −\$200\.00 Invoice total \$800\.00/);
    expect(of({ contract_total: 130000 })).toMatch(/Final balance \$800\.00 Invoice total \$800\.00/);
  });
  it("С9 nothing is due for another reason than a credit: all given back through a memo, an invoice brought to $0", () => {
    const back = client(raw({ total: 40000, paid: 40000, closed: PART.at, pays: [{ ...PART, cents: 0, refunded: 40000, note: 40000 }] }));
    expect(back).toContain("No balance due · payment refunded");
    expect(back).not.toMatch(/credit applied|Paid in full/i);
    const zero = client(raw({ total: 0, paid: 0 }));
    expect(zero).toContain("No balance due");
    expect(zero).not.toMatch(/credit applied|refunded/i);
  });
  it("С10 change orders in the job's sum — in parts, as the office's; the change order's own invoice sent later; a credit billed again", () => {
    const own = { ...raw({ total: 45000, paid: 0, kind: "progress", title: "Change order №1" }), id: "co", number: "INV-0003", sent_at: "2026-12-10T18:00:00Z" };
    const cos = { contract_total: 145000, number: "EST-0042", change_orders: [{ seq: 1, number: "CO-0001", cents: 45000 }] };
    expect(text(clientInvoiceHtml(page([raw({ total: 100000, paid: 0 }), own], cos), "i1", { lang: "en" }))).toMatch(/Estimate EST-0042 \$1,000\.00 .*CO-0001 \+\$450\.00 .*Interior painting \$1,450\.00 Less INV-0003 Change order №1 −\$450\.00 Invoice total \$1,000\.00/);
    const cut = { contract_total: 80000, change_orders: [{ seq: 1, number: "CO-0001", cents: -20000 }], credit_notes_total: 20000 };
    expect(text(clientInvoiceHtml(page([raw({ total: 100000, paid: 0 })], cut), "i1", { lang: "en" }))).toMatch(/CO-0001 −\$200\.00 .*\$800\.00 Reduced after invoicing \+\$200\.00 Invoice total \$1,000\.00/);
    // reduced before this invoice, with an earlier one: it came off that one
    const dep = { ...raw({ total: 20000, paid: 20000, kind: "deposit", title: "Deposit" }), id: "d", number: "INV-0001", sent_at: "2026-11-20T18:00:00Z" };
    const early = { ...cut, change_orders: [{ ...cut.change_orders[0]!, approved_at: "2026-11-25T18:00:00Z" }] };
    expect(text(clientInvoiceHtml(page([dep, raw({ total: 80000, paid: 0 })], early), "i1", { lang: "en" }))).toContain("Taken off earlier invoices +$200.00");
    // sent after it and not a change order's: not taken off
    const later = { ...raw({ total: 20000, paid: 0, kind: "deposit", title: "Deposit" }), id: "l", sent_at: "2026-12-20T18:00:00Z" };
    expect(text(clientInvoiceHtml(page([raw({ total: 80000, paid: 0 }), later]), "i1", { lang: "en" }))).toMatch(/Item Amount Final balance \$800\.00/);
  });
  // ---- #5205, founder 25.12: «клиенту должно быть понятно, что и где вернули»
  const DAY = { at: "2026-12-23T18:00:00Z", on_way: false };
  it("С12 how each refund went — of the refund itself, not of the payment; not known — without a way", () => {
    const pay = (days: object[], more: object = {}) => client(raw({ total: 100000, paid: 90000, pays: [{ ...PART, method: "card", cents: 90000, refunded: 10000, days: days as never, ...more }] }));
    for (const [method, says] of [["card", "Refunded to card"], ["ach", "Refunded to bank account"], ["cash", "Refunded in cash"], ["check", "Refunded by check"], ["zelle", "Refunded by Zelle"], [null, "Refunded"], ["tap_to_pay", "Refunded to card"]])
      expect(pay([{ ...DAY, cents: 10000, method }])).toContain(`12/23/2026 ${says} −$100.00`);
    expect(pay([{ ...DAY, cents: 10000, method: "other" }], { method: "other", label: "Binance" })).toContain("Refunded by Binance −$100.00");
    expect(pay([{ ...DAY, on_way: true, cents: 10000, method: "card" }], { way: 10000 })).toMatch(/A refund of \$100\.00 is on its way.*12\/23\/2026 Refund to card on its way −\$100\.00/);
  });
  it("С13 given back with the price as it was: said under the sum due, and the client who paid is not «overdue»", () => {
    const back: P = { ...PART, cents: 92000, refunded: 8000, days: [{ ...DAY, cents: 8000 }] };
    const h = client(raw({ total: 100000, paid: 92000, due: "2026-12-10", pays: [back] }));
    expect(h).toMatch(/Amount due \$80\.00 \$80\.00 was refunded on 12\/23\/2026 View and pay/);
    expect(h).not.toMatch(/Overdue|Due by/);
    // he still owes a part he never paid: that part is late
    expect(client(raw({ total: 100000, paid: 82000, due: "2026-12-10", pays: [{ ...back, cents: 82000 }] }))).toMatch(/\$80\.00 was refunded on 12\/23\/2026 .*Overdue since 12\/10\/2026/);
  });
  const cut = { contract_total: 126000, number: "EST-0042", change_orders: [{ seq: 1, number: "CO-0001", cents: -30000, approved_at: "2026-12-22T18:00:00Z" }], credit_notes_total: 30000 };
  const paidCut = (left: object | undefined, back = 15000) => ({ ...raw({ total: 156000, paid: 156000, closed: PART.at, pays: [{ ...PART, method: "card", cents: 156000 - back, refunded: back, note: back, days: back ? [{ ...DAY, cents: back, method: "card" } as never] : [] }] }), credit_left: left });
  it("С14 the price went down after it was paid: the price before, the reduction, the new price; what is still the client's — from top to bottom", () => {
    const h = client(paidCut({ refund: 15000, next: 0, open: 0 }), "en", cut);
    expect(h).toMatch(/Estimate EST-0042 \$1,560\.00 Price reduction · Change order #1 · CO-0001 · 12\/22\/2026 −\$300\.00 New price: Interior painting \$1,260\.00 Payments/);
    expect(h).toMatch(/\$1,560\.00 12\/23\/2026 Refunded to card −\$150\.00 New price \$1,260\.00 Paid to date \$1,410\.00 Still to be refunded to you \$150\.00 Balance due \$0\.00/);
    expect(h).toMatch(/Amount paid \$1,410\.00.*\$150\.00 was refunded on 12\/23\/2026 Still to be refunded to you \$150\.00/);
    expect(h).not.toMatch(/Reduced after|\+\$300|Invoice total/);
    expect(client(paidCut({ refund: 0, next: 15000, open: 0 }), "en", cut)).toContain("Comes off your next invoice $150.00");
    expect(client(paidCut({ refund: 0, next: 0, open: 30000 }, 0), "en", cut)).toContain("Still owed to you $300.00");
    // all of it given back: nothing is «still»
    expect(client(paidCut({ refund: 0, next: 0, open: 0 }, 30000), "en", cut)).toMatch(/New price \$1,260\.00 Paid to date \$1,260\.00 Balance due \$0\.00/);
    // an older server does not say what is left: the rows as issued, never a guess
    expect(client(paidCut(undefined), "en", cut)).toMatch(/Reduced after invoicing \+\$300\.00 Invoice total \$1,560\.00/);
  });
  it("С15 … with a deposit before it, given back on the deposit's invoice", () => {
    const dep = { ...raw({ total: 50000, paid: 50000, kind: "deposit", title: "Deposit", pays: [{ ...PART, cents: 20000, refunded: 30000, note: 30000 }] }), id: "d", number: "INV-0001", sent_at: "2026-11-20T18:00:00Z" };
    const fin = { ...raw({ total: 106000, paid: 106000, pays: [{ ...PART, cents: 106000 }] }), credit_left: { refund: 0, next: 0, open: 0 } };
    const h = text(clientInvoiceHtml(page([dep, fin], cut), "i1", { lang: "en" }));
    expect(h).toMatch(/New price: Interior painting \$1,260\.00 Less INV-0001 Deposit −\$500\.00 This invoice at the new price \$760\.00/);
    expect(h).toMatch(/New price \$760\.00 Paid to date \$1,060\.00 Refunded or credited on other invoices \$300\.00 Balance due \$0\.00/);
  });
  it("С15а a plus after the minus made its own invoice: it is taken off, whatever the credit could fill (review Б1) — as the office's", () => {
    const at = "2026-12-24T18:00:00Z";
    const own = { ...raw({ total: 20000, paid: 20000, credited: 20000, kind: "progress", title: "Change order #2", credits: [{ at, cents: 20000 }] }), id: "own", number: "INV-0003", sent_at: at };
    const fin = { ...raw({ total: 156000, paid: 156000, pays: [{ ...PART, cents: 156000 }] }), credit_left: { refund: 0, next: 10000, open: 0 } };
    const both = (approved_at?: string) => page([fin, own], { ...cut, contract_total: 146000, change_orders: [...cut.change_orders, { seq: 2, number: "CO-0002", cents: 20000, approved_at }] });
    const h = text(clientInvoiceHtml(both(at), "i1", { lang: "en" }));
    expect(h).toMatch(/Less INV-0003 Change order #2 −\$200\.00 This invoice at the new price \$1,260\.00/);
    expect(h).toMatch(/Paid to date \$1,560\.00 Refunded or credited on other invoices \$200\.00 Comes off your next invoice \$100\.00 Balance due \$0\.00/);
    // whose the later invoice is cannot be told: as issued, never a guessed new price
    expect(text(clientInvoiceHtml(both(), "i1", { lang: "en" }))).not.toContain("at the new price");
    // the change order's own invoice is not a stage: no share of the price
    expect(text(clientInvoiceHtml(both(at), "own", { lang: "en" }))).toContain("Change order #2 $200.00 Invoice total");
  });
  it("С15б paid again after the refund, or a refund with no day: the day it was due stays (review Ж3)", () => {
    const back: P = { ...PART, cents: 0, refunded: 50000, days: [{ at: "2026-12-06T18:00:00Z", on_way: false, cents: 50000 } as never] };
    expect(client(raw({ total: 100000, paid: 50000, due: "2026-12-10", pays: [back, { ...PART, at: "2026-12-07T18:00:00Z", cents: 50000 }] }))).toContain("Overdue since 12/10/2026");
    expect(client(raw({ total: 100000, paid: 92000, due: "2026-12-10", pays: [{ ...PART, cents: 92000, refunded: 8000 }] }))).toContain("Overdue since 12/10/2026");
  });
  it("С16 a credit is said once: its day, its change order, its job", () => {
    const h = client(raw({ total: 100000, paid: 60000, credited: 20000, pays: [PART], credits: [{ at: "2026-12-07T18:00:00Z", cents: 20000, co_seq: 2, job: "Gate repair" } as never] }));
    expect(h).toMatch(/Invoice total \$1,000\.00 Credit applied 12\/07\/2026 \(Change order #2, Gate repair\) −\$200\.00 Paid to date \$400\.00 Balance due \$400\.00/);
    expect(h.match(/Credit applied/g)).toHaveLength(1);
  });
  it("С17 a stage is a share of the price on the day it was sent, not a sum that does not add up", () => {
    const stage = (title: string, total: number, more: object = {}) => client(raw({ total, paid: 0, kind: "progress", title }), "en", { contract_total: 156000, ...more });
    expect(stage("Progress: first half", 78000)).toContain("Progress: first half · 50% of $1,560.00 $780.00 Invoice total $780.00");
    expect(stage("Progress 50%", 78000)).toContain("Progress 50% of $1,560.00 $780.00");
    expect(stage("Rough-in", 70001)).toContain("Rough-in $700.01 Invoice total");
    // agreed after it was sent: of the price of that day
    expect(stage("Progress 50%", 78000, { contract_total: 186000, change_orders: [{ seq: 1, cents: 30000, approved_at: "2026-12-05T18:00:00Z" }] })).toContain("Progress 50% of $1,560.00 $780.00");
  });
  it("С18 the office's paper says the reduced price the same way", () => {
    const db: DB = makeSeed();
    const job = { ...db.jobs.find((j) => j.customerId && j.estimateId)!, amountCents: 126000 };
    const inv: Invoice = { id: "i1", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0002", title: "Final", totalCents: 156000, paidCents: 156000, paidAt: PART.at, dueDate: "2026-12-31", sentAt: "2026-12-01T18:00:00Z" };
    const pay: Payment = { id: "p1", invoiceId: "i1", customerId: job.customerId!, amountCents: 141000, refundedCents: 15000, refunds: [{ at: DAY.at, cents: 15000, onWay: false, method: "cash" }], method: "check", at: PART.at };
    const d: DB = { ...db, jobs: db.jobs.map((j) => (j.id === job.id ? job : j)), invoices: [inv], payments: [pay],
      changeOrders: [{ id: "c1", jobId: job.id, seq: 1, number: "CO-0001", lines: [], amountCents: -30000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: "2026-12-22T18:00:00Z" }],
      creditNotes: [{ id: "cn", number: "CN-0001", customerId: job.customerId!, jobId: job.id, changeOrderId: "c1", amountCents: 30000, taxCents: 0, refundedCents: 15000, appliedCents: 0, autoCredit: false, payBack: true, status: "open", createdAt: "2026-12-22T18:00:00Z" }], creditRefunds: [] };
    const h = text(invoiceHtml(d, inv, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(h).toMatch(/\$1,560\.00 Price reduction · Change order #1 · CO-0001 · 12\/22\/2026 −\$300\.00 New price: .* \$1,260\.00 Payments/);
    expect(h).toMatch(/Refunded in cash −\$150\.00 New price \$1,260\.00 Paid to date \$1,410\.00 Still to be refunded to you \$150\.00 Balance due \$0\.00/);
    expect(text(receiptHtml(d, pay, companyForPortal(d, "Acme"), { lang: "en" }))).toContain("Refunded in cash 12/23/2026 −$150.00");
    // Stripe has not taken the refund: the memo is less by it, the payment is not — never «refunded on other invoices» (review Ж2)
    const waits = text(invoiceHtml({ ...d, payments: [{ ...pay, amountCents: 156000, refundedCents: 0, refunds: [], refundPendingCents: 30000 }], creditNotes: [{ ...d.creditNotes![0]!, refundedCents: 30000, status: "closed" }] }, inv, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(waits).not.toMatch(/on other invoices|Still/);
    // given back past the memo: the money above the price is gone, the memo is still open — nothing is promised (review Ж1)
    const past = { ...inv, paidCents: 126000, paidAt: undefined };
    const g = text(invoiceHtml({ ...d, invoices: [past], payments: [{ ...pay, amountCents: 126000, refundedCents: 30000, refunds: [] }], creditNotes: [{ ...d.creditNotes![0]!, refundedCents: 0 }] }, past, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(g).not.toMatch(/Still to be refunded|Still owed/);
  });
  it("С11 the company's clock, not UTC's; nothing from the server is html", () => {
    expect(client(raw({ total: 100000, paid: 40000, pays: [{ ...PART, at: "2026-12-06T03:00:00Z" }] }))).toContain("12/05/2026 Check");
    const html = clientInvoiceHtml(page([raw({ total: 100000, paid: 40000, title: "<img src=x>", pays: [{ ...PART, method: "other", label: "<b>x</b>", rcpt: "<i>1</i>" }] })], { title: "<script>1</script>", customer: { name: "<u>Ann</u>" } }), "i1", { lang: "en" })!;
    expect(html).not.toMatch(/<img src=x|<b>x|<i>1|<script>1|<u>Ann/);
  });
  it("no money from the server (an older one, not signed), no such invoice: no paper", () => {
    expect(clientInvoiceHtml(page([{ id: "i1", number: "INV-1", kind: "final", total: 1, paid: 0 }]), "i1", { lang: "en" })).toBeNull();
    expect(clientInvoiceHtml(page([raw({ total: 1, paid: 0 })]), "other", { lang: "en" })).toBeNull();
  });
  it("the office's paper and the receipt say a refund the same way; a check's number is on the office's only", () => {
    const db: DB = makeSeed();
    const job = db.jobs.find((j) => j.customerId)!;
    const inv: Invoice = { id: "i1", customerId: job.customerId!, jobId: job.id, kind: "standalone", number: "INV-0002", title: "Gate", totalCents: 100000, paidCents: 100000, dueDate: "2026-12-31", sentAt: "2026-12-01T18:00:00Z" };
    const pay: Payment = { id: "p1", invoiceId: "i1", customerId: job.customerId!, amountCents: 90000, refundedCents: 10000, method: "check", reference: "7781", at: PART.at, receiptNumber: "RCT-0001" };
    const d: DB = { ...db, invoices: [inv], payments: [pay], creditNotes: [{ id: "cn", jobId: job.id, amountCents: 10000 } as never], creditRefunds: [{ id: "r", creditNoteId: "cn", amountCents: 10000, method: "check", sent: false, at: PART.at }] };
    for (const html of [invoiceHtml(d, inv, companyForPortal(d, "Acme"), { lang: "en" }), receiptHtml(d, pay, companyForPortal(d, "Acme"), { lang: "en" })]) {
      expect(text(html)).toMatch(/Check · 7781 · RCT-0001 (This receipt )?\$1,000\.00 Refunded −\$100\.00/);
      expect(text(html)).toContain("Price reduction −$100.00");
      expect(text(html)).not.toContain("Other payments");
    }
    expect(sum(moneyRows(invoiceHtml(d, inv, companyForPortal(d, "Acme"), { lang: "en" })))).toBe(90000);
    // the receipt's key block says the same sum as its row
    expect(text(receiptHtml(d, pay, companyForPortal(d, "Acme"), { lang: "en" }))).toMatch(/Payment received \$1,000\.00.*Refunded −\$100\.00/);
    expect(receiptMessage(pay, companyForPortal(d, "Acme"), "en").text).toContain("$1,000.00");
    // the demo and an old cache lose a payment given back in full: the note's refund is not «Other payments», nor «Amount paid»
    const lost = text(invoiceHtml({ ...d, payments: [], creditRefunds: [{ ...d.creditRefunds![0]!, amountCents: 100000 }] }, inv, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(lost).toContain("No balance due · payment refunded");
    expect(lost).not.toMatch(/Other payments|Amount paid/);
    // the same payment in both lists (a read while the plan is not paid) is printed once
    const twice = text(invoiceHtml({ ...d, invoices: [{ ...inv, paidCents: 0 }], payments: [{ ...pay, amountCents: 100000, refundedCents: 0 }], refundedPayments: [{ ...pay, amountCents: 0, refundedCents: 100000 }], creditNotes: [] }, { ...inv, paidCents: 0 }, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(twice.match(/Check · 7781/g)).toHaveLength(1);
    // a salesman gets no refund rows (RLS): the same paper
    expect(text(invoiceHtml({ ...d, creditRefunds: undefined }, inv, companyForPortal(d, "Acme"), { lang: "en" }))).not.toContain("Other payments");
    // another invoice of the job, marked paid by hand: the note's refund is not put on it
    const other: Invoice = { ...inv, id: "i2", number: "INV-0009", totalCents: 50000, paidCents: 50000 };
    const o = text(invoiceHtml({ ...d, invoices: [inv, other] }, other, companyForPortal(d, "Acme"), { lang: "en" }));
    expect(o).toContain("Other payments $500.00");
    expect(o).not.toContain("Price reduction");
    // given back in full (the phone keeps it apart): came and went back, on the office's paper too
    const gone: Payment = { ...pay, amountCents: 0, refundedCents: 100000, refundOnWayCents: 30000 };
    const open = { ...inv, paidCents: 0 };
    expect(text(invoiceHtml({ ...d, invoices: [open], payments: [], refundedPayments: [gone], creditNotes: [] }, open, companyForPortal(d, "Acme"), { lang: "en" }))).toMatch(/\$1,000\.00 Refunded −\$700\.00 Refund on its way −\$300\.00 Paid to date \$0\.00 Balance due \$1,000\.00/);
    // a refund by hand, no credit memo: owed again
    const again = { ...inv, paidCents: 90000 };
    expect(text(invoiceHtml({ ...d, invoices: [again], creditNotes: [], creditRefunds: [] }, again, companyForPortal(d, "Acme"), { lang: "en" }))).toMatch(/Amount due \$100\.00.*Refunded −\$100\.00 Paid to date \$900\.00 Balance due \$100\.00/);
  });
});
