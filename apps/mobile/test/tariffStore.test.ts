/**
 * unit:tariffStore — #4722 (#3371 PR-D2; spec 44 §7.0 п.5, #4675): the server answers «tariff» (PT402) — the company plan is
 * not paid. The store parks the person's waiting changes (none erased, not a refusal, no «Ошибка синхронизации»), one card
 * says how many wait; a payment still goes (S93а); a read while they wait keeps the phone's copy (the plan and the site's new
 * leads are read); a read showing the company writing with another plan row sends them in their order and the card goes.
 * Harness as test/undoOwnStore.test.ts. Test data.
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
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { CompanyPlan, DB, Lead } from "../src/data/types";
import type { RejectedOp } from "../src/data/outboxRejected";

type Value = {
  db: DB;
  mode: string;
  syncError: string | null;
  rejectedOps: RejectedOp[];
  queue: { id: string; op: { k: string }; parked?: boolean }[];
  refresh: () => Promise<unknown>;
  updateCustomer: (id: string, patch: { name: string }) => unknown;
  recordPayment: (invoiceId: string, amountCents: number, method: string) => unknown;
  [k: string]: unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

const READ_ONLY: CompanyPlan = { status: "read_only", readOnlySince: "2026-12-01T00:00:00.000Z", source: "web", rowVersion: 3 };
const PAID: CompanyPlan = { status: "active", paidUntil: "2099-01-01T00:00:00.000Z", source: "web", rowVersion: 4 };
function companyWith(plan?: CompanyPlan, extra: Partial<DB> = {}): DB {
  const db = makeSeed();
  return { ...db, me: "u1", company: db.company ? { ...db.company, ...(plan ? { plan } : {}) } : db.company, ...extra };
}

async function signedIn(plan?: CompanyPlan): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve(companyWith(plan)));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}
async function read(r: Root<P>, db: DB) {
  const p = valueOf(r).refresh();
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve(db));
  await p;
  await settle();
}
const tariffError = async () => {
  const { ServerError } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
  return new ServerError("the company plan is not paid", 402, "PT402", "tariff");
};
const card = (r: Root<P>) => valueOf(r).rejectedOps.find((x) => x.id === "tariff.u1.c1");
const outbox = () => JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { id: string; op: { k: string }; parked?: boolean }[];

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:tariffStore — #4722", () => {
  it("#5362 review: what waits for the plan is marked «after the payment»; a parked change does not hold «Обновить данные»", async () => {
    const r = await signedIn(READ_ONLY);
    const id = valueOf(r).db.customers[0]!.id;
    valueOf(r).updateCustomer(id, { name: "New Name" });
    await settle();
    expect(await valueOf(r).refresh()).toEqual({ why: "waits", n: 1 });
    await tick();
    server.sends[0]!.d.reject(await tariffError());
    await settle();
    expect((valueOf(r).queue as { afterPay?: true }[]).map((q) => q.afterPay)).toEqual([true]);
    server.loads.length = 0;
    const p = valueOf(r).refresh();
    await settle();
    expect(server.loads.length).toBe(1);
    server.loads.splice(0).forEach((d) => d.reject(new Error("Failed to fetch")));
    expect(await p).toEqual({ why: "failed", error: "Failed to fetch" });
    (valueOf(r).setOnline as (v: boolean) => unknown)(false);
    await settle();
    expect(await valueOf(r).refresh()).toEqual({ why: "offline" });
  });

  it("«tariff»: the change waits parked (not erased, no sync error), one card; a payment goes on; a later change waits too", async () => {
    const r = await signedIn();
    const c = valueOf(r).db.customers[0]!;
    valueOf(r).updateCustomer(c.id, { name: "Renamed while unpaid (test)" });
    await settle();
    valueOf(r).recordPayment("i1", 100, "cash");
    await tick();
    const first = server.sends.shift()!;
    expect(first.op.k).toBe("customer.update");
    first.d.reject(await tariffError());
    await settle();
    await tick();
    // the payment (S93а) went past it; the client's change was not sent again
    expect(server.sends.map((x) => x.op.k)).toEqual(["payment.record"]);
    server.sends.splice(0).forEach((x) => x.d.resolve());
    await settle();
    expect(valueOf(r).syncError).toBeNull();
    expect(card(r)).toMatchObject({ count: 1, reason: "tariff", labelKey: "plan.rej.title" });
    await wait(300); // the outbox is written after 250 ms
    expect(outbox().filter((x) => x.op.k === "customer.update").map((x) => !!x.parked)).toEqual([true]);
    // a change made after the refusal waits with it: never sent, the card counts it
    valueOf(r).updateCustomer(c.id, { name: "Renamed again (test)" });
    await tick();
    expect(server.sends).toEqual([]);
    await tick();
    expect(card(r)?.count).toBe(2);
    expect(valueOf(r).db.customers.find((x) => x.id === c.id)!.name).toBe("Renamed again (test)");
  }, 20000);

  it("a read while they wait: the phone's copy stays (the change on it), the plan and a site's new lead are read; still unpaid — nothing goes", async () => {
    const r = await signedIn();
    const c = valueOf(r).db.customers[0]!;
    valueOf(r).updateCustomer(c.id, { name: "Renamed while unpaid (test)" });
    await tick();
    server.sends.shift()!.d.reject(await tariffError());
    await settle();
    const base = makeSeed();
    const siteLead: Lead = { ...base.leads[0]!, id: "lead-from-site-test", createdBy: undefined, status: "new" };
    await read(r, companyWith(READ_ONLY, { leads: [...base.leads, siteLead] }));
    expect(valueOf(r).db.customers.find((x) => x.id === c.id)!.name).toBe("Renamed while unpaid (test)");
    expect(valueOf(r).db.company?.plan?.status).toBe("read_only");
    expect(valueOf(r).db.leads.some((l) => l.id === "lead-from-site-test")).toBe(true);
    await tick();
    expect(server.sends).toEqual([]);
    expect(card(r)).toBeDefined();
    // the same unpaid row read again: still nothing
    await read(r, companyWith(READ_ONLY));
    await tick();
    expect(server.sends).toEqual([]);
  }, 20000);

  it("paid: a read showing the company writing with another plan row — the changes go in their order, the card goes", async () => {
    const r = await signedIn(READ_ONLY);
    const c = valueOf(r).db.customers[0]!;
    valueOf(r).updateCustomer(c.id, { name: "First (test)" });
    await settle();
    valueOf(r).updateCustomer(valueOf(r).db.customers[1]!.id, { name: "Second (test)" });
    await tick();
    server.sends.shift()!.d.reject(await tariffError());
    await settle();
    await tick();
    expect(server.sends).toEqual([]);
    await read(r, companyWith(PAID));
    expect(card(r)).toBeUndefined();
    await tick();
    const a = server.sends.shift()!;
    expect(a.op).toMatchObject({ k: "customer.update" });
    expect(JSON.stringify(a.op)).toContain("First (test)");
    a.d.resolve();
    await settle();
    await tick();
    expect(JSON.stringify(server.sends.shift()!.op)).toContain("Second (test)");
  }, 20000);

  it("review Ж1: a change parked while still in its toast — «Вернуть» takes it back (out of the queue, never sent); the refused one's closes", async () => {
    const r = await signedIn();
    const [c1, c2] = valueOf(r).db.customers;
    const undoA = valueOf(r).updateCustomer(c1!.id, { name: "Refused (test)" }) as () => unknown;
    await tick();
    const undoB = valueOf(r).updateCustomer(c2!.id, { name: "Parked in its toast (test)" }) as () => unknown;
    await settle();
    server.sends.shift()!.d.reject(await tariffError());
    await settle();
    expect(undoB()).toBe(true);
    await settle();
    expect(valueOf(r).db.customers.find((x) => x.id === c2!.id)!.name).toBe(c2!.name);
    await wait(300);
    expect(outbox().map((x) => JSON.stringify(x.op)).some((x) => x.includes("Parked in its toast"))).toBe(false);
    expect(undoA()).toBeUndefined();
    await read(r, companyWith(PAID));
    await tick();
    expect(server.sends.map((x) => JSON.stringify(x.op)).some((x) => x.includes("Parked in its toast"))).toBe(false);
  }, 20000);

  it("#4725: refused while the read says the company writes (the same row: a skew) — a probe 10 minutes after the refusal and on open", async () => {
    const r = await signedIn(PAID);
    valueOf(r).updateCustomer(valueOf(r).db.customers[0]!.id, { name: "Skew (test)" });
    await tick();
    server.sends.shift()!.d.reject(await tariffError());
    await settle();
    // the next read right after the refusal: nothing goes (not a second request within a minute — review Д1)
    await read(r, companyWith(PAID));
    await tick();
    expect(server.sends).toEqual([]);
    expect(card(r)).toBeDefined();
    // 10 minutes later: one probe; refused again — parked again
    const real = Date.now.bind(Date);
    const spy = vi.spyOn(Date, "now").mockImplementation(() => real() + 11 * 60_000);
    try {
      await read(r, companyWith(PAID));
      await tick();
      const again = server.sends.shift()!;
      expect(JSON.stringify(again.op)).toContain("Skew (test)");
      again.d.reject(await tariffError());
      await settle();
      expect(card(r)).toBeDefined();
    } finally {
      spy.mockRestore();
    }
    // the clock moved back (the phone corrected it): the next probe is not held for hours (review Д2)
    const back = vi.spyOn(Date, "now").mockImplementation(() => real() - 11 * 60_000);
    try {
      await read(r, companyWith(PAID));
      await tick();
      const third = server.sends.shift();
      expect(JSON.stringify(third?.op)).toContain("Skew (test)");
      third!.d.reject(await tariffError());
      await settle();
    } finally {
      back.mockRestore();
    }
    // the app opened again: its first read probes
    await wait(300); // the outbox written
    r.unmount();
    root = null;
    await signedIn(PAID);
    await tick();
    expect(server.sends.map((x) => JSON.stringify(x.op)).some((x) => x.includes("Skew (test)"))).toBe(true);
  }, 40000);

  it("#4725: a read whose plan request failed keeps the plan the phone knew (not «no plan»), the parked changes stay", async () => {
    const r = await signedIn(READ_ONLY);
    valueOf(r).updateCustomer(valueOf(r).db.customers[0]!.id, { name: "Unread plan (test)" });
    await tick();
    server.sends.shift()!.d.reject(await tariffError());
    await settle();
    const db = companyWith();
    await read(r, { ...db, company: { ...db.company!, planUnread: true } });
    expect(valueOf(r).db.company?.plan?.status).toBe("read_only");
    expect(valueOf(r).db.company).not.toHaveProperty("planUnread");
    await tick();
    expect(server.sends).toEqual([]);
    expect(card(r)).toBeDefined();
  }, 20000);
});

