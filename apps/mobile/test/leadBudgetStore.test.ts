/**
 * unit:leadBudgetStore — #4994 (review of the director 20.12): a new lead's budget reaches the server. The request form's
 * «only a change of the budget» rule compared the new lead with itself, and lead.add went without it. Red before the fix.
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

type P = { children: null };
type Value = { db: DB; mode: string; [k: string]: unknown };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
});
afterEach(() => {
  root?.unmount?.();
  root = null;
});

describe("#4994 a new lead's budget", () => {
  it("lead.add carries the budget typed in; an edit that does not touch it sends none", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((d) => d.resolve({ ...makeSeed(), me: "u1" }));
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    const add = valueOf(r).addLead as (l: object) => { id: string };
    const { id } = add({ name: "Budget Lead (test)", phone: "(555) 010-4994", city: "Glendale", sourceId: "", message: "", budgetCents: 150000 });
    await wait(1700);
    await settle();
    const sent = server.sends.find((x) => x.op.k === "lead.add");
    expect((sent?.op.cols as Record<string, unknown>).budget_cents).toBe(150000);
    sent!.d.resolve();
    await settle();
    // the request form saved again with the same budget: no budget in the update (only a change goes)
    (valueOf(r).updateLead as (id: string, p: object) => unknown)(id, { service: "Gutters", budgetCents: 150000 });
    await wait(1700);
    await settle();
    const upd = server.sends.find((x) => x.op.k === "lead.update");
    expect(upd?.op.cols).toEqual({ service_requested: "Gutters" });
  });
});
