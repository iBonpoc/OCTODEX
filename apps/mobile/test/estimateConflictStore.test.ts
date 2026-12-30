/**
 * unit:estimateConflictStore — #5505 п.1 and п.5 in the store itself: what becomes of a save the server refused, the choice «Взять с этого
 * телефона», and reading the server at once when the app is back or an estimate is on the screen. Harness as test/rejectedEstimateCopyStore.test.ts.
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
type SaveOp = { k: string; id: string; base?: object; doc: EstimateDoc; auto?: true; drawing?: true };
/** the server: what it has, what it answers, what it was asked */
const server = { db: null as unknown as DB, theirs: null as unknown, mark: null as unknown, loads: 0, marks: 0, sent: [] as SaveOp[], refuse: 0 };
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: async () => {
    server.loads++;
    await new Promise((r) => setTimeout(r, 100));
    return structuredClone(server.db);
  } }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async (op: SaveOp) => {
    server.sent.push(structuredClone(op));
    if (server.refuse-- > 0) throw Object.assign(new Error("changed"), { name: "PermanentError", status: 409, code: "40001", hint: "row_version_conflict" });
  },
  estimateOnServer: async () => server.theirs,
  estimateMark: async () => (server.marks++, server.mark),
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
const active = { cb: null as null | (() => void) };
vi.mock("@/data/appActive", () => ({ onAppActive: (cb: () => void) => ((active.cb = cb), () => {}), onAppLeave: () => () => {} }));

import { render, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import { withSavedOn } from "../src/data/estimateConflict";
import type { DB, Estimate, EstimateBase, EstimateDoc } from "../src/data/types";
import type { RejectedOp } from "../src/data/outboxRejected";

type Value = {
  db: DB;
  rejectedOps: RejectedOp[];
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; auto?: true; drawing?: true }) => () => boolean;
  takeRejectedEstimate: (id: string, seen: EstimateBase) => (() => boolean) | null;
  watchEstimate: (id: string) => () => void;
};
const valueOf = (r: Root<{ children: null }>) => (r.out as { props: { value: Value } }).props.value;
const V1 = { versionId: "v1", rowVersion: 3 }, V2 = { versionId: "v1", rowVersion: 4 };
let root: Root<{ children: null }> | null = null;
let ID = "";
const estNow = () => server.db.estimates.find((e) => e.id === ID)!;
const put = (x: Partial<Estimate>) => (server.db = { ...server.db, estimates: server.db.estimates.map((e) => (e.id === ID ? { ...e, ...x } : e)) });
const qty = (d: EstimateDoc, q: string): EstimateDoc => ({ ...d, options: d.options.map((o, i) => (i ? o : { ...o, lines: o.lines.map((l, j) => (j ? l : { ...l, quantity: q })) })) });
/** the clock is the test's own (`settle` of miniReact waits for the real one); between the steps the real loop runs (imports, storage) */
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 50) {
    await vi.advanceTimersByTimeAsync(50);
    for (let k = 0; k < 4; k++) await new Promise((r) => setImmediate(r));
  }
};
const settle = () => wait(200);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  storage.clear();
  Object.assign(server, { theirs: null, mark: null, loads: 0, marks: 0, sent: [], refuse: 0 });
  server.db = { ...makeSeed(), me: "u1", costsVisible: true } as DB;
  ID = server.db.estimates.find((e) => e.doc?.options[0]?.lines.length)!.id;
  put({ status: "draft", serverVersion: V1 });
});
afterEach(() => {
  root?.unmount();
  root = null;
  vi.useRealTimers();
});
async function opened() {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: { children: null }) => unknown, { children: null }));
  await settle();
  await wait(500);
  return r;
}
/** the phone saves its own `q`, while the server has got `their` meanwhile */
async function refused(q: string, their: EstimateDoc, flag: object = {}, times = 1) {
  const r = await opened();
  const e = valueOf(r).db.estimates.find((x) => x.id === ID)!;
  put({ doc: their, serverVersion: V2 });
  server.theirs = { status: "draft", title: e.title, base: V2, doc: their };
  server.refuse = times;
  valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, q), ...flag });
  await wait(3000);
  return r;
}
const cards = (r: Root<{ children: null }>) => valueOf(r).rejectedOps.length;
const here = (r: Root<{ children: null }>) => valueOf(r).db.estimates.find((x) => x.id === ID)!;

describe("unit:estimateConflictStore — a refused save", () => {
  it("С1 the drawing's own write on the second device: no card, the browser's version is on the screen (red before)", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"), { drawing: true });
    expect(server.sent.map((x) => [x.k, x.drawing])).toEqual([["estimate.save", true]]);
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([0, "9"]);
  });
  it("С2 the same edit made on both devices: no card (red before)", async () => {
    expect(cards(await refused("9", qty(estNow().doc!, "9")))).toBe(0);
  });
  it("С3 two edits by hand: a card; the next save over the same version carries them — one card still; over the newer version — both stay", async () => {
    const r = await opened();
    const their = qty(here(r).doc!, "9");
    put({ doc: their, serverVersion: V2 });
    server.theirs = { status: "draft", title: here(r).title, base: V2, doc: their };
    const save = (q: string) => valueOf(r).saveEstimate({ id: ID, customerId: here(r).customerId, propertyId: here(r).propertyId, title: here(r).title, doc: qty(here(r).doc!, q) });
    const kept = () => valueOf(r).rejectedOps.map((x) => String(x.estimateEdit!.doc.options[0]!.lines[0]!.quantity));
    server.refuse = 2;
    save("6");
    save("7");
    await wait(3000);
    expect(kept()).toEqual(["7"]);
    server.refuse = 1;
    save("8"); // made from the version read since
    await wait(3000);
    expect(kept().sort()).toEqual(["7", "8"]);
  });
  it("С4 the server has the app's recount over the same version: the edit goes again over it, no card (red before)", async () => {
    const auto = withSavedOn({ ...qty(estNow().doc!, "9"), savedAt: "2026-12-26T20:00:00.000Z" }, "web", V1, true);
    const r = await refused("7", auto);
    expect(server.sent.map((x) => x.base)).toEqual([V1, V2]);
    expect(cards(r)).toBe(0);
  });
  it("«Взять с этого телефона»: saved over the version that was seen, the card goes; the undo brings both back; an older version, a sent estimate — nothing", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"));
    const id = valueOf(r).rejectedOps[0]!.id;
    expect(valueOf(r).takeRejectedEstimate(id, V1)).toBeNull();
    const undo = valueOf(r).takeRejectedEstimate(id, V2)!;
    await settle();
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([0, "7"]);
    expect(undo()).toBe(true);
    await settle();
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([1, "9"]);
    valueOf(r).takeRejectedEstimate(id, V2);
    await wait(2000);
    expect(server.sent.at(-1)!.base).toEqual(V2);
    expect(cards(r)).toBe(0);
  });
  it("sent meanwhile: the edits are not taken into it", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"));
    put({ status: "sent" });
    await wait(31_000);
    expect(valueOf(r).takeRejectedEstimate(valueOf(r).rejectedOps[0]!.id, V2)).toBeNull();
  });
});

describe("unit:estimateConflictStore — the other device's change comes at once (п.5)", () => {
  it("back in the app: read now, not at the next 30 s; twice in a row — once (red before)", async () => {
    await opened();
    await wait(5000);
    const was = server.loads;
    active.cb!();
    active.cb!();
    await wait(250);
    active.cb!();
    await wait(1000);
    expect(server.loads - was).toBe(1);
  });
  it("an estimate on the screen: asked at once and every 10 s; the company is read only when it has moved, once per move; left — not asked", async () => {
    const r = await opened();
    server.mark = { mark: "draft|v1|3", base: V1 };
    const was = server.loads;
    const stop = valueOf(r).watchEstimate(ID);
    await wait(500);
    expect([server.marks, server.loads - was]).toEqual([1, 0]);
    server.mark = { mark: "draft|v1|4", base: V2 };
    put({ serverVersion: V2 });
    await wait(10_000);
    expect(server.loads - was).toBe(1);
    // the client signed: the version is the same, the status is not
    server.mark = { mark: "awaiting_countersign|v1|4", base: V2 };
    await wait(10_000);
    expect(server.loads - was).toBe(2);
    stop();
    const asked = server.marks;
    await wait(20_000);
    expect(server.marks).toBe(asked);
  });
  it("a change of this phone waits: nothing is read over it", async () => {
    const r = await opened();
    const e = here(r);
    server.refuse = 0;
    server.mark = { mark: "draft|v1|9", base: { versionId: "v1", rowVersion: 9 } };
    valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, "7") });
    const was = server.loads;
    valueOf(r).watchEstimate(ID)();
    await vi.advanceTimersByTimeAsync(100);
    expect([server.marks, server.loads - was]).toEqual([0, 0]);
  });
});
