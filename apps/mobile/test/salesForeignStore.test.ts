/**
 * unit:salesForeignStore — #4986: an action on another person's deal of a salesman (a record that came without money,
 * moneyHidden) is not made: the phone's data does not change, nothing goes to the queue (the server would refuse it or
 * write 0 rows — the change would vanish without a word), «Отменить» has nothing to take back. His own job — as before.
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
import type { DB } from "../src/data/types";
import { NO_UNDO } from "../src/data/undo";

type Value = { db: DB; mode: string; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
let root: Root<P> | null = null;

type Fn = (...a: unknown[]) => unknown;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as Fn)(...a);


async function salesman(): Promise<{ r: Root<P>; foreignId: string; ownId: string }> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "sales", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const db = makeSeed();
  const [a, b] = db.jobs;
  const jobs = db.jobs.map((j) => (j.id === a!.id ? { ...j, moneyHidden: true } : j));
  server.loads.splice(0).forEach((d) => d.resolve({ ...db, me: "u1", jobs }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return { r, foreignId: a!.id, ownId: b!.id };
}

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

describe("unit:salesForeignStore — #4986", () => {
  it("a line on another's job: nothing changes, nothing is queued, «Отменить» takes nothing back", async () => {
    const { r, foreignId } = await salesman();
    const before = valueOf(r).db;
    const undo = call(r, "saveJobLine", { id: "00000000-0000-4000-8000-0000000049f1", jobId: foreignId, position: 99, name: "Extra (test)", quantity: "1", unitPriceCents: 500, taxable: false }, true);
    await settle();
    await wait(1700); // the outbox tick
    await settle();
    expect(valueOf(r).db.jobLines ?? []).toEqual(before.jobLines ?? []);
    expect(server.sends.filter((x) => x.op.k === "jobLine.save")).toEqual([]);
    expect(typeof undo === "function" ? (undo as () => unknown)() : false).toBeFalsy();
  }, 20000);
  it("his own job: the line is made, as before", async () => {
    const { r, ownId } = await salesman();
    call(r, "saveJobLine", { id: "00000000-0000-4000-8000-0000000049f2", jobId: ownId, position: 99, name: "Extra (test)", quantity: "1", unitPriceCents: 500, taxable: false }, true);
    await settle();
    expect((valueOf(r).db.jobLines ?? []).some((l) => l.id === "00000000-0000-4000-8000-0000000049f2")).toBe(true);
  }, 20000);
  it("#5079: an expense on another's job, new or moved there: NO_UNDO, nothing changes, nothing is queued; on none — made", async () => {
    const { r, foreignId } = await salesman();
    const x = { jobId: foreignId, vendor: "T (test)", category: "other", amountCents: 100 };
    const before = valueOf(r).db.expenses;
    expect(call(r, "addExpense", x)).toBe(NO_UNDO);
    await settle();
    expect(valueOf(r).db.expenses).toEqual(before);
    expect(call(r, "addExpense", { ...x, jobId: null })).not.toBe(NO_UNDO);
    await settle();
    const made = valueOf(r).db.expenses.find((e) => e.vendor === "T (test)")!;
    expect(made.jobId).toBeNull();
    expect(call(r, "updateExpense", made.id, { jobId: foreignId }, { jobId: null })).toBe(NO_UNDO);
    await settle();
    expect(valueOf(r).db.expenses.find((e) => e.id === made.id)!.jobId).toBeNull();
  }, 20000);
});
