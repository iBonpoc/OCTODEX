/**
 * unit:creditRemaining5093 — #5093 (spec 82 §15.9а, С23–С36): «сумма · оплачено деньгами · кредит · остаток» of a job is ONE rule for the
 * job's head, the client card, the statement and the change order (its card, its PDF, the client's page): the sum − paid − credit = left,
 * left = the statement's; a waiting change order promises what its approval gives. Money in whole cents (rule 8).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { approveChangeOrderCredit } from "@octo/estimating-engine";
import { companyForPortal } from "../src/cloud/portal";
import { DEMO_CO_PREFIX, fromServer, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditApplication, CreditNote, DB, Invoice, Job } from "../src/data/types";
import { ru as ruDict } from "../src/i18n/ru";
import { changeOrderJobTotal, creditDueKey, creditRows, creditThen, payRows, payWayText } from "../src/features/changeOrder/jobTotal";
import { coBillInvoices, seesJobMoney } from "../src/features/changeOrder/changeOrderSheetRule";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { jobFigures, jobStatement, owedByJob, wholeFigures } from "../src/features/client/nextStep";
import { backRows, noteBack, contractInvoices, creditAside, creditText, jobCreditCents, missingCredit, moneyBack } from "../src/features/contractKind";
import { changeOrderHtml, creditNoteHtml, creditNoteMessage } from "../src/features/docPdf";
import { applyCreditRefund, applyCreditToInvoice, creditApplyTargets, creditLeft, creditRefundSources, noteMoves } from "../src/features/payments/creditNote";
import { tFor } from "../src/i18n/translate";

const en = tFor("en");
const TODAY = "2026-12-01";
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

const job = (o: Partial<Job> = {}) => ({ id: "j1", customerId: "c", title: "Kitchen", status: "scheduled", amountCents: 330_000, ...o }) as Job;
const inv = (o: Partial<Invoice> = {}) => ({ id: "i1", jobId: "j1", customerId: "c", kind: "progress", totalCents: 300_000, paidCents: 300_000, dueDate: "2099-01-01", sentAt: "2026-11-01T00:00:00Z", ...o }) as Invoice;
const note = (o: Partial<CreditNote> = {}): CreditNote => {
  const n = { id: "n1", number: "CN-0001", customerId: "c", jobId: "j1", changeOrderId: "co1", amountCents: 50_000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, createdAt: "2026-11-20T00:00:00Z", ...o };
  return { ...n, status: n.refundedCents + n.appliedCents >= n.amountCents ? "closed" : "open" } as CreditNote;
};
const change = (o: Partial<ChangeOrder> = {}) => ({ id: "co1", jobId: "j1", seq: 1, number: "CO-0001", lines: [], amountCents: -50_000, taxCents: 0, status: "approved", approvedAt: "2026-11-20T00:00:00Z", ...o }) as ChangeOrder;
const world = (o: Partial<DB> = {}): DB =>
  ({ jobs: [job()], customers: [{ id: "c", name: "Client" }], contacts: [], estimates: [], invoices: [inv()], payments: [], pendingPayments: [], creditNotes: [], creditApplications: [], changeOrders: [change()], ...o }) as unknown as DB;

/** how often the credit was explained by what became of it, and how often only the neutral line could stand */
const explained = { yes: 0, not: 0 };

/** the four figures of every place; each adds up by itself, and all say the same */
function everywhere(db: DB, co: ChangeOrder, waiting = false, withPage = true) {
  const j = db.jobs.find((x) => x.id === co.jobId)!;
  const card = changeOrderJobTotal(db, co, en, "office", TODAY)!;
  const pdf = changeOrderJobTotal(db, co, en, "client", TODAY)!;
  const page = portalJobTotal({ ...localChangeOrderPortal(db, DEMO_CO_PREFIX + co.id, "x", true)! }, en)!;
  expect(pdf.pay).toEqual(card.pay);
  // the page is the server's: it never has a plus whose invoice is on its way (the demo's copy of it would not tell)
  // #5161: what became of the credit — the page knows it only of its own note, so it may keep the neutral line, never another figure
  const { back, ...figures } = card.pay!;
  if (withPage) expect({ ...page.pay, back: undefined }).toEqual({ ...figures, back: undefined });
  if (withPage && page.pay!.back) expect(page.pay!.back).toEqual(back);
  const total = card.rows.at(-1)!.cents;
  const four = { contract: total, paid: card.pay!.paidCents, credit: card.pay!.creditCents, remaining: card.pay!.leftCents };
  expect(four.contract - four.paid - four.credit).toBe(four.remaining);
  // #5161: the lines as read: the price − paid + given back + put on another invoice = left to pay − left to give back
  if (back) expect(four.contract - four.paid + back.returnedCents + back.outCents - back.inCents).toBe(four.remaining - back.openCents);
  else explained.not++;
  if (back && four.credit !== 0) explained.yes++;
  if (!waiting) {
    const st = jobStatement(j, db.invoices, db.creditNotes, db);
    expect({ contract: st.contract, paid: st.paid, credit: st.credit, remaining: st.remaining }).toEqual(four);
    expect(jobFigures(j, db)).toMatchObject(four);
  }
  return { ...four, due: card.pay!.creditDueCents };
}

// the paper reads the company and the client too — the demo's
const html = (db: DB, co: ChangeOrder) => {
  const full = { ...makeSeed(), ...db } as DB;
  return changeOrderHtml(full, co, companyForPortal(full, "Acme"), { lang: "en" });
};

describe("unit:creditRemaining5093 — the five cases of one $3,300 job, $3,000 paid, a credit note of $500", () => {
  it("С23. ДАНО нота ждёт выбора. ТОГДА оплачено $3,000 · кредит −$500 · остаток $800, клиенту причитается $500 — везде одинаково", () => {
    expect(everywhere(world({ creditNotes: [note()] }), change())).toEqual({ contract: 330_000, paid: 300_000, credit: -50_000, remaining: 80_000, due: 50_000 });
  });
  it("С24. ДАНО нота возвращена клиенту. ТОГДА те же цифры, но больше не причитается", () => {
    expect(everywhere(world({ creditNotes: [note({ refundedCents: 50_000 })] }), change())).toEqual({ contract: 330_000, paid: 300_000, credit: -50_000, remaining: 80_000, due: 0 });
  });
  it("С25. ДАНО нота зачтена в счёт этой работы. ТОГДА кредит 0 (строки нет), оплачено — только деньги, остаток $300, и выписка складывается", () => {
    const db = world({ creditNotes: [note({ appliedCents: 50_000 })], invoices: [inv(), inv({ id: "i2", totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000 })] });
    expect(everywhere(db, change())).toEqual({ contract: 330_000, paid: 300_000, credit: 0, remaining: 30_000, due: 0 });
  });
  it("С26. ДАНО нота зачтена в другую работу. ТОГДА у этой кредит −$500, остаток $800; у той — кредит $500 как оплата", () => {
    const other = job({ id: "j2", amountCents: 90_000 });
    const co2 = change({ id: "co2", jobId: "j2", amountCents: 10_000, seq: 1 });
    const db = world({
      jobs: [job(), other], changeOrders: [change(), co2], creditNotes: [note({ appliedCents: 50_000 })],
      invoices: [inv(), inv({ id: "i2", jobId: "j2", totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000 })],
    });
    expect(everywhere(db, change())).toEqual({ contract: 330_000, paid: 300_000, credit: -50_000, remaining: 80_000, due: 0 });
    // the fifth case: a credit of another job — no money came, the block still stands on its credit
    expect(everywhere(db, co2)).toEqual({ contract: 90_000, paid: 0, credit: 50_000, remaining: 40_000, due: 0 });
  });
  it("С27. ДАНО нота зачтена частью ($300 из $500), остальное возвращено; вторая нота $100 ждёт. ТОГДА кредит −$300, причитается $100", () => {
    const co2 = change({ id: "co2", seq: 2, number: "CO-0002", amountCents: -10_000, approvedAt: "2026-11-25T00:00:00Z" });
    const db = world({
      jobs: [job({ amountCents: 320_000 })], changeOrders: [change(), co2],
      creditNotes: [note({ appliedCents: 30_000, refundedCents: 20_000 }), note({ id: "n2", number: "CN-0002", changeOrderId: "co2", amountCents: 10_000 })],
      invoices: [inv(), inv({ id: "i2", totalCents: 30_000, paidCents: 30_000, creditedCents: 30_000 })],
    });
    expect(everywhere(db, co2)).toEqual({ contract: 320_000, paid: 300_000, credit: -30_000, remaining: 50_000, due: 10_000 });
  });
  it("С28. ДАНО кредит зачтён в отдельный счёт этой работы. ТОГДА он вне суммы работы: кредит −$500, остаток $800", () => {
    const db = world({ creditNotes: [note({ appliedCents: 50_000 })], invoices: [inv(), inv({ id: "s", kind: "standalone", totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000 })] });
    expect(everywhere(db, change())).toMatchObject({ paid: 300_000, credit: -50_000, remaining: 80_000 });
  });
});

describe("unit:creditRemaining5093 — a waiting change order promises what its approval gives", () => {
  const paidFinal = inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 });
  it("С29. ДАНО оплачено $1,000, прежняя нота $500 возвращена. КОГДА ждёт минус $100. ТОГДА «причитается, если согласуют» $100, а не $600", () => {
    const wait = change({ id: "co2", seq: 2, amountCents: -10_000, status: "sent", approvedAt: undefined });
    const db = world({ jobs: [job({ amountCents: 50_000 })], invoices: [paidFinal], creditNotes: [note({ refundedCents: 50_000 })], changeOrders: [change(), wait] });
    expect(everywhere(db, wait, true)).toEqual({ contract: 40_000, paid: 100_000, credit: -60_000, remaining: 0, due: 10_000 });
  });
  it("С30. ДАНО итоговый $1,000, весь платёж в пути. КОГДА ждёт минус $200. ТОГДА кредит −$200, причитается $200, остаток $1,000 (платёж ещё не пришёл)", () => {
    const wait = change({ amountCents: -20_000, status: "sent", approvedAt: undefined });
    const db = world({ jobs: [job({ amountCents: 100_000 })], invoices: [{ ...paidFinal, paidCents: 0 }], pendingPayments: [{ id: "p", invoiceId: "i1", amountCents: 100_000 }] as DB["pendingPayments"], changeOrders: [wait] });
    expect(everywhere(db, wait, true)).toEqual({ contract: 80_000, paid: 0, credit: -20_000, remaining: 100_000, due: 20_000 });
  });
  it("С31. ДАНО неоплаченный этап $300 и оплаченный итоговый $780. КОГДА ждёт минус $500. ТОГДА $300 сразу гасят этап: кредит −$200, причитается $200", () => {
    const wait = change({ amountCents: -50_000, status: "sent", approvedAt: undefined });
    const db = world({ jobs: [job({ amountCents: 108_000 })], invoices: [inv({ totalCents: 30_000, paidCents: 0 }), inv({ id: "f", kind: "final", totalCents: 78_000, paidCents: 78_000 })], changeOrders: [wait] });
    expect(everywhere(db, wait, true)).toEqual({ contract: 58_000, paid: 78_000, credit: -20_000, remaining: 0, due: 20_000 });
  });
  it("минус больше всей работы одобрить нельзя: про оплату не обещаем ничего", () => {
    const wait = change({ amountCents: -400_000, status: "sent", approvedAt: undefined });
    expect(changeOrderJobTotal(world({ changeOrders: [wait] }), wait, en, "office", TODAY)!.pay).toBeUndefined();
  });
});

describe("unit:creditRemaining5093 — the client's page and the PDF", () => {
  const page = (cn: Record<string, unknown>, prior = 0) =>
    fromServer({
      status: "approved", number: "CO-0001", seq: 1, amount_cents: -50_000, tax_cents: 0, lines: [], doc_language: "en", company: { name: "x" }, approved_at: "2026-11-20T00:00:00Z",
      credit_note: { number: "CN-0001", amount_cents: 50_000, auto_credit: false, applied_to: [], ...cn },
      job_total: { this_seq: 1, contract_total_cents: 58_000, change_orders: [{ seq: 1, number: "CO-0001", cents: -50_000, approved_at: "2026-11-20T00:00:00Z" }], credit_notes_cents: prior,
        invoices: [{ kind: "progress", total_cents: 30_000, paid_cents: 30_000, credited_cents: 30_000, pending_cents: 0, sent: true }, { kind: "final", total_cents: 78_000, paid_cents: 78_000, credited_cents: 0, pending_cents: 0, sent: true }] },
    })!;
  it("С32. ДАНО на /p/ нота $500, зачтено $300. ТОГДА «причитается» $200 (остаток ноты с сервера); после возврата $200 — нет", () => {
    expect(portalJobTotal(page({ refunded_cents: 0, applied_cents: 30_000, remaining_cents: 20_000 }), en)!.pay).toMatchObject({ paidCents: 78_000, creditCents: -20_000, leftCents: 0, creditDueCents: 20_000 });
    expect(portalJobTotal(page({ refunded_cents: 20_000, applied_cents: 30_000, remaining_cents: 0 }), en)!.pay).toMatchObject({ paidCents: 78_000, creditCents: -20_000, leftCents: 0, creditDueCents: 0 });
  });
  it("PDF: оплачено, остаток к оплате и «причитается» — все строки; без кредита строки нет", () => {
    const h = html(world({ creditNotes: [note()] }), change());
    for (const line of ["Paid so far $3,000.00", "Left to pay $800.00", "Left to refund to you $500.00"]) expect(h).toContain(line);
    expect(html(world(), change())).not.toMatch(/Credit (issued|applied)|[Rr]efund to you|Applied (to|from)/);
  });
  it("PDF: денег не было, кредит чужой — «Paid so far $0.00» и «Applied from another job $500.00»", () => {
    const co = change({ amountCents: 10_000 });
    const h = html(world({ jobs: [job({ amountCents: 90_000 })], changeOrders: [co], invoices: [inv({ totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000 })] }), co);
    for (const line of ["Paid so far $0.00", "Applied from another job $500.00", "Left to pay $400.00"]) expect(h).toContain(line);
  });
});

describe("unit:creditRemaining5093 — offline and whole dollars", () => {
  it("С33. ДАНО минус $200 одобрен без сети, ноты с сервера ещё нет, итоговый $1,000 оплачен. ТОГДА те же цифры, что и после синхронизации", () => {
    const co = change({ amountCents: -20_000 });
    const off = world({ jobs: [job({ amountCents: 80_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [co] });
    const synced = { ...off, creditNotes: [note({ amountCents: 20_000 })] } as DB;
    expect(everywhere(off, co)).toEqual({ contract: 80_000, paid: 100_000, credit: -20_000, remaining: 0, due: 20_000 });
    expect(everywhere(off, co)).toEqual(everywhere(synced, co));
    // «how the difference is paid» says the same: as credit, only the number is not known yet
    expect(changeOrderJobTotal(off, co, en, "office", TODAY)!.way).toMatchObject({ kind: "credit" });
  });
  /** the same approval with no note from the server yet: only the job's sum and the final's change on the phone (the store in the cloud) */
  const waitOf = (o: Partial<ChangeOrder>) => change({ status: "sent", approvedAt: undefined, ...o });
  const payOf = (db: DB, co: ChangeOrder) => changeOrderJobTotal(db, co, en, "office", TODAY)!.pay!;
  it("С37. ДАНО $1,000 в пути, минус $200. ТОГДА ждёт = одобрено без ноты = с нотой: кредит −$200, остаток $1,000, причитается $200, «кредитом»", () => {
    const fin = inv({ kind: "final", totalCents: 100_000, paidCents: 0 });
    const pendingPayments = [{ id: "p", invoiceId: "i1", amountCents: 100_000 }] as DB["pendingPayments"];
    const wait = waitOf({ amountCents: -20_000 });
    const co = change({ amountCents: -20_000 });
    const off = world({ jobs: [job({ amountCents: 80_000 })], invoices: [fin], pendingPayments, changeOrders: [co] });
    const want = { paidCents: 0, creditCents: -20_000, leftCents: 100_000, creditDueCents: 20_000 };
    expect(payOf(off, co)).toMatchObject(want);
    expect(payOf(world({ jobs: [job({ amountCents: 100_000 })], invoices: [fin], pendingPayments, changeOrders: [wait] }), wait)).toMatchObject(want);
    expect(payOf({ ...off, creditNotes: [note({ amountCents: 20_000 })] } as DB, co)).toMatchObject(want);
    expect(changeOrderJobTotal(off, co, en, "office", TODAY)!.way).toMatchObject({ kind: "credit" });
    everywhere(off, co);
  });
  it("С38. ДАНО оплачено $1,000, без сети одобрены −$200, потом −$100. ТОГДА у второго причитается $100 (не $300), и сказано «за эти доп. работы»; у ждущего второго — то же", () => {
    const fin = inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 });
    const one = change({ amountCents: -20_000 });
    const two = change({ id: "co2", seq: 2, amountCents: -10_000, approvedAt: "2026-11-21T00:00:00Z" });
    const want = { paidCents: 100_000, creditCents: -30_000, leftCents: 0, creditDueCents: 10_000, earlierCredit: true, next: false };
    const off = world({ jobs: [job({ amountCents: 70_000 })], invoices: [fin], changeOrders: [one, two] });
    expect(payOf(off, two)).toEqual({ ...want, back: { returnedCents: 0, sentCents: 0, outCents: 0, inCents: 0, openCents: 30_000, next: false } });
    everywhere(off, two);
    // the first one's page says «as credit» too
    expect(changeOrderJobTotal(off, one, en, "office", TODAY)!.way).toMatchObject({ kind: "credit" });
    const wait = waitOf({ id: "co2", seq: 2, amountCents: -10_000 });
    expect(payOf(world({ jobs: [job({ amountCents: 80_000 })], invoices: [fin], changeOrders: [one, wait] }), wait)).toEqual({ ...want, back: { returnedCents: 0, sentCents: 0, outCents: 0, inCents: 0, openCents: 30_000, next: false } });
  });
  it("С42. минус $200 и потом плюс $200 без сети, итоговый $1,000 оплачен раньше: кредит −$200 и остаток $200 — счёт плюса тоже в пути", () => {
    const fin = inv({ kind: "final", totalCents: 100_000, paidCents: 100_000, paidAt: "2026-11-10T00:00:00Z" });
    const plus = change({ id: "co2", seq: 2, amountCents: 20_000, approvedAt: "2026-11-21T00:00:00Z" });
    const off = world({ jobs: [job({ amountCents: 100_000 })], invoices: [fin], changeOrders: [change({ amountCents: -20_000 }), plus] });
    expect(payOf(off, plus)).toEqual({ paidCents: 100_000, creditCents: -20_000, leftCents: 20_000, creditDueCents: 0, earlierCredit: true, next: false, back: { returnedCents: 0, sentCents: 0, outCents: 0, inCents: 0, openCents: 20_000, next: false } });
    // С42: the minus' own card: as credit, not «taken off what is not billed yet»
    expect(changeOrderJobTotal(off, off.changeOrders![0]!, en, "office", TODAY)!.way).toMatchObject({ kind: "credit" });
    expect(jobFigures(off.jobs[0]!, off)).toMatchObject({ credit: -20_000, remaining: 20_000, coming: 20_000 });
  });
  it("С41. ДАНО итоговый $1,000 оплачен; КОГДА без сети −$200, +$200, −$100; ТОГДА как после синхронизации: выдан $200, остаток $100, у последнего причитается 0 (его $100 гасят счёт плюса)", () => {
    const fin = inv({ kind: "final", totalCents: 100_000, paidCents: 100_000, paidAt: "2026-11-10T00:00:00Z" });
    const cos = [change({ amountCents: -20_000 }), change({ id: "co2", seq: 2, amountCents: 20_000, approvedAt: "2026-11-21T00:00:00Z" }), change({ id: "co3", seq: 3, amountCents: -10_000, approvedAt: "2026-11-22T00:00:00Z" })];
    const off = world({ jobs: [job({ amountCents: 90_000 })], invoices: [fin], changeOrders: cos });
    const synced = {
      ...off,
      invoices: [fin, inv({ id: "i2", totalCents: 20_000, paidCents: 10_000, creditedCents: 10_000 })],
      changeOrders: [cos[0]!, { ...cos[1]!, billedInvoiceId: "i2" }, cos[2]!],
      creditNotes: [note({ amountCents: 20_000 }), note({ id: "n3", changeOrderId: "co3", amountCents: 10_000, appliedCents: 10_000 })],
    } as DB;
    const want = { paidCents: 100_000, creditCents: -20_000, leftCents: 10_000, creditDueCents: 0, earlierCredit: true };
    expect(payOf(synced, cos[2]!)).toMatchObject(want);
    expect(payOf(off, cos[2]!)).toMatchObject(want);
    // the same third one while it waits
    const wait = { ...cos[2]!, status: "sent" as const, approvedAt: undefined };
    expect(payOf({ ...off, jobs: [job({ amountCents: 100_000 })], changeOrders: [cos[0]!, cos[1]!, wait] } as DB, wait)).toMatchObject(want);
  });
  it("С43. сумма ниже пола, а одобренного минуса без ноты нет — недостающей ноты нет, «причитается» $0", () => {
    const low = { jobs: [job({ amountCents: 80_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 0 })], pendingPayments: [{ id: "p", invoiceId: "i1", amountCents: 100_000 }] as DB["pendingPayments"] };
    expect(missingCredit(world({ ...low, changeOrders: [] }), low.jobs[0]!)).toMatchObject({ noteCents: 0, appliedCents: 0 });
    expect(missingCredit(world({ ...low, changeOrders: [change({ amountCents: 5_000 })] }), low.jobs[0]!).noteCents).toBe(0);
    expect(jobFigures(low.jobs[0]!, world({ ...low, changeOrders: [] }))).toMatchObject({ credit: 0, remaining: 80_000 });
  });
  it("С44. мастер кредит-нот не читает — денег работы не видит (ни выписки, ни сумм доп. работ); продавец — на чужой сделке; офис видит", () => {
    const d = world({ creditNotes: [] });
    expect(seesJobMoney(d, "tech", "j1")).toBe(false);
    for (const role of ["director", "dispatcher", "sales"] as const) expect(seesJobMoney(d, role, "j1")).toBe(true);
    expect(seesJobMoney({ ...d, jobs: [job({ moneyHidden: true })] }, "sales", "j1")).toBe(false);
  });
  it("слово по действию: выдан «+», зачтён «−»; ждущие доп. работы — «если согласуете» / «если согласуют», пока кредита ещё нет", () => {
    const wait = waitOf({ amountCents: -20_000 });
    const db = world({ jobs: [job({ amountCents: 100_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [wait] });
    const v = changeOrderJobTotal(db, wait, en, "client", TODAY)!;
    expect([creditRows(v, "client"), creditRows(v, "office")].map((r) => r.map((x) => [en(x.word), x.cents]))).toEqual([[["Credit if you approve", -20_000]], [["Credit if approved", -20_000]]]);
    expect(html(db, wait)).toContain("Left to refund to you, if approved $200.00");
    // a plus that waits next to an issued note: that credit is issued already
    const plus = waitOf({ id: "co2", seq: 2, amountCents: 5_000 });
    expect(creditRows(changeOrderJobTotal(world({ creditNotes: [note()], changeOrders: [change(), plus] }), plus, en, "client", TODAY)!, "client").map((x) => en(x.word))).toEqual(["Credit issued"]);
    expect([creditText(-50_000, (c) => `$${c / 100}`), creditText(50_000, (c) => `$${c / 100}`)]).toEqual(["+$500", "−$500"]);
  });
  it("С46. ДАНО нота $500 уже выдана, ждёт второй минус. КОГДА клиент открывает его. ТОГДА «выдан +$500» отдельно, «если согласуете» — только новое", () => {
    const wait = waitOf({ id: "co2", seq: 2, amountCents: -90_000 });
    const db = world({ creditNotes: [note()], changeOrders: [change(), wait] });
    const v = changeOrderJobTotal(db, wait, en, "client", TODAY)!;
    expect(v.pay!.creditDueCents).toBeGreaterThan(0);
    const rows = creditRows(v, "client");
    expect(rows.map((x) => [en(x.word), x.cents])).toEqual([["Credit issued", -50_000], ["Credit if you approve", -v.pay!.creditDueCents]]);
    expect(rows.reduce((n, x) => n + x.cents, 0)).toBe(v.pay!.creditCents);
    expect(html(db, wait)).toContain(`Left to refund to you, if approved $${(v.pay!.back!.openCents / 100).toFixed(2)}`);
  });
  it("С47. в строке остатка слово одно — судьбу переплаты оно не угадывает: ждёт выбора, возврат в пути, зачёт в эту же работу и в чужую, чужая зачтена сюда", () => {
    const rowOf = (d: DB, reader: "office" | "client") => creditRows(changeOrderJobTotal(d, d.changeOrders![0]!, tFor("ru"), reader, TODAY)!, reader).map((x) => tFor("ru")(x.word));
    const states: Partial<DB>[] = [
      { creditNotes: [note()] },
      // all of it is told «refunded» by the server while the bank has not sent it yet
      { creditNotes: [note({ refundedCents: 50_000 })] },
      { creditNotes: [note({ refundedCents: 20_000 })] },
      { creditNotes: [note({ appliedCents: 50_000 })] },
      // one note put on this job, another waits: the balance of the two is only the second
      { creditNotes: [note({ appliedCents: 30_000 }), note({ id: "n2", changeOrderId: "x", amountCents: 10_000 })], invoices: [inv({ creditedCents: 30_000, paidCents: 300_000 })] },
      { creditNotes: [], invoices: [inv({ creditedCents: 50_000 })], changeOrders: [change({ amountCents: 10_000, billedInvoiceId: "i1" })] },
    ];
    for (const x of states) expect([rowOf(world(x), "office"), rowOf(world(x), "client")]).toEqual([["Переплата клиента"], ["Ваша переплата"]]);
  });
  it("С48. деньги через Stripe могли ещё не дойти — «Вернули / Возвращено» о них не пишем ни в документе, ни в письме (ru / en / es)", () => {
    const said = { ru: ["Отправили", /Вернули|Возвращен/], en: ["Sent", /Returned|Refunded/], es: ["Enviado", /Devuelto|Reembolsad/] } as const;
    const unknown = { ru: "Возврат", en: "Refund", es: "Reembolso" } as const;
    for (const lang of ["ru", "en", "es"] as const) {
      const paper = (n: CreditNote) => {
        const full = { ...makeSeed(), ...world({ creditNotes: [n] }) } as DB;
        return creditNoteHtml(full, n, companyForPortal(full, "Acme"), { lang }) + creditNoteMessage(n, companyForPortal(full, "Acme"), lang).text;
      };
      const sent = paper(note({ refundedCents: 50_000, refundSentCents: 50_000 }));
      expect(sent).toContain(said[lang][0]);
      expect(sent).not.toMatch(said[lang][1]);
      // not known which way it went (an older server): the neutral word
      const old = paper(note({ refundedCents: 50_000 }));
      expect(old).toContain(unknown[lang]);
      expect(old).not.toMatch(said[lang][1]);
    }
  });
  it("основатель 23.12: в русском интерфейсе нет слова «кредит» — оно читается как «дать в долг»", () => {
    expect(Object.entries(ruDict).filter(([, v]) => /кредит/iu.test(v)).map(([k]) => k)).toEqual([]);
  });
  it("С45. для всех открытых нот выбрано «в следующий счёт» — так и сказано; хоть одна ждёт выбора — «причитается»", () => {
    const auto = note({ autoCredit: true });
    expect(owedByJob(world({ creditNotes: [auto] }), job())).toEqual({ cents: 50_000, word: "c5093.next" });
    expect(owedByJob(world({ creditNotes: [auto, note({ id: "n2", changeOrderId: "x", amountCents: 100 })] }), job())).toEqual({ cents: 50_100, word: "cn.owedToClient" });
    expect(owedByJob(world({ creditNotes: [note({ refundedCents: 50_000 })] }), job()).cents).toBe(0);
    const v = changeOrderJobTotal(world({ creditNotes: [auto] }), change(), en, "office", TODAY)!;
    expect(creditDueKey({ pending: v.pending, pay: v.pay! }, "office")).toBe("c5093.next");
    expect(creditThen(v)).toBe(false);
    everywhere(world({ creditNotes: [auto] }), change());
  });
  it("С39. работа закрыта: ждущий минус уже не одобрить — «причитается, если согласуют» не обещаем", () => {
    const wait = waitOf({ amountCents: -20_000 });
    const of = (o: Partial<Job>) => changeOrderJobTotal(world({ jobs: [job({ amountCents: 100_000, status: "done", ...o })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [wait] }), wait, en, "office", TODAY)!;
    const v = of({ closed: true });
    expect(v.pay).toBeUndefined();
    expect(v.way).toBeNull();
    // #5522, #3860: a completed one can still be approved — what the client would be owed is said
    expect(of({}).pay).toMatchObject({ creditDueCents: 20_000, leftCents: 0 });
  });
  it("С40. остаток и «причитается» вместе — в PDF одна строка о кредите; без остатка её нет", () => {
    const line = "The company will refund the credit or apply it to an invoice";
    const full = (db: DB, co: ChangeOrder) => { const x = { ...makeSeed(), ...db } as DB; return changeOrderHtml(x, co, companyForPortal(x, "Acme"), { lang: "en" }); };
    expect(full(world({ creditNotes: [note()] }), change())).toContain(line);
    const co = change({ amountCents: -20_000 });
    expect(full(world({ jobs: [job({ amountCents: 80_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], creditNotes: [note({ amountCents: 20_000 })], changeOrders: [co] }), co)).not.toContain(line);
  });
  it("С53. #5161: что стало с деньгами — своими словами: вернули, зачли в другой счёт, пришло с другой работы, осталось вернуть; нота в этой же работе строки не даёт", () => {
    const rows = (o: Partial<DB>, reader: "office" | "client" = "office") => {
      const d = world(o);
      return payRows(changeOrderJobTotal(d, d.changeOrders![0]!, tFor("ru"), reader, TODAY)!, reader, (c) => `$${c / 100}`).map((x) => `${tFor("ru")(x.word)} ${x.text}`);
    };
    expect(rows({ creditNotes: [note({ refundedCents: 50_000 })] })).toEqual(["Возврат клиенту $500", "Осталось оплатить $800"]);
    expect(rows({ creditNotes: [note({ refundedCents: 50_000 })] }, "client")).toEqual(["Возврат вам $500", "Осталось оплатить $800"]);
    // the approved picture of #5161: $600, paid $1,000, $150 given back — $250 left to give back, and no «$0 left to pay» beside it
    const cut = { jobs: [job({ amountCents: 60_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [change({ amountCents: -40_000 })] };
    expect(rows({ ...cut, creditNotes: [note({ amountCents: 40_000, refundedCents: 15_000 })] })).toEqual(["Возврат клиенту $150", "Осталось вернуть $250"]);
    // not given back yet, and a new invoice waits (until the deduction of #5161 part 4): both are said
    expect(rows({ creditNotes: [note({ refundedCents: 20_000 })] })).toEqual(["Возврат клиенту $200", "Осталось оплатить $800", "Осталось вернуть $300"]);
    const i2 = (o: Partial<Invoice>) => inv({ id: "i2", totalCents: 50_000, paidCents: 50_000, creditedCents: 50_000, ...o });
    expect(rows({ creditNotes: [note({ appliedCents: 50_000 })], invoices: [inv(), i2({ kind: "standalone" })] })).toEqual(["Зачли в другой счёт $500", "Осталось оплатить $800"]);
    const app = (o: Partial<CreditApplication> = {}) => ({ id: "a1", creditNoteId: "n1", invoiceId: "i2", amountCents: 50_000, createdAt: "", ...o }) as CreditApplication;
    expect(rows({ creditNotes: [note({ appliedCents: 50_000 })], creditApplications: [app()], invoices: [inv(), i2({})] })).toEqual(["Осталось оплатить $300"]);
    // credits both ways never cancel out in words: $300 of this note went to another job, $100 came from one
    const other = i2({ id: "x", jobId: "j9", creditedCents: 30_000 });
    const both = { creditNotes: [note({ amountCents: 30_000, appliedCents: 30_000 })], invoices: [inv(), i2({ totalCents: 10_000, paidCents: 10_000, creditedCents: 10_000 }), other] };
    const apps = [app({ invoiceId: "x", amountCents: 30_000 }), app({ id: "a2", creditNoteId: "n9", amountCents: 10_000 })];
    expect(rows({ ...both, creditApplications: apps })).toEqual(["Зачли в другой счёт $300", "Зачли с другой работы $100", "Осталось оплатить $500"]);
    // the rows that say which are not here — the neutral line, no guess
    expect(rows(both)).toEqual(["Переплата клиента +$200", "Осталось оплатить $500"]);
    expect(rows({ creditNotes: [], invoices: [i2({})], jobs: [job({ amountCents: 90_000 })], changeOrders: [change({ amountCents: 10_000, billedInvoiceId: "i2" })] })).toEqual(["Зачли с другой работы $500", "Осталось оплатить $400"]);
  });
  it("С55. #5161: все открытые ноты «в следующий счёт» — так и сказано, без «вернут или зачтут»; хоть одна ждёт — «осталось вернуть»", () => {
    const two = change({ id: "co2", seq: 2, amountCents: -10_000, approvedAt: "2026-11-21T00:00:00Z" });
    const d = (second: boolean) => world({ jobs: [job({ amountCents: 70_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [change({ amountCents: -20_000 }), two], creditNotes: [note({ amountCents: 20_000, autoCredit: true }), note({ id: "n2", changeOrderId: "co2", amountCents: 10_000, autoCredit: second })] });
    const last = (x: DB) => { const v = changeOrderJobTotal(x, two, tFor("ru"), "office", TODAY)!; return [payRows(v, "office", (c) => `$${c / 100}`).map((q) => `${tFor("ru")(q.word)} ${q.text}`).at(-1), creditThen(v)]; };
    expect(last(d(true))).toEqual(["Зачтём в следующий счёт $300", false]);
    expect(owedByJob(d(true), d(true).jobs[0]!)).toEqual({ cents: 30_000, word: "c5093.next" });
    expect(last(d(false))[0]).toBe("Осталось вернуть $300");
  });
  it("С56. #5161: нота сама погасит неоплаченный этап — клиенту не обещан возврат, которого не будет (ru / en / es)", () => {
    const wait = waitOf({ amountCents: -40_000 });
    const d = world({ jobs: [job({ amountCents: 100_000 })], invoices: [inv({ totalCents: 100_000, paidCents: 0 })], changeOrders: [wait] });
    const v = changeOrderJobTotal(d, wait, en, "client", TODAY)!;
    expect(v.pay).toMatchObject({ leftCents: 60_000, creditDueCents: 0 });
    expect(payRows(v, "client", (c) => `$${c / 100}`).some((x) => x.key === "due")).toBe(false);
    expect(v.way!.kind).toBe("credit");
    expect((["ru", "en", "es"] as const).map((l) => payWayText(v.way!, tFor(l), "", "client"))).toEqual([
      "Если согласуете, разница будет учтена вычетом из счетов или возвратом вам",
      "If approved, the difference is paid: taken off your invoices or refunded to you",
      "Si lo aprueba, la diferencia se paga: se descuenta de sus facturas o se le reembolsa",
    ]);
  });
  it("С57. #5161: короткая сводка складывается и в целых долларах: части не сходятся — показаны центы; сходятся — доллары", () => {
    const cut = (returned: number) => world({ jobs: [job({ amountCents: 60_000 })], invoices: [inv({ kind: "final", totalCents: 100_000, paidCents: 100_000 })], changeOrders: [change({ amountCents: -40_000 })], creditNotes: [note({ amountCents: 40_000, refundedCents: returned })] });
    const said = (d: DB) => { const j = d.jobs[0]!; const w = wholeFigures(jobFigures(j, d)!, moneyBack(d, j)); return [w.exact, creditAside(d, j, w.credit, tFor("ru"), (c) => `$${(c / 100).toFixed(w.exact ? 2 : 0)}`)]; };
    // $600 − $1,000 + $151 = −$249, not −$250: to the cent
    expect(said(cut(15_050))).toEqual([true, ["Возврат клиенту $150.50"]]);
    expect(said(cut(15_000))).toEqual([false, ["Возврат клиенту $150"]]);
    // nothing given back yet: no line, the summary itself says «осталось вернуть»
    expect(said(cut(0))).toEqual([false, []]);
  });
  it("С54. #5161: цифры не объяснить нотами (оплачено больше цены, ноты нет) — слов «вернули / зачли» нет", () => {
    const d = world({ creditNotes: [], changeOrders: [], jobs: [job({ amountCents: 200_000 })] });
    expect(moneyBack(d, d.jobs[0]!)).toBeNull();
  });
  it("С34. ДАНО $100.49 · оплачено $100.50 · кредит −$1.49. ТОГДА не «Остаток $0»: цифры с центами и складываются", () => {
    const f = jobFigures(job({ amountCents: 10_049 }), world({ changeOrders: [], invoices: [inv({ totalCents: 10_050, paidCents: 10_050 })], creditNotes: [note({ amountCents: 149 })] }))!;
    expect(wholeFigures(f)).toEqual({ contract: 10_049, paid: 10_050, credit: -149, remaining: 148, exact: true });
  });
  it("С35. целые доллары с кредитом: складываются; остаток не $0, когда он есть, и $0, когда его нет; кредит не пропадает", () => {
    for (const contract of [10_049, 10_050, 33_333, 100_001])
      for (let paid = 0; paid < contract + 9_000; paid += 77)
        for (const credit of [-50_050, -9_049, -149, -30, 30, 149, 4_999]) {
          const remaining = contract - paid - credit;
          if (remaining < 0) continue;
          const w = wholeFigures({ contract, paid, credit, remaining });
          expect(w.contract - w.paid - w.credit).toBe(w.remaining);
          expect(w.remaining === 0).toBe(remaining === 0);
          expect(w.credit).not.toBe(0);
          if (!w.exact) for (const x of [w.contract, w.paid, w.credit, w.remaining]) expect(Math.abs(x % 100)).toBe(0);
        }
  });
});

/* ---------- a random walk over the app's own functions: invoices, payments, a payment on its way, change orders, credit, refund ---------- */
describe("unit:creditRemaining5093 — a random walk", () => {
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let q = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (n: number) => Math.floor(rnd() * n);
  let n = 0;
  const id = (p: string) => p + ++n;
  /** each payment and approval a minute after the last */
  let tick = 0;
  const clock = () => new Date(Date.UTC(2026, 9, 1) + ++tick * 60_000).toISOString();
  const WHO = { mode: "demo" as const, appRole: "director" };
  type W = { [K in "jobs" | "invoices" | "payments" | "pendingPayments" | "creditNotes" | "creditApplications" | "changeOrders"]-?: NonNullable<DB[K]> } & DB;
  const pendingOf = (db: W, invoiceId: string) => sum(db.pendingPayments.filter((p) => p.invoiceId === invoiceId).map((p) => p.amountCents));
  const pay = (db: W, i: Invoice, cents: number) => {
    i.paidCents += cents;
    if (i.paidCents >= i.totalCents) i.paidAt = clock();
    db.payments.push({ id: id("p"), invoiceId: i.id, customerId: "c", amountCents: cents, ...((n * 7919) % 101 < 50 ? { method: "card", reference: `pi_${n}` } : { method: "cash" }), at: "x" } as W["payments"][number]);
  };
  /** what the store's approval does with the money (store.approveChangeOrder) — `co` becomes approved */
  function approve(db: W, co: ChangeOrder): boolean {
    const j = db.jobs.find((x) => x.id === co.jobId)!;
    const list = coBillInvoices(db, j.id, TODAY).map((i) => ({ ...i, pendingCents: pendingOf(db, i.id) }));
    const m = approveChangeOrderCredit(j.amountCents, list, co.amountCents, jobCreditCents(db, j.id));
    if (!m.ok) return false;
    j.amountCents = m.contractCents;
    if (m.bill.kind === "final") db.invoices.find((i) => i.jobId === j.id && i.kind === "final")!.totalCents = m.bill.totalCents;
    const made = m.bill.kind === "new" ? id("i") : undefined;
    if (m.bill.kind === "new") db.invoices.push(inv({ id: made!, jobId: j.id, totalCents: m.bill.totalCents, paidCents: 0 }));
    if (m.creditCents > 0) {
      db.creditNotes.push(note({ id: id("n"), jobId: j.id, changeOrderId: co.id, amountCents: m.creditCents, appliedCents: sum(m.autoApplied.map((a) => a.cents)) }));
      for (const a of m.autoApplied) {
        const i = db.invoices.find((x) => x.id === list[a.index]!.id)!;
        i.paidCents += a.cents;
        i.creditedCents = (i.creditedCents ?? 0) + a.cents;
        // as the store and the server: each credit is a row of its own
        db.creditApplications.push({ id: id("a"), creditNoteId: db.creditNotes.at(-1)!.id, invoiceId: i.id, amountCents: a.cents, createdAt: "x" });
      }
    }
    db.changeOrders = [...db.changeOrders.filter((c) => c.id !== co.id), { ...co, status: "approved", approvedAt: clock(), ...(made ? { billedInvoiceId: made } : {}) }];
    return true;
  }
  const nextCo = (db: W, jobId: string, amountCents: number) => change({ id: id("co"), jobId, seq: db.changeOrders.filter((c) => c.jobId === jobId).length + 1, amountCents, status: "sent", approvedAt: undefined });
  function step(db: W) {
    const j = db.jobs[ri(2)]!;
    const k = ri(9);
    if (k <= 1) {
      const st = jobStatement(j, db.invoices, db.creditNotes);
      if (st.toInvoice <= 0) return;
      const all = ri(2) > 0 && st.restKind === "final";
      db.invoices.push(inv({ id: id("i"), jobId: j.id, kind: all ? "final" : "progress", totalCents: all ? st.toInvoice : 1 + ri(st.toInvoice), paidCents: 0 }));
    } else if (k === 2) {
      if (ri(3) === 0) db.invoices.push(inv({ id: id("i"), jobId: j.id, kind: "standalone", totalCents: 1 + ri(2000), paidCents: 0 }));
    } else if (k <= 4) {
      const open = db.invoices.filter((i) => i.totalCents > i.paidCents + pendingOf(db, i.id));
      if (!open.length) return;
      const i = open[ri(open.length)]!;
      const left = i.totalCents - i.paidCents - pendingOf(db, i.id);
      const cents = ri(2) ? left : 1 + ri(left);
      if (ri(4) === 0) db.pendingPayments.push({ id: id("pp"), invoiceId: i.id, amountCents: cents } as W["pendingPayments"][number]);
      else pay(db, i, cents);
    } else if (k === 5) {
      const p = db.pendingPayments.shift();
      if (p && ri(3)) pay(db, db.invoices.find((x) => x.id === p.invoiceId)!, p.amountCents);
    } else if (k === 6) approve(db, nextCo(db, j.id, ri(3) ? -(1 + ri(3000)) : 1 + ri(2000)));
    else {
      const cn = db.creditNotes.find((x) => x.status === "open");
      if (!cn) return;
      if (k === 7) {
        const to = creditApplyTargets(db, cn);
        if (!to.length) return;
        const x = to[ri(to.length)]!;
        const r = applyCreditToInvoice(db, cn.id, x.invoice.id, 1 + ri(x.maxCents), WHO, id("a"), "x");
        if (r.ok) Object.assign(db, r);
      } else {
        const from = creditRefundSources(db, cn);
        if (!from.length) return;
        const x = from[ri(from.length)]!;
        const r = applyCreditRefund(db, cn.id, x.payment.id, ri(2) ? x.maxCents : 1 + ri(x.maxCents), WHO);
        if (r.ok) Object.assign(db, r);
      }
    }
  }
  it("С36. каждое достижимое состояние: цифры складываются, остаток = долг + не выставлено, везде одно и то же; ждущие доп. работы обещают ровно то, что станет", () => {
    Object.assign(explained, { yes: 0, not: 0 });
    const seen = { notes: 0, foreign: 0, promised: 0, promisedCredit: 0, promisedPending: 0, offline: 0, offlineCredit: 0, offlinePlus: 0, sent: 0, handed: 0 };
    for (let r = 0; r < 10_000; r++) {
      const db = world({ jobs: [1, 2].map((k) => job({ id: `j${k}`, amountCents: 100 * (1 + ri(50)) + ri(100) })), invoices: [], changeOrders: [] }) as W;
      for (let s = 3 + ri(14); s > 0; s--) step(db);
      for (const j of db.jobs) {
        const st = jobStatement(j, db.invoices, db.creditNotes);
        const credited = sum(contractInvoices(db, j.id).map((i) => i.creditedCents ?? 0));
        expect(st.contract - st.paid - st.credit).toBe(st.remaining);
        expect(st.remaining).toBe(st.toInvoice + st.due);
        expect(st.credit).toBe(credited - jobCreditCents(db, j.id));
        // #5161: handed over + sent + credited + left = the note's sum, on its card (row by row) and by its own sums
        for (const x of db.creditNotes.filter((c) => c.jobId === j.id)) {
          const m = noteMoves(db, x);
          expect(m.refunds.every((row) => row.kind === "refund")).toBe(true);
          expect(sum(m.refunds.map((row) => row.amountCents)) + sum(m.applied.map((row) => row.amountCents)) + creditLeft(x)).toBe(x.amountCents);
          const lines = backRows(noteBack(x), "office");
          expect(sum(lines.map((l) => l.cents)) + x.appliedCents + creditLeft(x)).toBe(x.amountCents);
          const sent = sum(m.refunds.map((row) => (row.kind === "refund" && row.sent ? row.amountCents : 0)));
          expect(sent).toBe(x.refundSentCents ?? 0);
          if (sent > 0) seen.sent++;
          if (x.refundedCents > sent) seen.handed++;
        }
        if (st.credit < 0) seen.notes++;
        if (st.credit > 0) seen.foreign++;
        const last = db.changeOrders.filter((c) => c.jobId === j.id).sort((a, b) => a.seq! - b.seq!).at(-1);
        if (last && j.amountCents > 0) {
          const own = db.creditNotes.find((x) => x.changeOrderId === last.id);
          expect(everywhere(db, last).due).toBe(own ? creditLeft(own) : 0);
        }
        const wait = nextCo(db, j.id, ri(4) ? -(1 + ri(2500)) : 1 + ri(1500));
        const before = { ...db, changeOrders: [...db.changeOrders, wait] } as W;
        const after = structuredClone(before);
        if (!approve(after, wait)) continue;
        const promised = everywhere(before, wait, true);
        const became = changeOrderJobTotal(after, after.changeOrders.find((c) => c.id === wait.id)!, en, "office", TODAY)!.pay!;
        expect({ paidCents: promised.paid, creditCents: promised.credit, leftCents: promised.remaining, creditDueCents: promised.due }).toEqual({ paidCents: became.paidCents, creditCents: became.creditCents, leftCents: became.leftCents, creditDueCents: became.creditDueCents });
        seen.promised++;
        // С37, С38: the same approvals offline (1–3 minuses in a row, no note yet) say what the synced ones do
        const fin0 = before.invoices.find((i) => i.jobId === j.id && i.kind === "final");
        // with pluses only where the phone can tell them: the final paid in full by money (else — the limit of spec 82 §15.9а)
        const any = !!fin0?.paidAt && fin0.paidCents >= fin0.totalCents;
        if (wait.amountCents < 0 || any) {
          const synced = structuredClone(before);
          const off = structuredClone(before);
          let co = wait;
          for (let q = ri(4); ; q--) {
            const a = approve(synced, co);
            if (!a) break;
            const sj = synced.jobs.find((x) => x.id === j.id)!;
            // a job of $0 shows no figures in its head (its own task)
            if (sj.amountCents <= 0) break;
            const oj = off.jobs.find((x) => x.id === j.id)!;
            oj.amountCents = sj.amountCents;
            const fin = off.invoices.find((i) => i.jobId === j.id && i.kind === "final");
            if (fin) fin.totalCents = synced.invoices.find((i) => i.id === fin.id)!.totalCents;
            off.changeOrders = [...off.changeOrders.filter((c) => c.id !== co.id), { ...synced.changeOrders.find((c) => c.id === co.id)!, billedInvoiceId: undefined }];
            const mine = off.changeOrders.find((c) => c.id === co.id)!;
            const o = everywhere(off, mine, false, !any);
            const s = everywhere(synced, mine);
            expect(o).toEqual(s);
            seen.offline++;
            if (any && off.changeOrders.some((c) => c.amountCents > 0 && !c.billedInvoiceId) && o.credit < 0) seen.offlinePlus++;
            if (o.due > 0) seen.offlineCredit++;
            if (q <= 0) break;
            const next = nextCo(synced, j.id, any && ri(2) ? 1 + ri(1500) : -(1 + ri(1500)));
            if (sj.amountCents + next.amountCents < 0) break;
            const b = everywhere({ ...off, changeOrders: [...off.changeOrders, next] } as W, next, true, !any);
            const c = everywhere({ ...synced, changeOrders: [...synced.changeOrders, next] } as W, next, true);
            expect(b).toEqual(c);
            co = next;
          }
        }
        if (promised.due > 0) seen.promisedCredit++;
        if (promised.due > 0 && contractInvoices(db, j.id).some((i) => pendingOf(db, i.id) > 0)) seen.promisedPending++;
      }
    }
    // the walk did reach what it is for
    for (const [k, v] of Object.entries(seen)) expect(v, k).toBeGreaterThan(30);
    // #5161: the credit is explained by its fate in these states, not passed by on the neutral line
    expect(explained.yes).toBeGreaterThan(1_000);
    expect(explained.not).toBe(0);
  }, 120_000);
});
