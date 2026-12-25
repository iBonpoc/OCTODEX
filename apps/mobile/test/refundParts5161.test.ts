/**
 * unit:refundParts5161 — #5161 part 3 (spec 82 §15.9а, С58–С66): a refund given back in parts. «Handed over» and «sent to the card or
 * account» are said only when the phone knows them; the lines add up to the note's sum; a server without the new columns or keys — the old
 * common line.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { companyForPortal } from "../src/cloud/portal";
import { fromServer, jobTotalFrom, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { creditNoteFromRow, creditRefundsFromRows, withRefundParts } from "../src/cloud/repo";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditApplication, CreditNote, CreditRefund, DB, Invoice, Job } from "../src/data/types";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { changeOrderJobTotal, creditThen, creditThenKey, payRows } from "../src/features/changeOrder/jobTotal";
import { backRows, moneyBack, noteBack } from "../src/features/contractKind";
import { wholeFigures } from "../src/features/client/nextStep";
import { changeOrderHtml, creditNoteHtml, creditNoteMessage } from "../src/features/docPdf";
import { applyCreditRefund, creditChip, creditChoiceOf, creditLastMove, creditState, noteMoves, setPayBack } from "../src/features/payments/creditNote";
import { buildAttention } from "../src/features/attention";
import { tFor } from "../src/i18n/translate";

const ru = tFor("ru");
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const sum = (x: { cents?: number; amountCents?: number }[]) => x.reduce((a, b) => a + (b.cents ?? b.amountCents ?? 0), 0);

const job = { id: "j1", customerId: "c", title: "Bathroom", status: "scheduled", amountCents: 70_000 } as Job;
const inv = (o: Partial<Invoice> = {}) => ({ id: "i1", number: "INV-0001", jobId: "j1", customerId: "c", kind: "final", totalCents: 100_000, paidCents: 100_000, dueDate: "2099-01-01", sentAt: "2026-11-01T00:00:00Z", ...o }) as Invoice;
const note = (o: Partial<CreditNote> = {}): CreditNote =>
  ({ id: "n1", number: "CN-0091", customerId: "c", jobId: "j1", changeOrderId: "co1", amountCents: 30_000, taxCents: 0, refundedCents: 15_000, refundSentCents: 12_000, payBack: false, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-18T00:00:00Z", ...o });
const refunds: CreditRefund[] = [
  { id: "r1", creditNoteId: "n1", amountCents: 3_000, method: "cash", sent: false, at: "2026-12-18T01:00:00Z", createdBy: "u1" },
  { id: "r2", creditNoteId: "n1", amountCents: 12_000, method: "card", sent: true, at: "2026-12-18T02:00:00Z" },
];
const co = { id: "co1", jobId: "j1", seq: 1, number: "CO-0001", lines: [], amountCents: -30_000, taxCents: 0, status: "approved", approvedAt: "2026-12-18T00:00:00Z" } as unknown as ChangeOrder;
const world = (o: Partial<DB> = {}): DB =>
  ({ jobs: [job], customers: [{ id: "c", name: "Sarah" }], contacts: [], estimates: [], invoices: [inv()], payments: [], pendingPayments: [], creditNotes: [note()], creditApplications: [], creditRefunds: refunds, changeOrders: [co], ...o }) as unknown as DB;

describe("unit:refundParts5161 — one rule of the words", () => {
  it("С58. ДАНО вернуть $300: $30 отдали, $120 отправили. ТОГДА строки «отдали · отправили», вместе с остатком $150 — сумма ноты", () => {
    const b = moneyBack(world(), job)!;
    expect(backRows(b, "office")).toEqual([{ word: "c5161.gave.office", cents: 3_000 }, { word: "c5161.sent.office", cents: 12_000 }]);
    expect(backRows(b, "client").map((x) => x.word)).toEqual(["c5161.gave.client", "c5161.sent.client"]);
    expect(sum(backRows(b, "office")) + b.openCents).toBe(30_000);
    expect([ru("c5161.gave.office"), ru("c5161.sent.office"), ru("c5161.gave.client"), ru("c5161.sent.client")]).toEqual(["Отдали клиенту", "Отправили на карту или счёт", "Вернули вам", "Отправили вам на карту или счёт"]);
  });
  it("С59. ДАНО хоть у одной ноты с возвратом не известно, что ушло через Stripe. ТОГДА прежняя общая строка", () => {
    const db = world({ creditNotes: [note(), note({ id: "n2", changeOrderId: "co2", amountCents: 1_000, refundedCents: 1_000, refundSentCents: undefined, status: "closed" })], jobs: [{ ...job, amountCents: 69_000 }] });
    expect(backRows(moneyBack(db, db.jobs[0]!)!, "office")).toEqual([{ word: "c5161.back.office", cents: 16_000 }]);
    // a note without any refund takes nothing from what is known
    const ok = world({ creditNotes: [note(), note({ id: "n2", changeOrderId: "co2", amountCents: 1_000, refundedCents: 0, refundSentCents: undefined })], jobs: [{ ...job, amountCents: 69_000 }] });
    expect(backRows(moneyBack(ok, ok.jobs[0]!)!, "office").map((x) => x.word)).toEqual(["c5161.gave.office", "c5161.sent.office"]);
  });
  it("С60. ДАНО в целых долларах части отданного и отправленного не складываются. ТОГДА все цифры с центами", () => {
    const db = world({ creditNotes: [note({ amountCents: 30_000, refundedCents: 10_100, refundSentCents: 5_050 })] });
    const b = moneyBack(db, job)!;
    expect(wholeFigures({ contract: 70_000, paid: 100_000, credit: -30_000, remaining: 0 }, b).exact).toBe(true);
  });
});

describe("unit:refundParts5161 — the note's card", () => {
  it("С61. строки карточки — каждый возврат и каждый зачёт, вместе с остатком они дают «Надо вернуть»", () => {
    const apps: CreditApplication[] = [{ id: "a1", creditNoteId: "n1", invoiceId: "i2", amountCents: 5_000, createdAt: "2026-12-19T00:00:00Z" }];
    const n = note({ appliedCents: 5_000 });
    const m = noteMoves({ creditRefunds: refunds, creditApplications: apps }, n);
    expect(m.refunds.map((x) => [x.kind, x.amountCents])).toEqual([["refund", 3_000], ["refund", 12_000]]);
    expect(m.applied.map((x) => [x.invoiceId, x.amountCents])).toEqual([["i2", 5_000]]);
    expect(sum(m.refunds) + sum(m.applied) + 10_000).toBe(n.amountCents);
  });
  it("С62. ДАНО строк возвратов нет или они не дают суммы ноты. ТОГДА строки по суммам ноты", () => {
    for (const creditRefunds of [undefined, [], [refunds[0]!]]) {
      const m = noteMoves({ creditRefunds, creditApplications: [] }, note({ appliedCents: 1_000 }));
      expect(m.refunds).toEqual([{ kind: "sum", word: "c5161.gave.office", amountCents: 3_000 }, { kind: "sum", word: "c5161.sent.office", amountCents: 12_000 }]);
      expect(m.applied).toEqual([{ amountCents: 1_000 }]);
    }
    expect(noteMoves({}, note({ refundSentCents: undefined })).refunds).toEqual([{ kind: "sum", word: "c5161.back.office", amountCents: 15_000 }]);
    expect(noteBack(note({ appliedCents: 1_000 })).openCents).toBe(14_000);
  });
  it("С63. статус открытой ноты: не прошёл → «в следующий счёт» → «вернём деньгами» → «ждёт выбора»", () => {
    expect(creditChip(note({ payBack: true }), true)).toEqual({ name: "bad", label: "cn.st.failedHead" });
    expect(creditChip(note({ autoCredit: true }), false).label).toBe("c5161.st.next");
    expect(creditChip(note({ payBack: true }), false)).toEqual({ name: "warn", label: "c5161.st.payBack" });
    expect(ru("c5161.st.payBack")).toBe("Ждёт возврата");
    expect(creditChip(note({ status: "closed", refundedCents: 0, appliedCents: 30_000 }), false)).toEqual({ name: "ok", label: "c5161.st.applied" });
    expect(creditChip(note(), false).label).toBe("cn.st.waiting");
    expect(creditChip(note({ status: "closed", payBack: true }), false)).toEqual({ name: "ok", label: "cn.st.closed" });
  });
});

describe("unit:refundParts5161 — the cloud's rows", () => {
  const row = { id: "n1", amount_cents: 30_000, refunded_cents: 15_000, status: "open" };
  it("С64. ДАНО сервер без новых колонок. ТОГДА ноты загружены, «не знаем» — не 0", () => {
    const notes = [creditNoteFromRow(row)];
    const old = withRefundParts(notes, []);
    expect(old[0]!.refundSentCents).toBeUndefined();
    expect(old[0]!.payBack).toBeUndefined();
    expect(withRefundParts(notes, [{ id: "n1", refunded_cents: 15_000, refund_sent_cents: 12_000, pay_back: true }])[0]).toMatchObject({ refundSentCents: 12_000, payBack: true });
    // п.13: the second read saw another refunded sum (a refund came between the two) — what went by Stripe is not known
    const moved = withRefundParts(notes, [{ id: "n1", refunded_cents: 20_000, refund_sent_cents: 17_000, pay_back: false }])[0]!;
    expect([moved.refundSentCents, moved.payBack]).toEqual([undefined, false]);
  });
  it("строки возвратов: по нотам, только pending и succeeded; «sent» — платёж взял Stripe (по сырым строкам, и возвращённый целиком)", () => {
    const pays = [{ id: "p1", method: "card", reference: "pi_abc", status: "refunded" }, { id: "p2", method: "card", reference: "slip 7" }, { id: "p3", method: "ach", reference: "pi_def" }];
    const r = (id: string, payment_id: string, o: object = {}) => ({ id, payment_id, amount_cents: 100, status: "succeeded", method: "card", credit_note_id: "n1", created_at: "2026-12-18T00:00:00Z", created_by: "u1", ...o });
    const got = creditRefundsFromRows([r("r1", "p1"), r("r2", "p2"), r("r3", "p3", { method: "ach", status: "pending" }), r("r4", "p1", { status: "failed" }), r("r5", "p1", { credit_note_id: null }), r("r6", "gone")], pays);
    expect(got.map((x) => [x.id, x.sent, x.method])).toEqual([["r1", true, "card"], ["r2", false, "card"], ["r3", true, "ach"]]);
    expect(got[0]).toMatchObject({ creditNoteId: "n1", amountCents: 100, createdBy: "u1" });
  });
});

describe("unit:refundParts5161 — the client's page /p/", () => {
  const jt = (o: object = {}) => ({ contract_total_cents: 60_000, this_seq: 2, change_orders: [{ seq: 1, cents: -30_000 }, { seq: 2, cents: -10_000 }], invoices: [{ number: "INV-0001", kind: "final", total_cents: 100_000, paid_cents: 100_000, sent: true }], credit_notes_cents: 30_000,
    credit_notes_refunded_cents: 15_000, credit_notes_sent_cents: 12_000, credit_notes_applied_cents: 5_000, credit_notes_applied_out_cents: 5_000, credit_notes_left_next: false, ...o });
  const page = (o: object = {}) => fromServer({ status: "approved", number: "CO-0002", seq: 2, amount_cents: -10_000, lines: [], company: { name: "Acme" }, job_total: jt(o),
    credit_note: { number: "CN-0092", amount_cents: 10_000, refunded_cents: 0, applied_cents: 0, remaining_cents: 10_000, refund_sent_cents: 0, applied_out_cents: 0, pay_back: true, auto_credit: false } })!;

  it("С65. прежние ноты: вернули, отправили, зачли и осталось вернуть — как на телефоне", () => {
    const v = portalJobTotal(page(), ru)!;
    expect(payRows(v, "client", money).map((x) => [x.word, x.cents])).toEqual([["c5161.gave.client", 3_000], ["c5161.sent.client", 12_000], ["c5161.movedOut", 5_000], ["chg.p.creditDue", 20_000]]);
    expect(page().creditNote).toMatchObject({ refundSentCents: 0, appliedOutCents: 0, payBack: true });
  });
  it("мусор в новых ключах отброшен: сервер их «не дал», и о судьбе прежних нот не говорим", () => {
    for (const bad of [-1, 1.5, "100", null, Infinity]) {
      expect(jobTotalFrom(jt({ credit_notes_refunded_cents: bad })).jobTotal!.creditNotesWas).toBeUndefined();
      expect(jobTotalFrom(jt({ credit_notes_sent_cents: bad })).jobTotal!.creditNotesWas!.sentCents).toBeUndefined();
    }
    expect(jobTotalFrom(jt({ credit_notes_sent_cents: 99_000 })).jobTotal!.creditNotesWas!.sentCents).toBeUndefined();
    const old = portalJobTotal(page({ credit_notes_refunded_cents: undefined }), ru)!;
    expect(old.pay!.back).toBeUndefined();
  });
  it("демо отдаёт то же, что сервер, и страница говорит то же, что PDF", () => {
    const apps: CreditApplication[] = [{ id: "a1", creditNoteId: "n1", invoiceId: "elsewhere", amountCents: 5_000, createdAt: "2026-12-19T00:00:00Z" }];
    const co2 = { ...co, id: "co2", seq: 2, number: "CO-0002", amountCents: -10_000, approvedAt: "2026-12-20T00:00:00Z" };
    const db = world({ jobs: [{ ...job, amountCents: 60_000 }], changeOrders: [co, co2], creditNotes: [note({ appliedCents: 5_000 }), note({ id: "n2", number: "CN-0092", changeOrderId: "co2", amountCents: 10_000, refundedCents: 0, refundSentCents: 0 })], creditApplications: apps });
    const local = localChangeOrderPortal(db, "demo-co2", "Acme", true)!;
    expect(local.jobTotal!.creditNotesWas).toEqual({ refundedCents: 15_000, sentCents: 12_000, appliedCents: 5_000, appliedOutCents: 5_000, leftNext: false, leftPayBack: false });
    expect(portalJobTotal(local, ru)!.pay).toEqual(changeOrderJobTotal(db, co2, ru)!.pay);
  });
});

describe("unit:refundParts5161 — the client's paper and message", () => {
  const full = (n: CreditNote) => ({ ...makeSeed(), ...world({ creditNotes: [n] }) }) as DB;
  it("С66. отдельно вернули, отправили, зачли, осталось; «вернём деньгами» — без «вернёт или зачтёт»", () => {
    const n = note({ payBack: true });
    const db = full(n);
    const h = creditNoteHtml(db, n, companyForPortal(db, "Acme"), { lang: "ru" });
    for (const w of ["Вернули вам", "$30.00", "Отправили вам на карту или счёт", "$120.00", "$150.00", "Компания вернёт вам эти деньги"]) expect(h).toContain(w);
    expect(h).not.toContain("вернёт или зачтёт");
    const m = creditNoteMessage(n, companyForPortal(db, "Acme"), "ru");
    expect(m.text.split(": ").slice(1).join(": ")).toBe("возврат CN-0091 на $300.00. Вернули вам $30.00. Отправили вам на карту или счёт $120.00. Осталось вернуть $150.00. Компания вернёт вам эти деньги.");
    expect(m.text).toContain("Компания вернёт вам эти деньги");
    expect(m.subject).toBe("Возврат CN-0091");
    expect(creditNoteMessage(note(), companyForPortal(db, "Acme"), "en").subject).toBe("Credit memo CN-0091");
  });
});

describe("unit:refundParts5161 — a closed note", () => {
  it("С66. у закрытой ноты «вернём деньгами» мог остаться с прежних пор — ни на карточке, ни в документе, ни в письме он ничего не значит", () => {
    const n = note({ payBack: true, refundedCents: 30_000, refundSentCents: 0, status: "closed" });
    const db = { ...makeSeed(), ...world({ creditNotes: [n] }) } as DB;
    const company = companyForPortal(db, "Acme");
    expect(creditChip(n, false).label).toBe("cn.st.closed");
    for (const said of [creditNoteHtml(db, n, company, { lang: "ru" }), creditNoteMessage(n, company, "ru").text]) expect(said).not.toContain("вернёт вам эти деньги");
  });
});

describe("unit:refundParts5161 — the demo", () => {
  const who = { mode: "demo" as const, appRole: "director" };
  const payments = [{ id: "p1", invoiceId: "i1", customerId: "c", amountCents: 100_000, method: "card" as const, reference: "pi_1", at: "2026-12-01T00:00:00Z" }];
  it("возврат пишет строку и отправленное; «вернём деньгами» снимает «в следующий счёт»", () => {
    const db = { payments, invoices: [inv()], creditNotes: [note({ refundedCents: 0, refundSentCents: 0 })], jobs: [job] };
    const r = applyCreditRefund(db, "n1", "p1", 12_000, who, { id: "r9", at: "2026-12-20T00:00:00Z", by: "m-alex" });
    expect(r.ok && r.creditNotes[0]).toMatchObject({ refundedCents: 12_000, refundSentCents: 12_000 });
    expect(r.ok && r.creditRefunds).toEqual([{ id: "r9", creditNoteId: "n1", amountCents: 12_000, method: "card", sent: true, at: "2026-12-20T00:00:00Z", createdBy: "m-alex" }]);
    const on = setPayBack([note({ autoCredit: true })], "n1", true, who);
    expect(on.ok && on.creditNotes[0]).toMatchObject({ payBack: true, autoCredit: false });
    expect(setPayBack([note({ status: "closed" })], "n1", true, who)).toEqual({ ok: false, error: "credit_note_closed" });
    expect(setPayBack([note()], "n1", true, { mode: "demo", appRole: "tech" })).toEqual({ ok: false, error: "not_allowed" });
  });
});

describe("unit:refundParts5161 — the words do not argue with the office's choice", () => {
  const full = (o: Partial<DB>) => ({ ...makeSeed(), ...world(o) }) as DB;
  const open = () => note({ refundedCents: 0, refundSentCents: 0, payBack: true });
  const fin = inv({ totalCents: 120_000, paidCents: 100_000 });
  const two = { ...co, id: "co2", seq: 2, number: "CO-0002", amountCents: -1_000, approvedAt: "2026-12-20T00:00:00Z" } as ChangeOrder;

  it("С63. «возврат не прошёл» — пока после уведомления не было нового возврата; тогда статус снова по выбору офиса", () => {
    const notices = [{ id: "x", kind: "credit_note.refund_failed" as const, creditNoteId: "n1", customer: "Sarah", at: "2026-12-19T00:00:00Z" }];
    expect(creditState({ notices, creditRefunds: refunds }, note({ payBack: true })).label).toBe("cn.st.failedHead");
    const again = [...refunds, { ...refunds[0]!, id: "r3", at: "2026-12-20T00:00:00Z" }];
    expect(creditState({ notices, creditRefunds: again }, note({ payBack: true })).label).toBe("c5161.st.payBack");
    // a failure takes «to the next invoice» off: standing, it was chosen after it — answered
    expect(creditState({ notices, creditRefunds: refunds }, note({ autoCredit: true }))).toMatchObject({ failed: false, label: "c5161.st.next" });
    const items = (creditRefunds: CreditRefund[]) => buildAttention(full({ notices, creditRefunds, creditNotes: [note({ payBack: true })] }), "director", Date.parse("2026-12-21T12:00:00Z")).filter((x) => x.kind === "creditNote");
    expect(items(refunds)[0]).toMatchObject({ label: "cn.att.failed", chip: "cn.st.failedHead", status: "bad" });
    expect(items(again)[0]).toMatchObject({ label: "c5161.att.payBack", chip: "c5161.st.payBack", status: "warn" });
    expect(ru("c5161.att.payBack", { amount: "$150.00", number: "CN-0091" })).toBe("Вернуть клиенту $150.00 по CN-0091");
  });
  it("дни без движения — от последнего из: создание, возврат, зачёт", () => {
    const apps = [{ id: "a", creditNoteId: "n1", invoiceId: "i1", amountCents: 1, createdAt: "2026-12-25T00:00:00Z" }];
    expect(creditLastMove({}, note())).toBe("2026-12-18T00:00:00Z");
    expect(creditLastMove({ creditRefunds: refunds }, note())).toBe("2026-12-18T02:00:00Z");
    expect(creditLastMove({ creditRefunds: refunds, creditApplications: apps }, note())).toBe("2026-12-25T00:00:00Z");
    const now = Date.parse("2027-01-20T12:00:00Z");
    const stale = (creditRefunds: CreditRefund[]) => buildAttention(full({ creditRefunds, creditNotes: [note({ createdAt: "2026-11-01T00:00:00Z" })] }), "director", now).find((x) => x.kind === "creditNote")!;
    expect(stale([]).label).toBe("cn.att.stale");
    expect(stale([{ ...refunds[0]!, at: "2027-01-10T00:00:00Z" }]).label).toBe("cn.att.open");
  });
  it("главный шаг при «вернём деньгами» — только возврат; без права или без платежа кнопки нет и сказано почему, зачёт — в «⋯»", () => {
    const db = { invoices: [inv(), inv({ id: "i9", number: "INV-0009", jobId: "j9", totalCents: 5_000, paidCents: 0 })], payments: [{ id: "p1", invoiceId: "i1", customerId: "c", amountCents: 100_000, method: "cash" as const, at: "2026-12-01T00:00:00Z" }], jobs: [job] };
    const n = note({ payBack: true });
    expect(creditChoiceOf(db, n, { canCredit: true, canRefund: true })).toMatchObject({ main: "refund", menu: "INV-0009", chooses: true });
    expect(creditChoiceOf(db, n, { canCredit: true, canRefund: false })).toMatchObject({ main: null, why: "cn.refundWho", menu: "INV-0009", chooses: true });
    // the job costs more than it brought: no payment to refund by, its money may still be credited
    expect(creditChoiceOf({ ...db, jobs: [{ ...job, amountCents: 1_000_000 }] }, n, { canCredit: true, canRefund: true })).toMatchObject({ main: null, why: "c5161.noSource", menu: "INV-0009" });
    // #5406: no money on the job — the server credits nothing to another job's invoice
    expect(creditChoiceOf({ ...db, payments: [] }, n, { canCredit: true, canRefund: true })).toMatchObject({ main: null, why: "c5161.noSource", menu: "next" });
    expect(creditChoiceOf(db, note(), { canCredit: true, canRefund: true })).toMatchObject({ main: "INV-0009" });
    expect(creditChoiceOf(db, note(), { canCredit: true, canRefund: true }).menu).toBeUndefined();
  });
  it("карточка изменения, PDF и /p/ при «вернём деньгами» — своя и прежняя нота: «компания вернёт», без «вычетом из счетов»", () => {
    for (const [notes, about] of [[[open()], co], [[open()], two]] as [CreditNote[], ChangeOrder][]) {
      const db = full({ jobs: [{ ...job, amountCents: about === co ? 90_000 : 89_000 }], invoices: [fin], changeOrders: about === co ? [co] : [co, two], creditNotes: notes, creditRefunds: [] });
      const v = changeOrderJobTotal(db, about, ru, "office")!;
      expect(creditThen(v)).toBe(true);
      expect(creditThenKey(v, "office")).toBe("c5161.then.office");
      const html = changeOrderHtml(db, about, companyForPortal(db, "Acme"), { lang: "ru" });
      expect(html).toContain("Компания вернёт вам эти деньги");
      expect(html).not.toContain("вернёт или зачтёт");
      const local = localChangeOrderPortal(db, `demo-${about.id}`, "Acme", true)!;
      const page = portalJobTotal(local, ru)!;
      expect(creditThenKey(page, "client")).toBe("c5161.doc.payBack");
    }
    expect(jobTotalFrom({ contract_total_cents: 1, change_orders: [], credit_notes_cents: 5, credit_notes_refunded_cents: 0, credit_notes_applied_cents: 0, credit_notes_applied_out_cents: 0, credit_notes_left_pay_back: true }).jobTotal!.creditNotesWas!.leftPayBack).toBe(true);
    // the own note: nothing «taken off your invoices or refunded» while it is to be refunded, or once it is closed
    const minus = { ...co, amountCents: -30_000 };
    // nothing left to pay: the paper and the card still say what becomes of the money
    const paid = full({ invoices: [inv()], changeOrders: [minus], creditNotes: [open()], creditRefunds: [] });
    const all = changeOrderJobTotal(paid, minus, ru, "office")!;
    expect([all.pay!.leftCents, creditThen(all)]).toEqual([0, true]);
    expect(changeOrderHtml(paid, minus, companyForPortal(paid, "Acme"), { lang: "ru" })).toContain("Компания вернёт вам эти деньги");
    for (const n of [open(), note({ refundedCents: 30_000, refundSentCents: 0, status: "closed" })]) {
      const db = full({ invoices: [inv()], changeOrders: [minus], creditNotes: [n], creditRefunds: [] });
      expect(changeOrderJobTotal(db, minus, ru)!.way).toBeNull();
      expect(portalJobTotal(localChangeOrderPortal(db, "demo-co1", "Acme", true)!, ru)!.way).toBeNull();
    }
    const plain = full({ invoices: [inv()], changeOrders: [minus], creditNotes: [note({ refundedCents: 0, refundSentCents: 0 })], creditRefunds: [] });
    expect(changeOrderJobTotal(plain, minus, ru)!.way).toMatchObject({ kind: "credit" });
  });
  it("бумага и сообщение при «в следующий счёт»: «Осталось», не «Осталось вернуть»; нулевой зачёт не пишется", () => {
    const n = note({ autoCredit: true });
    const db = full({ creditNotes: [n] });
    const html = creditNoteHtml(db, n, companyForPortal(db, "Acme"), { lang: "ru" });
    expect(html).not.toContain("Осталось вернуть");
    expect(html).toContain("Осталось");
    const text = creditNoteMessage(n, companyForPortal(db, "Acme"), "ru").text;
    expect(text).toContain("Осталось $150.00. Будет зачтено в следующий счёт.");
    expect(text).not.toMatch(/Зачтено|Осталось вернуть|,/);
  });
  it("п.12: «Осталось оплатить $0.00» не стоит рядом с возвратами и долгом клиенту; у неоплаченной работы — стоит", () => {
    const rows = (db: DB, hideDue = false) => payRows(changeOrderJobTotal(db, co, ru)!, "client", money, hideDue).map((x) => [x.key, x.cents]);
    const paid = world({ creditNotes: [note({ refundedCents: 30_000, refundSentCents: 0, status: "closed" })] });
    expect(rows(paid)).toEqual([["credit", 30_000]]);
    expect(rows(world({ creditNotes: [note({ refundedCents: 0, refundSentCents: 0 })] }), true)).toEqual([]);
    const unpaid = world({ creditNotes: [], changeOrders: [co], invoices: [inv({ totalCents: 70_000, paidCents: 0 })] });
    expect(rows(unpaid)).toEqual([["left", 70_000]]);
  });
  it("п.14: ненулевая часть округлилась бы до $0 — все цифры с центами", () => {
    const b = { returnedCents: 10_040, sentCents: 40, outCents: 0, inCents: 0, openCents: 19_960, next: false };
    expect(wholeFigures({ contract: 70_000, paid: 100_000, credit: -30_000, remaining: 0 }, b).exact).toBe(true);
  });
  it("«Осталось оплатить $0.00»: рядом с возвратом или зачётом наружу — нет; когда долг закрыл зачёт с другой работы — есть", () => {
    const back = { returnedCents: 0, outCents: 0, inCents: 0, openCents: 0, next: false };
    const left = (b: Partial<typeof back>) =>
      payRows({ rows: [], pending: false, way: null, pay: { paidCents: 40_000, creditCents: 0, leftCents: 0, creditDueCents: 0, earlierCredit: false, next: false, back: { ...back, ...b } } } as never, "client", (c) => String(c)).some((r) => r.key === "left");
    expect([left({ inCents: 10_000 }), left({ returnedCents: 100 }), left({ outCents: 100 }), left({ openCents: 100 })]).toEqual([true, false, false, false]);
  });
});
