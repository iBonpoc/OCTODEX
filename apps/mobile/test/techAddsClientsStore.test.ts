/**
 * unit:techAddsClientsStore — #4503 (founder 16.12: «в истории видно кто это сделал»): a client and an address added on the
 * phone carry their author and time at once (offline too), as the server will keep them (created_by / created_at); a new
 * address goes as isNew (public.add_property), a save of it later does not. Harness as test/undoOwnStore.test.ts. Test data.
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
import { docLanguageFor } from "../src/data/people";
import { makeSeed } from "../src/data/seed";
import type { DB, Property } from "../src/data/types";

type Value = { db: DB; mode: string; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;
type Fn = (...a: unknown[]) => unknown;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as Fn)(...a);

async function signedIn(role: string, patch: (d: DB) => DB = (d) => d): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role, companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve(patch({ ...makeSeed(), me: "u1" })));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}
/** every op the outbox sends, answered «done» */
async function sent(): Promise<({ k: string } & Record<string, unknown>)[]> {
  const out: ({ k: string } & Record<string, unknown>)[] = [];
  for (let i = 0; i < 6; i++) {
    await tick();
    const xs = server.sends.splice(0);
    if (!xs.length && out.length) break;
    for (const x of xs) {
      out.push(x.op);
      x.d.resolve();
    }
  }
  return out;
}

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:techAddsClientsStore — #4503: who added the client and the address", () => {
  it("a tech adds a client: the card and its address say he did it, at once and offline; the op goes to the queue", async () => {
    const r = await signedIn("tech");
    const before = Date.now();
    const x = call(r, "addCustomer", { name: "Ann Lee (test)", phone: "(818) 555-0100", sourceId: "", address: "5 Pine St", city: "Pasadena" }) as { id: string; propertyId: string };
    await settle();
    const c = valueOf(r).db.customers.find((y) => y.id === x.id)!;
    const p = valueOf(r).db.properties.find((y) => y.id === x.propertyId)!;
    expect(c.createdBy).toBe("u1");
    expect(p.createdBy).toBe("u1");
    expect(Date.parse(c.createdAt!)).toBeGreaterThanOrEqual(before);
    expect(p.createdAt).toBe(c.createdAt);
    expect((await sent()).map((o) => o.k)).toContain("customer.create");
  }, 30_000);
  it("#5046: the language a tech picked is on the client at once, waits in the queue without a network and goes with the client", async () => {
    const r = await signedIn("tech");
    const x = call(r, "addCustomer", { name: "Lucia (test)", phone: "(818) 555-0142", sourceId: "", address: "5 Pine St", city: "Pasadena", language: "es" }) as { id: string };
    const y = call(r, "addCustomer", { name: "Ann (test)", phone: "(818) 555-0143", sourceId: "", address: "6 Pine St", city: "Pasadena" }) as { id: string };
    await settle();
    const db = valueOf(r).db;
    const lucia = db.customers.find((c) => c.id === x.id)!;
    expect(docLanguageFor(db, { customerId: x.id })).toBe("es");
    expect(lucia.people![0]).toMatchObject({ name: "Lucia (test)", role: "main", language: "es", phones: [{ number: "(818) 555-0142", primary: true }] });
    // not picked: nothing is written, the company's language goes
    expect(db.customers.find((c) => c.id === y.id)!.people).toBeUndefined();
    // no network: the first tries get no answer
    await tick();
    const first = server.sends.splice(0);
    expect(first.length).toBeGreaterThan(0);
    first.forEach((s) => s.d.reject(new TypeError("Network request failed")));
    await settle();
    const ops = (await sent()).filter((o) => o.k === "customer.create");
    const op = ops.find((o) => o.customerId === x.id)!;
    expect(op.language).toBe("es");
    expect(lucia.people![0]!.id).toBe(op.contactId);
    expect(ops.find((o) => o.customerId === y.id)!.language).toBeUndefined();
  }, 30_000);
  // the office (a later save is an upsert — the office's right; a tech has no edit of an address on any screen, the server refuses it)
  it("a new address: author, time and isNew on the op (public.add_property); a save of it later keeps its author, no isNew", async () => {
    const r = await signedIn("office");
    const cust = valueOf(r).db.customers[0]!;
    const place: Property = { id: "00000000-0000-4000-8000-000000004503", customerId: cust.id, address: "7 Pine St", city: "Pasadena", stories: 1 };
    call(r, "saveProperty", place);
    await settle();
    const made = valueOf(r).db.properties.find((y) => y.id === place.id)!;
    expect(made.createdBy).toBe("u1");
    expect(made.createdAt).toBeTruthy();
    const first = (await sent()).find((o) => o.k === "property.save")!;
    expect(first.isNew).toBe(true);
    // the author is the server's: never sent in the row
    expect((first.property as Record<string, unknown>).createdBy).toBeUndefined();
    call(r, "saveProperty", { ...made, label: "Back house" });
    await settle();
    const after = valueOf(r).db.properties.find((y) => y.id === place.id)!;
    expect(after.createdBy).toBe("u1");
    expect(after.createdAt).toBe(made.createdAt);
    const second = (await sent()).find((o) => o.k === "property.save")!;
    expect(second.isNew).toBeUndefined();
  }, 30_000);
});

describe("#5303: a technician takes a payment on the invoice's card", () => {
  const withVisit = (step: string) => (d: DB): DB => ({ ...d, visits: d.visits.map((v) => (v.id === "v2" ? { ...v, techId: "u1", assigneeIds: ["u1"], step } : v)) as DB["visits"] });
  const payOp = async (role: string, step: string) => {
    const r = await signedIn(role, withVisit(step));
    call(r, "recordPayment", "i1", 100, "cash");
    await settle();
    return (await sent()).find((o) => o.k === "payment.record")!;
  };
  it("the op carries his visit of the job: the server takes no payment of his without one", async () => {
    expect(await payOp("tech", "on_site")).toMatchObject({ invoiceId: "i1", amountCents: 100, visitId: "v2" });
  }, 30_000);
  it("the money is on the visit at once (before the next read), the visit goes on; two payments add up", async () => {
    const r = await signedIn("tech", withVisit("on_site"));
    call(r, "recordPayment", "i1", 100, "cash");
    await settle();
    call(r, "recordPayment", "i1", 250, "check");
    await settle();
    expect(valueOf(r).db.visits.find((v) => v.id === "v2")).toMatchObject({ step: "on_site", payment: { amountCents: 350, method: "check" } });
    // …and finishing it with nothing more taken keeps them
    call(r, "closeVisit", "v2");
    await settle();
    expect(valueOf(r).db.visits.find((v) => v.id === "v2")).toMatchObject({ step: "paid", payment: { amountCents: 350 } });
  }, 30_000);
  it("then the visit's payment: the rest is added on the visit, the op carries only the rest; «Вернуть» — back to the first money", async () => {
    const r = await signedIn("tech", withVisit("signed"));
    const total = valueOf(r).db.invoices.find((i) => i.id === "i1")!.totalCents;
    call(r, "recordPayment", "i1", 100, "cash");
    await settle();
    const onVisit = () => valueOf(r).db.visits.find((v) => v.id === "v2")!;
    const undo = call(r, "payVisit", "v2", "cash") as () => unknown;
    await settle();
    const taken = onVisit().payment!.amountCents;
    expect(onVisit().step).toBe("paid");
    expect(taken).toBe(total);
    undo();
    await settle();
    expect(onVisit()).toMatchObject({ step: "signed", payment: { amountCents: 100 } });
    call(r, "payVisit", "v2", "cash");
    await settle();
    expect((await sent()).find((o) => o.k === "visit.pay")).toMatchObject({ visitId: "v2", amountCents: total - 100 });
  }, 30_000);
  it("the office's payment goes as before, with no visit", async () => {
    expect(await payOp("office", "on_site")).not.toHaveProperty("visitId");
  }, 30_000);
});
