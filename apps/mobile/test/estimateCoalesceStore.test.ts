/**
 * unit:estimateCoalesceStore — #5571 (PR 8): the saves of one estimate in the store's own queue — without the network they are one request; a
 * lost answer is repeated as it was and the next save goes after it; «Вернуть» takes back its own save or says it is too late; the demo's list
 * has one line. Harness as test/estimateConflictStore.test.ts.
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
type SaveOp = { k: string; id: string; base?: object; title: string };
const server = { db: null as unknown as DB, sent: [] as SaveOp[], lost: 0 };
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: async () => (await new Promise((r) => setTimeout(r, 100)), structuredClone(server.db)) }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async (op: SaveOp) => {
    server.sent.push(structuredClone(op));
    if (server.lost-- > 0) throw new TypeError("Failed to fetch");
    if (op.k === "estimate.save") return { estimate: { id: op.id, base: { versionId: "v1", rowVersion: 3 + server.sent.length } } };
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));

import { render, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB, EstimateDoc } from "../src/data/types";

type Value = {
  db: DB;
  queue: { id: string }[];
  setOnline: (v: boolean) => number;
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc }) => () => boolean;
};
const valueOf = (r: Root<{ children: null }>) => (r.out as { props: { value: Value } }).props.value;
const V1 = { versionId: "v1", rowVersion: 3 };
let root: Root<{ children: null }> | null = null;
let ID = "";
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 50) {
    await vi.advanceTimersByTimeAsync(50);
    for (let k = 0; k < 4; k++) await new Promise((r) => setImmediate(r));
  }
};
const outbox = () => JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { op: SaveOp; tried?: true }[];
const title = () => valueOf(root!).db.estimates.find((x) => x.id === ID)!.title;
async function opened(cloud = true) {
  Object.assign(auth, cloud ? { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } } : { session: null, userId: null, company: null });
  root = render(StoreProvider as (p: { children: null }) => unknown, { children: null });
  for (let i = 0; i < 40 && !ID; i++) {
    await wait(100);
    ID = valueOf(root).db.estimates.find((e) => e.status !== "approved" && e.doc?.options[0]?.lines.length)?.id ?? "";
  }
}
const save = async (t: string) => {
  const e = valueOf(root!).db.estimates.find((x) => x.id === ID)!;
  const undo = valueOf(root!).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: t, doc: e.doc! });
  await wait(50);
  return undo;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  storage.clear();
  ID = "";
  Object.assign(server, { sent: [], lost: 0 });
  server.db = { ...makeSeed(), me: "u1", costsVisible: true } as DB;
  const first = server.db.estimates.find((e) => e.doc?.options[0]?.lines.length)!.id;
  server.db = { ...server.db, estimates: server.db.estimates.map((e) => (e.id === first ? { ...e, status: "draft", serverVersion: V1 } : e)) };
});
afterEach(() => {
  root?.unmount();
  root = null;
  vi.useRealTimers();
});

describe("unit:estimateCoalesceStore", () => {
  it("without the network: thirty saves are one request, with the last words and the first version", async () => {
    await opened();
    valueOf(root!).setOnline(false);
    await wait(50);
    for (let i = 1; i <= 30; i++) await save(`t${i}`);
    expect(outbox()).toHaveLength(1);
    valueOf(root!).setOnline(true);
    await wait(3000);
    expect(server.sent.filter((o) => o.k === "estimate.save")).toMatchObject([{ title: "t30", base: V1 }]);
    expect(outbox()).toHaveLength(0);
  });
  it("the answer of one is lost: it is sent again as it was, the next save goes after it over the version it made", async () => {
    await opened();
    server.lost = 1;
    await save("one");
    await wait(1700);
    expect(server.sent).toHaveLength(1);
    await save("two");
    await save("three");
    expect(outbox().map((x) => [x.op.title, x.tried])).toEqual([["one", true], ["three", undefined]]);
    await wait(30_000);
    expect(server.sent.map((o) => o.title)).toEqual(["one", "one", "three"]);
    expect(server.sent[1]!.base).toEqual(V1);
    expect(server.sent[2]!.base).toEqual({ versionId: "v1", rowVersion: 5 });
  });
  it("«Вернуть» of the last one puts the one before back into the queue; then that one's works too", async () => {
    await opened();
    valueOf(root!).setOnline(false);
    const was = title();
    const a = await save("one"), b = await save("two");
    expect(b()).toBe(true);
    await wait(50);
    expect([title(), ...outbox().map((x) => x.op.title)]).toEqual(["one", "one"]);
    expect(a()).toBe(true);
    await wait(50);
    expect([title(), outbox().length]).toEqual([was, 0]);
  });
  it("«Вернуть» of an older one the last is made over: too late — nothing changes", async () => {
    await opened();
    valueOf(root!).setOnline(false);
    const a = await save("one");
    await save("two");
    expect(a()).toBe(false);
    expect([title(), ...outbox().map((x) => x.op.title)]).toEqual(["two", "two"]);
  });
  it("«Вернуть» of a save that has gone once: too late — the server may have it", async () => {
    await opened();
    server.lost = 1;
    const a = await save("one");
    await wait(1700);
    expect(a()).toBe(false);
    expect([title(), outbox().length]).toEqual(["one", 1]);
  });
  it("the demo without the network: one line of the list for the estimate", async () => {
    await opened(false);
    valueOf(root!).setOnline(false);
    await wait(50);
    for (const t of ["a", "b", "c"]) await save(t);
    expect(valueOf(root!).queue).toHaveLength(1);
  });
});
