/**
 * unit:visitActionAtStore — #866: «work started» and the signature put the moment of the action into the op, so the
 * queue sending it hours later does not move it. Red before the fix (no `at`). Harness as test/undoOwnStore.test.ts.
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
type Value = { db: DB; mode: string; advanceVisit: (id: string) => unknown; signVisit: (id: string, path: string) => unknown };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
});
afterEach(() => {
  vi.useRealTimers();
  root?.unmount();
  root = null;
});

async function signedIn(step: "on_site" | "working"): Promise<{ r: Root<P>; id: string }> {
  const db = makeSeed();
  const v = db.visits.find((x) => x.kind !== "inspection")!;
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve({ ...db, me: "u1", visits: db.visits.map((x) => (x.id === v.id ? { ...x, step } : x)) }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return { r, id: v.id };
}
/** the outbox tick sends what waits; wait for the first op of this kind */
async function sentOp(k: string) {
  for (let i = 0; i < 40 && !server.sends.some((x) => x.op.k === k); i++) {
    await new Promise((res) => setTimeout(res, 100));
    await settle();
  }
  return server.sends.find((x) => x.op.k === k)!.op;
}

describe("unit:visitActionAtStore — #866", () => {
  it("«work started»: the op carries the time of the tap", { timeout: 15_000 }, async () => {
    const { r, id } = await signedIn("on_site");
    const before = Date.now();
    valueOf(r).advanceVisit(id);
    const op = await sentOp("visit.step");
    expect(op).toMatchObject({ k: "visit.step", visitId: id, to: "working" });
    const at = Date.parse(String(op.at));
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(Date.now());
  });
  it("the signature: the op carries the time of the signature", { timeout: 15_000 }, async () => {
    const { r, id } = await signedIn("working");
    const before = Date.now();
    valueOf(r).signVisit(id, "M0 0 L1 1");
    const op = await sentOp("visit.sign");
    expect(op).toMatchObject({ k: "visit.sign", visitId: id, svg: "M0 0 L1 1" });
    const at = Date.parse(String(op.at));
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(Date.now());
  });
});
