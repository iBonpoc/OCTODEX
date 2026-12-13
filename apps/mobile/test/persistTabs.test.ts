/**
 * #4363 (К1): two windows of the web app (two tabs, a tab and the home-screen app) write the same key. Each held its own
 * copy of the whole record and wrote it whole — the last write won and the other window's records were gone (13.12: a
 * Gutters measurement drawn in one tab vanished after the other tab's save). Now the hook hears the other window's write
 * (`storage`) and merges it with its own (mergeThree). The hook with its effects runs on test/support/miniReact.ts; the
 * browser's `storage` event is sent by hand.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (k: string, v: string) => {
      storage.set(k, v);
    },
  },
}));

type Ev = { key: string | null; newValue: string | null; storageArea?: unknown };
const listeners = new Set<(e: Ev) => void>();
const g = globalThis as Record<string, unknown>;
g.localStorage = {};
g.addEventListener = (t: string, f: (e: Ev) => void) => t === "storage" && listeners.add(f);
g.removeEventListener = (t: string, f: (e: Ev) => void) => t === "storage" && listeners.delete(f);
/** another window wrote `key` (the browser tells every other window of the site) */
const otherWindowWrites = (key: string, value: unknown) => {
  const raw = JSON.stringify(value);
  storage.set(key, raw);
  for (const f of [...listeners]) f({ key, newValue: raw, storageArea: g.localStorage });
};

import { render, settle } from "./support/miniReact";
import { mergeThree, usePersistentState } from "../src/data/persist";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stored = (k: string) => JSON.parse(storage.get(k) ?? "null");

interface Rec { id: string; n?: number }
interface Db { day: string; db: { measurements: Rec[]; elements: Rec[]; company: { name: string } } }
const KEY = "octo.db.v5";
const seed: Db = { day: "2026-12-13", db: { measurements: [{ id: "demo" }], elements: [], company: { name: "Demo" } } };
type Out = ReturnType<typeof usePersistentState<Db>>;
const Comp = () => usePersistentState<Db>(KEY, seed);
const addM = (id: string) => (d: Db): Db => ({ ...d, db: { ...d.db, measurements: [...d.db.measurements, { id }], elements: [...d.db.elements, { id: `${id}-e1` }] } });

beforeEach(() => {
  storage.clear();
  listeners.clear();
});

describe("unit:persistTabs — two windows of the web app", () => {
  it("a measurement drawn in the other window survives this window's next save (13.12, #4363)", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    expect((a.out as Out)[2]).toBe(true);
    // window B (opened before, its own copy) draws a measurement: on the device
    otherWindowWrites(KEY, addM("b-drawn")(seed));
    await settle();
    // window A draws its own one and saves
    (a.out as Out)[1](addM("a-drawn"));
    await settle();
    await wait(300);
    const ids = (stored(KEY) as Db).db.measurements.map((m) => m.id);
    expect(ids).toEqual(["demo", "b-drawn", "a-drawn"]);
    expect((stored(KEY) as Db).db.elements.map((e) => e.id)).toEqual(["b-drawn-e1", "a-drawn-e1"]);
    expect((a.out as Out)[0].db.measurements.map((m) => m.id)).toEqual(["demo", "b-drawn", "a-drawn"]);
    a.unmount();
  });

  it("this window's change still waiting (250 ms) when the other window writes: both stay", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    (a.out as Out)[1](addM("a-drawn")); // not on the device yet
    await settle();
    otherWindowWrites(KEY, addM("b-drawn")(seed));
    await settle();
    await wait(300);
    expect((stored(KEY) as Db).db.measurements.map((m) => m.id)).toEqual(["demo", "b-drawn", "a-drawn"]);
    a.unmount();
  });

  it("nothing changed here: the other window's record is taken as it is and not written back", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    const theirs = addM("b-drawn")(seed);
    otherWindowWrites(KEY, theirs);
    await settle();
    expect((a.out as Out)[0]).toEqual(theirs);
    storage.delete(KEY); // a write-back would put it here again
    await wait(300);
    expect(storage.has(KEY)).toBe(false);
    a.unmount();
  });

  it("the outbox (strict, written at once): an op queued in each window — both stay, by id", async () => {
    const Box = () => usePersistentState<Rec[]>("octo.outbox.v1", [], { immediate: true, strict: true });
    storage.set("octo.outbox.v1", JSON.stringify([{ id: "op1" }]));
    const a = render(Box, {});
    await settle();
    otherWindowWrites("octo.outbox.v1", [{ id: "op1" }, { id: "op-b" }]);
    await settle();
    (a.out as ReturnType<typeof Box>)[1]((q) => [...q, { id: "op-a" }]);
    await settle();
    expect((stored("octo.outbox.v1") as Rec[]).map((x) => x.id)).toEqual(["op1", "op-b", "op-a"]);
    // the other window sent op1 (removed it): gone here too, op-a stays
    otherWindowWrites("octo.outbox.v1", [{ id: "op-b" }, { id: "op-a" }]);
    await settle();
    expect((a.out as ReturnType<typeof Box>)[0].map((x) => x.id)).toEqual(["op-b", "op-a"]);
    a.unmount();
  });

  it("a write of another key, or a broken record, changes nothing here", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    otherWindowWrites("octo.role.v1", "tech");
    for (const f of [...listeners]) f({ key: KEY, newValue: "{not json", storageArea: g.localStorage });
    await settle();
    expect((a.out as Out)[0]).toEqual(seed);
    a.unmount();
  });

  it("old data reads as before (rule 16): a record written by an older build loads whole", async () => {
    const old = { day: "2026-12-12", db: { measurements: [{ id: "m-old", n: 7 }], elements: [{ id: "e-old" }], company: { name: "Demo" } } };
    storage.set(KEY, JSON.stringify(old));
    const a = render(Comp, {});
    await settle();
    expect((a.out as Out)[0]).toEqual(old);
    a.unmount();
  });
});

describe("unit:persistTabs — mergeThree", () => {
  const base = { list: [{ id: "a", n: 1 }, { id: "b", n: 1 }], name: "x", day: "1" };
  it("only theirs changed → theirs; only mine → mine", () => {
    const theirs = { ...base, name: "y" };
    expect(mergeThree(base, base, theirs)).toEqual(theirs);
    expect(mergeThree(base, theirs, base)).toEqual(theirs);
  });
  it("records: their new + my new, my edit + their edit of another, my removal; my edit of one they removed stays", () => {
    const mine = { ...base, list: [{ id: "a", n: 2 }, { id: "m", n: 1 }] }; // edited a, removed b, added m
    const theirs = { ...base, list: [{ id: "b", n: 1 }, { id: "t", n: 1 }] }; // removed a, added t
    expect(mergeThree(base, mine, theirs)).toEqual({ ...base, list: [{ id: "t", n: 1 }, { id: "a", n: 2 }, { id: "m", n: 1 }] });
  });
  it("the same field changed in both: mine (this window's last edit); other fields theirs", () => {
    expect(mergeThree(base, { ...base, name: "mine" }, { ...base, name: "theirs", day: "2" })).toEqual({ ...base, name: "mine", day: "2" });
  });
  it("a field I removed stays removed; one they added comes", () => {
    const { day: _d, ...mine } = base;
    expect(mergeThree(base, mine, { ...base, extra: 1 })).toEqual({ list: base.list, name: "x", extra: 1 });
  });
  it("no base known: nothing of either is dropped", () => {
    expect(mergeThree(undefined, [{ id: "a" }], [{ id: "b" }])).toEqual([{ id: "b" }, { id: "a" }]);
  });
});
