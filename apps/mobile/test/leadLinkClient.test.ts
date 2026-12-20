/**
 * unit:leadLinkClient — #4841 (spec 04 S3): a lead of a person who is a client already is linked to that client, never made a second one.
 * Harness as test/undoOwnStore.test.ts (the demo). Test data.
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

/** a lead with no client of its own, given the phone of an existing client */
async function leadOfClient(r: Root<P>, over: { status?: string } = {}) {
  const d = () => valueOf(r).db;
  const client = d().customers.find((c) => c.phone && !c.mergedIntoId)!;
  const lead = d().leads.find((l) => !l.customerId && l.status !== "won")!;
  // the same person: the phone and the name (a phone alone is only a warning — see the test below)
  call(r, "updateLead", lead.id, { phone: client.phone, name: client.name });
  await settle();
  if (over.status) {
    call(r, "setCustomerStatus", client.id, over.status);
    await settle();
  }
  return { client, lead, d };
}

describe("unit:leadLinkClient — #4841: a lead of a person who is a client already goes to that client", () => {
  it("the estimate's target is the existing client: no second client, the lead is linked; one «Вернуть» takes the link back", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const n = d().customers.length;
    const t = call(r, "leadEstimateTarget", lead.id) as { customerId: string; propertyId: string; undo: () => boolean };
    await settle();
    expect(t.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().properties.some((p) => p.id === t.propertyId && p.customerId === client.id)).toBe(true);
    expect(t.undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
    expect(d().customers.length).toBe(n);
  });
  it("the builder's plan for such a lead names the existing client and writes nothing", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const before = JSON.stringify({ c: d().customers.length, p: d().properties.length, l: d().leads.find((l) => l.id === lead.id)!.customerId });
    const plan = call(r, "leadEstimatePlan", lead.id) as { customerId: string };
    await settle();
    expect(plan.customerId).toBe(client.id);
    expect(JSON.stringify({ c: d().customers.length, p: d().properties.length, l: d().leads.find((l) => l.id === lead.id)!.customerId })).toBe(before);
  });
  it("a lead won by hand is won at the existing client, not at a second one", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const n = d().customers.length;
    const undo = call(r, "convertLead", lead.id, "Signed (test)") as () => boolean;
    await settle();
    expect(d().customers.length).toBe(n);
    const won = d().leads.find((l) => l.id === lead.id)!;
    expect(won.status).toBe("won");
    expect(won.customerId).toBe(client.id);
    expect(undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
    expect(d().customers.length).toBe(n);
  });
  it("a client «do not service» is NOT linked by itself (the old way, a warning) — by hand «Это он» links it", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r, { status: "do_not_service" });
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).not.toBe(client.id);
    expect(d().customers.length).toBe(n + 1);
  });
  it("«Это он»: the chosen client gets the lead (also when it is «do not service»), «Вернуть» takes it back", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r, { status: "do_not_service" });
    const n = d().customers.length;
    const undo = call(r, "linkLeadToClient", lead.id, client.id) as () => boolean;
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
    expect(undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
  });
  it("a phone alone (another name, no email): NOT linked by itself — a household, a landlord, an office line; «Это он» links it by hand", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { name: "Zed Unrelated" });
    await settle();
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).not.toBe(client.id);
    expect(d().customers.length).toBe(n + 1);
  });
  it("«Это он» on a lead of another name still links it (by hand)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { name: "Zed Unrelated" });
    await settle();
    const n = d().customers.length;
    call(r, "linkLeadToClient", lead.id, client.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
  });
  it("a lead of another street: the plan keeps the existing client but a NEW property (the visit never goes to another address)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { address: "1 Nowhere Rd" });
    await settle();
    const plan = call(r, "leadEstimatePlan", lead.id) as { customerId: string; propertyId: string };
    expect(plan.customerId).toBe(client.id);
    expect(d().properties.some((p) => p.id === plan.propertyId)).toBe(false);
  });
  it("two clients with the phone: never chosen for the person (the old way, the card asks)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const other = d().customers.find((c) => c.id !== client.id && !c.mergedIntoId)!;
    call(r, "updateCustomer", other.id, { phone: client.phone });
    await settle();
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().customers.length).toBe(n + 1);
  });
});
