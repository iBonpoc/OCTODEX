/**
 * unit:queueNow — #5509 (founder 26.12: «зачем мне вот эти паузы?»): a change of the measuring canvas goes at once; one with a «Вернуть» toast
 * waits as before; the order of the queue is the same. The company is not read again after every stroke, and a read that a stroke overtook
 * does not take the stroke away. Through the store, with the real window (harness as test/gutterDeleteMeasurement.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcCalls: { kind: "rpc" | "from"; name: string; args?: unknown }[] = [];
const rpcError = { next: null as null | { message: string; code?: string; hint?: string } };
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
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (t: string) => { rpcCalls.push({ kind: "from", name: t }); throw new Error("no direct table write"); },
    rpc: (name: string, args: unknown) => { rpcCalls.push({ kind: "rpc", name, args }); return Promise.resolve({ data: null, error: rpcError.next }); },
  },
}));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null, accessDenied: undefined as undefined | (() => void), membershipStamp: undefined as number | undefined };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = {
  loads: [] as Deferred<unknown>[],
  sends: [] as { op: unknown; companyId: string; userId: string; d: Deferred<void> }[],
  points: [] as Deferred<string>[],
  renewed: 0,
  /** one module's row read again after a settings conflict (review #374 №1) */
  moduleReads: [] as { key: string; d: Deferred<unknown> }[],
};
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => {
    const d = deferred<unknown>();
    server.loads.push(d);
    return d.promise;
  },
  loadCompanyModule: (_c: string, key: string) => {
    const d = deferred<unknown>();
    server.moduleReads.push({ key, d });
    return d.promise;
  },
}));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: unknown, companyId: string, userId: string) => {
    const d = deferred<void>();
    server.sends.push({ op, companyId, userId, d });
    return d.promise;
  },
  renewSession: async () => void (server.renewed += 1),
  sendVisitPoint: () => {
    const d = deferred<string>();
    server.points.push(d);
    return d.promise;
  },
}));
// the «Вернуть» window is REAL here: only the clock is moved
// the pause after a network failure is tested in test/outboxRetry.test.ts: here the next try may go at once
const retry = { pause: 0 };
// the phone's «back in the app» (react-native's AppState does not load in node)
const appActive = { cb: null as null | (() => void) };
vi.mock("@/data/appActive", () => ({ onAppActive: (cb: () => void) => ((appActive.cb = cb), () => (appActive.cb = null)), onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => retry.pause }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import { registerModule, type ModuleStore } from "../src/modules/registry";

type Value = {
  db: DB;
  queue: { id: string; label: string; at: string }[];
  queueMovedAt: number;
  online: boolean;
  setOnline: (v: boolean) => number;
  moduleOp: ModuleStore["moduleOp"];
  undoTogether: NonNullable<ModuleStore["undoTogether"]>;
  addNote: (subjectType: string, subjectId: string, body: string) => () => void;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const signIn = (userId: string, companyId: string, role = "owner") => Object.assign(auth, { session: {}, userId, company: { companyId, role, companyName: "Co" } });
const signOut = () => Object.assign(auth, { session: null, userId: null, company: null, accessDenied: undefined, membershipStamp: undefined });
let root: Root<P> | null = null;
beforeEach(() => {
  storage.clear();
  rpcError.next = null;
  server.loads.length = 0;
  server.sends.length = 0;
  rpcCalls.length = 0;
  signOut();
});
afterEach(() => {
  root?.unmount();
  root = null;
});


import { SEND_AFTER_MS } from "../src/cloud/outboxTiming";
import gutters from "../src/modules/gutters/module";
import { duplicateMeasurement, gutterData, linkProperty, relink, removeMeasurement, setNewDefaults } from "../src/modules/gutters/data";
import { makeModuleStore } from "../src/modules/gutters/canvas/moduleStore";
import type { ElementRow, MeasurementRow } from "../src/modules/gutters/canvas/model";

registerModule(gutters);
const MID = "11111111-1111-4111-8111-111111111111";
const E1 = "22222222-2222-4222-8222-222222222222";
const E2 = "33333333-3333-4333-8333-333333333333";
const NOON = new Date("2026-12-26T20:00:00.000Z").getTime();
const M: MeasurementRow = { id: MID, label: null, status: "draft", accuracy: "rough", propertyId: null, leadId: null };
const line = (id: string, x: number) => ({ id, measurementId: MID, kind: "run", geom: { a: [0, 0], b: [x, 0] }, attrs: {}, confidence: "drawn" }) as unknown as ElementRow;
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** the company on the server: one measurement `MID` with nothing drawn (or what is given) */
const LEAD = makeSeed().leads[0]!.id;
const company = (elements: ElementRow[] = [], onLead = false) => {
  const seed = makeSeed();
  const leads = seed.leads.map((l) => (l.id === LEAD ? { ...l, status: "new" as const, firstResponseAt: undefined } : l));
  return { ...seed, leads, activities: seed.activities.filter((a) => a.subjectId !== LEAD), moduleData: { gutters: { measurements: [{ ...M, leadId: onLead ? LEAD : null }], elements, revisions: [] } }, company: { ...seed.company, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00.000Z", settings: {}, rowVersion: 1 } } } };
};
async function start(elements: ElementRow[] = [], onLead = false) {
  signIn("u1", "c1");
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve(company(elements, onLead)));
  await settle();
  const v = () => valueOf(r);
  return { v, store: () => v() as unknown as ModuleStore, canvas: makeModuleStore(() => v() as never, MID) };
}
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** the queue's tick */
const tick = async () => { appActive.cb?.(); await settle(); };
/** the server takes what is on its way, and the next ones that are ready */
const takes = async () => { for (let i = 0; i < 12; i++) { server.sends.forEach((s) => s.d.resolve()); await settle(); } };
const sent = () => server.sends.map((x) => { const o = x.op as { k: string; kind?: string }; return o.kind ?? o.k; });

describe("unit:queueNow — what goes at once and what waits (#5509)", () => {
  it("a stroke of the canvas goes with the next tick, not 6 s later", async () => {
    const { v, canvas } = await start();
    await canvas.load();
    await canvas.save(M, { save: [line(E1, 100)], remove: [] });
    await settle();
    await tick();
    expect(sent()).toEqual(["element.save"]);
    await takes();
    expect(v().queue).toEqual([]);
    await canvas.save(M, { save: [], remove: [E1] });
    await settle();
    await tick();
    expect(sent()).toEqual(["element.save", "element.remove"]);
  });
  it("«Для новых …» of the canvas — at once; what a toast takes back waits its window: a link, a copy, a removal", async () => {
    const waits = async (make: (s: ModuleStore) => unknown) => {
      server.sends.length = 0;
      storage.clear();
      root?.unmount();
      const { v, store } = await start();
      expect(make(store())).not.toBeNull();
      await settle();
      const n = v().queue.length;
      expect(n).toBeGreaterThan(0);
      await tick();
      const early = sent().length;
      later(SEND_AFTER_MS - 1);
      await tick();
      const almost = sent().length;
      later(1);
      await tick();
      await takes();
      expect(sent()).toHaveLength(n);
      return [early, almost];
    };
    const nd = { run: { size: "5", color: "black", story: 1 } } as unknown as Parameters<typeof setNewDefaults>[2];
    const prop = makeSeed().properties[0]!.id;
    expect(await waits((s) => linkProperty(s, MID, prop))).toEqual([0, 0]);
    expect(await waits((s) => relink(s, MID, { propertyId: prop }))).toEqual([0, 0]);
    expect(await waits((s) => removeMeasurement(s, MID))).toEqual([0, 0]);
    expect(await waits((s) => duplicateMeasurement(s, MID, () => globalThis.crypto.randomUUID()))).toEqual([0, 0]);
    // the same change without «now» (a copy's) waits, with it (the canvas's) goes
    const probe = (now?: "now") => { let op: { now?: true } | undefined; setNewDefaults({ db: company(), moduleOp: (_k: string, c: { now?: true }) => void (op = c) } as unknown as ModuleStore, MID, nd, now); return op; };
    expect(probe()!.now).toBeUndefined();
    expect(probe("now")!.now).toBe(true);
  });
  it("the order stays: a stroke made after a link waits for it, then both go one after another", async () => {
    const { v, store, canvas } = await start();
    await canvas.load();
    linkProperty(store(), MID, v().db.properties[0]!.id);
    await settle();
    await canvas.save(M, { save: [line(E1, 100)], remove: [] });
    await settle();
    await tick();
    expect(sent()).toEqual([]);
    later(SEND_AFTER_MS);
    await tick();
    expect(sent()).toEqual(["measurement.save"]); // one at a time
    await takes();
    expect(sent()).toEqual(["measurement.save", "element.save"]);
  });
  it("a measurement changed on the canvas right after a link: one write, it waits the rest of the link's window — «Вернуть» still takes the link back", async () => {
    const { v, store, canvas } = await start();
    await canvas.load();
    const undo = linkProperty(store(), MID, v().db.properties[0]!.id)!;
    await settle();
    later(2000);
    const m = gutterData(v().db).measurements[0]!;
    await canvas.save({ ...m, label: "House" }, { save: [], remove: [] });
    await settle();
    expect(v().queue).toHaveLength(1);
    await tick();
    expect(sent()).toEqual([]);
    expect((undo as unknown as () => unknown)()).toBe(true);
    await settle();
    expect(gutterData(v().db).measurements[0]).toMatchObject({ propertyId: null, label: "House" });
    later(SEND_AFTER_MS - 2000); // from the link, not from the later change
    await tick();
    expect(server.sends.map((x) => (x.op as unknown as { payload: { m: object } }).payload.m)).toMatchObject([{ propertyId: null, label: "House" }]);
  });
  it("moves of one element while the network is away are still one write — the latest", async () => {
    const { v, canvas } = await start();
    await canvas.load();
    for (const x of [100, 110, 120]) { await canvas.save(M, { save: [line(E1, x)], remove: [] }); await settle(); }
    const els = v().queue.filter((q) => q.label === "module.op");
    expect(els).toHaveLength(1);
    await tick();
    expect(server.sends.map((s) => (s.op as unknown as { payload: { e: { geom: { b: number[] } } } }).payload.e?.geom.b[0]).filter(Boolean)).toEqual([120]);
  });
});

describe("unit:queueNow — reading the company again (#5509)", () => {
  it("not after every stroke: once per 30 s; after any other change — at once, as before", async () => {
    const { v, canvas } = await start();
    await canvas.load();
    // the queue's own step (1.5 s): back in the app reads the company too since #5505 п.5 — here nobody left it
    const step = async () => { await new Promise((r) => setTimeout(r, 1600)); await settle(); };
    const stroke = async (id: string, x: number) => { await canvas.save(M, { save: [line(id, x)], remove: [] }); await settle(); await step(); await takes(); };
    for (let i = 0; i < 5; i++) { later(3000); await stroke(E1, 100 + i); }
    expect(sent()).toHaveLength(5);
    expect(server.loads).toHaveLength(0);
    later(20_000);
    await stroke(E2, 50);
    expect(server.loads).toHaveLength(1);
    server.loads.splice(0).forEach((d) => d.resolve(company([line(E1, 104), line(E2, 50)])));
    await settle();
    // a note: its answer is on the server — read now, also when a stroke is the last to go
    v().addNote("lead", v().db.leads[0]!.id, "x");
    await settle();
    later(SEND_AFTER_MS);
    await stroke(E2, 60);
    expect(sent().at(-1)).toBe("element.save");
    expect(server.loads).toHaveLength(1);
  }, 30_000);
  it("a stroke made and sent while a read is on its way stays on the phone: that read was taken before it", async () => {
    const { v, canvas } = await start();
    await canvas.load();
    v().addNote("lead", v().db.leads[0]!.id, "x");
    await settle();
    later(SEND_AFTER_MS);
    await tick();
    await takes();
    expect(server.loads).toHaveLength(1); // the read began
    await canvas.save(M, { save: [line(E1, 100)], remove: [] });
    await settle();
    await tick();
    await takes();
    expect(v().queue).toEqual([]);
    server.loads.splice(0).forEach((d) => d.resolve(company())); // without the stroke
    await settle();
    expect(gutterData(v().db).elements.map((e) => e.id)).toEqual([E1]);
  });
  it("…and an element removed meanwhile does not come back with it", async () => {
    const { v, canvas } = await start([line(E1, 100)]);
    await canvas.load();
    v().addNote("lead", v().db.leads[0]!.id, "x");
    await settle();
    later(SEND_AFTER_MS);
    await tick();
    await takes();
    expect(server.loads).toHaveLength(1);
    await canvas.save(M, { save: [], remove: [E1] });
    await settle();
    await tick();
    await takes();
    expect(sent().at(-1)).toBe("element.remove");
    server.loads.splice(0).forEach((d) => d.resolve(company([line(E1, 100)])));
    await settle();
    expect(gutterData(v().db).elements.filter((e) => !(e as { deletedAt?: string }).deletedAt)).toEqual([]);
  });
  it("the first stroke on a new lead: «На связи» stays though the read was taken before it, and the company is read again now (review №1)", async () => {
    const { v, canvas } = await start([], true);
    const lead = () => v().db.leads.find((l) => l.id === LEAD)!;
    expect(lead().status).toBe("new");
    await canvas.load();
    v().addNote("lead", v().db.leads.find((l) => l.id !== LEAD)!.id, "x");
    await settle();
    later(SEND_AFTER_MS);
    await tick();
    await takes();
    expect(server.loads).toHaveLength(1);
    await canvas.save({ ...M, leadId: LEAD }, { save: [line(E1, 100)], remove: [] });
    await settle();
    expect(lead().status).toBe("replied");
    await tick();
    await takes();
    expect(v().queue).toEqual([]);
    expect(server.loads).toHaveLength(2); // what the server made of it (the lead's status and its history line)
    server.loads.shift()!.resolve(company([], true)); // taken before the stroke
    await settle();
    expect(lead().status).toBe("replied");
    expect(v().db.activities.filter((a) => a.subjectId === LEAD && a.kind === "status" && (a.meta as { to?: string })?.to === "replied")).toHaveLength(1);
    expect(gutterData(v().db).elements.map((e) => e.id)).toEqual([E1]);
  });
});

describe("unit:queueNow — since when the queue stands (review of #5509 №3)", () => {
  it("the start, the link back (the switch, a failed send answered again), a change sent; a read is not it", async () => {
    const { v } = await start();
    expect(v().queueMovedAt).toBe(NOON);
    v().setOnline(false);
    await settle();
    v().addNote("lead", v().db.leads[0]!.id, "x");
    v().addNote("lead", v().db.leads[1]!.id, "y");
    await settle();
    later(3_600_000);
    v().setOnline(true);
    await settle();
    const back = Date.now();
    expect(v().queueMovedAt).toBe(back);
    later(1000);
    await tick();
    const { TypeError: T } = globalThis;
    server.sends.at(-1)!.d.reject(new T("Failed to fetch"));
    await settle();
    expect(v().online).toBe(false);
    later(5000);
    await tick();
    server.sends.at(-1)!.d.resolve();
    await settle();
    expect(v().online).toBe(true);
    expect(v().queueMovedAt).toBe(back + 6000);
    later(2000);
    await takes();
    expect(v().queue).toEqual([]);
    expect(v().queueMovedAt).toBe(back + 8000);
    later(4000);
    server.loads.splice(0).forEach((d) => d.resolve(company()));
    await settle();
    expect(v().queueMovedAt).toBe(back + 8000);
  });
});
