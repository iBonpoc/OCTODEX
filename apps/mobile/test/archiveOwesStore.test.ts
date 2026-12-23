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
import type { CustomerStatus, DB } from "../src/data/types";
import { canArchive } from "../src/features/clients";

/**
 * unit:archiveOwesStore — #3044 / #3162: the store itself refuses to make a client who owes inactive — whichever screen asks
 * (the header's status menu, the list's swipe): nothing is queued, the status stays. A client who owes nothing is made inactive
 * and the op goes. (Was a test reading store.tsx's source; #3162 — behaviour, not text.) Harness as estimateSaveFromStatusStore.
 */
type Value = { db: DB; mode: string; setCustomerStatus: (id: string, s: CustomerStatus, reason?: string) => () => unknown; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

async function signedIn(change: (d: DB) => DB = (d) => d): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve(change({ ...makeSeed(), me: "u1" })));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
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

describe("unit:archiveOwesStore — a client who owes is not made inactive (#3044, #3162)", () => {
  it("the debtor: «archived» is refused by the store — the status stays, nothing is queued", async () => {
    const r = await signedIn();
    const db = valueOf(r).db;
    const debtor = db.customers.find((c) => c.status !== "archived" && !canArchive(db, c.id))!;
    expect(debtor, "the demo has a client who owes").toBeTruthy();
    valueOf(r).setCustomerStatus(debtor.id, "archived");
    await settle();
    await tick();
    expect(valueOf(r).db.customers.find((c) => c.id === debtor.id)!.status).toBe(debtor.status);
    expect(server.sends.filter((x) => x.op.k === "customer.status")).toEqual([]);
  });
  it("a client who owes nothing: made inactive at once, the op goes", async () => {
    const r = await signedIn();
    const db = valueOf(r).db;
    // a client who owes nothing and is not inactive yet (the demo's: active or prospect)
    const free = db.customers.find((c) => c.status !== "archived" && c.status !== "do_not_service" && canArchive(db, c.id))!;
    expect(free, "the demo has a client who owes nothing").toBeTruthy();
    valueOf(r).setCustomerStatus(free.id, "archived");
    await settle();
    expect(valueOf(r).db.customers.find((c) => c.id === free.id)!.status).toBe("archived");
    await tick();
    expect(server.sends.find((x) => x.op.k === "customer.status")?.op).toMatchObject({ k: "customer.status", id: free.id, status: "archived" });
  });
  it("#5119 out of the archive: only from the archive — a «do not service» set meanwhile stays; any other change goes as before", async () => {
    let id = "";
    let other = "";
    const r = await signedIn((d) => {
      [id, other] = d.customers.filter((c) => (c.status ?? "active") === "active").map((c) => c.id) as [string, string];
      return { ...d, customers: d.customers.map((c) => (c.id === id ? { ...c, status: "archived" as const } : c)) };
    });
    valueOf(r).setCustomerStatus(id, "active");
    await tick();
    const sent = server.sends.find((x) => x.op.k === "customer.status")!;
    expect(sent.op).toMatchObject({ id, status: "active", from: "archived" });
    sent.d.resolve();
    await settle();
    valueOf(r).setCustomerStatus(other, "do_not_service", "e2e");
    await tick();
    const next = server.sends.filter((x) => x.op.k === "customer.status").at(-1)!.op;
    expect(next).toMatchObject({ id: other, status: "do_not_service" });
    expect(next).not.toHaveProperty("from");
  });
});
