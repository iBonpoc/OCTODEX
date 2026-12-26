/**
 * unit:estimateSaveFromStatusStore — #2474: the op of a save says «the phone edited the client-signed estimate on purpose»
 * (fromStatus: awaiting_countersign) only when the store had it signed (#2381 «Сохранить и снять подпись»); a save of a
 * sent estimate never says so — the cloud save then refuses instead of taking a signature made meanwhile off.
 * Harness as test/estimateTermsStore.test.ts. Test data.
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
const history = { read: async (_c: string, _ids: string[]): Promise<unknown[]> => [] };
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCostHistoryOf: (c: string, ids: string[]) => history.read(c, ids),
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
import { PermanentError } from "../src/cloud/ops";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB, EstimateDoc } from "../src/data/types";

type Value = {
  db: DB;
  mode: string;
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string }) => () => boolean;
  estimateTerms: (at: { customerId?: string; leadId?: string }) => { text: string; lang: string };
  estimateTermsOnClientChange: (cur: string | undefined, at: { from: { customerId?: string }; to: { customerId?: string } }) => string;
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
const EN = "Warranty: 1 year on labor (test).";
const ES = "Garantía: 1 año de mano de obra (prueba).";

function company(): DB {
  const d = makeSeed();
  const c = d.customers[0]!;
  return {
    ...d, me: "u1",
    company: { ...d.company!, docLanguage: "en", estimate: { ...d.company!.estimate, termsByLang: { en: EN, es: ES } } },
    customers: d.customers.map((x) => (x.id === c.id ? { ...x, people: [{ id: "pp1", name: x.name, role: "main", phones: [], emails: [], language: "es" }] } : x)),
  };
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

describe("unit:estimateSaveFromStatusStore — #2474", () => {
  const saved = async (status: "sent" | "awaiting_countersign") => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc)!;
    const r = await signedIn({ estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status } : e)) });
    const e = valueOf(r).db.estimates.find((x) => x.id === e0.id)!;
    valueOf(r).saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: e.doc! });
    await settle();
    await tick();
    return server.sends.find((x) => x.op.k === "estimate.save")!.op as Record<string, unknown>;
  };
  it("a sent estimate edited: the op has no fromStatus", async () => {
    expect("fromStatus" in (await saved("sent"))).toBe(false);
  });
  it("the client-signed estimate saved on purpose: fromStatus awaiting_countersign", async () => {
    expect((await saved("awaiting_countersign")).fromStatus).toBe("awaiting_countersign");
  });
});

describe("unit:estimateSaveFromStatusStore — #2478 the signature the phone saw", () => {
  it("the save and «Не подписывать — изменить» carry the option the client signed", async () => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc)!;
    const optionId = e0.doc!.options[0]!.id;
    const approval = { optionId, addonIds: [], signerName: "Client (test)", signature: "M0 0", at: "2026-11-24T10:00:00Z", channel: "portal" as const, totalCents: 1000, depositCents: 0 };
    // the director reopens (canManageLink): «u1» is the director here
    const members = base.members.map((m) => (m.id === "m-alex" ? { ...m, id: "u1" } : m));
    const r = await signedIn({ members, estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status: "awaiting_countersign" as const, approval } : e)) });
    (valueOf(r).reopenEstimate as (id: string, reason: string) => unknown)(e0.id, "gate");
    await settle();
    await tick();
    expect(server.sends.map((x) => x.op.k)).toContain("estimate.reopen");
    expect(server.sends.find((x) => x.op.k === "estimate.reopen")!.op.signedOptionId).toBe(optionId);
  });
  it("the save of the client-signed estimate names the option too", async () => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc)!;
    const optionId = e0.doc!.options[0]!.id;
    const approval = { optionId, addonIds: [], signerName: "Client (test)", signature: "M0 0", at: "2026-11-24T10:00:00Z", channel: "portal" as const, totalCents: 1000, depositCents: 0 };
    const r = await signedIn({ estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status: "awaiting_countersign" as const, approval } : e)) });
    const e = valueOf(r).db.estimates.find((x) => x.id === e0.id)!;
    valueOf(r).saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: e.doc! });
    await settle();
    await tick();
    expect(server.sends.find((x) => x.op.k === "estimate.save")!.op.signedOptionId).toBe(optionId);
  });
});

describe("unit:estimateSaveFromStatusStore — #2656 signed on this phone, not read back yet", () => {
  it("«Не подписывать — изменить» right after the on-site signature names the doc's first option (red before: none)", async () => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc && e.doc.options.length > 0)!;
    const members = base.members.map((m) => (m.id === "m-alex" ? { ...m, id: "u1" } : m));
    // the client signed on this phone: awaiting, the signature, no approval until the cloud is read back
    const r = await signedIn({ members, estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status: "awaiting_countersign" as const, signature: "M0 0 L2 2", approval: undefined } : e)) });
    (valueOf(r).reopenEstimate as (id: string, reason: string) => unknown)(e0.id, "gate");
    await settle();
    await tick();
    expect(server.sends.find((x) => x.op.k === "estimate.reopen")!.op.signedOptionId).toBe(e0.doc!.options[0]!.id);
  });
});

describe("unit:estimateSaveFromStatusStore — #5461 the app's own save of a draft counted again", () => {
  const draftOf = async () => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc)!;
    const r = await signedIn({ estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status: "draft" as const, serverVersion: { versionId: "v1", rowVersion: 3 } } : e)) });
    return { r, e: valueOf(r).db.estimates.find((x) => x.id === e0.id)! };
  };
  const save = async (r: Root<P>, e: DB["estimates"][number], auto?: true) => {
    (valueOf(r).saveEstimate as (x: object) => unknown)({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: e.doc!, ...(auto ? { auto } : {}) });
    await settle();
    await tick();
    return server.sends.find((x) => x.op.k === "estimate.save")!;
  };
  const refused = async (auto?: true) => {
    const { r, e } = await draftOf();
    const sent = await save(r, e, auto);
    // checked against the version this phone read: never over another phone's work
    expect(sent.op.base).toEqual({ versionId: "v1", rowVersion: 3 });
    expect(sent.op.auto).toBe(auto);
    sent.d.reject(Object.assign(new Error("row_version_conflict"), { code: "40001", hint: "row_version_conflict" }));
    await settle();
    await tick();
    return valueOf(r).rejectedOps as unknown[];
  };
  it("another phone was first: the app's own save leaves no card", async () => {
    expect(await refused(true)).toEqual([]);
  });
  it("…a person's save keeps its card", async () => {
    expect(await refused()).toHaveLength(1);
  });
  it("not a draft any more: the app's own save writes nothing, a person's goes (К1 review №5)", async () => {
    const base = company();
    const e0 = base.estimates.find((e) => e.doc)!;
    const r = await signedIn({ estimates: base.estimates.map((e) => (e.id === e0.id ? { ...e, status: "sent" as const } : e)) });
    const e = valueOf(r).db.estimates.find((x) => x.id === e0.id)!;
    const save = (x: object) => (valueOf(r).saveEstimate as (x: object) => unknown)({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: "Other", doc: e.doc!, ...x });
    save({ auto: true });
    await settle();
    await tick();
    expect(server.sends).toEqual([]);
    expect(valueOf(r).db.estimates.find((x) => x.id === e0.id)).toMatchObject({ status: "sent", title: e.title });
  });
  it("refused for another reason: no card, and this version is not counted by itself again (К1 review №7)", async () => {
    const { r, e } = await draftOf();
    const no = () => (valueOf(r).recountRefused as (id: string) => boolean)(e.id);
    expect(no()).toBe(false);
    const sent = await save(r, e, true);
    sent.d.reject(new PermanentError("not allowed", 403, "42501"));
    await settle();
    await tick();
    for (let i = 0; i < 6 && !no(); i++) {
      server.sends.slice(1).forEach((x) => x.d.reject(new PermanentError("not allowed", 403, "42501")));
      await tick();
    }
    expect(no()).toBe(true);
    expect(valueOf(r).rejectedOps).toEqual([]);
  }, 20000);
  it("nothing runs by itself on the cache alone: `serverRead` only after the server's company was read", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).serverRead).toBe(false);
    server.loads.splice(0).forEach((d) => d.resolve(company()));
    await settle();
    expect(valueOf(r).serverRead).toBe(true);
  });
  it("the cost history for a recount: the server's rows; a failure or no right to costs — null, never «no history» (К1 second review В)", async () => {
    const r = await signedIn({ costsVisible: true });
    const ask = () => (valueOf(r).readCostHistory as (ids: string[]) => Promise<unknown>)(["i1"]);
    const seen: unknown[] = [];
    history.read = async (c, ids) => (seen.push([c, ids]), [{ id: "h1" }]);
    expect(await ask()).toEqual([{ id: "h1" }]);
    expect(seen).toEqual([["c1", ["i1"]]]);
    history.read = async () => Promise.reject(new Error("down"));
    expect(await ask()).toBeNull();
    root!.unmount();
    const r2 = await signedIn({ costsVisible: false });
    history.read = async () => [{ id: "h1" }];
    expect(await (valueOf(r2).readCostHistory as (ids: string[]) => Promise<unknown>)(["i1"])).toBeNull();
  });
});
