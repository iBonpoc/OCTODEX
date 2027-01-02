/**
 * #5693: what a screen under the open one reads (nav/holdRule `holder`, used by data/store `StoreHold`) — on the real store:
 * its copy of the data waits, but what it does goes into the live data, and «Вернуть» pressed there takes back only its own.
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
import { holder } from "../src/nav/holdRule";
import type { DB } from "../src/data/types";

type Value = { db: DB; mode: string; role: string; updateLead: (id: string, patch: { name?: string; city?: string }) => unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
beforeEach(() => storage.clear());
afterEach(() => {
  root?.unmount();
  root = null;
});
const undoOf = (x: unknown): (() => unknown) => (typeof x === "function" ? (x as () => unknown) : (x as { undo: () => unknown }).undo);

describe("a held screen on the real store", () => {
  it("behind: the data waits; its write lands on the live data; «Вернуть» takes back its own only; in front — all is current at once", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const give = holder<Value>();
    const front = give(valueOf(r), false);
    const id = front.db.leads[0]!.id, name = front.db.leads[0]!.name;
    expect(give(valueOf(r), true)).toBe(front);
    // a screen in front writes
    valueOf(r).updateLead(id, { city: "Written in front" });
    await settle();
    const behind = give(valueOf(r), true);
    expect(behind).toBe(front);
    expect(behind.db.leads[0]!.city).not.toBe("Written in front");
    // the hidden screen writes (a «Вернуть» still up, a timer): on top of what is there now, not over it
    const done = behind.updateLead(id, { name: "Written behind" });
    await settle();
    const lead = () => valueOf(r).db.leads.find((l) => l.id === id)!;
    expect([lead().name, lead().city]).toEqual(["Written behind", "Written in front"]);
    undoOf(done)();
    await settle();
    expect([lead().name, lead().city]).toEqual([name, "Written in front"]);
    // back in front: the first value it is given is the current one
    expect(give(valueOf(r), false).db).toBe(valueOf(r).db);
  });
  it("an action keeps its identity while the store's does (a screen's effect does not run again for the hold)", () => {
    const save = () => 1;
    const base = { mode: "demo", role: "director", db: { me: "m", company: null }, save };
    const give = holder<typeof base>();
    const a = give(base, false), b = give({ ...base }, false);
    expect(b.save).toBe(a.save);
    expect(give({ ...base, save: () => 2 }, false).save).not.toBe(a.save);
    expect(a.save()).toBe(2);
  });
});
