/**
 * unit:rejectedClientResave — #4601 «Сохранить мои» (часть B): a client's edit the server refused because another phone changed
 * the client first (client_changed_meanwhile) goes again through the queue (rule 6), checked against what the server has now
 * (`was` / `base` = the client the phone has after the reload), and the card goes; «Вернуть» takes both back (rule 5).
 * Harness as test/rejectedEstimateCopyStore.test.ts.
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
import type { Customer, DB, Person } from "../src/data/types";

type Value = {
  db: DB;
  mode: string;
  [k: string]: unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

function company(): DB {
  const d = makeSeed();
  return { ...d, me: "u1" };
}
async function signedIn(over: Partial<DB> = {}): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...over }));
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


const OWNER = { userId: "u1", companyId: "c1" };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const person = (n: number, name: string): Person => ({ id: U(n), name, role: n === 1 ? "main" : "other", phones: [], emails: [] });
/** the server's copy after the reload: the other phone set the first name «Cat» and the people Ann + Cy */
const server0 = (): Partial<DB> => {
  const d = company();
  const c = d.customers[0]!;
  return { customers: [{ ...c, firstName: "Cat", people: [person(1, "Ann"), person(3, "Cy")] } as Customer, ...d.customers.slice(1)] };
};
const cid = () => company().customers[0]!.id;
const card = (id: string, clientEdit: unknown) => ({
  id, owner: OWNER, kind: "customer.update", what: "client", href: `/client/${cid()}`, labelKey: "client.rej.changedMeanwhile",
  reason: "client_changed_meanwhile", error: "refused", at: new Date().toISOString(), clientEdit,
});
type Resave = (id: string) => (() => unknown) | null;

describe("unit:rejectedClientResave — #4601", () => {
  it("fields: the same patch goes with `was` = the server's value now; the card goes; the phone shows mine", async () => {
    storage.set("octo.cloud.v1.rejected", JSON.stringify([card("ob-1", { k: "fields", patch: { firstName: "Bea" }, was: { firstName: "Ann" } })]));
    const r = await signedIn(server0());
    expect((valueOf(r).resaveRejectedClient as Resave)("ob-1")).not.toBeNull();
    await settle();
    expect(valueOf(r).rejectedOps).toEqual([]);
    expect(valueOf(r).db.customers.find((c) => c.id === cid())!.firstName).toBe("Bea");
    await tick();
    expect(server.sends.find((x) => x.op.k === "customer.update")!.op).toMatchObject({ id: cid(), firstName: "Bea", was: { firstName: "Cat" } });
  });
  it("people: my list goes with `base` = the server's list now", async () => {
    const mine = [person(1, "Ann")];
    storage.set("octo.cloud.v1.rejected", JSON.stringify([card("ob-2", { k: "people", people: mine, base: [person(1, "Ann"), person(2, "Bob")] })]));
    const r = await signedIn(server0());
    expect((valueOf(r).resaveRejectedClient as Resave)("ob-2")).not.toBeNull();
    await tick();
    expect(server.sends.find((x) => x.op.k === "customer.people")!.op).toMatchObject({ id: cid(), people: [{ id: U(1), name: "Ann" }], base: [{ id: U(1) }, { id: U(3) }] });
  });
  it("«Вернуть» takes the edit and the card back", async () => {
    storage.set("octo.cloud.v1.rejected", JSON.stringify([card("ob-1", { k: "fields", patch: { firstName: "Bea" }, was: { firstName: "Ann" } })]));
    const r = await signedIn(server0());
    const undo = (valueOf(r).resaveRejectedClient as Resave)("ob-1")!;
    await settle();
    undo();
    await settle();
    expect(valueOf(r).db.customers.find((c) => c.id === cid())!.firstName).toBe("Cat");
    expect((valueOf(r).rejectedOps as { id: string }[]).map((x) => x.id)).toEqual(["ob-1"]);
    // nothing of it reaches the server (code-review B №2)
    await tick();
    expect(server.sends.filter((x) => x.op.k.startsWith("customer."))).toEqual([]);
  });
  it("a double tap in the same render (fields, people): one op in the queue, the second tap does nothing (code-review B №1)", async () => {
    storage.set("octo.cloud.v1.rejected", JSON.stringify([
      card("ob-1", { k: "fields", patch: { firstName: "Bea" }, was: { firstName: "Ann" } }),
      card("ob-2", { k: "people", people: [person(1, "Ann")], base: [person(1, "Ann"), person(2, "Bob")] }),
    ]));
    const r = await signedIn(server0());
    const resave = valueOf(r).resaveRejectedClient as Resave;
    expect(resave("ob-1")).not.toBeNull();
    expect(resave("ob-1")).toBeNull();
    expect(resave("ob-2")).not.toBeNull();
    expect(resave("ob-2")).toBeNull();
    await settle();
    await wait(300); // the outbox is written to the phone
    const queued = (JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { op: { k: string } }[]).map((x) => x.op.k);
    expect(queued.filter((k) => k === "customer.update")).toHaveLength(1);
    expect(queued.filter((k) => k === "customer.people")).toHaveLength(1);
  });
  it("another reason on a client card (merged meanwhile), or the client gone — nothing", async () => {
    const edit = { k: "fields", patch: { firstName: "Bea" }, was: { firstName: "Ann" } };
    storage.set("octo.cloud.v1.rejected", JSON.stringify([{ ...card("ob-5", edit), reason: "customer_merged" }, { ...card("ob-6", edit), href: "/client/gone" }]));
    const r = await signedIn(server0());
    const resave = valueOf(r).resaveRejectedClient as Resave;
    expect(resave("ob-5")).toBeNull();
    expect(resave("ob-6")).toBeNull();
  });
  it("nothing: no such card, a card of an older build (no edit), the server's copy not here yet — nothing queued", async () => {
    const { clientEdit: _e, ...bare } = card("ob-3", null);
    storage.set("octo.cloud.v1.rejected", JSON.stringify([bare, card("ob-4", { k: "fields", patch: { firstName: "Bea" }, was: { firstName: "Cat" } })]));
    const r = await signedIn(server0());
    const resave = valueOf(r).resaveRejectedClient as Resave;
    expect(resave("nope")).toBeNull();
    expect(resave("ob-3")).toBeNull();
    // `was` equals what the phone has: the refused edit is still what is shown, or nothing differs — no loop of refusals
    expect(resave("ob-4")).toBeNull();
    await tick();
    expect(server.sends.filter((x) => x.op.k.startsWith("customer."))).toEqual([]);
    expect((valueOf(r).rejectedOps as { id: string }[]).map((x) => x.id)).toEqual(["ob-3", "ob-4"]);
  });
});
