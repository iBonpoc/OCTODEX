/**
 * unit:changeOrderStore — #3131 (spec 82 §4.4): «Доп. работы» в сторе — черновик со суммой как у сервера, одобрение растит работу и неоплаченный финал, удаление черновика, оплата на выезде в счёт доп. работ.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<void> }[] };
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => {
    const d = deferred<unknown>();
    server.loads.push(d);
    return d.promise;
  },
}));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: { k: string }) => {
    const d = deferred<void>();
    server.sends.push({ op: op as { k: string } & Record<string, unknown>, d });
    return d.promise;
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { TECH_PRICES } from "../src/data/techCache";
import { DEMO_CO_PREFIX, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrderLine, DB } from "../src/data/types";
import { companyToday } from "../src/features/zone";
import { changeOrderInvoiceDue } from "@octo/estimating-engine";

type Value = {
  db: DB; mode: string; role: string;
  saveChangeOrder: (i: { id?: string; jobId: string; lines: ChangeOrderLine[]; reason?: string }) => { ok: boolean; id?: string; reason?: string; undo?: () => void };
  approveChangeOrder: (id: string, method: "manual" | "on_site" | "portal", svg?: string) => { ok: boolean; reason?: string; undo?: () => void };
  deleteChangeOrder: (id: string) => () => void;
  sendChangeOrder: (id: string) => { ok: boolean; reason?: string; undo?: () => void };
  revokeChangeOrderLink: (id: string) => { ok: boolean; reason?: string; undo?: () => void };
  changeOrderLink: (id: string) => Promise<string | null>;
  setRole: (r: string) => void;
  declineChangeOrder: (id: string, reason?: string) => { ok: boolean; reason?: string; undo?: () => void };
  payVisit: (visitId: string, method: "cash") => unknown;
  queue: unknown[];
  setOnline: (on: boolean) => void;
  rejectedOps: { kind?: string; reason?: string; href?: string }[];
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

const open = async (mutateDb?: (d: DB) => DB) => {
  const seed = makeSeed();
  storage.set("octo.db.v5", JSON.stringify({ day: "2026-11-01", db: mutateDb ? mutateDb(seed) : seed }));
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  for (let i = 0; i < 40 && !(r.out && valueOf(r).db.jobs.length); i++) {
    await settle();
    await new Promise((res) => setTimeout(res, 20));
  }
  return r;
};

const line = (q: string, cents: number): ChangeOrderLine => ({ id: `l${q}${cents}`, name: "Outlet install", quantity: q, unitPriceCents: cents });
// a job of its own (no estimate, no tax), contract $1,200.00, a sent final $1,080.00 not paid, not due yet (rule 19: never
// a date the calendar passes — a past due date makes it overdue, spec 82 §14.3 Ф4)
const withJob = (d: DB): DB => {
  const job = d.jobs[0]!;
  return {
    ...d,
    jobs: d.jobs.map((j) => (j.id === job.id ? { ...j, estimateId: undefined, taxEnabled: false, amountCents: 120000 } : j)),
    invoices: d.invoices.filter((i) => i.jobId !== job.id).concat([{ id: "fin", customerId: d.customers[0]!.id, jobId: job.id, kind: "final", title: "Final", totalCents: 108000, subtotalCents: 108000, taxCents: 0, paidCents: 0, dueDate: "2999-12-31", sentAt: "2026-11-01" } as never]),
    payments: (d.payments ?? []).filter((p) => !d.invoices.some((i) => i.id === p.invoiceId && i.jobId === job.id)),
  };
};

describe("unit:changeOrderStore — #3131", () => {
  it("С1. ДАНО работа $1,200.00 и неоплаченный финал $1,080.00. КОГДА черновик 5 × $90.00 и «Клиент согласился». ТОГДА доп. работы +$450.00 одобрены, работа $1,650.00, финал $1,530.00", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)], reason: "  more outlets " }).id!;
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)).toMatchObject({ jobId: job.id, status: "draft", amountCents: 45000, taxCents: 0, reason: "more outlets" });
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.changeOrders!.find((c) => c.id === id)).toMatchObject({ status: "approved", approvalMethod: "manual" });
    expect(d.jobs.find((j) => j.id === job.id)!.amountCents).toBe(165000);
    expect(d.invoices.find((i) => i.id === "fin")!.totalCents).toBe(153000);
    // approved again: nothing more (a replay)
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    expect(valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(165000);
  });
  it("С2 (#3867, С19.d). ДАНО работа $1,200.00, финал $1,080.00 оплачен на $1,000.00. КОГДА доп. работы −$300.00. ТОГДА одобрены: $120.00 невыставленного, $80.00 неоплаченного финала, кредит-нота $100.00 (раньше — отказ below_billed)", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      return { ...x, invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents: 100000 } : i)) };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("-1", 30000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.jobs.find((j) => j.id === job.id)!.amountCents).toBe(90000);
    expect(d.invoices.find((i) => i.id === "fin")).toMatchObject({ totalCents: 100000, paidCents: 100000 });
    expect(d.creditNotes!.filter((n) => n.jobId === job.id)).toEqual([expect.objectContaining({ jobId: job.id, changeOrderId: id, amountCents: 10000, appliedCents: 0, status: "open" })]);
  });
  it("#3867 С19.g. ДАНО неоплаченный промежуточный $300.00 и оплаченный финал $780.00. КОГДА −$500.00. ТОГДА кредит-нота $500.00: $300.00 сразу гасят промежуточный, $200.00 ждут; минус больше всей работы — below_billed", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      const fin = x.invoices.find((i) => i.id === "fin")!;
      return {
        ...x,
        jobs: x.jobs.map((j) => (j.id === fin.jobId ? { ...j, amountCents: 108000 } : j)),
        invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, totalCents: 78000, subtotalCents: 78000, paidCents: 78000 } : i))
          .concat([{ ...fin, id: "pr", kind: "progress", title: "Progress", totalCents: 30000, subtotalCents: 30000, paidCents: 0 } as never]),
      };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("-1", 50000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    const mine = d.creditNotes!.find((n) => n.jobId === job.id)!;
    expect(mine).toMatchObject({ amountCents: 50000, appliedCents: 30000, status: "open" });
    expect(d.invoices.find((i) => i.id === "pr")).toMatchObject({ paidCents: 30000, creditedCents: 30000 });
    expect(d.creditApplications).toEqual([expect.objectContaining({ invoiceId: "pr", amountCents: 30000, creditNoteId: mine.id })]);
    const big = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("-1", 60000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(big, "manual")).toEqual({ ok: false, reason: "below_billed" });
  });
  it("С16 (#3865). ДАНО итоговый $1,080.00 оплачен на $100.00. КОГДА одобрены доп. работы +$450.00. ТОГДА итоговый не изменился, заведён новый счёт $450.00 — отправлен, «Доп. работы №1»", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      return { ...x, invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents: 10000 } : i)) };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.invoices.find((i) => i.id === "fin")!.totalCents).toBe(108000);
    expect(d.jobs.find((j) => j.id === job.id)!.amountCents).toBe(165000);
    const co = d.changeOrders!.find((c) => c.id === id)!;
    const fresh = d.invoices.find((i) => i.id === co.billedInvoiceId)!;
    expect(fresh).toMatchObject({ jobId: job.id, kind: "progress", totalCents: 45000, paidCents: 0 });
    expect(fresh.sentAt).toBeTruthy();
    // the client's language (the demo's client — the company's en): «Extra work #N», never «CO-0001»; no estimate — no «to estimate»
    expect(fresh.title).toMatch(/^Change order #\d+$/);
  });
  it("С16 (#3865). ДАНО итоговый не оплачен, но просрочен. КОГДА +$450.00. ТОГДА итоговый не растёт (не «вырос и сразу просрочен»), новый счёт", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      return { ...x, invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, dueDate: "2000-01-01" } : i)) };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.invoices.find((i) => i.id === "fin")!.totalCents).toBe(108000);
    expect(d.invoices.find((i) => i.id === d.changeOrders!.find((c) => c.id === id)!.billedInvoiceId)!.totalCents).toBe(45000);
  });
  it("С17 (#3866). ДАНО «Срок оплаты счетов» компании 15 дней, итоговый оплачен полностью. КОГДА +$450.00. ТОГДА срок нового счёта = день одобрения + 15", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      return {
        ...x,
        company: x.company ? { ...x.company, payment: { ...x.company.payment, invoiceDueDays: 15 } } : x.company,
        invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents: 108000 } : i)),
      };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    const fresh = d.invoices.find((i) => i.id === d.changeOrders!.find((c) => c.id === id)!.billedInvoiceId)!;
    expect(fresh.dueDate).toBe(changeOrderInvoiceDue(companyToday(), 15));
    expect(d.invoices.find((i) => i.id === "fin")!.totalCents).toBe(108000);
  });
  it("С15. ДАНО отправленные доп. работы в демо. КОГДА клиент подписал на /p/ (method portal). ТОГДА одобрены «по ссылке»; без подписи — отказ", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 9000)] }).id!;
    await settle();
    expect(valueOf(r).sendChangeOrder(id).ok).toBe(true);
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "portal")).toEqual({ ok: false, reason: "signature_required" });
    expect(valueOf(r).approveChangeOrder(id, "portal", "M0 0 L10 10").ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)).toMatchObject({ status: "approved", approvalMethod: "portal" });
  });

  it("#3820. ДАНО доп. работы одобрены устно (manual). КОГДА клиент подписал на /p/ в демо. ТОГДА карточка говорит «по ссылке» (signedVia portal; метод остался manual, #3828), а не «на месте»; деньги не тронуты", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 9000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const amount = valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents;
    expect(valueOf(r).approveChangeOrder(id, "portal", "M0 0 L10 10").ok).toBe(true);
    await settle();
    // #3828: «manual» stays; signed by the link
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)).toMatchObject({ status: "approved", approvalMethod: "manual", signed: true, signedVia: "portal" });
    expect(valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(amount);
  });
  it("С16. ДАНО компания в облаке и отправленные доп. работы. КОГДА телефон зовёт подпись «portal». ТОГДА отказ locked: доп. работы и работа как были, на сервер ничего не ушло (подписывает только клиент по ссылке)", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const seed = makeSeed();
    const job = seed.jobs[0]!;
    const sent = { id: "co-cloud", jobId: job.id, seq: 1, number: "CO-0001", lines: [line("1", 9000)], amountCents: 9000, taxCents: 0, status: "sent" as const, rowVersion: 1 };
    server.loads.splice(0).forEach((d) => d.resolve({ ...seed, me: "u1", changeOrders: [sent] }));
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    const before = JSON.stringify({ co: valueOf(r).db.changeOrders, job: valueOf(r).db.jobs.find((j) => j.id === job.id) });
    expect(valueOf(r).approveChangeOrder("co-cloud", "portal", "M0 0 L10 10")).toEqual({ ok: false, reason: "locked" });
    await settle();
    await new Promise((res) => setTimeout(res, 50));
    expect(JSON.stringify({ co: valueOf(r).db.changeOrders, job: valueOf(r).db.jobs.find((j) => j.id === job.id) })).toBe(before);
    expect(server.sends.filter((x) => x.op.k === "co.approve")).toEqual([]);
  });

  it("#3867 (ревью К1 п.6). ДАНО облако, финал $1,080.00 оплачен целиком, отправленные доп. работы −$300.00. КОГДА «Клиент согласился». ТОГДА одобрение уходит на сервер, своей кредит-ноты телефон не заводит (её заведёт сервер), оплаченный счёт не меняется", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const seed = withJob(makeSeed());
    const job = seed.jobs[0]!;
    const paid = { ...seed, invoices: seed.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents: 108000 } : i)) };
    const sent = { id: "co-minus", jobId: job.id, seq: 1, number: "CO-0001", lines: [line("-1", 30000)], amountCents: -30000, taxCents: 0, status: "sent" as const, rowVersion: 1 };
    server.loads.splice(0).forEach((d) => d.resolve({ ...paid, me: "u1", changeOrders: [sent] }));
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    expect(valueOf(r).approveChangeOrder("co-minus", "manual").ok).toBe(true);
    await settle();
    await new Promise((res) => setTimeout(res, 50));
    const d = valueOf(r).db;
    expect((d.creditNotes ?? []).filter((n) => n.jobId === job.id)).toEqual([]);
    expect(d.creditApplications ?? []).toEqual([]);
    expect(d.invoices.find((i) => i.id === "fin")).toMatchObject({ totalCents: 108000, paidCents: 108000 });
    // the approval goes to the server (it waits its turn in the queue) — the server makes the credit note
    expect([...server.sends.map((x) => x.op.k), ...(valueOf(r).queue as { label?: string }[]).map((q) => q.label)]).toContain("co.approve");
  });

  it("#5146. ДАНО свой черновик мастера с его ценами. КОГДА он правит его без сети, а офис тем временем поменял цену. ТОГДА правка уходит с его ценами, сервер отказывает, мастер видит карточку с причиной, черновик — как у офиса", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "tech", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const seed = withJob(makeSeed());
    const job = seed.jobs[0]!;
    const own = { id: "co-own", jobId: job.id, seq: 1, number: "CO-0001", lines: [line("1", 9000)], amountCents: 9000, taxCents: 0, status: "draft" as const, rowVersion: 1 };
    const load = (co: object) => server.loads.splice(0).forEach((d) => d.resolve({ ...seed, me: "u1", techPrices: TECH_PRICES, changeOrders: [co] }));
    load(own);
    await settle();
    valueOf(r).setOnline(false);
    await settle();
    expect(valueOf(r).saveChangeOrder({ id: "co-own", jobId: job.id, lines: [{ ...line("1", 9000), quantity: "2" }] })).toMatchObject({ ok: true });
    await settle();
    expect(valueOf(r).db.changeOrders![0]).toMatchObject({ amountCents: 18000 });
    const before = server.sends.length;
    valueOf(r).setOnline(true);
    await settle();
    const sent = server.sends.slice(before).find((x) => x.op.k === "co.save")!;
    expect(sent.op).toMatchObject({ expectedCents: 18000, rowVersion: 1, lines: [{ quantity: "2", unitPriceCents: 9000 }] });
    const { PermanentError } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
    // five tries of the queue, each refused the same; then the card
    const refused = new Set<unknown>();
    for (let i = 0; i < 12 && !valueOf(r).rejectedOps.length; i++) {
      for (const x of server.sends.slice(before)) if (x.op.k === "co.save" && !refused.has(x)) { refused.add(x); x.d.reject(new PermanentError("change order: changed meanwhile", 400, "22023", "change_order_conflict")); }
      await settle();
      valueOf(r).setOnline(false);
      await settle();
      valueOf(r).setOnline(true);
      await settle();
    }
    expect(valueOf(r).rejectedOps).toEqual([expect.objectContaining({ kind: "co.save", reason: "change_order_conflict" })]);
    for (let i = 0; i < 40 && !server.loads.length; i++) { await settle(); await new Promise((res) => setTimeout(res, 20)); }
    load({ ...own, lines: [line("1", 0)], amountCents: 12000, rowVersion: 2, priceHidden: true });
    await settle();
    expect(valueOf(r).db.changeOrders![0]).toMatchObject({ amountCents: 12000, priceHidden: true, lines: [{ quantity: "1" }] });
  });

  it("С14. ДАНО черновик. КОГДА удалить. ТОГДА его нет; одобренные не удаляются", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const a = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 100)] }).id!;
    const b = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 200)] }).id!;
    await settle();
    valueOf(r).approveChangeOrder(b, "manual");
    await settle();
    valueOf(r).deleteChangeOrder(a);
    valueOf(r).deleteChangeOrder(b);
    await settle();
    // this job's change orders (the demo has its own on another job, #3131 В3б: seed j4)
    expect(valueOf(r).db.changeOrders!.filter((c) => c.jobId === job.id).map((c) => c.id)).toEqual([b]);
  });
  it("S12d. ДАНО финал оплачен полностью и счёт одобренных доп. работ $450.00 не оплачен. КОГДА мастер принимает оплату на выезде. ТОГДА $450.00 идут в счёт доп. работ, новый финал не создан", async () => {
    const r = await open((d) => {
      const x = withJob(d);
      const job = x.jobs[0]!;
      return {
        ...x,
        jobs: x.jobs.map((j) => (j.id === job.id ? { ...j, amountCents: 153000 } : j)),
        invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents: 108000 } : i))
          .concat([{ id: "coinv", customerId: x.customers[0]!.id, jobId: job.id, kind: "progress", title: "CO-0001", totalCents: 45000, subtotalCents: 45000, taxCents: 0, paidCents: 0, dueDate: "2026-12-01", sentAt: "2026-11-02" } as never]),
        changeOrders: [{ id: "co1", jobId: job.id, number: "CO-0001", lines: [], amountCents: 45000, taxCents: 0, status: "approved", billedInvoiceId: "coinv" }],
        visits: [...x.visits.filter((v) => v.jobId !== job.id), { id: "v-pay", jobId: job.id, propertyId: job.propertyId, step: "on_site", start: "2026-11-20T09:00:00Z", durationMin: 60 } as never],
      };
    });
    const finals = () => valueOf(r).db.invoices.filter((i) => i.kind === "final").length;
    const before = finals();
    valueOf(r).payVisit("v-pay", "cash");
    await settle();
    const d = valueOf(r).db;
    expect((d.payments ?? []).some((p) => p.invoiceId === "coinv" && p.amountCents === 45000)).toBe(true);
    expect(finals()).toBe(before);
  });
  it("С6. ДАНО одобренные доп. работы. КОГДА «Вернуть». ТОГДА статус, сумма работы и финал как были", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    const before = valueOf(r).db;
    const res = valueOf(r).approveChangeOrder(id, "manual");
    await settle();
    expect(valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(165000);
    res.undo!();
    await settle();
    expect(valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(before.jobs.find((j) => j.id === job.id)!.amountCents);
    expect(valueOf(r).db.invoices.find((i) => i.id === "fin")!.totalCents).toBe(108000);
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("draft");
  });
  it("отказы до очереди: пустой документ, количество «1,5», цена на скрытой строке — bad_doc; одобренные не правятся — locked; подпись на месте без подписи — signature_required", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    expect(valueOf(r).saveChangeOrder({ jobId: job.id, lines: [] })).toEqual({ ok: false, reason: "bad_doc" });
    expect(valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1,5", 100)] })).toEqual({ ok: false, reason: "bad_doc" });
    expect(valueOf(r).saveChangeOrder({ jobId: job.id, lines: [{ ...line("1", 100), clientVisible: false }] })).toEqual({ ok: false, reason: "bad_doc" });
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 100)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "on_site")).toEqual({ ok: false, reason: "signature_required" });
    valueOf(r).approveChangeOrder(id, "manual");
    await settle();
    expect(valueOf(r).saveChangeOrder({ id, jobId: job.id, lines: [line("2", 100)] })).toEqual({ ok: false, reason: "locked" });
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.lines[0]!.quantity).toBe("1");
  });
  it("#3718. ДАНО офис одобрил «Клиент согласился». КОГДА клиент расписывается у мастера. ТОГДА подпись принята (на месте), сумма работы и финал не изменились", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    valueOf(r).approveChangeOrder(id, "manual");
    await settle();
    const before = valueOf(r).db;
    expect(valueOf(r).approveChangeOrder(id, "on_site", "<svg>sig</svg>").ok).toBe(true);
    await settle();
    const after = valueOf(r).db;
    // #3828: the method stays the office's «manual» (as the server keeps it, T583b); the signature is its own mark
    expect(after.changeOrders!.find((c) => c.id === id)).toMatchObject({ status: "approved", approvalMethod: "manual", signed: true, signedVia: "on_site" });
    expect(after.jobs.find((j) => j.id === job.id)!.amountCents).toBe(before.jobs.find((j) => j.id === job.id)!.amountCents);
    expect(after.invoices.find((i) => i.id === "fin")!.totalCents).toBe(153000);
  });
  it("#3131 В2. ДАНО черновик. КОГДА «Отправить клиенту». ТОГДА отправлено, документ заперт, есть ссылка; повтор ничего не шлёт", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("2", 5000)] }).id!;
    await settle();
    expect(await valueOf(r).changeOrderLink(id)).toBeNull(); // a draft has no link
    expect(valueOf(r).sendChangeOrder(id).ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("sent");
    expect(await valueOf(r).changeOrderLink(id)).toBe(`demo-${id}`);
    expect(valueOf(r).saveChangeOrder({ id, jobId: job.id, lines: [line("3", 5000)] })).toMatchObject({ ok: false, reason: "locked" });
    expect(valueOf(r).sendChangeOrder(id)).toMatchObject({ ok: true });
    expect(valueOf(r).sendChangeOrder("nope")).toMatchObject({ ok: false, reason: "not_found" });
  });
  it("#3131 В2. ДАНО отправленные доп. работы. КОГДА офис отзывает ссылку. ТОГДА снова черновик, правка возможна; черновик не отзывается", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    await settle();
    valueOf(r).sendChangeOrder(id);
    await settle();
    expect(valueOf(r).revokeChangeOrderLink(id).ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("draft");
    expect(valueOf(r).revokeChangeOrderLink(id)).toMatchObject({ ok: false, reason: "locked" });
    expect(await valueOf(r).changeOrderLink(id)).toBeNull(); // revoked: no link
    expect(valueOf(r).saveChangeOrder({ id, jobId: job.id, lines: [line("2", 700)] }).ok).toBe(true);
  });
  it("#3131 В2. ДАНО отправленные доп. работы. КОГДА клиент отказал по телефону. ТОГДА «отклонено» с причиной в одну строку, сумма работы как была; черновик не отклоняется", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const before = valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 900)] }).id!;
    const draft = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 300)] }).id!;
    await settle();
    expect(valueOf(r).declineChangeOrder(draft, "no")).toMatchObject({ ok: false, reason: "locked" });
    valueOf(r).sendChangeOrder(id);
    await settle();
    expect(valueOf(r).declineChangeOrder(id, "  too\nmuch\u202e ").ok).toBe(true);
    await settle();
    const co = valueOf(r).db.changeOrders!.find((c) => c.id === id)!;
    expect(co).toMatchObject({ status: "declined", declinedReason: "too much" });
    expect(co.declinedAt).toBeTruthy();
    expect(valueOf(r).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(before);
    expect(valueOf(r).approveChangeOrder(id, "manual")).toMatchObject({ ok: false, reason: "locked" });
  });
  it("#3131 В2. ДАНО отправленные доп. работы. КОГДА ссылку отзывает не офис (мастер). ТОГДА not_allowed, ничего не изменилось (сервер — только owner/admin/office)", async () => {
    const r = await open((d) => {
      const w = withJob(d);
      return { ...w, members: w.members.map((m) => (m.id === w.me ? { ...m, roles: ["tech"] } : m)) } as DB;
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    await settle();
    valueOf(r).sendChangeOrder(id);
    await settle();
    expect(valueOf(r).revokeChangeOrderLink(id)).toEqual({ ok: false, reason: "not_allowed" });
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("sent");
  });
  it("#3131 В2. ДАНО работа отменена. КОГДА отправить или записать отказ. ТОГДА job_closed до очереди", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    const sent = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 800)] }).id!;
    await settle();
    valueOf(r).sendChangeOrder(sent);
    await settle();
    root!.unmount();
    const d = valueOf(r).db;
    const r2 = await open(() => ({ ...d, cancelledJobs: [...(d.cancelledJobs ?? []), d.jobs.find((j) => j.id === job.id)!] }));
    expect(valueOf(r2).sendChangeOrder(id)).toEqual({ ok: false, reason: "job_closed" });
    expect(valueOf(r2).declineChangeOrder(sent, "no")).toEqual({ ok: false, reason: "job_closed" });
  });
  it("#3131 В2. «Вернуть» у отправки и у отказа — статус как был", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    await settle();
    const send = valueOf(r).sendChangeOrder(id);
    await settle();
    send.undo!();
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("draft");
    valueOf(r).sendChangeOrder(id);
    await settle();
    const dec = valueOf(r).declineChangeOrder(id, "no");
    await settle();
    dec.undo!();
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)).toMatchObject({ status: "sent" });
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)).not.toHaveProperty("declinedReason");
  });
  it("#3131 (ревью #3771). ДАНО работа закрыта на сервере (closed). КОГДА сохранить, одобрить или записать отказ. ТОГДА job_closed до очереди; подпись клиента после устного «да» и удаление черновика — проходят (как сервер)", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const draft = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    const sent = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 800)] }).id!;
    const yes = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 900)] }).id!;
    await settle();
    valueOf(r).sendChangeOrder(sent);
    valueOf(r).approveChangeOrder(yes, "manual");
    await settle();
    root!.unmount();
    const d = valueOf(r).db;
    const r2 = await open(() => ({ ...d, jobs: d.jobs.map((j) => (j.id === job.id ? { ...j, status: "done" as const, closed: true } : j)) }));
    const q = valueOf(r2).queue.length;
    expect(valueOf(r2).saveChangeOrder({ jobId: job.id, lines: [line("1", 500)] })).toEqual({ ok: false, reason: "job_closed" });
    expect(valueOf(r2).approveChangeOrder(draft, "manual")).toEqual({ ok: false, reason: "job_closed" });
    expect(valueOf(r2).approveChangeOrder(sent, "on_site", "<svg/>")).toEqual({ ok: false, reason: "job_closed" });
    expect(valueOf(r2).declineChangeOrder(sent, "no")).toEqual({ ok: false, reason: "job_closed" });
    await settle();
    expect(valueOf(r2).queue.length).toBe(q);
    expect(valueOf(r2).db.changeOrders!.find((c) => c.id === sent)!.status).toBe("sent");
    expect(valueOf(r2).approveChangeOrder(yes, "on_site", "<svg/>").ok).toBe(true);
    valueOf(r2).deleteChangeOrder(draft);
    await settle();
    expect(valueOf(r2).db.changeOrders!.some((c) => c.id === draft)).toBe(false);
  });
  it("#3131 (ревью #3771). ДАНО продавец без сделки этой работы. КОГДА одобрить, записать отказ или удалить черновик. ТОГДА отказ до очереди (как сервер: нет права), ничего не изменилось", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const draft = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    const sent = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 800)] }).id!;
    await settle();
    valueOf(r).sendChangeOrder(sent);
    await settle();
    root!.unmount();
    const d = valueOf(r).db;
    const r2 = await open(() => ({ ...d, members: d.members.map((m) => (m.id === d.me ? { ...m, roles: ["sales"] } : m)) }) as DB);
    valueOf(r2).setRole("sales");
    await settle();
    expect(valueOf(r2).role).toBe("sales");
    const q = valueOf(r2).queue.length;
    expect(valueOf(r2).approveChangeOrder(draft, "manual")).toEqual({ ok: false, reason: "not_found" });
    expect(valueOf(r2).declineChangeOrder(sent, "no")).toEqual({ ok: false, reason: "not_found" });
    valueOf(r2).deleteChangeOrder(draft);
    await settle();
    expect(valueOf(r2).queue.length).toBe(q);
    expect(valueOf(r2).db.changeOrders!.find((c) => c.id === draft)!.status).toBe("draft");
    expect(valueOf(r2).db.changeOrders!.find((c) => c.id === sent)!.status).toBe("sent");
    expect(valueOf(r2).db.jobs.find((j) => j.id === job.id)!.amountCents).toBe(120000);
    // the client's signature on the demo's page (/p/): the client is no employee — the link is the right (as the server's p_portal)
    expect(valueOf(r2).approveChangeOrder(sent, "portal", "M0 0 L10 10").ok).toBe(true);
    await settle();
    expect(valueOf(r2).db.changeOrders!.find((c) => c.id === sent)).toMatchObject({ status: "approved", approvalMethod: "portal" });
  });
  it("#3131 (отправка, после #3792). ДАНО работа закрыта на сервере (closed) или продавец без сделки этой работы. КОГДА отправить доп. работу клиенту. ТОГДА отказ до очереди, как у сервера (job_closed / not_found), черновик остаётся черновиком", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const draft = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    await settle();
    root!.unmount();
    const d = valueOf(r).db;
    const r2 = await open(() => ({ ...d, jobs: d.jobs.map((j) => (j.id === job.id ? { ...j, status: "done" as const, closed: true } : j)) }));
    const q2 = valueOf(r2).queue.length;
    expect(valueOf(r2).sendChangeOrder(draft)).toEqual({ ok: false, reason: "job_closed" });
    await settle();
    expect(valueOf(r2).queue.length).toBe(q2);
    expect(valueOf(r2).db.changeOrders!.find((c) => c.id === draft)!.status).toBe("draft");
    root!.unmount();
    const r3 = await open(() => ({ ...d, members: d.members.map((m) => (m.id === d.me ? { ...m, roles: ["sales"] } : m)) }) as DB);
    valueOf(r3).setRole("sales");
    await settle();
    const q3 = valueOf(r3).queue.length;
    expect(valueOf(r3).sendChangeOrder(draft)).toEqual({ ok: false, reason: "not_found" });
    await settle();
    expect(valueOf(r3).queue.length).toBe(q3);
    expect(valueOf(r3).db.changeOrders!.find((c) => c.id === draft)!.status).toBe("draft");
  });
  // #3860 (the founder, 03.12.2026): a completed job takes change orders — the server's «completed», told apart from «closed»
  const completed = (paidCents: number) => (d: DB): DB => {
    const x = withJob(d);
    return {
      ...x,
      jobs: x.jobs.map((j) => (j.id === d.jobs[0]!.id ? { ...j, status: "done" as const } : j)),
      invoices: x.invoices.map((i) => (i.id === "fin" ? { ...i, paidCents } : i)),
    };
  };
  it("#5522, #3860. ДАНО работа завершена, итоговый $1,080.00 оплачен. КОГДА «Клиент согласился» на +$450.00. ТОГДА новый счёт $450.00, итоговый и его оплата прежние, работа $1,650.00 и осталась завершённой; «Вернуть» возвращает всё", async () => {
    const r = await open(completed(108000));
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    const before = valueOf(r).db;
    const res = valueOf(r).approveChangeOrder(id, "manual");
    expect(res).toMatchObject({ ok: true });
    await settle();
    const d = valueOf(r).db;
    const co = d.changeOrders!.find((c) => c.id === id)!;
    expect(co).toMatchObject({ status: "approved", approvalMethod: "manual" });
    expect(d.invoices.find((i) => i.id === "fin")).toEqual(before.invoices.find((i) => i.id === "fin"));
    expect(d.invoices.find((i) => i.id === co.billedInvoiceId)).toMatchObject({ jobId: job.id, kind: "progress", totalCents: 45000, paidCents: 0 });
    expect(d.jobs.find((j) => j.id === job.id)).toMatchObject({ status: "done", amountCents: 165000 });
    expect(d.payments).toEqual(before.payments);
    res.undo!();
    await settle();
    expect(valueOf(r).db.invoices).toEqual(before.invoices);
    expect(valueOf(r).db.jobs).toEqual(before.jobs);
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === id)!.status).toBe("draft");
  });
  it("#5522. ДАНО работа завершена, итоговый $1,080.00 не оплачен. КОГДА подпись на +$450.00. ТОГДА растёт итоговый, второго счёта нет; работа завершена", async () => {
    const r = await open(completed(0));
    const job = valueOf(r).db.jobs[0]!;
    const n = valueOf(r).db.invoices.length;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("5", 9000)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "on_site", "<svg/>").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.invoices.find((i) => i.id === "fin")!.totalCents).toBe(153000);
    expect(d.invoices.length).toBe(n);
    expect(d.jobs.find((j) => j.id === job.id)).toMatchObject({ status: "done", amountCents: 165000 });
  });
  it("#5522. ДАНО работа завершена и оплачена. КОГДА согласовали −$148.00. ТОГДА кредит-нота $148.00, итоговый и оплата прежние", async () => {
    const r = await open((d) => {
      const x = completed(108000)(d);
      return { ...x, jobs: x.jobs.map((j) => (j.id === d.jobs[0]!.id ? { ...j, amountCents: 108000 } : j)) };
    });
    const job = valueOf(r).db.jobs[0]!;
    const id = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", -14800)] }).id!;
    await settle();
    expect(valueOf(r).approveChangeOrder(id, "manual").ok).toBe(true);
    await settle();
    const d = valueOf(r).db;
    expect(d.creditNotes!.find((x) => x.changeOrderId === id)).toMatchObject({ amountCents: 14800, status: "open" });
    expect(d.invoices.find((i) => i.id === "fin")).toMatchObject({ totalCents: 108000, paidCents: 108000 });
    expect(d.jobs.find((j) => j.id === job.id)).toMatchObject({ status: "done", amountCents: 93200 });
  });
  it("#5522. ДАНО работа завершена. КОГДА отправить ссылку, записать отказ, подписать на странице клиента. ТОГДА проходит, как на сервере", async () => {
    const r = await open(completed(108000));
    const job = valueOf(r).db.jobs[0]!;
    const a = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 700)] }).id!;
    const b = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 800)] }).id!;
    await settle();
    expect(valueOf(r).sendChangeOrder(a).ok).toBe(true);
    expect(valueOf(r).sendChangeOrder(b).ok).toBe(true);
    await settle();
    expect(valueOf(r).declineChangeOrder(a, "no").ok).toBe(true);
    expect(localChangeOrderPortal(valueOf(r).db, `${DEMO_CO_PREFIX}${b}`, "Acme", true)).toMatchObject({ status: "sent", amountCents: 800 });
    expect(valueOf(r).approveChangeOrder(b, "portal", "M0 0 L10 10").ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.filter((c) => c.id === a || c.id === b).map((c) => c.status).sort()).toEqual(["approved", "declined"]);
  });
  it("#3754. ДАНО строка с единицей «sq ft». КОГДА сохранить. ТОГДА единица в доп. работах; единица, которую сервер не примет, — bad_doc до очереди", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const res = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [{ ...line("2", 500), unit: "sq ft" }] });
    expect(res.ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => c.id === res.id)!.lines[0]!.unit).toBe("sq ft");
    expect(valueOf(r).saveChangeOrder({ jobId: job.id, lines: [{ ...line("1", 500), unit: "x".repeat(17) }] })).toMatchObject({ ok: false, reason: "bad_doc" });
  });
  it("#3785. ДАНО причина доп. работ. КОГДА в ней символ, разворачивающий текст (U+202E), управляющий C1 или длиннее 1000. ТОГДА bad_doc до очереди; перенос строки, табуляция и эмодзи с U+200D — сохраняются", async () => {
    const r = await open(withJob);
    const job = valueOf(r).db.jobs[0]!;
    const queueOf = () => (valueOf(r) as unknown as { queue: unknown[] }).queue.length;
    const queued = queueOf();
    for (const bad of ["why\u202eevil", "why\u0081", "wh\ufeffy", "x".repeat(1001)])
      expect(valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 500)], reason: bad })).toEqual({ ok: false, reason: "bad_doc" });
    expect(queueOf()).toBe(queued);
    const good = "line one\nline two\tend \u{1F468}\u200d\u{1F527}";
    const res = valueOf(r).saveChangeOrder({ jobId: job.id, lines: [line("1", 500)], reason: good });
    expect(res.ok).toBe(true);
    await settle();
    expect(valueOf(r).db.changeOrders!.find((c) => res.ok && c.id === res.id)!.reason).toBe(good);
  });
});
