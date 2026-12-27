/**
 * StoreProvider itself (review #231 №1, №2, №6; 19 §6.12): what a send or a reload that is still running does when the
 * person signs out or the device is wiped. React's hooks are run by test/support/miniReact.ts; the server (repo, ops),
 * the sign-in and AsyncStorage are stand-ins the test answers by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
/** keys the device fails to read (A-01) */
const failGet = new Set<string>();
/** keys whose next N reads fail (#926: a passing SQLITE_BUSY) */
const failGetN = new Map<string, number>();
/** key prefixes the device refuses to write (full storage) */
const failSetPrefix: string[] = [];
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => {
      if (failGet.has(k)) throw new Error("SQLITE_BUSY");
      const n = failGetN.get(k) ?? 0;
      if (n > 0) {
        failGetN.set(k, n - 1);
        throw new Error("SQLITE_BUSY");
      }
      return storage.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => {
      if (failSetPrefix.some((p) => k.startsWith(p))) throw new Error("QuotaExceededError");
      storage.set(k, v);
    },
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
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = {
  loads: [] as Deferred<unknown>[],
  sends: [] as { op: unknown; companyId: string; userId: string; d: Deferred<void> }[],
  points: [] as Deferred<string>[],
  renewed: 0,
  baseNow: null as unknown,
  baseAfter: null as unknown,
};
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
  applyOp: (op: unknown, companyId: string, userId: string) => {
    const d = deferred<void>();
    server.sends.push({ op, companyId, userId, d });
    return d.promise;
  },
  renewSession: async () => void (server.renewed += 1),
  // #795: the estimate's version before / after an op of this person (the server's answer in each test)
  estimateBaseNow: async () => server.baseNow,
  estimateBaseAfter: async () => server.baseAfter,
  sendVisitPoint: () => {
    const d = deferred<string>();
    server.points.push(d);
    return d.promise;
  },
}));
// the «Отменить» window is not what these tests are about: an op is ready at once
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
// the pause after a network failure is tested in test/outboxRetry.test.ts: here the next try may go at once
const retry = { pause: 0 };
/** the server's «no»: a permission code (a try) */
const refusal = () => Object.assign(new Error("new row violates row-level security policy"), { name: "PermanentError", status: 403, code: "42501" });
/** the server's «not now» */
const notNow = (status: number, code = "") => Object.assign(new Error(`status ${status}`), { name: "ServerError", status, code });
// the phone's «back in the app» (react-native's AppState does not load in node)
const appActive = { cb: null as null | (() => void) };
vi.mock("@/data/appActive", () => ({ onAppActive: (cb: () => void) => ((appActive.cb = cb), () => (appActive.cb = null)), onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => retry.pause }));
// a wipe that comes while an update of the outbox is still queued (not applied yet): fired from inside adoptLegacy
const midAdopt = { fire: null as null | (() => void) };
vi.mock("@/data/outboxOwner", async (orig) => {
  const real = await orig<typeof import("../src/data/outboxOwner")>();
  return {
    ...real,
    adoptLegacy: (items: Parameters<typeof real.adoptLegacy>[0], who: Parameters<typeof real.adoptLegacy>[1]) => {
      const out = real.adoptLegacy(items, who);
      const f = midAdopt.fire;
      midAdopt.fire = null;
      f?.();
      return out;
    },
  };
});

import { render, settle, type Root } from "./support/miniReact";
import { mineOf, StoreProvider } from "../src/data/store";
import { badgeState } from "../src/data/syncLink";
import { forgetDeviceState } from "../src/data/persist";
import { makeSeed } from "../src/data/seed";
import { visitDueCents } from "../src/features/visitDue";
import { tFor } from "../src/i18n/translate";
import { summarize } from "../src/features/estimateDoc";
import { readFileSync } from "node:fs";
import { isDeviceKey } from "../src/features/deleteAccount";
import { wipedOnDelete } from "../src/data/outboxOwner";
import { registerModule } from "../src/modules/registry";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const signIn = (userId: string, companyId: string) => Object.assign(auth, { session: {}, userId, company: { companyId, role: "owner", companyName: "Co" } });
const signOut = () => Object.assign(auth, { session: null, userId: null, company: null });
type Value = {
  db: { customers: { name: string }[] };
  queue: unknown[];
  mode: string;
  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
  removeCalendarEvent: (id: string) => () => void;
  recordVisitPoint: (p: object, source: "status_change" | "foreground") => void;
  unsentAll: number;
  online: boolean;
  link: "ok" | "offline" | "server";
  setOnline: (v: boolean) => number;
  saveCompany: (patch: object) => () => void;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  failGet.clear();
  failGetN.clear();
  failSetPrefix.length = 0;
  server.loads.length = 0;
  server.sends.length = 0;
  server.points.length = 0;
  server.renewed = 0;
  signOut();
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:storeSync — a reload that answers after sign-out (19 §6.12)", () => {
  it("the company's data never lands in the demo (memory or octo.db.v5)", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    expect(server.loads).toHaveLength(1); // the reload on start
    signOut();
    r.rerender({ children: null });
    await settle();
    expect(valueOf(r).mode).toBe("demo");
    const company = makeSeed();
    company.customers = company.customers.map((c) => ({ ...c, name: `SECRET ${c.name}` }));
    server.loads[0]!.resolve(company); // the late answer
    await settle();
    await wait(300);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(false);
    expect(storage.get("octo.db.v5") ?? "").not.toContain("SECRET");
  });
});

describe("unit:storeSync — a send that is running when the device is wiped (review #231 №1)", () => {
  it("the deleted person's op is not put back and never reaches the next person's company", { timeout: 15_000 }, async () => {
    const op = { k: "lead.update", id: "l1", cols: { notes: "of the deleted person" } };
    storage.set("octo.outbox.v1", JSON.stringify([{ id: "o1", op, at: new Date(Date.now() - 60_000).toISOString(), tries: 0 }]));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).queue).toHaveLength(1);
    await wait(1700); // the outbox tick
    await settle();
    expect(server.sends).toHaveLength(1);
    // «Удалить навсегда» succeeded: the device is forgotten and wiped while the send still waits
    forgetDeviceState(wipedOnDelete);
    for (const k of [...storage.keys()]) if (isDeviceKey(k)) storage.delete(k);
    server.sends[0]!.d.reject(new Error("JWT expired")); // the account is gone: the send fails
    await settle();
    await wait(300);
    await settle();
    expect(valueOf(r).queue).toEqual([]);
    expect(storage.get("octo.outbox.v1") ?? "").not.toContain("of the deleted person");
    // no reload of the wiped company's cache before the sign-out either (review #231 №6)
    const loadsBefore = server.loads.length;
    void valueOf(r).refresh();
    await settle();
    expect(server.loads.length).toBe(loadsBefore);
    // the next person signs in on this phone: nothing of the deleted one is sent in their company
    signOut();
    r.rerender({ children: null });
    await settle();
    signIn("u2", "c2");
    r.rerender({ children: null });
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends.filter((s) => s.userId === "u2")).toEqual([]);
  });
});

/** sign in / out and let the store settle (the outbox tick is 1.5 s) */
async function as(r: Root<P>, userId: string | null, companyId?: string) {
  if (userId) signIn(userId, companyId!);
  else signOut();
  r.rerender({ children: null });
  await settle();
}
const answerLoads = () => server.loads.splice(0).forEach((d) => d.resolve(makeSeed()));

describe("unit:storeSync — after the wipe, the next person of the SAME company (review #231, №1 of the next PR)", () => {
  it("their change is sent: the block of the wiped key ends with the sign-out", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    forgetDeviceState(wipedOnDelete);
    await as(r, null);
    await as(r, "u2", "c1");
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("ev-1");
    await wait(1700);
    await settle();
    expect(server.sends.map((x) => [x.userId, x.companyId, (x.op as { k: string }).k])).toEqual([["u2", "c1", "calendarEvent.remove"]]);
  });
});

describe("unit:storeSync — a point answered «off» after the wipe (review #231, №2)", () => {
  it("does not write the wiped company's cache back", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    await wait(300);
    valueOf(r).recordVisitPoint({ visitId: "v1", userId: "u1", lat: 34.1, lng: -118.1, at: new Date().toISOString() }, "foreground");
    expect(server.points).toHaveLength(1);
    forgetDeviceState(wipedOnDelete);
    for (const k of [...storage.keys()]) if (isDeviceKey(k)) storage.delete(k);
    server.points[0]!.resolve("off"); // the server no longer takes points: the account is gone
    await settle();
    await wait(300);
    await settle();
    expect(storage.has("octo.cloud.v1.c1.u1")).toBe(false);
    expect(server.loads).toHaveLength(0); // and no reload of the wiped company either
  });
});

describe("unit:storeSync — a plain sign-out leaves the outbox: whose op is it (review #231, №3)", () => {
  it("the next person never sends it in their company; it waits and goes when its owner is back", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    valueOf(r).removeCalendarEvent("ev-of-u1");
    await wait(1700);
    await settle();
    expect(server.sends).toHaveLength(1);
    server.sends[0]!.d.reject(new Error("Failed to fetch")); // no network: it stays in the outbox
    await settle();
    await as(r, null); // a plain sign-out: the outbox stays on the phone
    await as(r, "u2", "c2");
    answerLoads();
    expect(valueOf(r).queue).toEqual([]); // not shown as theirs
    // their own change and «Отменить»: the count and the undo are theirs only; the other person's op stays
    const undo = valueOf(r).removeCalendarEvent("ev-of-u2");
    await settle();
    expect(valueOf(r).queue).toHaveLength(1);
    undo();
    await settle();
    expect(valueOf(r).queue).toEqual([]);
    await wait(1700);
    await settle();
    expect(server.sends.filter((x) => x.userId === "u2")).toEqual([]);
    expect(storage.get("octo.outbox.v1") ?? "").toContain("ev-of-u1"); // not lost
    await as(r, null);
    await as(r, "u1", "c1");
    await wait(1700);
    await settle();
    const back = server.sends.filter((x) => x.userId === "u1");
    expect(back.map((x) => [x.companyId, (x.op as { id: string }).id])).toEqual([["c1", "ev-of-u1"], ["c1", "ev-of-u1"]]);
  }, 15_000);
  it("mineOf: the owner's ops in this company, in order; ops of older versions (no owner) go as before", () => {
    const at = new Date().toISOString();
    const items = [
      { id: "a", op: { k: "x" }, at, tries: 0, owner: { userId: "u1", companyId: "c1" } },
      { id: "b", op: { k: "x" }, at, tries: 0, owner: { userId: "u2", companyId: "c1" } },
      { id: "c", op: { k: "x" }, at, tries: 0 },
      { id: "d", op: { k: "x" }, at, tries: 0, owner: { userId: "u1", companyId: "c2" } },
      { id: "e", op: { k: "x" }, at, tries: 0, owner: { userId: "u1", companyId: "c1" } },
    ] as unknown as Parameters<typeof mineOf>[0];
    expect(mineOf(items, { userId: "u1", companyId: "c1" }).map((x) => x.id)).toEqual(["a", "c", "e"]);
    expect(mineOf(items, { userId: "u2", companyId: "c1" }).map((x) => x.id)).toEqual(["b", "c"]);
    expect(mineOf(items, null)).toEqual([]);
  });
});

describe("unit:storeSync — someone deletes their account on a shared phone (review #240)", () => {
  it("the other person's unsent op stays in memory and on the phone, and goes when they are back", { timeout: 15_000 }, async () => {
    const at = new Date().toISOString();
    storage.set("octo.outbox.v1", JSON.stringify([{ id: "o9", op: { k: "calendarEvent.remove", id: "ev-of-u9" }, at, tries: 0, owner: { userId: "u9", companyId: "c1" } }]));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    valueOf(r).removeCalendarEvent("ev-of-u1");
    await settle();
    expect(valueOf(r).queue).toHaveLength(1); // u1 sees only theirs
    forgetDeviceState(wipedOnDelete); // u1 deletes their account
    await settle();
    expect(valueOf(r).queue).toEqual([]);
    await wait(300);
    const kept = storage.get("octo.outbox.v1") ?? "";
    expect(kept).toContain("ev-of-u9");
    expect(kept).not.toContain("ev-of-u1");
    await as(r, null);
    await as(r, "u9", "c1");
    await wait(1700);
    await settle();
    expect(server.sends.filter((x) => x.userId === "u9").map((x) => (x.op as { id: string }).id)).toContain("ev-of-u9");
  });
});

/* ---------- review #240: the send is for its owner, whoever signs in meanwhile ---------- */
type Who = { userId: string; companyId: string };
/** an op whose id tells its owner ("u1@c2#1"): every send must go to that person and company */
const owned = (who: Who | null, n: number, extra: object = {}) => {
  const id = `${who ? `${who.userId}@${who.companyId}` : "nobody"}#${n}`;
  return { id: `o-${id}`, op: { k: "calendarEvent.remove", id }, at: new Date(Date.now() - 60_000).toISOString(), tries: 0, ...(who ? { owner: who } : {}), ...extra };
};
const seedOutbox = (...items: object[]) => storage.set("octo.outbox.v1", JSON.stringify(items));
const stored = () => JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { id: string; tries: number; owner?: Who }[];
/** every send went to the owner its op names */
const sentRight = () =>
  server.sends.every((x) => !(x.op as { id: string }).id.includes("@") || (x.op as { id: string }).id.startsWith(`${x.userId}@${x.companyId}#`));
const u1c1 = { userId: "u1", companyId: "c1" };
const u1c2 = { userId: "u1", companyId: "c2" };

describe("unit:storeSync — the company or the person changes while a send waits (review #240 №1)", () => {
  it("another company: its op goes to its own company, never to the one the send began in", { timeout: 15_000 }, async () => {
    seedOutbox(owned(u1c1, 1), owned(u1c2, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends.map((x) => (x.op as { id: string }).id)).toEqual(["u1@c1#1"]);
    await as(r, "u1", "c2"); // switched company while c1's op is on the way
    server.sends[0]!.d.resolve(); // c1 answers: done
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends.map((x) => (x.op as { id: string }).id)).toEqual(["u1@c1#1", "u1@c2#1"]);
    expect(sentRight()).toBe(true);
    expect(stored().map((x) => x.id)).toEqual(["o-u1@c2#1"]); // c1's left the outbox, c2's is on the way
  });
  it("another person: their op is never sent under the first one's name (and never dropped as refused)", { timeout: 15_000 }, async () => {
    seedOutbox(owned(u1c1, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends).toHaveLength(1);
    await as(r, null);
    await as(r, "u2", "c1");
    answerLoads();
    valueOf(r).removeCalendarEvent("ev-of-u2");
    server.sends[0]!.d.reject(refusal()); // u1's send fails after u2 signed in
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends.filter((x) => (x.op as { id: string }).id === "ev-of-u2").every((x) => x.userId === "u2")).toBe(true);
    expect(server.sends.filter((x) => (x.op as { id: string }).id === "ev-of-u2")).toHaveLength(1); // u2's own goes, as u2
    const kept = stored();
    expect(kept.find((x) => x.id === "o-u1@c1#1")?.tries).toBe(1); // u1's op stays with its try counted
  });
});

describe("unit:storeSync — another person's op at the head of the outbox (review #240, tests)", () => {
  it("my op is sent and removed by its id; theirs stays untouched", { timeout: 15_000 }, async () => {
    seedOutbox(owned({ userId: "u9", companyId: "c1" }, 1), owned(u1c1, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(1700);
    await settle();
    expect(server.sends.map((x) => (x.op as { id: string }).id)).toEqual(["u1@c1#1"]);
    server.sends[0]!.d.resolve();
    await settle();
    await wait(300);
    expect(stored().map((x) => [x.id, x.tries])).toEqual([["o-u9@c1#1", 0]]);
    void r;
  });
  it("my op fails: its try is counted, theirs keeps its own", { timeout: 15_000 }, async () => {
    seedOutbox(owned({ userId: "u9", companyId: "c1" }, 1), owned(u1c1, 1));
    signIn("u1", "c1");
    root = render(StoreProvider as (p: P) => unknown, { children: null });
    await settle();
    await wait(1700);
    await settle();
    server.sends[0]!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(stored().map((x) => [x.id, x.tries])).toEqual([["o-u9@c1#1", 0], ["o-u1@c1#1", 1]]);
  });
  it("their pending visit step does not hold my point for that visit", async () => {
    seedOutbox(owned({ userId: "u9", companyId: "c1" }, 1, { op: { k: "visit.step", visitId: "v1", id: "u9@c1#step" } }));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    valueOf(r).recordVisitPoint({ visitId: "v1", userId: "u1", lat: 34.1, lng: -118.1, at: new Date().toISOString() }, "foreground");
    expect(server.points).toHaveLength(1);
  });
});

describe("unit:storeSync — ops of older versions get an owner once (review #240 №3)", () => {
  it("the first person signed in owns them; switching company does not take them along", { timeout: 15_000 }, async () => {
    seedOutbox(owned(null, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(300);
    expect(stored()[0]!.owner).toEqual(u1c1);
    server.sends.splice(0).forEach((x) => x.d.reject(new Error("Failed to fetch")));
    await settle();
    await as(r, "u1", "c2");
    await wait(1700);
    await settle();
    expect(server.sends.filter((x) => x.companyId === "c2")).toEqual([]);
  });
});

describe("unit:storeSync — the account deletion counts and removes the person's ops in every company (review #240 №2, №4)", () => {
  it("«не отправлено» for the deletion counts all companies of the person", async () => {
    seedOutbox(owned(u1c1, 1), owned(u1c2, 1), owned({ userId: "u9", companyId: "c1" }, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).queue).toHaveLength(1);
    expect(valueOf(r).unsentAll).toBe(2);
  });
  it("the sign-in is already gone from the store (the start check): the wipe still drops the deleted person's ops", async () => {
    seedOutbox(owned(u1c1, 1), owned({ userId: "u9", companyId: "c1" }, 1));
    root = render(StoreProvider as (p: P) => unknown, { children: null }); // demo: nobody signed in
    await settle();
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["o-u9@c1#1"]);
  });
});

describe("unit:storeSync — no network in the cloud: the op is never dropped (rule 6, cloud e2e 104)", () => {
  it("20 network failures in a row: the op stays whole, its tries untouched; the server answers — it leaves", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("saved-offline");
    for (let i = 0; i < 20; i++) {
      valueOf(r).setOnline(true); // a flush now (the tick does the same every 1.5 s)
      await settle();
      const s = server.sends.at(-1)!;
      expect((s.op as { id: string }).id).toBe("saved-offline");
      s.d.reject(new TypeError(i % 2 ? "Failed to fetch" : "Network request failed"));
      await settle();
    }
    expect(server.sends).toHaveLength(20);
    expect(valueOf(r).queue).toHaveLength(1);
    expect(valueOf(r).online).toBe(false); // the server is not answering: shown as «без сети»
    expect(valueOf(r).link).toBe("offline"); // no answer at all — not «server unavailable»
    await wait(300);
    expect(stored().map((x) => [x.id, x.tries])).toEqual([[stored()[0]!.id, 0]]);
    valueOf(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.resolve();
    await settle();
    expect(valueOf(r).queue).toEqual([]);
    expect(valueOf(r).online).toBe(true);
  });
  it("after a network failure the next try waits for its pause; the browser's «online» ends it", async () => {
    const net = new EventTarget(); // the browser's window events (node has none)
    const g = globalThis as unknown as Record<string, unknown>;
    g.addEventListener = net.addEventListener.bind(net);
    g.removeEventListener = net.removeEventListener.bind(net);
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("waits");
    valueOf(r).setOnline(true);
    await settle();
    retry.pause = 60_000;
    server.sends.at(-1)!.d.reject(new TypeError("Failed to fetch"));
    await settle();
    valueOf(r).setOnline(true); // asked again at once: still in the pause
    await settle();
    expect(server.sends).toHaveLength(1);
    expect(valueOf(r).queue).toHaveLength(1);
    // the network is back (the browser's «online»): the pause is over, the op goes now
    net.dispatchEvent(new Event("online"));
    await settle();
    expect(server.sends).toHaveLength(2);
    retry.pause = 0;
    root?.unmount();
    root = null;
    delete g.addEventListener;
    delete g.removeEventListener;
  });
  it("#4557 syncNow (pull to refresh): the pause after a network failure is skipped — my op goes now, and the pull waits for it", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("waits");
    valueOf(r).setOnline(true);
    await settle();
    retry.pause = 60_000;
    server.sends.at(-1)!.d.reject(new TypeError("Failed to fetch"));
    await settle();
    expect(server.sends).toHaveLength(1);
    let pulled = false;
    const pull = valueOf(r).syncNow().then(() => (pulled = true));
    await settle();
    expect(server.sends).toHaveLength(2); // the pause is over for the pull
    expect(pulled).toBe(false); // the pull waits for the answer
    server.sends.at(-1)!.d.resolve();
    await settle();
    answerLoads(); // sent: the round reads the truth again
    await settle();
    await pull;
    expect(valueOf(r).queue).toHaveLength(0);
    retry.pause = 0;
  });
  it("#4557 syncNow: a round already on its way is waited out, not skipped; nothing of mine — nothing sent", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    await valueOf(r).syncNow(); // nothing waiting
    expect(server.sends).toHaveLength(0);
    valueOf(r).removeCalendarEvent("waits");
    valueOf(r).setOnline(true); // a round starts (as the tick's)
    await settle();
    expect(server.sends).toHaveLength(1);
    let pulled = false;
    const pull = valueOf(r).syncNow().then(() => (pulled = true));
    await settle();
    expect(pulled).toBe(false); // the round on its way is waited out
    expect(server.sends).toHaveLength(1); // and not sent twice
    server.sends[0]!.d.resolve();
    await settle();
    answerLoads();
    await settle();
    await pull;
    expect(pulled).toBe(true);
    expect(server.sends).toHaveLength(1);
    expect(valueOf(r).queue).toHaveLength(0);
  });
  it("#4557 syncNow in the demo: nothing is sent", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).mode).toBe("demo");
    await valueOf(r).syncNow();
    expect(server.sends).toHaveLength(0);
  });
  it("503 ten times in a row (a Supabase hiccup): the op stays whole, its tries untouched; the server answers — it leaves", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("during-503");
    for (let i = 0; i < 10; i++) {
      valueOf(r).setOnline(true);
      await settle();
      server.sends.at(-1)!.d.reject(i % 3 === 2 ? notNow(429) : i % 3 === 1 ? notNow(400, "40001") : notNow(503));
      await settle();
    }
    expect(server.sends).toHaveLength(10);
    expect(valueOf(r).queue).toHaveLength(1);
    // the network is there, the server says «not now»: «server unavailable», not «no network» (docs/specs/23 §3)
    expect(valueOf(r).link).toBe("server");
    expect(valueOf(r).online).toBe(false);
    await wait(300);
    expect(stored()[0]!.tries).toBe(0);
    valueOf(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.resolve();
    await settle();
    expect(valueOf(r).queue).toEqual([]);
    expect(valueOf(r).link).toBe("ok");
  });
  it("an expired sign-in (401 / PGRST301): not a try — the session is renewed, then the op goes", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("jwt");
    valueOf(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(notNow(401, "PGRST301"));
    await settle();
    expect(server.renewed).toBe(1);
    expect(valueOf(r).queue).toHaveLength(1);
    // back in the app (the phone has no «online»): the pause is over, the op goes
    retry.pause = 60_000;
    valueOf(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(new TypeError("Network request failed"));
    await settle();
    const before = server.sends.length;
    appActive.cb?.();
    await settle();
    retry.pause = 0;
    expect(server.sends.length).toBe(before + 1);
    server.sends.at(-1)!.d.resolve();
    await settle();
    expect(valueOf(r).queue).toEqual([]);
  });
  it("a reload without the network: shown as «без сети» (online false)", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((d) => d.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(valueOf(r).online).toBe(false);
    expect(valueOf(r).link).toBe("offline");
    void valueOf(r).refresh();
    await settle();
    answerLoads();
    await settle();
    expect(valueOf(r).online).toBe(true);
    expect(valueOf(r).link).toBe("ok");
  });
  it("a reload the server answers with 503 / PGRST002: «server unavailable»; a refusal (42501) is neither", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((d) => d.reject(notNow(503, "PGRST002")));
    await settle();
    expect(valueOf(r).link).toBe("server");
    expect(valueOf(r).online).toBe(false);
    void valueOf(r).refresh();
    await settle();
    server.loads.splice(0).forEach((d) => d.reject(refusal()));
    await settle();
    expect(valueOf(r).link).toBe("server"); // a «no» says nothing about the link: unchanged
    void valueOf(r).refresh();
    await settle();
    answerLoads();
    await settle();
    expect(valueOf(r).link).toBe("ok");
  });
  it("the demo switch «без сети»: link offline", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).link).toBe("ok");
    valueOf(r).setOnline(false);
    await settle();
    expect(valueOf(r).link).toBe("offline");
  });
  it("a real refusal (42501) five times drops the op — and only then", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).removeCalendarEvent("refused");
    await settle();
    for (let i = 0; i < 5; i++) {
      expect(valueOf(r).queue).toHaveLength(1); // still there before the 5th «no»
      valueOf(r).setOnline(true);
      await settle();
      server.sends.at(-1)!.d.reject(refusal());
      await settle();
    }
    expect(valueOf(r).queue).toEqual([]);
    expect(server.sends).toHaveLength(5);
  });
});

describe("unit:storeSync — the wipe and the outbox's own timing (review #244)", () => {
  it("a wipe while the outbox is still loading (the start repeat) is applied to what the load brings", async () => {
    seedOutbox(owned(u1c1, 1), owned({ userId: "u9", companyId: "c1" }, 1));
    root = render(StoreProvider as (p: P) => unknown, { children: null }); // the read of the outbox is on its way
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["o-u9@c1#1"]);
  });
  it("«whose is not known» (null) never means the person signed in now: their ops stay", async () => {
    seedOutbox(owned({ userId: "u2", companyId: "c1" }, 1), owned(null, 1));
    signIn("u2", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    // the adoption gave the ownerless op to u2 first; then an old "1" wipe repeat (whose: not known)
    forgetDeviceState(wipedOnDelete, { userId: null });
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["o-u2@c1#1", "o-nobody#1"]);
    expect(valueOf(r).queue).toHaveLength(2);
  });
  it("the wipe of u1 lands on top of u2's adoption that is not applied yet: what u2 adopted stays (onDeviceForgotten is functional)", async () => {
    seedOutbox(owned(null, 1), owned(u1c1, 1));
    signIn("u2", "c1");
    // the wipe comes in the middle of the adoption: the outbox in the ref is still the one before it
    midAdopt.fire = () => forgetDeviceState(wipedOnDelete, { userId: "u1" });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(300);
    expect(midAdopt.fire).toBeNull(); // it did fire
    expect(stored().map((x) => [x.id, x.owner?.userId])).toEqual([["o-nobody#1", "u2"]]);
    expect(valueOf(r).queue).toHaveLength(1);
  });
  // task 4 of «Лиды» №9: the adoption of old ops and a wipe that came before the outbox loaded
  it("race: the deleted person is still signed in when the outbox loads — their old ownerless ops are not adopted back", async () => {
    seedOutbox(owned(null, 1), owned(u1c1, 1), owned({ userId: "u9", companyId: "c1" }, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // the read of the outbox is on its way
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    // the wipe first (the deleted person's and the ownerless), then the adoption — which finds nothing old to take
    expect(stored().map((x) => x.id)).toEqual(["o-u9@c1#1"]);
    expect(valueOf(r).queue).toEqual([]);
  });
  it("race: another person signed in when the outbox loads after a wipe of u1 — the ownerless ops (u1's) are gone, u2 adopts nothing", async () => {
    seedOutbox(owned(null, 1), owned(u1c1, 1), owned({ userId: "u2", companyId: "c1" }, 1));
    signIn("u2", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["o-u2@c1#1"]);
    expect(stored()[0]!.owner).toEqual({ userId: "u2", companyId: "c1" });
    expect(valueOf(r).queue).toHaveLength(1);
  });
  it("race: the adoption came first, then the wipe of another person — what u2 adopted stays u2's", async () => {
    seedOutbox(owned(null, 1), owned(u1c1, 1));
    signIn("u2", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(300);
    expect(stored().find((x) => x.id === "o-nobody#1")?.owner).toEqual({ userId: "u2", companyId: "c1" });
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["o-nobody#1"]);
    expect(valueOf(r).queue).toHaveLength(1);
  });
});

describe("unit:storeSync — company.save carries «zone chosen» (docs/specs/22 §1.3)", () => {
  const saved = async (patch: object) => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    valueOf(r).saveCompany(patch);
    await wait(1700); // the outbox tick
    await settle();
    const ops = server.sends.map((x) => x.op as { k: string; tzChanged?: boolean; salesTaxChanged?: boolean; company?: { estimate: { salesTax?: unknown } } });
    expect(ops.map((o) => o.k)).toEqual(["company.save"]);
    return ops[0]!;
  };
  it("the name only: tzChanged false (the zone is not sent)", async () => {
    expect((await saved({ name: "New name" })).tzChanged).toBe(false);
  });
  it("the zone chosen: tzChanged true", async () => {
    expect((await saved({ timezone: "America/Chicago" })).tzChanged).toBe(true);
  });
  // #5154: a save of something else must not carry the tax of an old copy
  it("the sales tax of new estimates: marked only when this save changed it", async () => {
    expect((await saved({ name: "New name" })).salesTaxChanged).toBe(false);
  });
  it("…changed: marked, the setting in the op", async () => {
    const op = await saved({ estimate: { validDays: 15, depositBps: 1000, salesTax: { enabled: true, ratePpm: 88750 } } });
    expect(op.salesTaxChanged).toBe(true);
    expect(op.company?.estimate.salesTax).toEqual({ enabled: true, ratePpm: 88750 });
  });
});


// ---------------------------------------------------------------- docs/specs/23 §3: an op the server keeps answering with an error
describe("unit:storeSync — the server's error for one op does not hold the others (docs/specs/23 §3)", () => {
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const AGO = new Date(Date.now() - 60_000).toISOString();
  const q = (id: string, op: object, extra: object = {}) => ({ id, op, at: AGO, tries: 0, owner: u1c1, ...extra });
  const ev = (id: string, n: number, extra: object = {}) => q(id, { k: "calendarEvent.remove", id: U(n) }, extra);
  type S = { id: string; tries: number; fails?: number; failSince?: string; stuck?: true; error?: string };
  const st = () => stored() as unknown as S[];
  const sentIds = () => server.sends.map((s) => (s.op as { id: string }).id);
  const timeout = (code = "57014") => notNow(500, code);
  type V = Value & { link: string; syncError: string | null; stuckOps: { id: string; kind: string; waiting: number; leaving: number; leavingKinds: { key: string; n: number }[]; leavingMoney: boolean; sending: boolean }[]; retryOp: (id: string) => void; discardOp: (id: string) => boolean };
  const src = (id: string, n: number, extra: object = {}) => q(id, { k: "source.save", source: { id: U(n), name: "Yelp", kind: "online", active: true } }, extra);
  const newLead = (id: string, n: number, s: number) => q(id, { k: "lead.add", id: U(n), name: "A", phone: "1", city: "LA", sourceId: U(s), message: "" });
  const start = async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    return r;
  };
  const v = (r: Root<P>) => valueOf(r) as unknown as V;
  const pass = async (r: Root<P>) => {
    v(r).setOnline(true);
    await settle();
  };

  it("X gets a timeout (57014): an op that does not need it goes in the same pass; X stays, not a try; the link is fine", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2));
    const r = await start();
    await pass(r);
    expect(sentIds()).toEqual([U(1)]);
    server.sends[0]!.d.reject(timeout());
    await settle();
    expect(sentIds()).toEqual([U(1), U(2)]); // Y without waiting for X
    server.sends[1]!.d.resolve();
    await settle();
    await wait(300);
    expect(st().map((x) => [x.id, x.tries, x.fails])).toEqual([["X", 0, 1]]);
    expect(v(r).link).toBe("ok");
  });
  it("an op that shares an id with X waits; one after it that does not, goes", async () => {
    seedOutbox(ev("X", 1), q("Y", { k: "customer.tags", id: U(1), tagIds: [] }), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout("XX000"));
    await settle();
    expect(sentIds()).toEqual([U(1), U(3)]);
  });
  it("behind X every op waits (company settings, «the job is done») — only an op that adds its own goes (review #259 Б1)", async () => {
    seedOutbox(q("X", { k: "visit.step", visitId: U(1), step: "done" }), q("B", { k: "company.save", company: {} }), q("J", { k: "job.complete", id: U(2) }), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout());
    await settle();
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["visit.step", "calendarEvent.remove"]);
  });
  it("an op this build does not know (A-19, #784): never a try, never dropped; the others go past it", { timeout: 15_000 }, async () => {
    const { unknownOp } = await import("../src/data/outboxRetry");
    seedOutbox(q("X", { k: "from.newer.build", id: U(1) }), ev("Y", 2));
    const r = await start();
    let answered = 0;
    for (let i = 0; i < 8; i++) {
      await pass(r);
      for (; answered < server.sends.length; answered++) {
        const s = server.sends[answered]!;
        if ((s.op as { k: string }).k === "from.newer.build") s.d.reject(unknownOp("from.newer.build"));
        else s.d.resolve();
        await settle();
      }
      await wait(50);
    }
    await wait(300);
    expect(sentIds()).toContain(U(2)); // Y was not held behind X
    expect(server.sends.filter((x) => (x.op as { k: string }).k === "from.newer.build").length).toBeGreaterThan(0);
    expect(st().map((x) => [x.id, x.tries])).toEqual([["X", 0]]); // before: a «refusal», dropped after 5 tries
    expect(v(r).syncError).toBeNull(); // no raw English text
  });
  it("an unknown op and then an op's own timeout in a pass: the next op still goes, the link stays «ok» (review of #910 №2)", { timeout: 15_000 }, async () => {
    const { unknownOp } = await import("../src/data/outboxRetry");
    seedOutbox(q("X", { k: "from.newer.build", id: U(1) }), ev("Y", 2), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(unknownOp("from.newer.build"));
    await settle();
    server.sends[1]!.d.reject(timeout()); // Y's own «not now»: before, the unknown op had used the probe — the queue paused
    await settle();
    expect(sentIds()).toEqual([U(1), U(2), U(3)]);
    server.sends[2]!.d.resolve();
    await settle();
    await wait(300);
    expect(v(r).link).toBe("ok");
    expect(st().map((x) => [x.id, x.tries])).toEqual([["X", 0], ["Y", 0]]);
  });
  it("Y gets a 500 too: the server as a whole — «server unavailable», the queue pauses, both stay, no tries", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(notNow(500));
    await settle();
    server.sends[1]!.d.reject(notNow(500));
    await settle();
    expect(sentIds()).toEqual([U(1), U(2)]); // Z not tried in this pass
    // the header says «Сервер недоступен» by `link`, not by syncError (a 500 does not write syncError, cc8a2a3)
    expect(v(r).link).toBe("server");
    expect(badgeState(v(r).online, v(r).link as "server", v(r).queue.length, v(r).stuckOps.length, false)).toBe("server");
    await wait(300);
    expect(st().map((x) => [x.id, x.tries])).toEqual([["X", 0], ["Y", 0], ["Z", 0]]);
  });
  it("PGRST002 (the database is not reachable): the whole server at once — Y is not tried", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(notNow(503, "PGRST002"));
    await settle();
    expect(sentIds()).toEqual([U(1)]);
    expect(v(r).link).toBe("server");
    await wait(300);
    expect(st()[0]!.fails).toBeUndefined(); // the server's outage is not this op's: it never becomes «stuck» for it
  });
  it("no network: «offline», nothing is skipped", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(new TypeError("Failed to fetch"));
    await settle();
    expect(sentIds()).toEqual([U(1)]);
    expect(v(r).link).toBe("offline");
  });
  it("a refusal of Y (after X was skipped) is Y's try only", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout());
    await settle();
    server.sends[1]!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(st().map((x) => [x.id, x.tries])).toEqual([["X", 0], ["Y", 1]]);
  });

  it("10 minutes and the third error: «stuck» — shown with what waits for it, tried again only later", async () => {
    const since = new Date(Date.now() - 11 * 60_000).toISOString();
    seedOutbox(ev("X", 1, { fails: 2, failSince: since }), q("W", { k: "customer.tags", id: U(1), tagIds: [] }), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout());
    await settle();
    server.sends[1]!.d.resolve(); // Z
    await settle();
    await wait(300);
    expect(st().find((x) => x.id === "X")).toMatchObject({ fails: 3, failSince: since, stuck: true, tries: 0 });
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "X", kind: "calendarEvent.remove", waiting: 1, leaving: 0 })]);
    const before = server.sends.length;
    await pass(r);
    expect(server.sends.length).toBe(before); // its 5-minute pause: not tried at once
  });
  it("an op waiting behind a stuck one holds the reload: its change is only on the phone (review #259 №4)", async () => {
    seedOutbox(ev("X", 1, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }), q("W", { k: "customer.tags", id: U(1), tagIds: [] }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    const loads = server.loads.length;
    void v(r).refresh();
    await settle();
    expect(server.loads.length).toBe(loads);
  });
  it("only stuck ops left: the reload is not held — the phone sees the server again", async () => {
    seedOutbox(ev("X", 1, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }));
    const r = await start();
    // the start reload (stuck X tried once: a timeout again)
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    const loads = server.loads.length;
    void v(r).refresh();
    await settle();
    expect(server.loads.length).toBe(loads + 1);
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["X"]); // the op stays (rule 6)
  });
  it("#812 (G-13): a stuck change of a module is laid over the read — the drawing on the screen keeps it (it vanished before)", async () => {
    // a module of the test: its data is what the last change drew; `replay` lays a queued change over a read
    registerModule({ key: "ov_demo", replay: (_d: unknown, op: { payload: Record<string, unknown> }) => ({ drawn: op.payload.k }) } as never);
    seedOutbox(q("X", { k: "module.op", module: "ov_demo", kind: "element.save", payload: { k: "el-1 (the phone)" } }, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    void v(r).refresh();
    await settle();
    // the server has not got it yet: the read says the old drawing
    server.loads.at(-1)!.resolve({ ...makeSeed(), moduleData: { ov_demo: { drawn: "el-1 (the server, before)" } } } as never);
    await settle();
    expect(((v(r).db as unknown as { moduleData?: Record<string, unknown> }).moduleData)?.ov_demo).toEqual({ drawn: "el-1 (the phone)" });
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["X"]); // and it still goes (rule 6)
  });
  it("#4982: a stuck photo of a client is kept over the read; a stuck removal does not come back", async () => {
    const seedF = (files: object[]) => ({ ...makeSeed(), files } as never);
    seedOutbox(
      q("A", { k: "file.add", id: U(7), customerId: "c1", uri: "file:///p7.jpg", at: AGO }, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }),
      q("B", { k: "photo.remove", id: U(8) }, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }),
    );
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    // the phone's state is set by the first read (as the server had it): the photo it took — on the server only once its add goes
    server.loads.splice(0).forEach((d) => d.resolve(seedF([{ id: U(7), kind: "photo", customerId: "c1", at: AGO, uri: "file:///p7.jpg" }])));
    await settle();
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    void v(r).refresh();
    await settle();
    // the server has not got the add, and still has the removed one
    server.loads.at(-1)!.resolve(seedF([{ id: U(8), kind: "photo", customerId: "c1", at: AGO }]));
    await settle();
    const ids = ((v(r).db as unknown as { files?: { id: string }[] }).files ?? []).map((x) => x.id);
    expect(ids).toEqual([U(7)]);
  });
  it("#4982: a stuck photo of a visit goes back into its visit over the read", async () => {
    seedOutbox(q("A", { k: "photo.add", id: U(9), visitId: "VIS", stage: "before", uri: "file:///p9.jpg", at: AGO }, { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true }));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    // the phone's state is set by the first read: a visit with the photo it took (the photo's add still waits)
    const withVisit = (photos: object[]) => {
      const s0 = makeSeed();
      const v0 = s0.visits[0]!;
      return { ...s0, visits: [{ ...v0, id: "VIS", photos }, ...s0.visits.slice(1)] } as never;
    };
    server.loads.splice(0).forEach((d) => d.resolve(withVisit([{ id: U(9), kind: "before", at: AGO, uri: "file:///p9.jpg" }])));
    await settle();
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(withVisit([])); // the server has not got it
    await settle();
    const vis = (v(r).db as unknown as { visits: { id: string; photos: { id: string }[] }[] }).visits.find((x) => x.id === "VIS")!;
    expect(vis.photos.map((p) => p.id)).toEqual([U(9)]);
  });
  it("#4984: a stuck edit of a client keeps the phone's name over the read; a stuck removal of an event does not come back", async () => {
    const STUCK = { fails: 3, failSince: new Date(Date.now() - 20 * 60_000).toISOString(), stuck: true };
    // #5001: the phone wrote the records each op's mutation changed (`touched`) when it queued them
    seedOutbox(q("A", { k: "customer.update", id: U(21), name: "Ann (the phone)" }, { ...STUCK, touched: { customers: { [U(21)]: "keep" } } }), q("B", { k: "calendarEvent.remove", id: U(22) }, { ...STUCK, touched: { calendarEvents: { [U(22)]: "gone" } } }));
    const s0 = makeSeed();
    const c0 = s0.customers[0]!;
    const shape = (name: string, events: object[]) => ({ ...s0, customers: [{ ...c0, id: U(21), name }, ...s0.customers.slice(1)], calendarEvents: events } as never);
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    // the phone's state is set by the first read: the client as the phone renamed it, the event already removed
    server.loads.splice(0).forEach((d) => d.resolve(shape("Ann (the phone)", [])));
    await settle();
    await pass(r);
    server.sends.at(-1)?.d.reject(timeout());
    await settle();
    void v(r).refresh();
    await settle();
    // the server has not got either change
    server.loads.at(-1)!.resolve(shape("Ann (the server, before)", [{ id: U(22), title: "Removed on the phone", startsAt: AGO, endsAt: AGO }]));
    await settle();
    const d = v(r).db as unknown as { customers: { id: string; name: string }[]; calendarEvents?: { id: string }[] };
    expect(d.customers.find((c) => c.id === U(21))?.name).toBe("Ann (the phone)");
    expect((d.calendarEvents ?? []).map((e) => e.id)).not.toContain(U(22));
  });
  /** #5001: the store's own actions and data (the full value, not the narrowed one above) */
  type Full = {
    db: import("../src/data/types").DB;
    recordPayment: (invoiceId: string, cents: number, method: "cash") => unknown;
    mergeCustomers: (keepId: string, dropId: string) => unknown;
    convertLead: (leadId: string, text: string) => unknown;
    saveJobLine: (line: Omit<import("../src/data/types").JobLineItem, "totalCents">, isNew: boolean) => unknown;
    assignVisit: (visitId: string, userIds: string[]) => unknown;
    setCompanyMaterialMarkup: (bps: number) => unknown;
    readNotices: () => void;
    updateCustomer: (id: string, patch: { firstName?: string; name?: string }) => unknown;
    setCustomerTags: (id: string, tagIds: string[]) => unknown;
  };
  const f = (r: Root<P>) => valueOf(r) as unknown as Full;
  /** #5001: the op of a real action fails «not now» three times over 10 minutes — stuck (the clock moved, not waited) */
  const stuckNow = async (r: Root<P>) => {
    const real = Date.now();
    const spy = vi.spyOn(Date, "now");
    try {
      for (const ahead of [0, 60_000, 11 * 60_000]) {
        spy.mockReturnValue(real + ahead);
        await pass(r);
        server.sends.at(-1)?.d.reject(timeout());
        await settle();
      }
    } finally {
      spy.mockRestore();
    }
  };
  it("#5001 (money): a stuck payment keeps the invoice paid over the read — the payment and the invoice together", async () => {
    const r = await start();
    const inv = f(r).db.invoices.find((i) => i.totalCents > (i.paidCents ?? 0))!;
    const before = { invoices: f(r).db.invoices, payments: f(r).db.payments };
    f(r).recordPayment(inv.id, inv.totalCents - (inv.paidCents ?? 0), "cash");
    await settle();
    const paid = f(r).db.payments.find((p) => p.invoiceId === inv.id && !before.payments.includes(p))!;
    await stuckNow(r);
    expect(v(r).stuckOps.map((o) => o.kind)).toEqual(["payment.record"]);
    void v(r).refresh();
    await settle();
    // the server has not got the payment
    const other = before.invoices.find((i) => i.id !== inv.id)!;
    server.loads.at(-1)!.resolve({ ...makeSeed(), invoices: before.invoices.map((i) => (i.id === other.id ? { ...i, title: "Changed on the server" } : i)), payments: before.payments } as never);
    await settle();
    const d = f(r).db;
    expect(d.payments.map((p) => p.id)).toContain(paid.id);
    expect(d.invoices.find((i) => i.id === inv.id)!.paidCents).toBe(inv.totalCents);
    // the other side: what the payment did not change is the server's (another invoice the server changed meanwhile)
    expect(d.invoices.find((i) => i.id === other.id)!.title).toBe("Changed on the server");
    // conditions 1 and 4: the queue holds the ids of exactly what the payment changed — no record copies, no other list
    const item = (stored() as unknown as { op: { k: string }; touched?: Record<string, Record<string, string>> }[]).find((x) => x.op.k === "payment.record")!;
    expect(item.touched).toEqual({ invoices: { [inv.id.toLowerCase()]: "keep" }, payments: { [paid.id.toLowerCase()]: "keep" } });
  });
  it("#5001 (merge): a stuck merge — the dropped client stays merged, its estimates stay with the kept one", async () => {
    const r = await start();
    const est0 = f(r).db.estimates[0]!;
    const drop = f(r).db.customers.find((c) => c.id === est0.customerId);
    const keep = f(r).db.customers.find((c) => c.id !== est0.customerId);
    const theirs = f(r).db.estimates.filter((e) => e.customerId === drop!.id).map((e) => e.id);
    const server0 = makeSeed();
    f(r).mergeCustomers(keep!.id, drop!.id);
    await settle();
    await stuckNow(r);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never); // the server has not merged them
    await settle();
    const d = f(r).db;
    expect(v(r).stuckOps.map((o) => o.kind)).toEqual(["customer.merge"]);
    expect((d.customers.find((c) => c.id === drop!.id) as { mergedIntoId?: string } | undefined)?.mergedIntoId).toBe(keep!.id);
    expect(theirs.length).toBeGreaterThan(0);
    for (const id of theirs) expect(d.estimates.find((e) => e.id === id)?.customerId).toBe(keep!.id);
  });
  it("#5001 (several records): a stuck lead conversion — the lead won, its new client, address and note together", async () => {
    const r = await start();
    const server0 = makeSeed();
    const lead = f(r).db.leads.find((l) => l.status !== "won" && !l.customerId)!;
    f(r).convertLead(lead.id, "Signed at the door");
    await settle();
    const won = f(r).db.leads.find((l) => l.id === lead.id)!;
    await stuckNow(r);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never);
    await settle();
    const d = f(r).db;
    expect(d.leads.find((l) => l.id === lead.id)?.status).toBe("won");
    expect(d.customers.map((c) => c.id)).toContain(won.customerId);
    expect(d.properties.map((p) => p.id)).toContain(won.propertyId);
    expect(d.notes.some((n) => n.subjectId === won.customerId && n.body === "Signed at the door")).toBe(true);
  });
  it("#5001 (lines and sums): a stuck job line — the line and the job's sum together", async () => {
    const r = await start();
    const server0 = makeSeed();
    const job = f(r).db.jobs.find((j) => !j.estimateId) ?? f(r).db.jobs[0]!;
    f(r).saveJobLine({ id: U(31), jobId: job.id, position: 99, name: "Extra downspout", quantity: "2", unitPriceCents: 2500, taxable: false }, true);
    await settle();
    const phoneJob = f(r).db.jobs.find((j) => j.id === job.id)!;
    expect(phoneJob).not.toBe(job);
    await stuckNow(r);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never);
    await settle();
    const d = f(r).db;
    expect((d.jobLines ?? []).find((l) => l.id === U(31))?.totalCents).toBe(5000);
    expect(d.jobs.find((j) => j.id === job.id)).toEqual(phoneJob);
  });
  it("#5001 (a visit's people): a stuck removal of a tech from a visit — the visit keeps the phone's people", async () => {
    const r = await start();
    const server0 = makeSeed();
    const visit = f(r).db.visits.find((x) => (x.assigneeIds ?? []).length > 0 || x.techId)!;
    f(r).assignVisit(visit.id, []);
    await settle();
    const phoneVisit = f(r).db.visits.find((x) => x.id === visit.id)!;
    await stuckNow(r);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never);
    await settle();
    expect(f(r).db.visits.find((x) => x.id === visit.id)).toEqual(phoneVisit);
  });
  it("#5001 review №1: a stuck change of the company's markup — the markup and the catalog's prices both the server's (never half)", async () => {
    // an item priced «as the company» (followCompanyMarkup moves it with the markup)
    const seedM = () => { const s0 = makeSeed(); return { ...s0, costsVisible: true, catalog: s0.catalog.map((c) => ({ ...c, markupFromCompany: true })) }; };
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((d) => d.resolve(seedM() as never));
    await settle();
    const server0 = seedM();
    const was = f(r).db.catalog;
    f(r).setCompanyMaterialMarkup(4321);
    await settle();
    expect(f(r).db.catalog).not.toEqual(was); // the prices followed the markup on the phone
    await stuckNow(r);
    expect(v(r).stuckOps.map((o) => o.kind)).toEqual(["company.materialMarkup"]);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never);
    await settle();
    const d = f(r).db;
    expect(d.company?.materialMarkupBps).toBe(server0.company?.materialMarkupBps);
    expect(d.catalog).toEqual(server0.catalog);
  });
  it("#5001 review №3: reading the notices touches only the unread ones (a read one stays the server's)", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const s0 = makeSeed();
    const N = (id: string, read: boolean) => ({ id, kind: "deposit.paid", estimateId: "e1", invoiceId: "i1", customer: "Ann", depositCents: 100, at: AGO, read });
    server.loads.splice(0).forEach((d) => d.resolve({ ...s0, notices: [N(U(41), false), N(U(42), true)] } as never));
    await settle();
    f(r).readNotices();
    await settle();
    const item = (stored() as unknown as { op: { k: string }; touched?: object }[]).find((x) => x.op.k === "notice.read")!;
    expect(item.touched).toEqual({ notices: { [U(41)]: "keep" } });
  });
  it("#5001 (shift 66, Б): a stuck payment holds ALL the invoice's payments — another person's new one waits with it (the paid sum and the payments agree)", async () => {
    const r = await start();
    const inv = f(r).db.invoices.find((i) => i.totalCents > (i.paidCents ?? 0))!;
    const before = { invoices: f(r).db.invoices, payments: f(r).db.payments };
    f(r).recordPayment(inv.id, 100, "cash");
    await settle();
    await stuckNow(r);
    void v(r).refresh();
    await settle();
    // the server has another person's payment of that invoice, not mine
    const theirs = { id: U(51), invoiceId: inv.id, customerId: inv.customerId, amountCents: 500, method: "check", at: AGO };
    server.loads.at(-1)!.resolve({ ...makeSeed(), invoices: before.invoices.map((i) => (i.id === inv.id ? { ...i, paidCents: (i.paidCents ?? 0) + 500 } : i)), payments: [theirs, ...before.payments] } as never);
    await settle();
    const d = f(r).db;
    const paidSum = d.payments.filter((p) => p.invoiceId === inv.id).reduce((a, p) => a + p.amountCents, 0);
    expect(d.payments.map((p) => p.id)).not.toContain(U(51));
    expect(d.invoices.find((i) => i.id === inv.id)!.paidCents).toBe(paidSum);
  });
  it("#5001 (review of #4998 п.2): a client's edit refused, another edit of the client stuck — the client is the server's, not the refused edit", async () => {
    const r = await start();
    const { PermanentError } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
    const c = f(r).db.customers[0]!;
    const server0 = makeSeed();
    const sent = server.sends.length;
    f(r).updateCustomer(c.id, { name: "Refused name" });
    await settle();
    for (let i = 0; i < 5 && server.sends.length === sent; i++) await pass(r);
    server.sends.at(-1)!.d.reject(new PermanentError("changed on another phone", 409, "40001", "row_version_conflict"));
    await settle();
    f(r).setCustomerTags(c.id, []);
    await settle();
    await stuckNow(r);
    expect(v(r).stuckOps.map((o) => o.kind)).toEqual(["customer.tags"]);
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve(server0 as never);
    await settle();
    const serverName = server0.customers.find((x) => x.id === c.id)?.name;
    expect(f(r).db.customers.find((x) => x.id === c.id)?.name).toBe(serverName);
    // second review №1: once — that read made the phone's copy clean; the stuck edit of the client is laid over again after it
    void v(r).refresh();
    await settle();
    server.loads.at(-1)!.resolve({ ...server0, customers: server0.customers.map((x) => (x.id === c.id ? { ...x, name: "Changed by another person" } : x)) } as never);
    await settle();
    expect(f(r).db.customers.find((x) => x.id === c.id)?.name).toBe(serverName);
  });
  it("#5001 (shift 66 №2): a stuck payment sent while a read is on its way — that read (taken before it arrived) does not take the payment away", async () => {
    const r = await start();
    const inv = f(r).db.invoices.find((i) => i.totalCents > (i.paidCents ?? 0))!;
    const before = { invoices: f(r).db.invoices, payments: f(r).db.payments };
    f(r).recordPayment(inv.id, 100, "cash");
    await settle();
    const paid = f(r).db.payments.find((p) => p.invoiceId === inv.id && !before.payments.includes(p))!;
    await stuckNow(r);
    const stuck = v(r).stuckOps[0]!;
    void v(r).refresh(); // the read goes out — before the payment is on the server
    await settle();
    const load = server.loads.at(-1)!;
    const sent = server.sends.length;
    v(r).retryOp(stuck.id); // «Повторить сейчас» while the read is on its way: the payment goes and the server takes it
    for (let i = 0; i < 5 && server.sends.length === sent; i++) await pass(r);
    server.sends.at(-1)!.d.resolve();
    await settle();
    load.resolve({ ...makeSeed(), invoices: before.invoices, payments: before.payments } as never); // the read taken before it
    await settle();
    const d = f(r).db;
    expect(d.payments.map((p) => p.id)).toContain(paid.id);
    expect(d.invoices.find((i) => i.id === inv.id)!.paidCents).toBe((inv.paidCents ?? 0) + 100);
  });
  it("an op that can still go holds the reload, as before", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }), ev("Y", 2));
    const r = await start();
    const loads = server.loads.length;
    void v(r).refresh();
    await settle();
    expect(server.loads.length).toBe(loads);
  });
  it("«Повторить сейчас»: sent at once, and gone when the server takes it", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(timeout());
    await settle();
    const before = server.sends.length;
    v(r).retryOp("X");
    await settle();
    expect(server.sends.length).toBe(before + 1);
    server.sends.at(-1)!.d.resolve();
    await settle();
    await wait(300);
    expect(st()).toEqual([]);
    expect(v(r).stuckOps).toEqual([]);
  });
  it("«Отменить изменение…»: the op and what needs what it makes leave; another person's ops stay; then a reload", async () => {
    seedOutbox(
      src("X", 1, { stuck: true, fails: 3, failSince: AGO }),
      newLead("L", 2, 1), // needs the new source
      q("W", { k: "customer.tags", id: U(5), tagIds: [] }), // only waited behind it
      q("T", { k: "lead.add", id: U(3), name: "B", phone: "1", city: "LA", sourceId: U(1), message: "" }, { owner: { userId: "u2", companyId: "c1" } }),
    );
    const r = await start();
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "X", waiting: 2, leaving: 1, leavingKinds: [{ key: "sync.kind.lead", n: 1 }], leavingMoney: false })]);
    expect(v(r).discardOp("X")).toBe(true);
    await settle();
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["W", "T"]);
    // W is free again: it goes, and then the server's truth comes back
    await pass(r);
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["customer.tags"]);
    const loads = server.loads.length;
    server.sends[0]!.d.resolve();
    await settle();
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["T"]);
    expect(server.loads.length).toBeGreaterThan(loads);
  });
  it("a stuck new client: the confirmation names what leaves with it, by kind, and warns of money (review #259)", async () => {
    seedOutbox(
      q("C", { k: "customer.create", customerId: U(1), contactId: U(2), propertyId: U(3), name: "A", phone: "1", sourceId: U(9), address: "a", city: "LA" }, { stuck: true, fails: 3, failSince: AGO }),
      q("J", { k: "job.create", id: U(4), customerId: U(1), propertyId: U(3), title: "T", description: null, jobTypeId: null, serviceCategoryId: null }),
      q("I", { k: "invoice.issue", id: U(5), jobId: U(4), customerId: U(1), kind: "final", title: "F", totalCents: 100 }),
      q("P", { k: "payment.record", id: U(6), invoiceId: U(5), customerId: U(1), amountCents: 100, method: "cash" }),
      q("P2", { k: "payment.record", id: U(7), invoiceId: U(5), customerId: U(1), amountCents: 50, method: "cash" }),
    );
    const r = await start();
    expect(v(r).stuckOps).toEqual([
      expect.objectContaining({ id: "C", leaving: 4, leavingKinds: [{ key: "sync.kind.job", n: 1 }, { key: "sync.kind.money", n: 3 }], leavingMoney: true }),
    ]);
  });
  it("a stuck estimate edit: the approval that makes its invoice leaves with it — money (review #259 круг 3, п.1)", async () => {
    seedOutbox(
      q("E", { k: "estimate.save", id: U(1), versionId: U(2), customerId: U(3), propertyId: U(4), title: "T" }, { stuck: true, fails: 3, failSince: AGO }),
      q("A", { k: "estimate.approve", id: U(1), token: "t", optionId: U(5), addonIds: [], signer: "S", svg: "", channel: "on_site", jobId: U(6), invoiceId: U(7) }),
    );
    const r = await start();
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "E", leaving: 1, leavingKinds: [{ key: "sync.kind.estimate", n: 1 }], leavingMoney: true })]);
  });
  it("a change goes into the stored outbox in the same turn — not 250 ms later (rule 6: a crash right after it)", async () => {
    const r = await start();
    (v(r) as unknown as { saveTag: (t: object) => { id: string } }).saveTag({ name: "Now" });
    await settle(); // no wait: the writer of the outbox is immediate
    expect((stored() as unknown as { op: { k: string } }[]).map((x) => x.op.k)).toContain("tag.save");
  });
  it("a tag saved on the phone: queued with what it makes — a new one its id, a renamed one nothing (review #259 круг 3)", async () => {
    const r = await start();
    const { id } = (v(r) as unknown as { saveTag: (t: object) => { id: string } }).saveTag({ name: "New tag" });
    (v(r) as unknown as { saveTag: (t: object) => { id: string } }).saveTag({ id, name: "Renamed" });
    await wait(300);
    const tagOps = (stored() as unknown as { op: { k: string }; made?: string[] }[]).filter((x) => x.op.k === "tag.save");
    expect(tagOps.map((x) => x.made)).toEqual([[id.toLowerCase()], []]);
  });
  it("e2e 114's start: a timeout stuck one and a stuck expense waiting behind it — two cards, the expense not tried", async () => {
    const since = new Date(Date.now() - 11 * 60_000).toISOString();
    seedOutbox(
      ev("S", 1, { fails: 2, failSince: since }),
      q("G", { k: "expense.add", id: U(2), jobId: null, vendor: "V", category: "materials", amountCents: 1234 }, { stuck: true, fails: 3, failSince: since }),
    );
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(timeout());
    await settle();
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["calendarEvent.remove"]);
    expect(v(r).stuckOps.map((x) => [x.id, x.leavingMoney])).toEqual([["S", false], ["G", true]]);
  });
  it("a client's people saved on the phone: queued with the new person only — the existing one is on the server (круг 4)", async () => {
    const r = await start();
    const c = (v(r) as unknown as { db: { customers: { id: string }[] } }).db.customers[0]!;
    const person = (id: string, name: string) => ({ id, name, role: "other", phones: [], emails: [] });
    const save = (v(r) as unknown as { saveCustomerPeople: (id: string, p: object[]) => void }).saveCustomerPeople;
    save(c.id, [person(U(76), "Ann")]); // Ann is new here…
    save(c.id, [person(U(76), "Ann"), person(U(77), "New person")]); // …and on the phone for the next save
    await wait(300);
    const ops = (stored() as unknown as { op: { k: string }; made?: string[] }[]).filter((x) => x.op.k === "customer.people");
    expect(ops.map((x) => x.made)).toEqual([[U(76)], [U(77)]]);
    const op = ops[1]!;
    expect(op.made).toEqual([U(77)]);
  });
  it("#795 PR-2: two people saves without the network — the second is checked against the first (my own, no false conflict)", async () => {
    const r = await start();
    const c = (v(r) as unknown as { db: { customers: { id: string }[] } }).db.customers[0]!;
    const person = (id: string, name: string) => ({ id, name, role: "main", phones: [], emails: [] });
    const save = (v(r) as unknown as { saveCustomerPeople: (id: string, p: object[], base?: object[] | null) => void }).saveCustomerPeople;
    save(c.id, [person(U(78), "Ann")], [person(U(79), "Old")]);
    save(c.id, [person(U(78), "Ann B")]);
    save(c.id, [person(U(78), "Ann C")], null);
    await wait(300);
    const ops = (stored() as unknown as { op: { k: string; base?: { name: string }[] } }[]).filter((x) => x.op.k === "customer.people");
    expect(ops.map((x) => x.op.base?.map((p) => p.name))).toEqual([["Old"], ["Ann"], undefined]);
  });
  it("#795 PR-2: a client's edit carries what its fields held when the editor opened (not the store's later copy)", async () => {
    const r = await start();
    const c = (v(r) as unknown as { db: { customers: { id: string; name: string }[] } }).db.customers[0]!;
    const upd = (v(r) as unknown as { updateCustomer: (id: string, p: object, opened?: object | null) => void }).updateCustomer;
    upd(c.id, { firstName: "Bea" }, { ...c, firstName: "Opened" });
    upd(c.id, { lastName: "Lee" });
    upd(c.id, { companyName: "New Co" }, null);
    await wait(300);
    const ops = (stored() as unknown as { op: { k: string; was?: object } }[]).filter((x) => x.op.k === "customer.update");
    expect(ops.map((x) => x.op.was)).toEqual([{ firstName: "Opened" }, { lastName: "" }, undefined]);
  });
  it("#795 PR-3: a job's tax, type, tags and category carry what the phone had when it wrote", async () => {
    const r = await start();
    const st = v(r) as unknown as {
      db: { jobs: { id: string; tagIds?: string[]; jobTypeId?: string; serviceCategoryId?: string; taxEnabled?: boolean; taxRateBps?: number }[] };
      setJobTax: (id: string, t: object) => void; setJobType: (id: string, t: string | null) => void;
      setJobTags: (id: string, t: string[]) => void; setJobCategory: (id: string, c: string | undefined) => void;
    };
    const j = st.db.jobs[0]!;
    st.setJobTax(j.id, { taxEnabled: true, taxRateBps: 888, taxRatePpm: 88750 });
    st.setJobType(j.id, U(81));
    st.setJobTags(j.id, [U(82)]);
    st.setJobCategory(j.id, U(83));
    await wait(300);
    const ops = (stored() as unknown as { op: { k: string; was?: object; base?: string[] } }[]).map((x) => x.op).filter((o) => o.k.startsWith("job."));
    expect(ops.find((o) => o.k === "job.update" && "taxEnabled" in o)?.was).toEqual({ taxEnabled: !!j.taxEnabled, taxRateBps: j.taxRateBps ?? 0 });
    expect(ops.find((o) => o.k === "job.update" && "jobTypeId" in o)?.was).toEqual({ jobTypeId: j.jobTypeId ?? null });
    expect(ops.find((o) => o.k === "job.tags")?.base).toEqual(j.tagIds);
    expect(ops.find((o) => o.k === "job.category")?.was).toEqual({ serviceCategoryId: j.serviceCategoryId ?? null });
  });
  // (the tax's «Отменить» is held here by the seed job's invoice — lineChangeRefusal; its `was` is taxBefore of the store then)
  it("#795 PR-3: «Отменить» of the type and the tags carries what the edit left (not what was before it)", async () => {
    const r = await start();
    const st = v(r) as unknown as {
      db: { jobs: { id: string; tagIds?: string[]; taxEnabled?: boolean; taxRateBps?: number }[] };
      setJobTax: (id: string, t: object) => () => unknown; setJobType: (id: string, t: string | null) => () => unknown; setJobTags: (id: string, t: string[]) => () => unknown;
    };
    const j = st.db.jobs[0]!;
    const undoType = st.setJobType(j.id, U(84));
    const undoTags = st.setJobTags(j.id, [U(85)]);
    undoType();
    undoTags();
    await wait(300);
    const ops = (stored() as unknown as { op: { k: string; was?: object; base?: string[] } }[]).map((x) => x.op);
    const types = ops.filter((o) => o.k === "job.update" && "jobTypeId" in o);
    const tags = ops.filter((o) => o.k === "job.tags");
    expect(types.at(-1)?.was).toEqual({ jobTypeId: U(84) });
    expect(tags.at(-1)?.base).toEqual([U(85)]);
  });
  it("#795 PR-3: a job's tags refused because another phone changed them first — the card at once (no five tries)", async () => {
    seedOutbox({ id: "jt1", op: { k: "job.tags", id: "j-795", tagIds: ["a"], base: [] }, at: AGO, tries: 0, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(Object.assign(new Error("changed"), { status: 409, code: "40001", hint: "row_version_conflict" }));
    await settle();
    await wait(300);
    expect(stored()).toEqual([]);
    expect((v(r) as unknown as { rejectedOps: unknown[] }).rejectedOps).toMatchObject([{ id: "jt1", reason: "job_changed_meanwhile", what: "job", href: "/job/j-795" }]);
  });
  it("a stuck payment alone: money, though nothing else leaves", async () => {
    seedOutbox(q("P", { k: "payment.record", id: U(6), invoiceId: U(5), customerId: U(1), amountCents: 100, method: "cash" }, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "P", leaving: 0, leavingKinds: [], leavingMoney: true })]);
  });
  it("a stuck change of a client discarded: its new job, invoice and payment stay and go (review #259 п.2)", async () => {
    seedOutbox(
      q("X", { k: "customer.update", id: U(1), name: "B" }, { stuck: true, fails: 3, failSince: AGO }),
      q("J", { k: "job.create", id: U(4), customerId: U(1), propertyId: U(3), title: "T", description: null, jobTypeId: null, serviceCategoryId: null }),
      q("I", { k: "invoice.issue", id: U(5), jobId: U(4), customerId: U(1), kind: "final", title: "F", totalCents: 100 }),
      q("P", { k: "payment.record", id: U(6), invoiceId: U(5), customerId: U(1), amountCents: 100, method: "cash" }),
    );
    const r = await start();
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "X", waiting: 3, leaving: 0 })]);
    expect(v(r).discardOp("X")).toBe(true);
    await settle();
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["J", "I", "P"]);
  });
  it("a new source gets a 500: the new lead with it waits — it does not go first and get 23503 (review #259 Б1-бис)", async () => {
    seedOutbox(src("S", 1), newLead("L", 2, 1), newLead("M", 3, 9));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout());
    await settle();
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["source.save", "lead.add"]);
    expect((server.sends[1]!.op as { id: string }).id).toBe(U(3)); // M, with another source
    server.sends[1]!.d.resolve();
    await settle();
    await wait(300);
    expect(st().map((x) => x.id)).toEqual(["S", "L"]);
  });
  it("after a restart two stuck ops fail again: not «server unavailable», and the next op still goes", async () => {
    const st2 = { stuck: true, fails: 3, failSince: AGO };
    seedOutbox(ev("X", 1, st2), ev("Y", 2, st2), ev("Z", 3));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(timeout());
    await settle();
    server.sends[1]!.d.reject(timeout());
    await settle();
    expect(sentIds()).toEqual([U(1), U(2), U(3)]);
    expect(v(r).link).toBe("ok");
  });
  it("X 500 → Y ok → Z 500: the server answered in between — Z is maybe its own, not «server unavailable» (review #259 №1)", async () => {
    seedOutbox(ev("X", 1), ev("Y", 2), ev("Z", 3), ev("W", 4));
    const r = await start();
    await pass(r);
    server.sends[0]!.d.reject(notNow(500));
    await settle();
    server.sends[1]!.d.resolve();
    await settle();
    server.sends[2]!.d.reject(notNow(500));
    await settle();
    expect(sentIds()).toEqual([U(1), U(2), U(3), U(4)]); // W still tried
    expect(v(r).link).toBe("ok");
  });
  it("«Повторить сейчас» that fails again: still stuck, the card stays (review #259 №2)", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(timeout());
    await settle();
    const fails = st()[0]!.fails;
    v(r).retryOp("X");
    await settle();
    // on its way: still «stuck», the card stays (not taken off and put back), the run of errors goes on
    expect(v(r).stuckOps).toEqual([expect.objectContaining({ id: "X", sending: true })]);
    await wait(300);
    expect(st()[0]).toMatchObject({ id: "X", stuck: true, fails, failSince: AGO });
    server.sends.at(-1)!.d.reject(timeout());
    await settle();
    await wait(300);
    // failSince is a minute ago: a «stuck» set again from scratch would not be stuck (10 minutes) — it never left
    expect(st()[0]).toMatchObject({ id: "X", stuck: true, fails: fails! + 1, failSince: AGO });
    expect(v(r).stuckOps.map((x) => x.id)).toEqual(["X"]);
  });
  it("while it is being sent: «Повторить» sends nothing more, «Отменить изменение…» is refused (review #259 №5)", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r); // X on its way
    const before = server.sends.length;
    expect((v(r).stuckOps[0] as unknown as { sending: boolean }).sending).toBe(true);
    v(r).retryOp("X");
    await settle();
    expect(server.sends.length).toBe(before);
    expect((v(r) as unknown as { discardOp: (id: string) => boolean }).discardOp("X")).toBe(false);
    await settle();
    expect(st().map((x) => x.id)).toEqual(["X"]);
    server.sends.at(-1)!.d.reject(timeout()); // the answer: not taken — still stuck, now it may be discarded
    await settle();
    expect((v(r) as unknown as { discardOp: (id: string) => boolean }).discardOp("X")).toBe(true);
    await settle();
    await wait(300);
    expect(st()).toEqual([]);
  });
  it("a network failure ends a run of the server's errors: two 500s, an hour offline, one 500 — not stuck yet", async () => {
    seedOutbox(ev("X", 1, { fails: 2, failSince: new Date(Date.now() - 60 * 60_000).toISOString() }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(new TypeError("Failed to fetch"));
    await settle();
    await pass(r);
    server.sends.at(-1)!.d.reject(timeout());
    await settle();
    await wait(300);
    expect(st()[0]).toMatchObject({ fails: 1 });
    expect(st()[0]!.stuck).toBeUndefined();
  });
  it("a timeout of one op: no «Sync error» with the server's English text — its card tells it (cloud e2e 114)", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(Object.assign(new Error("canceling statement due to statement timeout"), { name: "ServerError", status: 500, code: "57014" }));
    await settle();
    expect(v(r).syncError).toBeNull();
    expect(v(r).stuckOps.map((x) => x.id)).toEqual(["X"]);
  });
  it("a stuck op refused by the server: no more «не отправлено» — a try, as any refusal (review #259 п.4)", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(st()[0]).toMatchObject({ id: "X", tries: 1 });
    expect(st()[0]!.stuck).toBeUndefined();
    expect(st()[0]!.fails).toBeUndefined();
    expect(v(r).stuckOps).toEqual([]);
  });
  it("a stuck op and no network: no more «не отправлено» — it waits for the network", async () => {
    seedOutbox(ev("X", 1, { stuck: true, fails: 3, failSince: AGO }));
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.reject(new TypeError("Failed to fetch"));
    await settle();
    await wait(300);
    expect(st()[0]!.stuck).toBeUndefined();
    expect(v(r).stuckOps).toEqual([]);
    expect(v(r).link).toBe("offline");
  });
  it("an older version's item (no failSince / fails) loads and goes as before", async () => {
    seedOutbox({ id: "old", op: { k: "calendarEvent.remove", id: U(9) }, at: AGO, tries: 0 });
    const r = await start();
    await pass(r);
    server.sends.at(-1)!.d.resolve();
    await settle();
    await wait(300);
    expect(st()).toEqual([]);
  });
});

describe("unit:storeSync — a money change the server refused stays visible (docs/specs/23 §3)", () => {
  const AGO = new Date(Date.now() - 60_000).toISOString();
  type V = Value & { rejectedOps: { id: string; what: string; href: string; owner?: object }[]; dismissRejected: (id: string) => () => void };
  const v = (r: Root<P>) => valueOf(r) as unknown as V;
  const start = async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    return r;
  };
  it("the last refusal of a payment: it leaves the queue, and is kept as «не записано» until «Понятно»", async () => {
    seedOutbox({ id: "pay", op: { k: "invoice.pay", invoiceId: "i1", paymentId: "p1", customerId: "c", amountCents: 300, method: "cash" }, at: AGO, tries: 4, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toEqual([expect.objectContaining({ id: "pay", what: "payment", href: "/invoice/i1" })]);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toHaveLength(1);
    // a restart: a new store reads it back and shows it (review #263 №5)
    r.unmount();
    const r2 = await start();
    expect(v(r2).rejectedOps).toEqual([expect.objectContaining({ id: "pay", what: "payment" })]);
    // «Понятно» — and the toast's «Отменить» puts it back (rule 5, review #263 №3)
    const undo = v(r2).dismissRejected("pay");
    await settle();
    expect(v(r2).rejectedOps).toEqual([]);
    undo();
    await settle();
    expect(v(r2).rejectedOps.map((x) => x.id)).toEqual(["pay"]);
    v(r2).dismissRejected("pay");
    await settle();
    await wait(300);
    expect(v(r2).rejectedOps).toEqual([]);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toEqual([]);
  });
  it("an op of an older version (no owner) is kept as the signed-in person's — never everybody's (review #263 №6)", async () => {
    seedOutbox({ id: "pay", op: { k: "invoice.pay", invoiceId: "i1", paymentId: "p1", customerId: "c", amountCents: 300, method: "cash" }, at: AGO, tries: 4 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toEqual([expect.objectContaining({ id: "pay", owner: u1c1 })]);
  });
  it("someone deletes their account on this phone: their refused changes go, another person's stay (review #263 №2)", async () => {
    const other = { id: "o", owner: { userId: "u2", companyId: "c1" }, kind: "invoice.pay", what: "payment", href: "/invoice/i", error: "no", at: AGO };
    const mine = { ...other, id: "m", owner: u1c1 };
    storage.set("octo.cloud.v1.rejected", JSON.stringify([mine, other]));
    const r = await start();
    expect(v(r).rejectedOps.map((x) => x.id)).toEqual(["m"]);
    forgetDeviceState(wipedOnDelete, { userId: "u1" });
    await settle();
    await wait(300);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]").map((x: { id: string }) => x.id)).toEqual(["o"]);
  });
  it("#787: not money — kept too, a card «не сохранено» (never dropped silently)", async () => {
    seedOutbox({ id: "ev", op: { k: "calendarEvent.remove", id: "x" }, at: AGO, tries: 4, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    await wait(300);
    // it left the outbox (the server said «no»), but the card stays (rule 6)
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toMatchObject([{ kind: "calendarEvent.remove", what: "change", href: "/settings/profile" }]);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toHaveLength(1);
  });
  it("#787: the device's own quiet write (where I am) — dropped, nothing kept", async () => {
    seedOutbox({ id: "loc", op: { k: "me.location", on: true }, at: AGO, tries: 4, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    await wait(300);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toEqual([]);
  });
  it("#795: a save answered with the server's version — my next save of that estimate in the queue goes with it (no false conflict)", async () => {
    const save = (id: string, base?: object) => ({ id, op: { k: "estimate.save", id: "e-795", versionId: `v-${id}`, ...(base ? { base } : {}) }, at: AGO, tries: 0, owner: u1c1 });
    seedOutbox(save("s1", { versionId: "v-1", rowVersion: 3 }), save("s2", { versionId: "v-1", rowVersion: 3 }));
    const r = await start();
    v(r).setOnline(true);
    await settle();
    (server.sends.at(-1)!.d.resolve as (x: unknown) => void)({ estimate: { id: "e-795", base: { versionId: "v-1", rowVersion: 4 } } });
    await settle();
    await wait(50);
    await settle();
    const next = server.sends.at(-1)!.op as { k: string; base?: unknown };
    expect(server.sends.length).toBe(2);
    expect(next.base).toEqual({ versionId: "v-1", rowVersion: 4 });
  });
  it("#795: save → send → save without the network: after my send my waiting save takes the locked version (no false conflict)", async () => {
    const save = (id: string, base?: object) => ({ id, op: { k: "estimate.save", id: "e-796", versionId: `v-${id}`, ...(base ? { base } : {}) }, at: AGO, tries: 0, owner: u1c1 });
    server.baseNow = { versionId: "v-1", rowVersion: 4 };
    server.baseAfter = { versionId: "v-1", rowVersion: 5 };
    seedOutbox({ id: "snd", op: { k: "estimate.send", id: "e-796" }, at: AGO, tries: 0, owner: u1c1 }, save("s2", { versionId: "v-1", rowVersion: 4 }));
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.resolve();
    await settle();
    await wait(50);
    await settle();
    expect((server.sends.at(-1)!.op as { base?: unknown }).base).toEqual({ versionId: "v-1", rowVersion: 5 });
    server.baseNow = null;
    server.baseAfter = null;
  });
  it("#795: a save refused because another phone saved first — the card at once, the edits kept (no five tries)", async () => {
    seedOutbox({ id: "s9", op: { k: "estimate.save", id: "e-797", versionId: "v-9", customerId: "c", propertyId: "p", title: "T", doc: { options: [], settings: {} }, costs: {}, base: { versionId: "v-1", rowVersion: 1 } }, at: AGO, tries: 0, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(Object.assign(new Error("changed"), { status: 409, code: "40001", hint: "row_version_conflict" }));
    await settle();
    await wait(300);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toMatchObject([{ id: "s9", reason: "estimate_changed_meanwhile", what: "estimate" }]);
  });
  it("#795 PR-2: a client's edit refused because another phone changed it first — the card at once (no five tries)", async () => {
    seedOutbox({ id: "cu1", op: { k: "customer.update", id: "c-795", firstName: "Bea", was: { firstName: "Ann" } }, at: AGO, tries: 0, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(Object.assign(new Error("changed"), { status: 409, code: "40001", hint: "row_version_conflict" }));
    await settle();
    await wait(300);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toMatchObject([{ id: "cu1", reason: "client_changed_meanwhile", what: "client", href: "/client/c-795" }]);
  });
  it("#2009 С3: an expense corrected without a network waits in the queue with what it was, and goes when the network is back; «Вернуть» takes it back", async () => {
    const r = await start();
    const st = () => v(r) as unknown as { db: ReturnType<typeof makeSeed>; updateExpense: (id: string, edit: object, was: object) => () => unknown; addExpense: (x: object) => () => unknown };
    v(r).setOnline(false);
    st().addExpense({ jobId: null, vendor: "Depot", category: "materials", amountCents: 12000 });
    await settle();
    const id = st().db.expenses[0]!.id;
    st().updateExpense(id, { amountCents: 1200 }, { amountCents: 12000 });
    await settle();
    expect(st().db.expenses[0]!.amountCents).toBe(1200);
    const undo = st().updateExpense(id, { vendor: "Lowe's" }, { vendor: "Depot" });
    await settle();
    undo();
    await wait(300);
    expect(st().db.expenses[0]).toMatchObject({ vendor: "Depot", amountCents: 1200 });
    // the same edit once more: no second op (the ops below), nothing for its «Вернуть» to take back
    st().updateExpense(id, { amountCents: 1200 }, { amountCents: 12000 });
    await wait(300);
    const ops = (stored() as unknown as { op: object }[]).map((x) => x.op);
    expect(ops).toMatchObject([{ k: "expense.add", id }, { k: "expense.update", id, set: { amountCents: 1200 }, was: { amountCents: 12000 } }]);
    expect(server.sends).toEqual([]);
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.resolve();
    await settle();
    await wait(50);
    await settle();
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["expense.add", "expense.update"]);
    // nothing changed, or no such expense: nothing is queued
    const before = (stored() as unknown[]).length;
    st().updateExpense(id, {}, {});
    st().updateExpense("nope", { amountCents: 1 }, { amountCents: 2 });
    await wait(300);
    expect((stored() as unknown[]).length).toBe(before);
  });
  it("#2009: an expense's edit refused because another phone changed it first — one card at once (no five tries)", async () => {
    seedOutbox(
      { id: "x1", op: { k: "expense.update", id: "x-9", set: { amountCents: 1200 }, was: { amountCents: 12000 } }, at: AGO, tries: 0, owner: u1c1 },
      { id: "x2", op: { k: "expense.update", id: "x-9", set: { amountCents: 1300 }, was: { amountCents: 1200 } }, at: AGO, tries: 0, owner: u1c1 },
    );
    const r = await start();
    v(r).setOnline(true);
    await settle();
    for (let i = 0; i < 2; i++) {
      server.sends.at(-1)!.d.reject(Object.assign(new Error("changed"), { status: 409, code: "40001", hint: "row_version_conflict" }));
      await settle();
    }
    await wait(300);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toMatchObject([{ reason: "expense_changed_meanwhile", what: "expense", href: "/expense/x-9", expenseEdit: { amountCents: 1300 }, labelKey: "exp.rej.edit" }]);
    expect(v(r).rejectedOps).toHaveLength(1);
  });
  it("#2009: «no rights» on an expense's edit — it waits: the membership is read again before any try is spent (red before: dropped at once)", async () => {
    seedOutbox({ id: "x1", op: { k: "expense.update", id: "x-9", set: { amountCents: 1200 }, was: { amountCents: 12000 } }, at: AGO, tries: 0, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(Object.assign(refusal(), { hint: "expense_not_allowed" }));
    await settle();
    await wait(300);
    expect(stored().map((x) => x.id)).toEqual(["x1"]);
    expect(v(r).rejectedOps).toEqual([]);
  });
  it("#2009: the server refused the expense itself — its waiting edit is not sent, one card with the sum as it was left", async () => {
    seedOutbox(
      { id: "a1", op: { k: "expense.add", id: "x-9", jobId: "j1", vendor: "Depot", category: "materials", amountCents: 12000 }, at: AGO, tries: 4, owner: u1c1 },
      { id: "x1", op: { k: "expense.update", id: "x-9", set: { amountCents: 1200 }, was: { amountCents: 12000 } }, at: AGO, tries: 0, owner: u1c1 },
    );
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(Object.assign(new Error("no"), { name: "PermanentError", status: 400, code: "23514" }));
    await settle();
    await wait(300);
    expect(server.sends.map((x) => (x.op as { k: string }).k)).toEqual(["expense.add"]);
    expect(stored()).toEqual([]);
    expect(v(r).rejectedOps).toMatchObject([{ id: "a1", what: "expense", href: "/job/j1", amountCents: 1200 }]);
    expect(v(r).rejectedOps).toHaveLength(1);
  });
  it("a refusal before the last try is a try, not a «не записано»", async () => {
    seedOutbox({ id: "pay", op: { k: "invoice.pay", invoiceId: "i1", paymentId: "p1", customerId: "c", amountCents: 300, method: "cash" }, at: AGO, tries: 1, owner: u1c1 });
    const r = await start();
    v(r).setOnline(true);
    await settle();
    server.sends.at(-1)!.d.reject(refusal());
    await settle();
    expect(v(r).rejectedOps).toEqual([]);
  });
  it("another person's refused change is not shown to me; mine is (review #263 №5)", async () => {
    const other = { id: "x", owner: { userId: "u2", companyId: "c1" }, kind: "invoice.pay", what: "payment", href: "/invoice/i", error: "no", at: AGO };
    const otherCompany = { ...other, id: "y", owner: { userId: "u1", companyId: "c2" } };
    storage.set("octo.cloud.v1.rejected", JSON.stringify([other, { ...other, id: "m", owner: u1c1 }, otherCompany]));
    const r = await start();
    expect(v(r).rejectedOps.map((x) => x.id)).toEqual(["m"]);
  });
});

describe("unit:storeSync — the device does not give the outbox back (A-01, #756)", () => {
  it("the read-error screen instead of the app; nothing written; «Повторить» reads again", { timeout: 15_000 }, async () => {
    const two = JSON.stringify([owned(u1c1, 1), owned(u1c1, 2)]);
    storage.set("octo.outbox.v1", two);
    failGet.add("octo.outbox.v1");
    let retry: (() => void) | null = null;
    const readError = (r: () => void) => ((retry = r), "READ_ERROR");
    const r = (root = render(StoreProvider as unknown as (p: P) => unknown, { children: null, readError } as unknown as P));
    await settle();
    await wait(1200); // three tries with their pauses
    await settle();
    expect(retry).not.toBeNull();
    expect(JSON.stringify(r.out)).toContain("READ_ERROR");
    expect(JSON.stringify(r.out)).not.toContain("\"value\""); // the app (the store's provider) is not rendered
    expect(storage.get("octo.outbox.v1")).toBe(two);
    failGet.clear();
    retry!();
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).queue).toBeDefined(); // loaded: the provider with its value
    expect(storage.get("octo.outbox.v1")).toBe(two);
  });
  it("a broken outbox record: «copy and go on» keeps the copy, then the app opens (review of #910 №1)", { timeout: 15_000 }, async () => {
    storage.set("octo.outbox.v1", '[{"id":"o1"},');
    let salvage: (() => void) | null = null;
    const readError = (_r: () => void, s: (() => void) | null) => ((salvage = s), "READ_ERROR");
    const r = (root = render(StoreProvider as unknown as (p: P) => unknown, { children: null, readError } as unknown as P));
    await settle();
    expect(JSON.stringify(r.out)).toContain("READ_ERROR");
    expect(salvage).not.toBeNull();
    salvage!();
    await settle();
    await wait(50);
    await settle();
    expect([...storage.entries()].filter(([k]) => k.startsWith("octo.broken.")).map(([, v]) => v)).toEqual(['[{"id":"o1"},']);
    expect(valueOf(r).queue).toBeDefined();
    expect(storage.get("octo.outbox.v1")).toBe("[]");
  });
  it("the copy is refused (full storage): the error screen is told, the broken record stays (round 2 №1)", { timeout: 15_000 }, async () => {
    storage.set("octo.outbox.v1", '[{"id":"o1"},');
    failSetPrefix.push("octo.broken.");
    const seen: { salvage: (() => void) | null; notSaved: boolean }[] = [];
    const readError = (_r: () => void, s: (() => void) | null, notSaved: boolean) => (seen.push({ salvage: s, notSaved }), "READ_ERROR");
    const r = (root = render(StoreProvider as unknown as (p: P) => unknown, { children: null, readError } as unknown as P));
    await settle();
    seen.at(-1)!.salvage!();
    await settle();
    await wait(50);
    await settle();
    failSetPrefix.length = 0;
    expect(JSON.stringify(r.out)).toContain("READ_ERROR");
    expect(seen.at(-1)!.notSaved).toBe(true);
    expect(storage.get("octo.outbox.v1")).toBe('[{"id":"o1"},');
  });
  it("a cache the device cannot read: the app opens (the cache starts fresh, round 2 №2)", { timeout: 20_000 }, async () => {
    storage.set("octo.db.v5", JSON.stringify({ day: "x", db: {} }));
    failGet.add("octo.db.v5");
    let called = false;
    const readError = () => ((called = true), "READ_ERROR");
    const r = (root = render(StoreProvider as unknown as (p: P) => unknown, { children: null, readError } as unknown as P));
    await settle();
    await wait(8800); // a cache is tried ~8 s before it starts fresh (#926)
    await settle();
    failGet.clear();
    expect(called).toBe(false);
    expect(valueOf(r).queue).toBeDefined();
  });
});

describe("unit:storeSync — the repeat on start that only filters the shared outbox (review of #911 №1)", () => {
  it("the deleted person's and ownerless ops never come back from memory, never adopted, never sent", { timeout: 15_000 }, async () => {
    const { wipeIfPending } = await import("../src/cloud/account");
    const u9 = { userId: "u9", companyId: "c1" };
    seedOutbox(owned({ userId: "u1", companyId: "c1" }, 1), owned(null, 2), owned(u9, 3));
    storage.set("octo.wipe.pending.v1", "filter:u1");
    signIn("u9", "c1");
    root = render(StoreProvider as (p: P) => unknown, { children: null });
    void wipeIfPending(); // AuthProvider's effect, after the store's (a child's) effects
    await settle();
    answerLoads();
    await settle();
    await wait(1700);
    await settle();
    for (const s of server.sends) s.d.resolve();
    await settle();
    await wait(300);
    expect(server.sends.map((x) => (x.op as { id: string }).id)).toEqual(["u9@c1#3"]); // before: «nobody#2» adopted and sent as u9's
    expect(stored().map((x) => x.id)).toEqual([]); // u9's went out; nothing of u1 or ownerless written back
    expect(storage.has("octo.wipe.pending.v1")).toBe(false);
  });
});

describe("unit:storeSync — the cache the device did not give at first (#926, review of #1037 №1)", () => {
  it("every first try fails, the next read gives it: the company's data is shown, a change offline goes onto it", async () => {
    const company = makeSeed();
    company.customers = company.customers.map((c) => ({ ...c, name: `KEPT ${c.name}` }));
    storage.set("octo.cloud.v1.c1.u1", JSON.stringify({ day: "cloud", db: company }));
    failGetN.set("octo.cloud.v1.c1.u1", 5); // SQLITE_BUSY through all the first tries
    signIn("u1", "c1"); // no network: the reload never answers
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    for (let n = 0; n < 100; n++) {
      await wait(100);
      await settle();
      if (r.out && valueOf(r).db.customers.some((c) => c.name.startsWith("KEPT"))) break;
    }
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("KEPT"))).toBe(true); // before: an empty company
    valueOf(r).saveCompany({ name: "New name" }); // a change without the network
    await wait(400);
    await settle();
    const disk = storage.get("octo.cloud.v1.c1.u1") ?? "";
    expect(disk).toContain("KEPT"); // before: «empty + the change»
    expect(disk).toContain("New name");
  }, 20_000);
});

describe("unit:storeSync — two people one after the other on one phone (#864, X-04)", () => {
  const secret = () => {
    const d = makeSeed();
    d.customers = d.customers.map((c) => ({ ...c, name: `SECRET ${c.name}` }));
    return d;
  };
  it("the next person in the same company never sees the previous one's cache — not on screen, not on the device", async () => {
    storage.set("octo.cloud.v1.c1", JSON.stringify({ day: "cloud", db: secret() })); // an older version's cache
    storage.set("octo.cloud.v1.rejected", "[]");
    signIn("u1", "c1"); // the director
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads[0]!.resolve(secret());
    await settle();
    await wait(300);
    await settle();
    expect(storage.get("octo.cloud.v1.c1.u1") ?? "").toContain("SECRET");
    expect(storage.has("octo.cloud.v1.c1")).toBe(false); // the person-less copy left once u1's own was read
    signOut();
    r.rerender({ children: null });
    await settle();
    signIn("u2", "c1"); // the tech, without the network yet
    r.rerender({ children: null });
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(false); // before: the director's cache
    expect(storage.has("octo.cloud.v1.c1.u1")).toBe(false);
    expect(storage.get("octo.cloud.v1.rejected")).toBe("[]");
  });
  it("#1260 З3: an older version's cloud cache without some lists opens, and its load makes no op at all", async () => {
    const old = { ...secret(), me: "u1" } as unknown as Record<string, unknown>;
    for (const k of ["visits", "expenses", "suppliers", "purchaseOrders", "costHistory", "checklistTemplates", "tasks"]) delete old[k];
    storage.set("octo.cloud.v1.c1.u1", JSON.stringify({ day: "cloud", db: old }));
    signIn("u1", "c1"); // no network yet: the reload waits
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(true);
    expect(Array.isArray((valueOf(r).db as unknown as { visits?: unknown; expenses?: unknown }).visits) && Array.isArray((valueOf(r).db as unknown as { visits?: unknown; expenses?: unknown }).expenses)).toBe(true);
    server.loads[0]!.resolve(secret());
    await settle();
    await wait(1800);
    await settle();
    expect(server.sends).toEqual([]);
    expect(JSON.parse(storage.get("octo.outbox.v1") ?? "[]")).toEqual([]);
  });
  it("#1260 Б1: the previous person's kept copies (octo.broken.…) leave the device when the next one signs in — mine stay", async () => {
    storage.set("octo.broken.octo.cloud.v1.c1.u1.1700000000000", JSON.stringify({ day: "cloud", db: secret() }));
    storage.set("octo.broken.octo.cloud.v1.c1.1700000000001", JSON.stringify({ day: "cloud", db: secret() })); // an older person-less one
    storage.set("octo.broken.octo.cloud.v1.c1.u2.1700000000002", "mine");
    storage.set("octo.broken.octo.outbox.v1.1700000000003", "[]");
    signIn("u2", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads[0]!.resolve(makeSeed());
    await settle();
    await wait(300);
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    expect([...storage.keys()].filter((k) => k.startsWith("octo.broken.")).sort()).toEqual(["octo.broken.octo.cloud.v1.c1.u2.1700000000002", "octo.broken.octo.outbox.v1.1700000000003"]);
  });
  it("the first start of this version without the network: the older person-less cache is taken over when it is mine", async () => {
    const mine = { ...secret(), me: "u1" };
    storage.set("octo.cloud.v1.c1", JSON.stringify({ day: "cloud", db: mine }));
    signIn("u1", "c1"); // no network: the reload never answers
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(true); // before: an empty company
    expect(storage.get("octo.cloud.v1.c1.u1") ?? "").toContain("SECRET");
    expect(storage.has("octo.cloud.v1.c1")).toBe(false); // gone once mine is on the device
  });
  it("the older person-less cache of another person is never taken over — and leaves the device", async () => {
    storage.set("octo.cloud.v1.c1", JSON.stringify({ day: "cloud", db: { ...secret(), me: "u0" } }));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(false);
    expect(storage.has("octo.cloud.v1.c1")).toBe(false);
  });
  it("my older cache is kept until my own key is on the device (a phone killed right then has one of them)", async () => {
    storage.set("octo.cloud.v1.c1", JSON.stringify({ day: "cloud", db: { ...secret(), me: "u1" } }));
    failSetPrefix.push("octo.cloud.v1.c1.u1"); // the new key cannot be written
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(true);
    expect(storage.has("octo.cloud.v1.c1")).toBe(true); // before the check: removed, the phone kept neither
  });
  it("the same person back without the network keeps their copy", async () => {
    storage.set("octo.cloud.v1.c1.u1", JSON.stringify({ day: "cloud", db: secret() }));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(50);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("SECRET"))).toBe(true);
    expect(storage.get("octo.cloud.v1.c1.u1") ?? "").toContain("SECRET");
  });
});

describe("unit:storeSync — a tech does not send an estimate to the client (#1113, П-23/П-44; spec 35 §4д п.10)", () => {
  const sendAs = async (dbRole: string) => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: dbRole });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d = makeSeed();
    const e = d.estimates.find((x) => x.id === "e6")!;
    Object.assign(e, { status: "draft", token: undefined, sentAt: undefined });
    server.loads.splice(0).forEach((x) => x.resolve(d));
    await settle();
    (valueOf(r) as unknown as { sendEstimate: (id: string) => void }).sendEstimate("e6");
    await wait(1700); // the outbox tick
    await settle();
    const est = (valueOf(r) as unknown as { db: { estimates: { id: string; status: string; token?: string }[] } }).db.estimates.find((x) => x.id === "e6")!;
    return { ops: server.sends.map((x) => (x.op as { k: string }).k), est };
  };
  it("the tech: nothing changes and nothing goes to the server (before: «sent» on the phone + a link, the op refused 42501)", async () => {
    const { ops, est } = await sendAs("tech");
    expect(ops).not.toContain("estimate.send");
    expect(est.status).toBe("draft");
    expect(est.token).toBeUndefined();
  });
  it("the office: sent as before", async () => {
    const { ops, est } = await sendAs("office");
    expect(ops).toContain("estimate.send");
    expect(est.status).toBe("sent");
  });
});

describe("unit:storeSync — the signature on the phone carries the total the client saw (#1147)", () => {
  const load = async () => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: "office" });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d = makeSeed();
    Object.assign(d.estimates.find((x) => x.id === "e4")!, { status: "sent" });
    Object.assign(d.estimates.find((x) => x.id === "e6")!, { status: "sent" });
    server.loads.splice(0).forEach((x) => x.resolve(d));
    await settle();
    return r;
  };
  type S = { db: { estimates: { id: string; totalCents: number; doc?: never }[]; options?: never }; signEstimate: (id: string, p: string) => void; approveEstimate: (id: string, a: object) => void };
  const sentOps = () => server.sends.map((x) => x.op as { k: string; totalCents?: number; channel?: string });
  // the quick examples the database counts too (T195 (а′), test/fixtures/signTotals.json «quick»)
  const quick = (JSON.parse(readFileSync(new URL("./fixtures/signTotals.json", import.meta.url), "utf8")) as { quick: { lines: { qty: string; totalCents: number; optional?: boolean }[]; serverTotalCents: number; shownTotalCents: number }[] }).quick;
  const signQuick = async (q: (typeof quick)[number]) => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: "office" });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d = makeSeed();
    Object.assign(d.estimates.find((x) => x.id === "e4")!, { status: "sent", totalCents: q.shownTotalCents, lines: q.lines.map((l) => ({ name: "Line", ...l })) });
    server.loads.splice(0).forEach((x) => x.resolve(d));
    await settle();
    (valueOf(r) as unknown as S).signEstimate("e4", "M0 0 L1 1");
    await wait(1700);
    await settle();
    return server.sends.map((x) => x.op as { k: string; totalCents?: number }).find((o) => o.k === "estimate.sign")!;
  };
  it("the quick estimate: the op has the total the phone showed — the one the server counts (before: none)", async () => {
    const q = quick.find((x) => x.serverTotalCents === x.shownTotalCents)!;
    const op = await signQuick(q);
    expect(op).toBeTruthy();
    expect(op.totalCents).toBe(q.serverTotalCents);
  });
  it("its lines rounded by estimate.add ($100 for 3 → $99.99 on the server): the op goes without the total — no false refusal", async () => {
    const q = quick.find((x) => x.serverTotalCents !== x.shownTotalCents)!;
    expect((await signQuick(q)).totalCents).toBeUndefined();
  });
  it("the universal one on site: the chosen option with its add-ons, as summarize counts it", async () => {
    const r = await load();
    const v = valueOf(r) as unknown as S;
    const e = v.db.estimates.find((x) => x.id === "e6")! as unknown as { doc: Parameters<typeof summarize>[0] };
    const opt = e.doc.options[0]!;
    const addons = opt.lines.filter((l) => l.optional).map((l) => l.id).slice(0, 1);
    const sel = { optionId: opt.id, addonIds: addons };
    v.approveEstimate("e6", { ...sel, signerName: "Ann Client", signature: "M0 0 L1 1", channel: "on_site" });
    await wait(1700);
    await settle();
    const op = sentOps().find((o) => o.k === "estimate.approve")!;
    expect(op.channel).toBe("on_site");
    expect(op.totalCents).toBe(summarize(e.doc, sel).totalCents);
  });
  // #5330: what was on the screen is kept in the queue with the signature — nothing is said by an app that did not name it
  const seenConsent = { version: "2020-01-01", lang: "es" };
  type C = { signEstimate: (...a: unknown[]) => void; approveEstimate: (...a: unknown[]) => void; approveChangeOrder: (...a: unknown[]) => { ok: boolean }; db: S["db"] };
  const optionOf = (v: C) => (v.db.estimates.find((x) => x.id === "e6")! as unknown as { doc: { options: { id: string }[] } }).doc.options[0]!.id;
  it.each([
    ["estimate.sign", (v: C, c?: object) => v.signEstimate("e4", "M0 0 L1 1", undefined, c)],
    ["estimate.approve", (v: C, c?: object) => v.approveEstimate("e6", { optionId: optionOf(v), addonIds: [], signerName: "Ann", signature: "M0 0 L1 1", channel: "on_site" }, undefined, c)],
    ["co.approve", (v: C, c?: object) => v.approveChangeOrder("co-seen", "on_site", "M0 0 L1 1", c)],
    ["co.approve after the «yes» by word", (v: C, c?: object) => v.approveChangeOrder("co-word", "on_site", "M0 0 L1 1", c)],
  ] as const)("С2 %s: the op keeps the consent the client saw (#5330)", async (name, act) => {
    for (const c of [seenConsent, undefined]) {
      server.sends.length = 0;
      root?.unmount();
      storage.clear();
      signIn("u1", "c1");
      Object.assign(auth.company!, { role: "office" });
      const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
      await settle();
      const d = makeSeed();
      for (const id of ["e4", "e6"]) Object.assign(d.estimates.find((x) => x.id === id)!, { status: "sent" });
      const jobId = d.jobs.find((j) => j.status !== "done" && !j.cancelledAt)!.id;
      const co = { jobId, amountCents: 100, taxCents: 0, lines: [{ id: "l", name: "Outlet", quantity: "1", unitPriceCents: 100 }], rowVersion: 1 };
      d.changeOrders = [{ ...co, id: "co-seen", seq: 1, status: "sent" }, { ...co, id: "co-word", seq: 2, status: "approved", approvalMethod: "manual", approvedAt: "2026-11-01T12:00:00Z" }] as never;
      server.loads.splice(0).forEach((x) => x.resolve(d));
      await settle();
      act(valueOf(r) as unknown as C, c);
      await wait(1700);
      await settle();
      const op = server.sends.map((x) => x.op as { k: string; shown?: object }).find((o) => o.k === name.split(" ")[0]);
      expect(op, "the signature is sent").toBeTruthy();
      expect(op!.shown).toEqual(c);
    }
  }, 20000);
});

describe("unit:storeSync — the deposit invoice of the older path is named in the client's language (В1-7б, #1104 п.4; rule 7)", () => {
  const depositWith = async (lang: "en" | "es" | "ru") => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: "office" });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d = makeSeed();
    // the client's language is not known: the company's (docLanguageFor); e5 without its job and deposit invoice yet
    d.company = { ...d.company!, docLanguage: lang };
    const e = d.estimates.find((x) => x.id === "e5")!;
    e.depositPaidAt = undefined;
    const old = d.jobs.filter((j) => j.estimateId === e.id).map((j) => j.id);
    d.invoices = d.invoices.filter((i) => !old.includes(i.jobId ?? ""));
    d.jobs = d.jobs.filter((j) => !old.includes(j.id));
    server.loads.splice(0).forEach((x) => x.resolve(d));
    await settle();
    (valueOf(r) as unknown as { payDeposit: (id: string, m: string) => void }).payDeposit("e5", "cash");
    await settle();
    const db = (valueOf(r) as unknown as { db: { jobs: { id: string; estimateId?: string }[]; invoices: { jobId?: string; kind?: string; title?: string }[] } }).db;
    const job = db.jobs.find((j) => j.estimateId === "e5")!;
    return db.invoices.find((i) => i.jobId === job.id && i.kind === "deposit")!.title;
  };
  it("Spanish: «Depósito» (before: «Deposit» whatever the client's language)", async () => {
    expect(await depositWith("es")).toBe(tFor("es")("path.inv.deposit"));
  });
  it("Russian: «Депозит»", async () => {
    expect(await depositWith("ru")).toBe(tFor("ru")("path.inv.deposit"));
  });
  it("English: «Deposit», as before", async () => {
    expect(await depositWith("en")).toBe("Deposit");
  });
});

describe("unit:storeSync — the demo keeps its data past midnight (the founder's measurement, 12.11; К1, Э1)", () => {
  it("a demo record of an earlier day is read as it is — not replaced by a fresh seed at midnight in Los Angeles", async () => {
    const d = makeSeed();
    d.estimates = [...d.estimates, { ...d.estimates[0]!, id: "e-kept", title: "The founder's measurement estimate" }];
    storage.set("octo.db.v5", JSON.stringify({ day: "2020-01-01", db: d })); // an earlier day (never today in LA)
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo
    await settle();
    const db = (valueOf(r) as unknown as { db: { estimates: { id: string }[] } }).db;
    expect(db.estimates.some((e) => e.id === "e-kept")).toBe(true); // before: gone — a new seed
  });
  it("«Сбросить тестовые данные» still starts the demo over (with «Отменить»)", async () => {
    const d = makeSeed();
    d.estimates = [...d.estimates, { ...d.estimates[0]!, id: "e-kept" }];
    storage.set("octo.db.v5", JSON.stringify({ day: "2020-01-01", db: d }));
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const undo = (valueOf(r) as unknown as { resetDemo: () => () => void }).resetDemo();
    await settle();
    expect((valueOf(r) as unknown as { db: { estimates: { id: string }[] } }).db.estimates.some((e) => e.id === "e-kept")).toBe(false);
    undo();
    await settle();
    expect((valueOf(r) as unknown as { db: { estimates: { id: string }[] } }).db.estimates.some((e) => e.id === "e-kept")).toBe(true);
  });
});

describe("unit:storeSync — a tech makes an estimate only where he works, and keeps seeing it (#1138)", () => {
  type W = { db: { me: string; estimates: { id: string; createdBy?: string }[] }; saveEstimate: (e: object) => void };
  const doc = { options: [{ id: "o-1138", name: "A", lines: [{ id: "l-1138", name: "Work", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000 }] }], settings: { tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" }, discount: null } };
  const saveAs = async (propertyId: string, customerId: string) => {
    storage.set("octo.role.v1", JSON.stringify("tech"));
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo
    await settle();
    (valueOf(r) as unknown as W).saveEstimate({ id: "e-1138", customerId, propertyId, title: "T 1138", doc });
    await settle();
    return valueOf(r) as unknown as W;
  };
  it("at a property with no visit of his (p7): not saved — it would vanish behind «нет доступа» (before: saved)", async () => {
    const v = await saveAs("p7", "c7");
    expect(v.db.estimates.some((e) => e.id === "e-1138")).toBe(false);
  });
  it("a quick estimate (addEstimate) keeps its author too", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo, the office
    await settle();
    const v = valueOf(r) as unknown as { db: { me: string; estimates: { title: string; createdBy?: string }[] }; addEstimate: (e: object) => void };
    v.addEstimate({ customerId: "c1", propertyId: "p1", title: "Quick 1138", totalCents: 18500, depositCents: 0, status: "draft", lines: [{ name: "Work", qty: "1", totalCents: 18500 }] });
    await settle();
    const d = (valueOf(r) as unknown as typeof v).db;
    expect(d.estimates.find((e) => e.title === "Quick 1138")?.createdBy).toBe(d.me);
  });
  it("at his job's property (p1): saved, and its author is him (the server's created_by)", async () => {
    const v = await saveAs("p1", "c1");
    expect(v.db.estimates.find((e) => e.id === "e-1138")?.createdBy).toBe(v.db.me);
  });
});

describe("unit:storeSync — a tech has an older quick estimate signed on site (#1126)", () => {
  const signAs = async (dbRole: string, status: string) => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: dbRole });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d = makeSeed();
    Object.assign(d.estimates.find((x) => x.id === "e4")!, { status }); // e4: a quick estimate (no doc) of the tech's
    server.loads.splice(0).forEach((x) => x.resolve(d));
    await settle();
    (valueOf(r) as unknown as { signEstimate: (id: string, path: string) => void }).signEstimate("e4", "M0 0 L1 1");
    await wait(1700); // the outbox tick
    await settle();
    const est = (valueOf(r) as unknown as { db: { estimates: { id: string; status: string }[] } }).db.estimates.find((x) => x.id === "e4")!;
    return { ops: server.sends.map((x) => (x.op as { k: string }).k), sent: server.sends.map((x) => x.op as { k: string; sent?: boolean }).find((o) => o.k === "estimate.sign")?.sent, status: est.status };
  };
  it("a draft: the tech cannot have it signed — nothing on the phone, nothing sent (before: «awaiting» on the phone, refused on the server)", async () => {
    const { ops, status } = await signAs("tech", "draft");
    expect(ops).not.toContain("estimate.sign");
    expect(status).toBe("draft");
  });
  it("a sent one: signed as before", async () => {
    const { ops, status, sent } = await signAs("tech", "sent");
    expect(ops).toContain("estimate.sign");
    expect(sent).toBe(true); // the server may take it past the tech's refused send
    expect(status).toBe("awaiting_countersign");
  });
  it("the office: a draft is signed as before (it sends first)", async () => {
    const { ops, status, sent } = await signAs("office", "draft");
    expect(ops).toContain("estimate.sign");
    expect(sent).toBe(false);
    expect(status).toBe("awaiting_countersign");
  });
});

describe("unit:storeSync — sales take the deposit through the server's deposit function (#868, 17, T73)", () => {
  const withDeposit = () => {
    const d = makeSeed();
    const e = d.estimates.find((x) => x.id === "e5")!;
    e.depositPaidAt = undefined;
    // the seed's own job of e5 (its deposit paid) leaves: one job, one unpaid deposit invoice
    const old = d.jobs.filter((j) => j.estimateId === e.id).map((j) => j.id);
    d.invoices = d.invoices.filter((i) => !old.includes(i.jobId ?? ""));
    d.jobs = [...d.jobs.filter((j) => !old.includes(j.id)), { id: "j-dep", customerId: e.customerId, propertyId: e.propertyId, title: e.title, status: "unscheduled", amountCents: e.totalCents, estimateId: e.id }];
    d.invoices = [...d.invoices, { id: "i-dep", customerId: e.customerId, jobId: "j-dep", totalCents: 34200, paidCents: 0, dueDate: new Date().toISOString(), kind: "deposit", title: "Deposit" }];
    return d;
  };
  const sentAs = async (dbRole: string) => {
    signIn("u1", "c1");
    Object.assign(auth.company!, { role: dbRole });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((d) => d.resolve(withDeposit()));
    await settle();
    (valueOf(r) as unknown as { payDeposit: (id: string, m: string) => void }).payDeposit("e5", "cash");
    await wait(1700); // the outbox tick
    await settle();
    return server.sends.map((x) => x.op as { k: string; paymentId?: string; method?: string; amountCents?: number; invoiceId?: string });
  };
  it("sales: the deposit invoice is on the phone already — sent as estimate.deposit (the database refuses sales a payment)", async () => {
    const ops = await sentAs("sales");
    expect(ops.map((o) => o.k)).toEqual(["estimate.deposit"]); // before: payment.record → 42501
    const op = ops[0]!;
    // the payment on the phone is the one the server writes (the same id), the method as chosen, no sum from the phone
    const local = (valueOf(root!) as unknown as { db: { payments: { id: string; invoiceId: string; method: string }[] } }).db.payments.filter((x) => x.invoiceId === "i-dep");
    expect(local).toHaveLength(1);
    expect(op.paymentId).toBe(local[0]!.id);
    expect(op.method).toBe("cash");
    expect(op.invoiceId).toBe("i-dep");
    expect(op.amountCents).toBeUndefined();
  });
  it("the office: as before, payment.record", async () => {
    expect((await sentAs("office")).map((o) => o.k)).toEqual(["payment.record"]);
  });
});

describe("unit:storeSync — the payment on a visit is a payment with its receipt (#1103)", () => {
  type V = { db: { payments: { id: string; invoiceId: string; amountCents: number; receiptNumber?: string; method: string }[]; invoices: { id: string; jobId?: string; paidCents: number; totalCents: number }[]; visits: { id: string; jobId?: string }[]; jobs: { id: string }[] }; payVisit: (id: string, m: string) => () => void };
  const paidOn = (d: V["db"], jobId: string) => d.invoices.filter((i) => i.jobId === jobId).reduce((s, i) => s + i.paidCents, 0);
  const paymentsOn = (d: V["db"], jobId: string) => {
    const inv = new Set(d.invoices.filter((i) => i.jobId === jobId).map((i) => i.id));
    return d.payments.filter((p) => inv.has(p.invoiceId));
  };
  it("the demo: the visit's money is one payment with a receipt; what the invoices say paid = what the payments say", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo
    await settle();
    const v0 = valueOf(r) as unknown as V;
    // a visit of a job that still owes (the seed's)
    const visit = v0.db.visits.find((x) => x.jobId && visitDueCents(v0.db as never, x) > 0)!;
    expect(visit).toBeTruthy();
    const due = visitDueCents(v0.db as never, visit);
    expect(due).toBeGreaterThan(0);
    const before = paymentsOn(v0.db, visit.jobId!).length;
    v0.payVisit(visit.id, "cash");
    await settle();
    const d = (valueOf(r) as unknown as V).db;
    const pays = paymentsOn(d, visit.jobId!);
    expect(pays).toHaveLength(before + 1); // before: no payment — only the invoice marked paid
    const p = pays.find((x) => x.amountCents === due && x.method === "cash")!;
    expect(p).toBeTruthy();
    expect(p.receiptNumber).toMatch(/^RCT-/);
    // «Оплатил» (by payments) = what the invoices say paid
    expect(pays.reduce((s, x) => s + x.amountCents, 0)).toBe(paidOn(d, visit.jobId!));
  });
  it("the job has its final invoice — the payment goes into that invoice, on THE INVOICE's client (not the job's); no second final (review №1, №3; director's review of #1123 №1)", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    // v2 on j2 (client c2): its final i1 is owed and billed to another client (c4) — the two must not be mixed up
    const seed = makeSeed();
    seed.invoices.find((i) => i.id === "i1")!.customerId = "c4";
    server.loads.splice(0).forEach((x) => x.resolve(seed));
    await settle();
    const v0 = valueOf(r) as unknown as V;
    const visit = v0.db.visits.find((x) => x.id === "v2")!;
    const fin = v0.db.invoices.find((i) => i.jobId === visit.jobId && (i as { kind?: string }).kind === "final")!;
    expect((fin as unknown as { customerId: string }).customerId).toBe("c4");
    expect((v0.db.jobs.find((j) => j.id === visit.jobId) as unknown as { customerId: string }).customerId).toBe("c2");
    const due = visitDueCents(v0.db as never, visit);
    expect(due).toBe(fin.totalCents - fin.paidCents);
    const finals = v0.db.invoices.filter((i) => i.jobId === visit.jobId && (i as { kind?: string }).kind === "final").length;
    v0.payVisit(visit.id, "check");
    await settle();
    const d = (valueOf(r) as unknown as V).db;
    const p = d.payments.find((x) => x.invoiceId === fin.id && x.amountCents === due)!;
    expect(p).toBeTruthy(); // into the final invoice itself
    expect((p as unknown as { customerId: string }).customerId).toBe("c4");
    expect(d.invoices.find((i) => i.id === fin.id)!.paidCents).toBe(fin.totalCents);
    expect(d.invoices.filter((i) => i.jobId === visit.jobId && (i as { kind?: string }).kind === "final")).toHaveLength(finals);
  });
  it("#5089: the deposit is owed too — the visit takes both: a payment and a receipt per invoice, the op by parts; «Вернуть» takes both back", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const seed = makeSeed();
    const job = seed.jobs.find((j) => j.id === "j2")!;
    job.amountCents = 37072;
    seed.invoices = [...seed.invoices.filter((i) => i.jobId !== "j2"), { id: "dep-5089", customerId: "c2", jobId: "j2", kind: "deposit", totalCents: 3707, paidCents: 0, dueDate: "2026-12-23" }];
    server.loads.splice(0).forEach((x) => x.resolve(seed));
    await settle();
    const v0 = valueOf(r) as unknown as V;
    const before = v0.db.payments.length;
    const undo = v0.payVisit("v2", "cash");
    await settle();
    const d = (valueOf(r) as unknown as V).db;
    expect(d.payments.length).toBe(before + 2);
    const mine = paymentsOn(d, "j2");
    expect(mine.map((p) => p.amountCents).sort((a, b) => a - b)).toEqual([3707, 33365]);
    expect(d.invoices.filter((i) => i.jobId === "j2").every((i) => i.paidCents === i.totalCents)).toBe(true);
    expect((d.visits.find((x) => x.id === "v2") as unknown as { payment: { amountCents: number } }).payment.amountCents).toBe(37072);
    undo();
    await settle();
    const back = (valueOf(r) as unknown as V).db;
    expect(back.payments.length).toBe(before);
    expect(back.invoices.filter((i) => i.jobId === "j2").map((i) => i.paidCents)).toEqual([0]);
    // again, sent this time
    v0.payVisit("v2", "cash");
    await wait(1700);
    await settle();
    const op = server.sends.map((x) => x.op as unknown as { k: string; paymentId: string; amountCents: number; parts?: { paymentId: string; invoiceId?: string; amountCents: number }[] }).find((o) => o.k === "visit.pay")!;
    expect(op.amountCents).toBe(37072);
    expect(op.parts!.map((x) => [x.invoiceId, x.amountCents])).toEqual([["dep-5089", 3707], [undefined, 33365]]);
    expect(op.parts![0]!.paymentId).toBe(op.paymentId);
    expect(new Set(paymentsOn((valueOf(r) as unknown as V).db, "j2").map((p) => p.id))).toEqual(new Set(op.parts!.map((x) => x.paymentId)));
  });
  it("#4573: «Закрыть выезд» with nothing to pay writes no payment and no way of one", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo
    await settle();
    const before = (valueOf(r) as unknown as V).db.payments.length;
    (valueOf(r) as unknown as { closeVisit: (id: string) => () => void }).closeVisit("v2");
    await settle();
    const d = (valueOf(r) as unknown as V).db;
    const v = d.visits.find((x) => x.id === "v2") as unknown as { step: string; payment?: unknown };
    expect([v.step, v.payment, d.payments.length]).toEqual(["paid", undefined, before]);
  });
  it("«paid» (paidAt) only once the whole invoice is paid: a part leaves it as it was, the rest sets it (director's review of #1123 №2)", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo
    await settle();
    type R = { db: { invoices: { id: string; paidCents: number; totalCents: number; paidAt?: string }[] }; recordPayment: (id: string, cents: number, m: string) => () => void };
    const inv0 = (valueOf(r) as unknown as R).db.invoices.find((i) => i.id === "i1")!;
    expect(inv0.paidCents).toBe(0);
    expect(inv0.paidAt).toBeUndefined();
    (valueOf(r) as unknown as R).recordPayment("i1", 50000, "cash");
    await settle();
    const part = (valueOf(r) as unknown as R).db.invoices.find((i) => i.id === "i1")!;
    expect(part.paidCents).toBe(50000);
    expect(part.paidAt).toBeUndefined(); // a part: not «paid»
    (valueOf(r) as unknown as R).recordPayment("i1", inv0.totalCents - 50000, "cash");
    await settle();
    const all = (valueOf(r) as unknown as R).db.invoices.find((i) => i.id === "i1")!;
    expect(all.paidCents).toBe(inv0.totalCents);
    expect(all.paidAt).toBeTruthy(); // the rest: «paid»
  });
  it("«Отменить» takes the payment back with the invoice's sum (and a new final invoice with it)", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const v0 = valueOf(r) as unknown as V;
    const visit = v0.db.visits.find((x) => x.jobId && visitDueCents(v0.db as never, x) > 0)!;
    const payments0 = v0.db.payments.length;
    const invoices0 = JSON.stringify(v0.db.invoices);
    const undo = v0.payVisit(visit.id, "cash");
    await settle();
    expect((valueOf(r) as unknown as V).db.payments.length).toBe(payments0 + 1);
    undo();
    await settle();
    const d = (valueOf(r) as unknown as V).db;
    expect(d.payments.length).toBe(payments0);
    expect(JSON.stringify(d.invoices)).toBe(invoices0);
  });
  it("the cloud: the payment on the phone is the one the server writes (the op's paymentId), one payment, no receipt number from the phone", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    answerLoads();
    await settle();
    const v0 = valueOf(r) as unknown as V;
    const visit = v0.db.visits.find((x) => x.jobId && visitDueCents(v0.db as never, x) > 0)!;
    const before = paymentsOn(v0.db, visit.jobId!).map((x) => x.id);
    v0.payVisit(visit.id, "card");
    await wait(1700); // the outbox tick
    await settle();
    const op = server.sends.map((x) => x.op as { k: string; paymentId?: string }).find((o) => o.k === "visit.pay")!;
    expect(op).toBeTruthy();
    const mine = paymentsOn((valueOf(r) as unknown as V).db, visit.jobId!).filter((x) => !before.includes(x.id));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.id).toBe(op.paymentId);
    expect(mine[0]!.receiptNumber).toBeUndefined(); // the server numbers it (RCT-…)
  });
});

describe("unit:storeSync — an invoice above the contract is refused before anything is written (#865 Б1)", () => {
  it("issueInvoice answers null: no invoice in the DB, nothing queued to send", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads[0]!.resolve(makeSeed());
    await settle();
    type V = { db: { invoices: { jobId: string }[]; jobs: { id: string; amountCents: number }[] }; queue: number; issueInvoice: (j: string, k: "final", a: number, t: string) => (() => void) | null };
    const v = valueOf(r) as unknown as V;
    const job = v.db.jobs.find((j) => j.id === "j1")!;
    const before = v.db.invoices.filter((i) => i.jobId === "j1").length;
    const sends = server.sends.length;
    expect(v.issueInvoice("j1", "final", job.amountCents + 1, "Final balance")).toBeNull();
    await settle();
    const after = valueOf(r) as unknown as V;
    expect(after.db.invoices.filter((i) => i.jobId === "j1")).toHaveLength(before);
    expect(server.sends.length).toBe(sends);
    expect(storage.get("octo.outbox.v1") ?? "[]").not.toContain("invoice.issue");
    // within the contract: written and queued as before
    const ok = (valueOf(r) as unknown as V).issueInvoice("j1", "final", 1000, "Final balance");
    expect(ok).toBeTypeOf("function");
    await settle();
    expect((valueOf(r) as unknown as V).db.invoices.filter((i) => i.jobId === "j1")).toHaveLength(before + 1);
  });
});

describe("unit:storeSync — voiding an invoice (В1-5, #1107)", () => {
  type V = {
    db: { invoices: { id: string; jobId: string; customerId: string; totalCents: number; paidCents: number }[]; voidInvoices?: { id: string; voidReason?: string }[]; jobs: { id: string; amountCents: number }[] };
    voidInvoice: (id: string, r: string) => string | null; issueInvoice: (j: string, k: "progress", a: number, t: string) => (() => void) | null; setRole: (r: string) => void;
  };
  it("the director voids a wrong invoice: it leaves every sum, and the right one can be issued", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo, the director
    await settle();
    let v = valueOf(r) as unknown as V;
    const job = v.db.jobs.find((j) => j.id === "j6")!; // no invoices yet
    const wrong = v.issueInvoice("j6", "progress", job.amountCents, "Progress payment");
    expect(wrong).toBeTypeOf("function");
    await settle();
    v = valueOf(r) as unknown as V;
    const inv = v.db.invoices.find((i) => i.jobId === "j6")!;
    expect(v.issueInvoice("j6", "progress", 100, "Progress payment")).toBeNull(); // the contract is full
    expect(v.voidInvoice(inv.id, "")).toBe("reason");
    expect(v.voidInvoice(inv.id, "Wrong amount")).toBeNull();
    await settle();
    v = valueOf(r) as unknown as V;
    expect(v.db.invoices.some((i) => i.id === inv.id)).toBe(false);
    expect(v.db.voidInvoices?.find((i) => i.id === inv.id)?.voidReason).toBe("Wrong amount");
    // the sums: the contract is free again, the client owes nothing for it
    const { contractStatement, clientMoney } = await import("@octo/estimating-engine");
    expect(contractStatement(job.amountCents, v.db.invoices.filter((i) => i.jobId === "j6")).toInvoice).toBe(job.amountCents);
    expect(clientMoney(v.db.invoices.filter((i) => i.customerId === inv.customerId), []).owesCents).toBe(
      clientMoney(v.db.invoices.filter((i) => i.customerId === inv.customerId && i.jobId !== "j6"), []).owesCents,
    );
    expect(v.issueInvoice("j6", "progress", 1000, "Progress payment")).toBeTypeOf("function");
    // already void: nothing more
    expect(v.voidInvoice(inv.id, "again")).toBe("gone");
  });
});

describe("unit:storeSync — a saved estimate is normalized before it is counted (normalizeDoc, Р3)", () => {
  it("a priced line marked hidden is saved visible; its total counts it", async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null })); // demo, the director
    await settle();
    type V = { db: { estimates: { id: string; totalCents: number; doc?: { options: { lines: { id: string; clientVisible?: false }[] }[] } }[] }; saveEstimate: (e: object) => void };
    const doc = {
      options: [{ id: "o-n", name: "A", lines: [
        { id: "l-n1", name: "Work", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000, clientVisible: false },
        { id: "l-n2", name: "Kit", group: "material", quantity: "1", unit: "ea", unitPriceCents: 0, clientVisible: false },
      ] }],
      settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" } },
    };
    (valueOf(r) as unknown as V).saveEstimate({ id: "e-norm", customerId: "c1", propertyId: "p1", title: "Norm", doc });
    await settle();
    const e = (valueOf(r) as unknown as V).db.estimates.find((x) => x.id === "e-norm")!;
    expect(e.totalCents).toBe(10000);
    expect(e.doc!.options[0]!.lines.map((l) => l.clientVisible)).toEqual([undefined, false]);
  });
});

describe("unit:companySwitch — the store before and after a switch (spec 42 S34, §2.3, §14, #1673)", () => {
  type SwitchValue = { sendBeforeSwitch: (ms?: number) => Promise<number>; companyLoaded: boolean; mode: string };
  const sv = (r: Root<P>) => (r.out as { props: { value: SwitchValue } }).props.value;
  it("my changes here go before the switch: the answer is how many are left (0 — all sent); another company's wait", { timeout: 15_000 }, async () => {
    seedOutbox(owned(u1c1, 1), owned({ userId: "u1", companyId: "c2" }, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const left = sv(r).sendBeforeSwitch(5_000);
    await wait(1700);
    await settle();
    // only c1's goes, to c1
    expect(server.sends.map((x) => [(x.op as { id: string }).id, x.companyId])).toEqual([["u1@c1#1", "c1"]]);
    server.sends[0]!.d.resolve();
    expect(await left).toBe(0);
    expect(stored().map((x) => x.id)).toEqual(["o-u1@c2#1"]);
  });
  it("no network: nothing waits — the count of mine left is the answer at once", async () => {
    seedOutbox(owned(u1c1, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    (r.out as { props: { value: Value } }).props.value.setOnline(false);
    await settle();
    const t0 = Date.now();
    expect(await sv(r).sendBeforeSwitch(5_000)).toBe(1);
    expect(Date.now() - t0).toBeLessThan(1_000);
  });
  it("a company never loaded on this phone is not «loaded» until the server answers; the demo always is", async () => {
    signIn("u1", "c9");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(sv(r).mode).toBe("cloud");
    expect(sv(r).companyLoaded).toBe(false);
    root.unmount();
    signOut();
    const d = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(sv(d).companyLoaded).toBe(true);
  });
  it("A's answer that comes after the switch never lands in B (memory or B's cache)", async () => {
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(server.loads).toHaveLength(1); // A's reload on start, still on its way
    await as(r, "u1", "c2");
    const a = makeSeed();
    a.customers = a.customers.map((c) => ({ ...c, name: `ONLY-A ${c.name}` }));
    server.loads[0]!.resolve(a);
    await settle();
    await wait(300);
    await settle();
    expect(valueOf(r).db.customers.some((c) => c.name.startsWith("ONLY-A"))).toBe(false);
    expect(storage.get("octo.cloud.v1.c2.u1") ?? "").not.toContain("ONLY-A");
  });
  it("a held op (paused after a failure) does not keep the switch waiting for the whole time", { timeout: 15_000 }, async () => {
    seedOutbox(owned(u1c1, 1));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await wait(1700);
    await settle();
    retry.pause = 60_000;
    server.sends[0]!.d.reject(notNow(503));
    await settle();
    const t0 = Date.now();
    expect(await sv(r).sendBeforeSwitch(8_000)).toBe(1);
    expect(Date.now() - t0).toBeLessThan(3_000);
    retry.pause = 0;
  });
  it("П5: an older cache that holds its company counts as loaded (no flag needed)", async () => {
    storage.set("octo.cloud.v1.c1.u1", JSON.stringify({ day: "cloud", db: { me: "u1", company: { id: "c1", name: "Co" } } }));
    signIn("u1", "c1");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(sv(r).companyLoaded).toBe(true);
  });
});
