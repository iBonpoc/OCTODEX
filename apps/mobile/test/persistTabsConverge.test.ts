/**
 * #4363 (К1) PR-1 v2: two windows of the web app, each with its own copy of the app (its own module instance), one
 * device storage between them — as the browser has it: a write wakes only the OTHER windows (`storage`), and only when
 * the value changed (HTML: setItem of the same value returns without an event; checked in Chromium 14.12).
 * The two windows must end with the same record holding both windows' changes, and stop writing (no ping-pong) —
 * now that every change is written again (the «device already holds it» shortcut of #4366 is gone, it lost writes).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

type Ev = { key: string | null; newValue: string | null; storageArea?: unknown };
type Listener = (e: Ev) => void;
const storage = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
const area = { getItem: (k: string) => storage.get(k) ?? null };
let writes = 0;

interface Win {
  listeners: Set<Listener>;
  usePersistentState: typeof import("../src/data/persist").usePersistentState;
  render: typeof import("./support/miniReact").render;
  settle: typeof import("./support/miniReact").settle;
}
const wins: Win[] = [];

/** a new window: a fresh copy of the app's modules; its writes wake the other windows */
async function openWindow(): Promise<Win> {
  vi.resetModules();
  const listeners = new Set<Listener>();
  vi.doMock("react", () => import("./support/miniReact"));
  vi.doMock("@react-native-async-storage/async-storage", () => ({
    default: {
      getItem: async (k: string) => storage.get(k) ?? null,
      setItem: async (k: string, v: string) => {
        writes++;
        const was = storage.get(k);
        storage.set(k, v);
        if (was === v) return; // the same value: no event
        for (const w of wins) if (w.listeners !== listeners) for (const f of [...w.listeners]) queueMicrotask(() => f({ key: k, newValue: v, storageArea: area }));
      },
    },
  }));
  g.localStorage = area;
  g.addEventListener = (t: string, f: Listener) => t === "storage" && listeners.add(f);
  g.removeEventListener = (t: string, f: Listener) => t === "storage" && listeners.delete(f);
  const mini = await import("./support/miniReact");
  const { usePersistentState } = await import("../src/data/persist");
  const w = { listeners, usePersistentState, render: mini.render, settle: mini.settle };
  wins.push(w);
  return w;
}

interface Rec { id: string; n?: number }
interface Db { db: { measurements: Rec[]; name: string } }
const KEY = "octo.db.v5";
const seed: Db = { db: { measurements: [{ id: "demo" }], name: "Demo" } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const add = (id: string) => (d: Db): Db => ({ db: { ...d.db, measurements: [...d.db.measurements, { id }] } });
type Out = [Db, (n: Db | ((p: Db) => Db)) => void, boolean, unknown];

afterEach(() => {
  storage.clear();
  wins.length = 0;
  writes = 0;
});

/** two windows on one record; `steps` run one after another, each followed by time for writes and events */
async function twoWindows<V>(start: V, key = KEY) {
  storage.set(key, JSON.stringify(start));
  const A = await openWindow();
  const a = A.render(() => A.usePersistentState<V>(key, start), {});
  const B = await openWindow();
  const b = B.render(() => B.usePersistentState<V>(key, start), {});
  const pass = async (ms = 300) => {
    await wait(ms);
    await A.settle();
    await B.settle();
  };
  await pass(0);
  type O = [V, (n: V | ((p: V) => V)) => void];
  return {
    a: () => (a.out as O)[0],
    b: () => (b.out as O)[0],
    setA: (f: (p: V) => V) => (a.out as O)[1](f),
    setB: (f: (p: V) => V) => (b.out as O)[1](f),
    pass,
    device: () => JSON.parse(storage.get(key) ?? "null") as V,
    /** the writes stop: none in 1 s once both hold the same record */
    quiet: async () => {
      const n = writes;
      await pass(500);
      await pass(500);
      return writes - n;
    },
    close: () => {
      a.unmount();
      b.unmount();
    },
  };
}

describe("unit:persistTabsConverge — two windows end with one record and stop writing", () => {
  it("each window draws one measurement at the same time: both stay in both windows and on the device; the writes stop", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const A = await openWindow();
    const a = A.render(() => A.usePersistentState<Db>(KEY, seed), {});
    const B = await openWindow();
    const b = B.render(() => B.usePersistentState<Db>(KEY, seed), {});
    await A.settle();
    await B.settle();
    // crossed: both change before either hears the other
    (a.out as Out)[1](add("a"));
    (b.out as Out)[1](add("b"));
    for (let i = 0; i < 6; i++) {
      await wait(300);
      await A.settle();
      await B.settle();
    }
    const ids = (d: Db) => d.db.measurements.map((m) => m.id).sort();
    expect(ids(JSON.parse(storage.get(KEY)!))).toEqual(["a", "b", "demo"]);
    expect(ids((a.out as Out)[0])).toEqual(["a", "b", "demo"]);
    expect(ids((b.out as Out)[0])).toEqual(["a", "b", "demo"]);
    // quiet: no more writes once both hold the same record
    const n = writes;
    await wait(900);
    await A.settle();
    await B.settle();
    expect(writes).toBe(n);
    expect(n).toBeLessThan(12);
    a.unmount();
    b.unmount();
  }, 20000);

  it("one field, changed in A, then in B after it heard A: B's value stays everywhere (review 14.12 №1)", async () => {
    const t = await twoWindows({ x: 0, y: "keep" });
    t.setA((v) => ({ ...v, x: 1 }));
    await t.pass();
    await t.pass();
    expect(t.b().x).toBe(1);
    t.setB((v) => ({ ...v, x: 2 }));
    await t.pass();
    await t.pass();
    expect([t.a().x, t.b().x, t.device().x]).toEqual([2, 2, 2]);
    expect(await t.quiet()).toBe(0);
    t.close();
  }, 20000);

  it("a field set back to the start in B after A changed it: the start stays (not A's old value)", async () => {
    const t = await twoWindows({ on: false });
    t.setA(() => ({ on: true }));
    await t.pass();
    await t.pass();
    t.setB(() => ({ on: false }));
    await t.pass();
    await t.pass();
    expect([t.a().on, t.b().on, t.device().on]).toEqual([false, false, false]);
    expect(await t.quiet()).toBe(0);
    t.close();
  }, 20000);

  it("a measurement made in A and removed in B stays removed — never comes back (review 14.12 №2)", async () => {
    const t = await twoWindows(seed);
    t.setA(add("m1"));
    await t.pass();
    await t.pass();
    expect(t.b().db.measurements.map((m) => m.id)).toEqual(["demo", "m1"]);
    t.setB((d) => ({ db: { ...d.db, measurements: d.db.measurements.filter((m) => m.id !== "m1") } }));
    await t.pass();
    await t.pass();
    const ids = (d: Db) => d.db.measurements.map((m) => m.id);
    expect([ids(t.a()), ids(t.b()), ids(t.device())]).toEqual([["demo"], ["demo"], ["demo"]]);
    expect(await t.quiet()).toBe(0);
    t.close();
  }, 20000);

  it("a field inside a record edited in A, then in B: B's edit stays", async () => {
    const t = await twoWindows(seed);
    const setN = (n: number) => (d: Db): Db => ({ db: { ...d.db, measurements: d.db.measurements.map((m) => (m.id === "demo" ? { ...m, n } : m)) } });
    t.setA(setN(1));
    await t.pass();
    await t.pass();
    t.setB(setN(2));
    await t.pass();
    await t.pass();
    expect([t.a(), t.b(), t.device()].map((d) => d.db.measurements[0].n)).toEqual([2, 2, 2]);
    expect(await t.quiet()).toBe(0);
    t.close();
  }, 20000);

  it("the other window removes the key (sign-out, a deleted account): this window drops it and writes nothing of it back", async () => {
    const t = await twoWindows(seed);
    t.setA(add("a-private"));
    await t.pass();
    await t.pass();
    // window B wipes the key (its own sign-out) — the browser tells A
    storage.delete(KEY);
    for (const w of wins.slice(0, 1)) for (const f of [...w.listeners]) f({ key: KEY, newValue: null, storageArea: area });
    await t.pass();
    expect(t.a().db.measurements.map((m) => m.id)).toEqual(["demo"]); // the start, not the old person's records
    expect(storage.has(KEY)).toBe(false);
    expect(await t.quiet()).toBe(0);
    expect(storage.has(KEY)).toBe(false);
    t.close();
  }, 20000);

  it("an old event that comes after a newer write does not undo it (the value now on the device is taken)", async () => {
    const t = await twoWindows({ x: 0 });
    t.setB(() => ({ x: 1 }));
    await t.pass();
    await t.pass();
    // the device moved on to x=3 (B again) but A is told late about «x changed»: it takes what lies there now
    t.setB(() => ({ x: 3 }));
    await t.pass();
    for (const f of [...wins[0].listeners]) f({ key: KEY, newValue: JSON.stringify({ x: 1 }), storageArea: area });
    await t.pass();
    expect([t.a().x, t.b().x, t.device().x]).toEqual([3, 3, 3]);
    expect(await t.quiet()).toBe(0);
    t.close();
  }, 20000);

  it("after the key was removed (sign-out), B's next change does not put its start over what A wrote since (review 14.12 №3)", async () => {
    const t = await twoWindows({ theme: "light", lang: "en" });
    storage.delete(KEY); // removed by a third window: both hear it
    for (const w of wins) for (const f of [...w.listeners]) f({ key: KEY, newValue: null, storageArea: area });
    await t.pass();
    t.setA((v) => ({ ...v, lang: "ru" }));
    await t.pass(50); // on the device; B's event may not be here yet
    t.setB((v) => ({ ...v, theme: "dark" }));
    await t.pass();
    await t.pass();
    expect(t.device()).toEqual({ theme: "dark", lang: "ru" });
    t.close();
  }, 20000);
});

/* #4397: sets of strings — known by name (SET_FIELD: tagIds, photoIds, roles…; SET_KEY: the dismissed hints, a filter's
   people) — merge as a set; any other list without ids stays «mine» (a point [x, y], an ordered text) */
describe("unit:persistTabsConverge — a set of strings (#4397)", () => {
  type Rec = { photoIds: string[]; client: { tagIds: string[]; name: string }; a: number[]; scope: string[] };
  const start: Rec = { photoIds: ["h0"], client: { tagIds: ["t0"], name: "Kim" }, a: [10, 20], scope: ["s1", "s2"] };
  const addP = (h: string) => (v: Rec): Rec => ({ ...v, photoIds: [...v.photoIds, h] });
  const dropP = (h: string) => (v: Rec): Rec => ({ ...v, photoIds: v.photoIds.filter((x) => x !== h) });
  const settled = async (t: { pass: () => Promise<void>; quiet: () => Promise<number> }) => {
    await t.pass(); // the last merge written back
    expect(await t.quiet()).toBe(0);
  };

  it("С1: each window adds an id at the same time: both in both windows and on the device; quiet", async () => {
    const t = await twoWindows(start);
    t.setA(addP("ha"));
    t.setB(addP("hb"));
    await t.pass();
    await t.pass();
    expect([...t.device().photoIds].sort()).toEqual(["h0", "ha", "hb"]);
    expect([...t.a().photoIds].sort()).toEqual(["h0", "ha", "hb"]);
    expect(t.a().photoIds).toEqual(t.b().photoIds); // one list in the end
    await settled(t);
    t.close();
  }, 20000);

  it("the dismissed hints (a stored list, octo.hints.v1): a hint dismissed in each window — both stay dismissed", async () => {
    const t = await twoWindows<string[]>(["h0"], "octo.hints.v1");
    t.setA((v) => [...v, "ha"]);
    t.setB((v) => [...v, "hb"]);
    await t.pass();
    await t.pass();
    expect([...t.device()].sort()).toEqual(["h0", "ha", "hb"]);
    expect(t.a()).toEqual(t.b());
    await settled(t);
    t.close();
  }, 20000);

  it("the order: my list as it is, the other window's additions at the end", async () => {
    const t = await twoWindows({ ...start, photoIds: ["h0", "h1", "h2"] });
    t.setB(addP("hb"));
    t.setA((v) => ({ ...v, photoIds: ["h2", "h1", "h0", "ha"] })); // A reordered and added
    await t.pass();
    await t.pass();
    expect(t.a().photoIds).toEqual(["h2", "h1", "h0", "ha", "hb"]);
    expect(t.device().photoIds).toEqual(t.a().photoIds);
    expect(t.b().photoIds).toEqual(t.a().photoIds);
    await settled(t);
    t.close();
  }, 20000);

  it("a reorder only in A while B adds: A's order stays, B's id at the end (review of #4397 №2)", async () => {
    const t = await twoWindows({ ...start, photoIds: ["a", "b"] });
    t.setA((v) => ({ ...v, photoIds: ["b", "a"] }));
    t.setB(addP("t"));
    await t.pass();
    await t.pass();
    expect(t.device().photoIds).toEqual(["b", "a", "t"]);
    expect(t.b().photoIds).toEqual(["b", "a", "t"]);
    await settled(t);
    t.close();
  }, 20000);

  it("in turn: A adds, B hears and adds, A adds again — all stay; quiet", async () => {
    const t = await twoWindows(start);
    t.setA(addP("a1"));
    await t.pass();
    t.setB(addP("b1"));
    await t.pass();
    t.setA(addP("a2"));
    await t.pass();
    expect(t.device().photoIds).toEqual(["h0", "a1", "b1", "a2"]);
    expect(t.b().photoIds).toEqual(["h0", "a1", "b1", "a2"]);
    await settled(t);
    t.close();
  }, 20000);

  it("made → removed: an id added in A and removed in B never comes back — A's next change neither", async () => {
    const t = await twoWindows(start);
    t.setA(addP("x"));
    await t.pass();
    t.setB(dropP("x"));
    await t.pass();
    t.setA(addP("a2"));
    await t.pass();
    expect(t.device().photoIds).toEqual(["h0", "a2"]);
    expect(t.a().photoIds).toEqual(["h0", "a2"]);
    expect(t.b().photoIds).toEqual(["h0", "a2"]);
    await settled(t);
    t.close();
  }, 20000);

  it("С2: one removed in A, another added in B at the same time: both changes stay", async () => {
    const t = await twoWindows({ ...start, photoIds: ["h0", "h1"] });
    t.setA(dropP("h0"));
    t.setB(addP("hb"));
    await t.pass();
    await t.pass();
    expect(t.device().photoIds).toEqual(["h1", "hb"]);
    expect(t.a().photoIds).toEqual(["h1", "hb"]);
    expect(t.b().photoIds).toEqual(["h1", "hb"]);
    await settled(t);
    t.close();
  }, 20000);

  it("С4: a client's tags inside the record — a tag added in each window: both; the name changed in A stays", async () => {
    const t = await twoWindows(start);
    t.setA((v) => ({ ...v, client: { ...v.client, tagIds: [...v.client.tagIds, "ta"], name: "Kim A" } }));
    t.setB((v) => ({ ...v, client: { ...v.client, tagIds: [...v.client.tagIds, "tb"] } }));
    await t.pass();
    await t.pass();
    expect([...t.device().client.tagIds].sort()).toEqual(["t0", "ta", "tb"]);
    expect(t.device().client.name).toBe("Kim A");
    expect(t.a().client).toEqual(t.b().client);
    await settled(t);
    t.close();
  }, 20000);

  it("not a set — a point [x, y] moved in both windows, an ordered text: one window's whole, never mixed (review of #4397 №1)", async () => {
    const t = await twoWindows(start);
    t.setA((v) => ({ ...v, a: [10, 25], scope: ["s1", "s2", "sa"] }));
    t.setB((v) => ({ ...v, a: [15, 20], scope: ["s1", "s2", "sb"] }));
    await t.pass();
    await t.pass();
    expect([[10, 25], [15, 20]]).toContainEqual(t.device().a); // never [25, 15]
    expect([["s1", "s2", "sa"], ["s1", "s2", "sb"]]).toContainEqual(t.device().scope);
    expect(t.a()).toEqual(t.b());
    await settled(t);
    t.close();
  }, 20000);
});
