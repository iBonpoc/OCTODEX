/**
 * unit:noAddressStore — #5331: on the phone a client without an address has no property; a lead's estimate or visit, which cannot be
 * without one (NOT NULL), gets an empty one at ITS client — never a second client. Harness as test/leadLinkClient.test.ts. Test data.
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
const sends: ({ k: string } & Record<string, unknown>)[] = [];
const loads: ((v: unknown) => void)[] = [];
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: () => new Promise((ok) => void loads.push(ok)) }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async (op: { k: string }) => void sends.push(op as { k: string } & Record<string, unknown>),
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB, Lead } from "../src/data/types";

type Value = { db: DB; mode: string; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as (...x: unknown[]) => unknown)(...a);
const LEAD = "lead-no-address";
const lead: Lead = { id: LEAD, name: "Zoe Quill (test)", phone: "", email: "zoe.quill@example.com", city: "", sourceId: "", message: "", status: "replied", receivedAt: "2026-12-20T18:00:00.000Z" } as Lead;
let root: Root<P> | null = null;
async function signedIn(role: string, over: Partial<Lead> = {}, patch: (d: DB) => DB = (d) => d): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role, companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const d0 = makeSeed();
  loads.splice(0).forEach((ok) => ok(patch({ ...d0, me: "u1", leads: [...d0.leads, { ...lead, ...over }] })));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  expect(leadIn(r)).toBeTruthy();
  return r;
}
async function sent(k: string) {
  for (let i = 0; i < 4 && !sends.some((x) => x.k === k); i++) {
    await new Promise((res) => setTimeout(res, 1700)); // the outbox tick
    await settle();
  }
  return sends.find((x) => x.k === k)!;
}
const leadIn = (r: Root<P>) => valueOf(r).db.leads.find((l) => l.id === LEAD)!;
const placesOf = (r: Root<P>, id: string) => valueOf(r).db.properties.filter((p) => p.customerId === id);

beforeEach(() => {
  storage.clear();
  sends.length = 0;
  loads.length = 0;
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:noAddressStore — #5331", () => {
  it("a client without an address: no property on the phone, no id of one in the op", async () => {
    const r = await signedIn("owner");
    const n = valueOf(r).db.properties.length;
    const x = call(r, "addCustomer", { name: "Ann (test)", phone: "", email: "ann@example.com", sourceId: "", address: " ", city: "" }) as { id: string; propertyId?: string; undo: () => unknown };
    await settle();
    expect(x.propertyId).toBeUndefined();
    expect(valueOf(r).db.properties).toHaveLength(n);
    const op = await sent("customer.create");
    expect("propertyId" in op).toBe(false);
  }, 30_000);
  it("«Вернуть» takes that client out", async () => {
    const r = await signedIn("owner");
    const x = call(r, "addCustomer", { name: "Ann (test)", phone: "", email: "ann@example.com", sourceId: "", address: "", city: "" }) as { id: string; undo: () => unknown };
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.id === x.id)).toBe(true);
    x.undo();
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.id === x.id)).toBe(false);
  });
  it("only the city is an address too: the property is there, with the id of the op", async () => {
    const r = await signedIn("owner");
    const x = call(r, "addCustomer", { name: "Ann (test)", phone: "(818) 555-0100", sourceId: "", address: "", city: "Pasadena" }) as { id: string; propertyId?: string };
    await settle();
    expect(placesOf(r, x.id).map((p) => [p.id, p.city])).toEqual([[x.propertyId, "Pasadena"]]);
    expect((await sent("customer.create")).propertyId).toBe(x.propertyId);
  }, 30_000);
  it("a lead without an address won by hand: the client without a property, the lead without one", async () => {
    const r = await signedIn("owner");
    call(r, "convertLead", LEAD, "Signed (test)");
    await settle();
    const l = leadIn(r);
    expect(l).toMatchObject({ status: "won" });
    expect(l.propertyId).toBeUndefined();
    expect(placesOf(r, l.customerId!)).toEqual([]);
    expect("propertyId" in (await sent("lead.convert"))).toBe(false);
  }, 30_000);
  it("a lead with a ZIP alone keeps it: the property is made with it", async () => {
    const r = await signedIn("owner", { zip: "91101" });
    call(r, "convertLead", LEAD, "Signed (test)");
    await settle();
    expect(placesOf(r, leadIn(r).customerId!).map((p) => p.place?.zip)).toEqual(["91101"]);
  });
  it("a lead whose client has no property, won: no id of a property that does not exist (the server refused the win)", async () => {
    const r = await signedIn("owner", { customerId: "c-bare" }, (d) => ({ ...d, customers: [...d.customers, { ...d.customers[0]!, id: "c-bare", name: "Zoe Quill (test)", people: undefined }] }));
    call(r, "convertLead", LEAD, "Signed (test)");
    await settle();
    expect(leadIn(r)).toMatchObject({ status: "won", customerId: "c-bare" });
    expect("propertyId" in (await sent("lead.convert"))).toBe(false);
  }, 30_000);
  it("review 4: a lead WITH an address, whose client has no property, won: the property is made at that client; one «Вернуть» takes both back", async () => {
    const r = await signedIn("owner", { customerId: "c-bare", address: "5 Pine St", city: "Pasadena" }, (d) => ({ ...d, customers: [...d.customers, { ...d.customers[0]!, id: "c-bare", name: "Zoe Quill (test)", people: undefined }] }));
    const undo = call(r, "convertLead", LEAD, "Signed (test)") as () => unknown;
    await settle();
    const [p, ...more] = placesOf(r, "c-bare");
    expect([p?.address, p?.place?.city, more.length]).toEqual(["5 Pine St", "Pasadena", 0]);
    expect(leadIn(r)).toMatchObject({ status: "won", customerId: "c-bare", propertyId: p!.id });
    undo();
    await settle();
    expect(placesOf(r, "c-bare")).toEqual([]);
    expect(leadIn(r).status).toBe("replied");
  });
  it("then an estimate of that lead: a property at the client it HAS, never a second client", async () => {
    const r = await signedIn("owner");
    call(r, "convertLead", LEAD, "Signed (test)");
    await settle();
    const cid = leadIn(r).customerId!;
    const n = valueOf(r).db.customers.length;
    const plan = call(r, "leadEstimatePlan", LEAD) as { pending: boolean; customerId: string; propertyId: string };
    expect(plan).toMatchObject({ pending: true, customerId: cid });
    // the builder's ids are kept by the save
    const t = call(r, "leadEstimateTarget", LEAD, { customerId: cid, propertyId: plan.propertyId }) as { customerId: string; propertyId: string };
    await settle();
    expect(t).toMatchObject({ customerId: cid, propertyId: plan.propertyId });
    expect(valueOf(r).db.customers).toHaveLength(n);
    expect(placesOf(r, cid).map((p) => p.id)).toEqual([plan.propertyId]);
    expect(leadIn(r).propertyId).toBe(plan.propertyId);
    expect(await sent("lead.link")).toMatchObject({ leadId: LEAD, customerId: cid, propertyId: plan.propertyId, newProperty: { address: "", city: "" } });
  }, 30_000);
  it("a tech cannot give the client an address through the lead (the server: the office only) — nothing is written, no second client", async () => {
    const r = await signedIn("tech", { customerId: "c-bare" }, (d) => ({ ...d, customers: [...d.customers, { ...d.customers[0]!, id: "c-bare", name: "Zoe Quill (test)", people: undefined }] }));
    const n = valueOf(r).db.customers.length;
    expect(call(r, "leadEstimatePlan", LEAD)).toBeNull();
    expect(call(r, "leadEstimateTarget", LEAD)).toBeNull();
    await settle();
    expect(valueOf(r).db.customers).toHaveLength(n);
  });
});
