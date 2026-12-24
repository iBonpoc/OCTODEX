/**
 * unit:estimateForClient — #5243 (docs/specs/49 §14): the store names the client the person saw; the estimate given to another one is not sent, not signed; the
 * server's refusal is a card at once and does not hold the queue. Harness as test/leadLinkClient.test.ts. Test data.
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
import type { DB } from "../src/data/types";
import { sameClient } from "../src/features/clients";
import { NO_UNDO } from "../src/data/undo";
import { makeSeed } from "../src/data/seed";

type Value = { db: DB; mode: string; refresh: () => Promise<void>; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
async function demo(): Promise<Root<P>> {
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  expect(valueOf(r).mode).toBe("demo");
  return r;
}
type Fn = (...a: unknown[]) => unknown;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as Fn)(...a);
const undoOf = (x: unknown): (() => unknown) => (typeof x === "function" ? (x as () => unknown) : (x as { undo: () => unknown }).undo);

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { ready: true, session: null, company: null, userId: null });
});
afterEach(() => {
  root?.unmount?.();
  root = null;
});

type Item = { op: { k: string } & Record<string, unknown> };
const queued = (k: string): Item["op"][] => {
  const out: Item["op"][] = [];
  const walk = (x: unknown): void => {
    if (!x || typeof x !== "object") return;
    if ((x as { k?: unknown }).k === k) out.push(x as Item["op"]);
    Object.values(x).forEach(walk);
  };
  walk(JSON.parse(storage.get("octo.outbox.v1") ?? "[]"));
  return out;
};
/** signed in: a draft of client A, another client B */
async function cloud(): Promise<{ r: Root<P>; id: string; a: string; b: string; d: () => DB }> {
  const seed = makeSeed();
  const e = seed.estimates.find((x) => x.status === "draft" && x.doc) ?? seed.estimates.find((x) => x.doc)!;
  Object.assign(e, { status: "draft", sentAt: undefined, lastSentAt: undefined, token: undefined, approval: undefined });
  const b = seed.customers.find((c) => c.id !== e.customerId && !c.mergedIntoId)!;
  Object.assign(auth, { session: {}, userId: seed.me, company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((x) => x.resolve(seed));
  await settle();
  return { r, id: e.id, a: e.customerId, b: b.id, d: () => valueOf(r).db };
}

describe("unit:estimateForClient — whom the person saw", () => {
  it("С1: the send names the client and its own id; each new send — a new one", async () => {
    const { r, id, a } = await cloud();
    call(r, "sendEstimate", id, "t".repeat(24), a);
    await settle();
    const [op] = queued("estimate.send").length ? queued("estimate.send") : server.sends.map((s) => s.op).filter((o) => o.k === "estimate.send");
    expect(op).toMatchObject({ id, customerId: a });
    expect(String(op!.opId)).toMatch(/^[0-9a-f-]{36}$/);
    call(r, "sendEstimate", id, "t".repeat(24), a);
    await settle();
    const ids = new Set([...queued("estimate.send"), ...server.sends.map((s) => s.op).filter((o) => o.k === "estimate.send")].map((o) => o.opId));
    expect(ids.size).toBe(2);
  });
  it("С1, С3: the client has changed while the SMS window or the signature stood open — nothing is written, nothing is queued", async () => {
    const { r, id, a, b, d } = await cloud();
    const place = d().properties.find((p) => p.customerId === b)?.id ?? d().estimates.find((e) => e.id === id)!.propertyId;
    const e = d().estimates.find((x) => x.id === id)!;
    call(r, "saveEstimate", { id, customerId: b, propertyId: place, title: e.title, doc: e.doc, leadId: e.leadId });
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.customerId).toBe(b);
    expect(call(r, "sendEstimate", id, "t".repeat(24), a)).toBe(NO_UNDO);
    expect(call(r, "signEstimate", id, "M0 0 L7 7", a)).toBe(NO_UNDO);
    expect(call(r, "approveEstimate", id, { optionId: e.doc!.options[0]!.id, addonIds: [], signerName: "A", signature: "M0 0 L7 7", channel: "on_site" }, a)).toBe(NO_UNDO);
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.status).toBe("draft");
    expect([...queued("estimate.send"), ...queued("estimate.sign"), ...queued("estimate.approve")]).toEqual([]);
  });
  it("С2: a card merged since is the same client — once, twice; a loop ends", () => {
    const c = (id: string, mergedIntoId?: string) => ({ id, mergedIntoId });
    const db = { customers: [c("a", "b"), c("b", "c"), c("c"), c("x", "y"), c("y", "x")] } as unknown as DB;
    expect(["a", "b", "c"].map((s) => sameClient(db, s, "c"))).toEqual([true, true, true]);
    expect([sameClient(db, "c", "a"), sameClient(db, "x", "c"), sameClient(db, undefined, "c"), sameClient(db, "a", undefined)]).toEqual([false, false, false, false]);
  });
  it("the link of the first client leaves the draft with him", async () => {
    const { r, id, b, d } = await cloud();
    const e = d().estimates.find((x) => x.id === id)!;
    call(r, "sendEstimate", id, "t".repeat(24));
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.token).toBeTruthy();
    const place = d().properties.find((p) => p.customerId === b)?.id ?? e.propertyId;
    const sent = d().estimates.find((x) => x.id === id)!;
    Object.assign(sent, { status: "draft" });
    call(r, "saveEstimate", { id, customerId: b, propertyId: place, title: e.title, doc: e.doc });
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.token).toBeUndefined();
  });
});

describe("unit:estimateForClient — the server's refusal", () => {
  it("С1: one try, a card with the reason, and the next op goes on", async () => {
    const { r, id, a, d } = await cloud();
    call(r, "sendEstimate", id, "t".repeat(24), a);
    call(r, "updateLead", d().leads[0]!.id, { name: "Next Op" });
    await settle();
    void call(r, "syncNow");
    await settle();
    const i = server.sends.findIndex((s) => s.op.k === "estimate.send");
    expect(i).toBeGreaterThan(-1);
    server.sends[i]!.d.reject(Object.assign(new Error("the estimate has another client now"), { code: "22023", hint: "estimate_client_changed", status: 400 }));
    await settle();
    void call(r, "syncNow");
    await settle();
    expect(server.sends.filter((s) => s.op.k === "estimate.send")).toHaveLength(1);
    expect(server.sends.some((s) => s.op.k === "lead.update")).toBe(true);
    const cards = JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]") as { reason?: string; labelKey?: string; href?: string }[];
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ reason: "estimate_client_changed", labelKey: "est.rej.notSent", href: `/estimate/${id}` });
  });
});
