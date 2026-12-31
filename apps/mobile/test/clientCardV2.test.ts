/** DS §12.11 of the client card (docs/design/client-card.html, BUILD-SPEC §2.4): sections, «Сейчас», tiles, the main step. */
import { translate } from "../src/i18n/translate";
import { cashOr } from "../src/features/foreignDeal";
import { describe, expect, it } from "vitest";
import type { CreditNote, Estimate, Invoice, Job } from "../src/data/types";
import {
  clientMainStep,
  clientNextStep,
  clientDebt,
  clientNowOf,
  clientOpenEstimates,
  debtSubtitle,
  remindedWords,
  clientSectionKeys,
  clientSectionOf,
  clientStateOf,
  clientTileKeys,
  clientToBill,
  jobFigures,
  wholeFigures,
  type NowVisit,
} from "../src/features/client/nextStep";

const est = (id: string, status: Estimate["status"], o: Partial<Estimate> = {}): Estimate =>
  ({ id, status, customerId: "c", propertyId: "p", title: id, totalCents: 100_000, ...o }) as Estimate;
const job = (id: string, o: Partial<Job> = {}): Job => ({ id, propertyId: "p", title: id, status: "scheduled", amountCents: 100_000, ...o }) as Job;
const inv = (id: string, o: Partial<Invoice> = {}): Invoice => ({ id, customerId: "c", jobId: "j1", totalCents: 50_000, paidCents: 0, dueDate: "2026-12-01", ...o }) as Invoice;
const money = (invoices: Invoice[], creditNotes: CreditNote[] = []) => ({ invoices, creditNotes, pendingPayments: [], changeOrders: [] });
const visit = (id: string, o: Partial<NowVisit> = {}): NowVisit => ({ id, jobId: "j1", start: "2026-11-20T16:30:00Z", durationMin: 240, step: "scheduled", techId: "u1", ...o });
const none = { jobs: [] as Job[], visits: [] as NowVisit[], invoices: [] as Invoice[], estimates: [] as Estimate[], leads: [], today: "2026-11-20" };

describe("sections: «Обзор · Работы · Сметы · Счета · История» (#5105, founder 23.12)", () => {
  it("the office: five sections; no money yet — no «Счета»", () => {
    expect(clientSectionKeys("director", true)).toEqual(["overview", "work", "estimates", "money", "log"]);
    expect(clientSectionKeys("dispatcher", false)).toEqual(["overview", "work", "estimates", "log"]);
  });
  it("the tech: «Обзор · Выезды · История» — never «Счета» nor «Сметы»", () => {
    expect(clientSectionKeys("tech", false)).toEqual(["overview", "work", "log"]);
    expect(clientSectionKeys("tech", true)).not.toContain("money");
  });
  it("an old address opens the section that holds it now: nothing of the 7 sections is lost", () => {
    expect(clientSectionOf("estimates")).toBe("estimates");
    expect(clientSectionOf("jobs")).toBe("work");
    expect(clientSectionOf("visits")).toBe("work");
    expect(clientSectionOf("invoices")).toBe("money");
    expect(clientSectionOf("places")).toBe("overview");
    expect(clientSectionOf("properties")).toBe("overview");
    expect(clientSectionOf("notes")).toBe("log");
    expect(clientSectionOf("people")).toBe("overview");
    expect(clientSectionOf(undefined)).toBe("overview");
  });
  it("every section of today opens itself", () => {
    for (const k of clientSectionKeys("director", true)) expect(clientSectionOf(k)).toBe(k);
  });
});

describe("the «Сейчас» card's three figures (DS §12.12: Смета · Оплачено · Остаток)", () => {
  it("the contract, what is paid on it, what is left — the void invoices left out", () => {
    const j = job("j1", { amountCents: 342_000 });
    const paid = inv("dep", { totalCents: 34_200, paidCents: 34_200 });
    const voided = inv("v", { totalCents: 99_000, paidCents: 99_000, status: "void" } as Partial<Invoice>);
    expect(jobFigures(j, money([paid, voided, inv("other", { jobId: "j2", paidCents: 50_000 })]))).toEqual({ contract: 342_000, paid: 34_200, credit: 0, remaining: 307_800, coming: 0 });
  });
  it("a job without a sum has no figures", () => expect(jobFigures(job("j1", { amountCents: 0 }), money([]))).toBeNull());
  it("#3867 (С19.g, code review К1 Б2): a credit of a credit note pays an invoice but is no money — «Оплачено» is money only", () => {
    // the job $1,080.00 took −$500.00: the sum $580.00; the progress $300.00 paid by the credit note, the final $780.00 by money
    const j = job("j1", { amountCents: 58_000 });
    const pr = inv("pr", { kind: "progress", totalCents: 30_000, paidCents: 30_000, creditedCents: 30_000 });
    const fin = inv("fin", { kind: "final", totalCents: 78_000, paidCents: 78_000 });
    // #5093: $300.00 of the $500.00 note paid the progress, $200.00 is still the client's: the credit −$200.00, nothing left to collect
    const note = { id: "n", jobId: "j1", amountCents: 50_000, appliedCents: 30_000, refundedCents: 0 } as CreditNote;
    const f = jobFigures(j, money([pr, fin], [note]))!;
    expect(f).toEqual({ contract: 58_000, paid: 78_000, credit: -20_000, remaining: 0, coming: 0 });
    expect(wholeFigures(f)).toEqual({ contract: 58_000, paid: 78_000, credit: -20_000, remaining: 0, exact: false });
  });
});

describe("«Ещё выставить»", () => {
  it("the contract left to bill of every approved estimate's job", () => {
    const jobs = [job("j1", { estimateId: "e1" }), job("j2", { estimateId: "e2", amountCents: 24_000 })];
    expect(clientToBill([est("e1", "approved"), est("e2", "approved")], jobs, [inv("i1", { totalCents: 34_200 })], [])).toBe(65_800 + 24_000);
  });
  it("a draft or a cancelled job bills nothing", () => {
    expect(clientToBill([est("e1", "draft")], [job("j1", { estimateId: "e1" })], [], [])).toBe(0);
    expect(clientToBill([est("e1", "approved")], [job("j1", { estimateId: "e1", cancelledAt: "2026-11-01" })], [], [])).toBe(0);
  });
});

describe("#5570: the estimates of «Обзор»", () => {
  const ids = (r: ReturnType<typeof clientOpenEstimates>) => [r.rows.map((e) => e.id), r.all];
  const at = (id: string, status: Estimate["status"], day: number) => est(id, status, { savedAt: `2026-11-${String(day).padStart(2, "0")}T10:00:00Z` });
  it("two drafts — both, no link: the section lists the same two", () => {
    expect(ids(clientOpenEstimates([at("old", "draft", 1), at("new", "draft", 2)]))).toEqual([["new", "old"], undefined]);
  });
  it("more — the two newest, whatever waits, and how many the section lists", () => {
    expect(ids(clientOpenEstimates([at("a", "draft", 1), at("b", "sent", 3), at("c", "awaiting_countersign", 2)]))).toEqual([["b", "c"], 3]);
  });
  it("the newest that waits for an answer keeps its row though the drafts are newer; the order is by the newest", () => {
    expect(ids(clientOpenEstimates([at("s1", "sent", 1), at("s2", "sent", 2), at("d3", "draft", 3), at("d4", "draft", 4)]))).toEqual([["d4", "s2"], 4]);
    expect(ids(clientOpenEstimates([at("s", "awaiting_countersign", 1), at("d3", "draft", 3), at("d4", "draft", 4)]))).toEqual([["d4", "s"], 3]);
    expect(ids(clientOpenEstimates([at("s1", "sent", 3), at("s2", "sent", 4), at("d", "draft", 1)]))).toEqual([["s2", "s1"], 3]);
  });
  it("an answered one has no row here, but is counted: the section lists it", () => {
    expect(ids(clientOpenEstimates([at("a", "draft", 1), at("won", "approved", 3), at("lost", "declined", 2)]))).toEqual([["a"], 3]);
    expect(ids(clientOpenEstimates([at("won", "approved", 3)]))).toEqual([[], undefined]);
    expect(ids(clientOpenEstimates([]))).toEqual([[], undefined]);
  });
});

describe("«Сейчас»", () => {
  it("a job going on wins over everything", () => {
    const n = clientNowOf({ ...none, jobs: [job("j1")], visits: [visit("v1", { step: "on_site" })], invoices: [inv("late", { dueDate: "2026-11-01" })] });
    expect(n?.kind).toBe("working");
  });
  it("an overdue invoice, then a scheduled job, then an estimate waiting", () => {
    expect(clientNowOf({ ...none, invoices: [inv("late", { dueDate: "2026-11-15" })] })).toMatchObject({ kind: "overdue", owesCents: 50_000 });
    expect(clientNowOf({ ...none, jobs: [job("j1")], visits: [visit("v1")] })?.kind).toBe("scheduled");
    expect(clientNowOf({ ...none, estimates: [est("e1", "sent")] })?.kind).toBe("waiting");
  });
  it("#3400: an invoice not due yet is «не оплачен», never «всё спокойно»; a job ahead and an estimate waiting stand before it", () => {
    const due = inv("i", { dueDate: "2026-12-01" });
    expect(clientNowOf({ ...none, invoices: [due] })).toMatchObject({ kind: "unpaid", owesCents: 50_000 });
    expect(clientNowOf({ ...none, invoices: [due], estimates: [est("e1", "draft")] })?.kind).toBe("unpaid");
    expect(clientNowOf({ ...none, invoices: [due], estimates: [est("e1", "sent")] })?.kind).toBe("waiting");
    expect(clientNowOf({ ...none, invoices: [due], jobs: [job("j1")], visits: [visit("v1")] })?.kind).toBe("scheduled");
    expect(clientNowOf({ ...none, invoices: [inv("p", { dueDate: "2026-12-01", paidCents: 50_000 })] })).toBeNull();
    expect(clientNowOf({ ...none, invoices: [inv("v", { dueDate: "2026-12-01", status: "void" })] })).toBeNull();
  });
  it("#3400: a part paid — what is left", () => {
    expect(clientNowOf({ ...none, invoices: [inv("p", { dueDate: "2026-12-01", paidCents: 20_000 })] })).toMatchObject({ kind: "unpaid", owesCents: 30_000 });
  });
  it("#3400: several invoices — the overdue one first, one with no date last; «Долг» holds the others and the total of all", () => {
    const list = [inv("none", { dueDate: undefined as never }), inv("later", { dueDate: "2026-12-01" }), inv("late", { dueDate: "2026-11-01", paidCents: 10_000 })];
    expect(clientNowOf({ ...none, invoices: list })).toMatchObject({ kind: "overdue", invoice: { id: "late" }, owesCents: 40_000 });
    const d = clientDebt(list, "late", () => false)!;
    expect(d.rows.map((x) => x.invoice.id)).toEqual(["later", "none"]);
    expect(d.totalCents).toBe(140_000);
    expect(d.totalHidden).toBe(false);
  });
  it("#3400: one unpaid invoice, held by «Сейчас» — no «Долг» group", () => {
    expect(clientDebt([inv("i")], "i", () => false)).toBeNull();
    expect(clientDebt([inv("i")], undefined, () => false)?.rows).toHaveLength(1);
  });
  it("#3400: a salesman's foreign deal — «—» for its row and for the total", () => {
    const d = clientDebt([inv("own"), inv("other", { jobId: "jx" })], undefined, (i) => i.jobId === "jx")!;
    expect(d.rows.map((x) => cashOr(x.hidden, x.owesCents, String))).toContain("—");
    expect(cashOr(d.totalHidden, d.totalCents, String)).toBe("—");
  });
  it("a visit in the past is not «следующий»", () => {
    expect(clientNowOf({ ...none, jobs: [job("j1")], visits: [visit("v1", { start: "2026-11-01T16:00:00Z" })] })).toBeNull();
  });
  it("a new lead when there is nothing else", () => {
    expect(clientNowOf({ ...none, leads: [{ id: "l1", status: "new", receivedAt: "2026-11-20T10:00:00Z", service: "Paint" }] })?.kind).toBe("lead");
  });
});

describe("#5053 the debt tail", () => {
  it("«напоминали N дн назад»: today and yesterday in words, a clock ahead is today", () => {
    expect(remindedWords(0)).toEqual({ key: "c5053.remindedToday" });
    expect(remindedWords(-1)).toEqual({ key: "c5053.remindedToday" });
    expect(remindedWords(1)).toEqual({ key: "c5053.remindedOne" });
    expect(remindedWords(5)).toEqual({ key: "card.hint.lastReminder", params: { n: 5 } });
  });
  it("«Долг»: the default «Остаток по работе» is left out when the job is named; other titles stay", () => {
    const t = (k: string) => k;
    const std = translate("en", "inv.kind.final");
    expect(debtSubtitle({ kind: "final", title: std }, "Interior painting", t)).toBe("Interior painting");
    expect(debtSubtitle({ kind: "final", title: std }, undefined, t)).toBe("inv.kind.final");
    expect(debtSubtitle({ kind: "final", title: "Back porch" }, "Interior painting", t)).toBe("Back porch · Interior painting");
    expect(debtSubtitle({ kind: "deposit", title: translate("en", "inv.kind.deposit") }, "Interior painting", t)).toBe("inv.kind.deposit · Interior painting");
  });
});

describe("tiles 2×2", () => {
  it("a new client has none: zeros say nothing", () => expect(clientTileKeys("director", "new", 0)).toEqual([]));
  it("the office: «Ещё выставить» when something is left to bill, «Напоминали» when the client owes", () => {
    expect(clientTileKeys("dispatcher", "active", 307_800)).toEqual(["debt", "toBill", "nextVisit", "contact"]);
    expect(clientTileKeys("director", "owes", 0)).toEqual(["debt", "paid", "nextVisit", "reminded"]);
  });
  it("sales — value; the tech — access; archive — the past", () => {
    expect(clientTileKeys("sales", "active", 0)).toEqual(["paid", "approved", "source", "contact"]);
    expect(clientTileKeys("tech", "active", 0)).toEqual(["gate", "onSite", "tomorrow"]);
    expect(clientTileKeys("director", "archived", 0)).toEqual(["paid", "lastJob"]);
  });
  it("the state", () => {
    expect(clientStateOf("active", { owesCents: 184_000, jobs: 1, paidCents: 0, toBillCents: 0 })).toBe("owes");
    expect(clientStateOf("prospect", { owesCents: 0, jobs: 0, paidCents: 0, toBillCents: 0 })).toBe("new");
    expect(clientStateOf("archived", { owesCents: 5, jobs: 1, paidCents: 0, toBillCents: 0 })).toBe("archived");
  });
});

describe("the one main step", () => {
  const base = { estimates: [] as Estimate[], jobs: [] as Job[], invoices: [] as Invoice[], creditNotes: [], role: "director" as const, newEstimateHref: "/estimate/new?customerId=c" };
  it("archive → «Вернуть в активные»; do not service → none", () => {
    expect(clientMainStep({ role: "director", state: "archived", step: clientNextStep(base), now: null })).toEqual({ kind: "restore" });
    expect(clientMainStep({ role: "director", state: "noService", step: null, now: null })).toBeNull();
  });
  it("the chain first: «Взять оплату» stays", () => {
    const step = clientNextStep({ ...base, invoices: [inv("i1")] });
    expect(clientMainStep({ role: "director", state: "owes", step, now: null })?.kind).toBe("pay");
  });
  it("a scheduled job the client was not told about → «Сообщить время»; told → «Новая смета»", () => {
    const step = clientNextStep(base);
    const now = clientNowOf({ ...none, jobs: [job("j1")], visits: [visit("v1")] });
    expect(clientMainStep({ role: "director", state: "active", step, now })?.kind).toBe("tellTime");
    const told = clientNowOf({ ...none, jobs: [job("j1")], visits: [visit("v1", { customerNotifiedAt: "2026-11-19T10:00:00Z" })] });
    expect(clientMainStep({ role: "director", state: "active", step, now: told })?.kind).toBe("estimate");
  });
  it("an estimate with the client and nothing else → «Напомнить про смету»", () => {
    const now = clientNowOf({ ...none, estimates: [est("e1", "sent")] });
    expect(clientMainStep({ role: "director", state: "active", step: clientNextStep(base), now })).toMatchObject({ kind: "remind", estimate: { id: "e1" } });
  });
  it("the tech — «В путь» to his visit, nothing about money", () => {
    expect(clientMainStep({ role: "tech", state: "active", step: null, now: null, techVisitId: "v1" })).toEqual({ kind: "trip", visitId: "v1", go: true });
    expect(clientMainStep({ role: "tech", state: "active", step: null, now: null })).toBeNull();
  });
});
