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
const area = {};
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
});
