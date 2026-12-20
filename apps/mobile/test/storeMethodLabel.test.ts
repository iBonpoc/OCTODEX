/**
 * unit:storeMethodLabel — #4858 PR3а: the name of an «Other» way of paying («Binance») goes with the payment. The queue ops and the
 * server already take it (#4968: payment.record / estimate.deposit / visit.pay `methodLabel`); the store now passes it — into the
 * payment itself (Payment.methodLabel, the history and the receipt read it) and into the op. Only for «other», trimmed; a named way
 * (Venmo) carries none. Harness as test/payOverpaidStore.test.ts, in the cloud as test/storeSync.test.ts.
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
const server = { loads: [] as ((v: unknown) => void)[], ops: [] as ({ k: string } & Record<string, unknown>)[] };
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => new Promise((res) => server.loads.push(res)),
}));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: { k: string } & Record<string, unknown>) => {
    server.ops.push(op);
    return new Promise(() => {}); // never answers: the op stays as it was sent
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB, ID, PaymentMethod } from "../src/data/types";

type Value = {
  db: DB;
  mode: string;
  payVisit: (visitId: ID, method: PaymentMethod, methodLabel?: string) => unknown;
  payDeposit: (id: ID, method: PaymentMethod, fromClient?: boolean, methodLabel?: string) => unknown;
  recordPayment: (invoiceId: ID, amountCents: number, method: PaymentMethod, reference?: string, fromClient?: boolean, methodLabel?: string) => unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.ops.length = 0;
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
});
afterEach(() => {
  root?.unmount();
  root = null;
  Object.assign(auth, { session: null, userId: null, company: null });
});

const openCloud = async (mutate: (db: DB) => DB = (d) => d, role = "owner") => {
  Object.assign(auth, { company: { companyId: "c1", role, companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  server.loads[0]!(mutate(makeSeed()));
  for (let i = 0; i < 40 && !valueOf(r).db.invoices.length; i++) {
    await settle();
    await wait(20);
  }
  return r;
};
const newPayment = (before: DB, after: DB, invoiceId: ID) => after.payments.find((x) => x.invoiceId === invoiceId && !before.payments.some((y) => y.id === x.id));
const sent = async (k: string) => {
  for (let i = 0; i < 40 && !server.ops.some((o) => o.k === k); i++) {
    await settle();
    await wait(20);
  }
  const op = server.ops.find((o) => o.k === k);
  expect(op, `the ${k} op is sent`).toBeDefined(); // a check of «no label» must not pass because nothing was sent
  return op!;
};

describe("unit:storeMethodLabel — #4858 PR3а", () => {
  it("С1. ДАНО счёт i1. КОГДА оплата «Другое» с названием « Binance ». ТОГДА у платежа и у операции очереди methodLabel «Binance»", async () => {
    const r = await openCloud();
    const before = valueOf(r).db;
    valueOf(r).recordPayment("i1", 10000, "other", undefined, false, " Binance ");
    await settle();
    expect(newPayment(before, valueOf(r).db, "i1")).toMatchObject({ method: "other", methodLabel: "Binance" });
    expect(await sent("payment.record")).toMatchObject({ method: "other", methodLabel: "Binance" });
  });
  it("С2. ДАНО счёт i1. КОГДА оплата Venmo (название передано по ошибке). ТОГДА названия нет ни у платежа, ни у операции", async () => {
    const r = await openCloud();
    const before = valueOf(r).db;
    valueOf(r).recordPayment("i1", 10000, "venmo", undefined, false, "Binance");
    await settle();
    const p = newPayment(before, valueOf(r).db, "i1")!;
    expect(p.method).toBe("venmo");
    expect(p.methodLabel).toBeUndefined();
    expect((await sent("payment.record")).methodLabel).toBeUndefined();
  });
  it("С3. ДАНО счёт i1. КОГДА «Другое» без названия (пробелы). ТОГДА названия нет — пустое не уходит", async () => {
    const r = await openCloud();
    const before = valueOf(r).db;
    valueOf(r).recordPayment("i1", 10000, "other", undefined, false, "   ");
    await settle();
    expect(newPayment(before, valueOf(r).db, "i1")!.methodLabel).toBeUndefined();
    expect((await sent("payment.record")).methodLabel).toBeUndefined();
  });
  it("С4. ДАНО смета e6 с задатком, счёта задатка ещё нет. КОГДА задаток «Другое · Wise». ТОГДА платёж и операция estimate.deposit несут «Wise»", async () => {
    const r = await openCloud();
    const before = valueOf(r).db;
    valueOf(r).payDeposit("e6", "other", false, "Wise");
    await settle();
    const p = valueOf(r).db.payments.find((x) => !before.payments.some((y) => y.id === x.id));
    expect(p).toMatchObject({ method: "other", methodLabel: "Wise" });
    expect(await sent("estimate.deposit")).toMatchObject({ method: "other", methodLabel: "Wise" });
  });
  const halfDeposit = (d: DB): DB => ({ ...d, estimates: d.estimates.map((e) => (e.id === "e5" ? { ...e, depositPaidAt: undefined } : e)), invoices: d.invoices.map((i) => (i.id === "i5" ? { ...i, paidCents: 10000, paidAt: undefined } : i)) });
  it("С5. ДАНО счёт задатка i5 сметы e5 оплачен частично. КОГДА задаток «Другое · Wise». ТОГДА платёж и payment.record несут «Wise» (путь через recordPayment)", async () => {
    const r = await openCloud(halfDeposit);
    const before = valueOf(r).db;
    valueOf(r).payDeposit("e5", "other", false, "Wise");
    await settle();
    expect(newPayment(before, valueOf(r).db, "i5")).toMatchObject({ method: "other", methodLabel: "Wise" });
    expect(await sent("payment.record")).toMatchObject({ method: "other", methodLabel: "Wise" });
  });
  it("С6. ДАНО продавец, счёт задатка i5 оплачен частично. КОГДА весь задаток «Другое · Wise». ТОГДА уходит estimate.deposit с «Wise»", async () => {
    const r = await openCloud(halfDeposit, "sales");
    const before = valueOf(r).db;
    valueOf(r).recordPayment("i5", 24200, "other", undefined, false, "Wise");
    await settle();
    expect(newPayment(before, valueOf(r).db, "i5")).toMatchObject({ method: "other", methodLabel: "Wise" });
    expect(await sent("estimate.deposit")).toMatchObject({ method: "other", methodLabel: "Wise" });
  });
  it("С7. ДАНО выезд v4 работы j5 с остатком. КОГДА мастер принимает оплату «Другое · Zelle Biz». ТОГДА платёж и visit.pay несут название", async () => {
    const r = await openCloud();
    const before = valueOf(r).db;
    valueOf(r).payVisit("v4", "other", "Zelle Biz");
    await settle();
    const p = valueOf(r).db.payments.find((x) => !before.payments.some((y) => y.id === x.id));
    expect(p).toMatchObject({ method: "other", methodLabel: "Zelle Biz" });
    expect(await sent("visit.pay")).toMatchObject({ method: "other", methodLabel: "Zelle Biz" });
  });
});
