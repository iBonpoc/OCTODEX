/**
 * unit:invoiceDueDays — #4995: «Выставить счёт» takes its due day from the company's «Срок оплаты счетов»
 * (payment.invoiceDueDays: 0 «при получении», 15, 30) — the same engine rule as a change order's invoice
 * (changeOrderInvoiceDue). Was: always today. Red before the fix (15 days → due today). Harness as test/undoOwnStore.test.ts.
 * Test data.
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
import type { DB } from "../src/data/types";
import { changeOrderInvoiceDue } from "@octo/estimating-engine";
import { companyToday, setZone } from "../src/features/zone";
import { isOverdue } from "../src/data/selectors";

type Value = { db: DB; mode: string; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
let root: Root<P> | null = null;

type Fn = (...a: unknown[]) => unknown;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as Fn)(...a);

/** the seed company with its «Срок оплаты счетов» (undefined — never set) */
async function signedIn(dueDays: number | undefined): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const db = makeSeed();
  const company = { ...db.company!, payment: { ...db.company!.payment, ...(dueDays === undefined ? {} : { invoiceDueDays: dueDays }) } };
  if (dueDays === undefined) delete (company.payment as { invoiceDueDays?: number }).invoiceDueDays;
  server.loads.splice(0).forEach((d) => d.resolve({ ...db, me: "u1", company }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}

/** bill $5 of a job that has room for it (a new $5 line first, as undoOwnStore) → the new invoice and its op */
async function issue(r: Root<P>) {
  const job = valueOf(r).db.jobs.find((j) => !j.estimateId && j.status !== "done" && valueOf(r).db.invoices.some((i) => i.jobId === j.id))!;
  expect(job).toBeDefined();
  call(r, "saveJobLine", { id: "00000000-0000-4000-8000-0000000049a1", jobId: job.id, position: 99, name: "Extra (test)", quantity: "1", unitPriceCents: 500, taxable: false }, true);
  await settle();
  const before = new Set(valueOf(r).db.invoices.map((i) => i.id));
  const day = companyToday();
  expect(call(r, "issueInvoice", job.id, "progress", 500, "Extra (test)")).not.toBeNull();
  await settle();
  const inv = valueOf(r).db.invoices.find((i) => !before.has(i.id))!;
  // the outbox sends one op at a time: answer each until the invoice's op is out
  for (let i = 0; i < 6 && !server.sends.some((x) => x.op.k === "invoice.issue"); i++) {
    await wait(1700); // the outbox tick
    server.sends.forEach((x) => x.d.resolve());
    await settle();
  }
  const op = server.sends.map((s) => s.op).find((o) => o.k === "invoice.issue" && o.id === inv.id)!;
  expect(op).toBeDefined();
  return { inv, op, day };
}

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
  setZone("America/Los_Angeles");
  // the clock at noon in LA (CHECKS §9, rule 19): only Date — the outbox timers stay real
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T12:00:00-08:00"));
});
afterEach(() => {
  root?.unmount();
  root = null;
  vi.useRealTimers();
});

describe("unit:invoiceDueDays — #4995", () => {
  it("«Срок оплаты счетов» 15 days: the invoice and its op are due the day + 15 (was: today)", async () => {
    const { inv, op, day } = await issue(await signedIn(15));
    expect(day).toBe("2026-12-10");
    expect(op.dueDate).toBe("2026-12-25");
    expect(inv.dueDate).toBe("2026-12-25");
  }, 20000);
  it("«при получении» (0): due today, as before", async () => {
    const { inv, op } = await issue(await signedIn(0));
    expect(op.dueDate).toBe("2026-12-10");
    expect(inv.dueDate).toBe("2026-12-10");
  }, 20000);
  it("a company that never set it: due today, as before", async () => {
    const { inv, op } = await issue(await signedIn(undefined));
    expect(op.dueDate).toBe("2026-12-10");
    expect(inv.dueDate).toBe("2026-12-10");
  }, 20000);
  it("overdue from the day after the due day, by the company's clock (LA midnight)", () => {
    const due = changeOrderInvoiceDue("2026-12-01", 15); // 2026-12-16
    expect(due).toBe("2026-12-16");
    expect(isOverdue(due, Date.parse("2026-12-16T23:59:00-08:00"), "America/Los_Angeles")).toBe(false);
    expect(isOverdue(due, Date.parse("2026-12-17T00:01:00-08:00"), "America/Los_Angeles")).toBe(true);
    // «при получении»: due the day it was sent, red the next day (founder 20.12, #4989)
    expect(isOverdue("2026-12-01", Date.parse("2026-12-01T23:59:00-08:00"), "America/Los_Angeles")).toBe(false);
    expect(isOverdue("2026-12-01", Date.parse("2026-12-02T00:01:00-08:00"), "America/Los_Angeles")).toBe(true);
  });
});
