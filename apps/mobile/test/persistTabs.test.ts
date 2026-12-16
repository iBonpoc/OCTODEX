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
const written: string[] = [];
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (k: string, v: string) => {
      written.push(k);
      storage.set(k, v);
    },
  },
}));

type Ev = { key: string | null; newValue: string | null; storageArea?: unknown };
const listeners = new Set<(e: Ev) => void>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => storage.get(k) ?? null };
g.addEventListener = (t: string, f: (e: Ev) => void) => t === "storage" && listeners.add(f);
g.removeEventListener = (t: string, f: (e: Ev) => void) => t === "storage" && listeners.delete(f);
/** another window wrote `key` (the browser tells every other window of the site) */
const otherWindowWrites = (key: string, value: unknown) => {
  const raw = JSON.stringify(value);
  storage.set(key, raw);
  for (const f of [...listeners]) f({ key, newValue: raw, storageArea: g.localStorage });
};

import { render, settle } from "./support/miniReact";
import { flushAllWriters, mergeThree, SET_FIELD, SET_KEY, usePersistentState } from "../src/data/persist";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stored = (k: string) => JSON.parse(storage.get(k) ?? "null");

interface Rec { id: string; n?: number }
interface Db { day: string; db: { measurements: Rec[]; elements: Rec[]; company: { name: string } } }
const KEY = "octo.db.v5";
const seed: Db = { day: "2026-12-13", db: { measurements: [{ id: "demo" }], elements: [], company: { name: "Demo" } } };
type Out = ReturnType<typeof usePersistentState<Db>>;
const Comp = () => usePersistentState<Db>(KEY, seed);
const Str = () => usePersistentState<string>("octo.filter.leads.v1.status", "all");
type S = ReturnType<typeof usePersistentState<string>>;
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

  it("nothing changed here: the other window's record is taken as it is and written back unchanged (no event, no ping-pong)", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    const theirs = addM("b-drawn")(seed);
    otherWindowWrites(KEY, theirs);
    await settle();
    expect((a.out as Out)[0]).toEqual(theirs);
    await wait(300);
    expect(storage.get(KEY)).toBe(JSON.stringify(theirs)); // the same raw: the browser wakes no window for it
    a.unmount();
  });

  it("two writes that crossed: the other window wrote while this window's change waited, its event not here yet — both stay", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    (a.out as Out)[1](addM("a-drawn")); // waits its 250 ms
    await settle();
    // B wrote its own (made from the seed); the browser has not told A yet
    storage.set(KEY, JSON.stringify(addM("b-drawn")(seed)));
    await wait(300); // A writes: it reads the device first and merges
    await settle();
    expect((stored(KEY) as Db).db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "b-drawn", "demo"]);
    expect((a.out as Out)[0].db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "b-drawn", "demo"]);
    a.unmount();
  });

  it("the other window's write heard while this window's change waits, and the wait ends before a render: both stay (review 14.12 №2)", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    (a.out as Out)[1](addM("a-drawn")); // waits its 250 ms
    await settle();
    otherWindowWrites(KEY, addM("b-drawn")(seed)); // heard…
    flushAllWriters(); // …and the wait ends before this window renders the merge (the tab is closed right then)
    await Promise.resolve();
    expect((stored(KEY) as Db).db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "b-drawn", "demo"]);
    await settle();
    await wait(300);
    expect((stored(KEY) as Db).db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "b-drawn", "demo"]);
    a.unmount();
  });

  it("the key was removed by the other window while this window's change waited (its event not here yet): nothing of it is written back", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    await wait(300);
    (a.out as Out)[1](addM("a-private"));
    await settle();
    storage.delete(KEY); // a sign-out in the other window; the browser has not told this one yet
    await wait(300);
    await settle();
    expect(storage.has(KEY)).toBe(false);
    expect((a.out as Out)[0].db.measurements.map((m) => m.id)).toEqual(["demo"]);
    a.unmount();
  });

  it("a change made here after hearing the other window, while the first write still waits: the later change stays (review 14.12 P2)", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    await wait(300);
    (a.out as Out)[1](addM("a-drawn")); // waits
    await settle();
    otherWindowWrites(KEY, addM("b")(seed)); // heard and rendered
    await settle();
    (a.out as Out)[1]((d) => ({ ...d, db: { ...d.db, measurements: d.db.measurements.filter((m) => m.id !== "b") } })); // removed here
    await settle();
    flushAllWriters();
    await settle();
    expect((stored(KEY) as Db).db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "demo"]);
    expect((a.out as Out)[0].db.measurements.map((m) => m.id).sort()).toEqual(["a-drawn", "demo"]);
    a.unmount();
  });

  it("two writes of the other window heard while this window's write waits, the tab closed before the second renders: its edit stays (review 14.12 P1)", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    await wait(300);
    (a.out as Out)[1](addM("a-drawn"));
    await settle();
    const b1 = addM("b")(seed);
    otherWindowWrites(KEY, b1);
    await settle();
    otherWindowWrites(KEY, { ...b1, db: { ...b1.db, measurements: b1.db.measurements.map((m) => (m.id === "b" ? { ...m, n: 2 } : m)) } });
    flushAllWriters(); // before the second merge renders
    await Promise.resolve();
    const b = (stored(KEY) as Db).db.measurements.find((m) => m.id === "b");
    expect(b?.n).toBe(2);
    a.unmount();
  });

  it("a change that goes back within 250 ms (A → B → A): A is on the device, never B", async () => {
    storage.set("octo.filter.leads.v1.status", JSON.stringify("all"));
    const a = render(Str, {});
    await settle();
    (a.out as S)[1]("snoozed");
    await settle();
    (a.out as S)[1]("all");
    await settle();
    await wait(300);
    expect(stored("octo.filter.leads.v1.status")).toBe("all");
    a.unmount();
  });

  it("the value read is written after the read as before (a refused write is found so — A-02)", async () => {
    storage.set("octo.filter.leads.v1.status", JSON.stringify("all"));
    const a = render(Str, {});
    await settle();
    written.length = 0;
    await wait(300);
    expect(written).toEqual(["octo.filter.leads.v1.status"]);
    a.unmount();
  });

  it("two writes of the other window before this one renders: a record it removed in the second does not come back", async () => {
    storage.set(KEY, JSON.stringify(seed));
    const a = render(Comp, {});
    await settle();
    const t1 = addM("tmp")(seed);
    otherWindowWrites(KEY, t1);
    otherWindowWrites(KEY, { ...t1, db: { ...t1.db, measurements: t1.db.measurements.filter((m) => m.id !== "tmp") } }); // no settle between
    await settle();
    expect((a.out as Out)[0].db.measurements.map((m) => m.id)).toEqual(["demo"]);
    a.unmount();
  });

  it("a strict key without `shared` is not merged here (only a key sent under the lock across windows is — #4367)", async () => {
    const Box = () => usePersistentState<Rec[]>("octo.outbox.v1", [], { immediate: true, strict: true });
    storage.set("octo.outbox.v1", JSON.stringify([{ id: "op1" }]));
    const a = render(Box, {});
    await settle();
    otherWindowWrites("octo.outbox.v1", [{ id: "op1" }, { id: "op-b" }]);
    await settle();
    expect((a.out as ReturnType<typeof Box>)[0].map((x) => x.id)).toEqual(["op1"]);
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
  it("#4397 a set (asSet): my list as it is, without what they removed, their additions at the end", () => {
    const set = (b: unknown, m: unknown, t: unknown) => mergeThree(b, m, t, undefined, true);
    expect(set(["a", "b"], ["b", "a", "m"], ["a", "b", "t"])).toEqual(["b", "a", "m", "t"]);
    expect(set(["a", "b"], ["a", "b", "m"], ["b"])).toEqual(["b", "m"]); // they removed a
    expect(set(["a", "b"], ["b"], ["a", "b", "t"])).toEqual(["b", "t"]); // I removed a
    expect(set(["a", "b"], ["b", "a"], ["a", "b", "t"])).toEqual(["b", "a", "t"]); // my reorder stays (review №2)
    expect(set(["a", "b", "c"], ["c", "b", "a"], ["a", "b"])).toEqual(["b", "a"]); // my order, their removal
    expect(set(undefined, ["m"], ["t"])).toEqual(["m", "t"]); // no base: nothing of either dropped
    expect(set(["a"], [], ["a", "t"])).toEqual(["t"]); // empty and not empty
    expect(set([], ["m"], [])).toEqual(["m"]);
  });
  it("#4397 which lists are sets: by the field's name (SET_FIELD) and the stored key (SET_KEY)", () => {
    expect(mergeThree({ tagIds: ["a"] }, { tagIds: ["a", "m"] }, { tagIds: ["a", "t"] })).toEqual({ tagIds: ["a", "m", "t"] });
    expect(mergeThree({ roles: ["a"] }, { roles: ["a", "m"] }, { roles: ["a", "t"] })).toEqual({ roles: ["a", "m", "t"] });
    expect(["tagIds", "photoIds", "assigneeIds", "roles", "classes", "visitKinds", "trades", "skipped"].every((k) => SET_FIELD.test(k))).toBe(true);
    expect(["a", "b", "scope", "options", "lines", "phones"].some((k) => SET_FIELD.test(k))).toBe(false);
    expect(["octo.hints.v1", "octo.filter.jobs.v1.people", "octo.filter.jobs.v1.trades"].every((k) => SET_KEY.test(k))).toBe(true);
    expect(["octo.db.v5", "octo.outbox.v1", "octo.filter.leads.v1.status"].some((k) => SET_KEY.test(k))).toBe(false);
  });
  it("#4397 not a set — a point [x, y], an ordered text, repeats, objects without ids: mine as before (review №1, #4424)", () => {
    expect(mergeThree({ a: [10, 20] }, { a: [10, 25] }, { a: [15, 20] })).toEqual({ a: [10, 25] }); // never [25, 15]
    expect(mergeThree({ scope: ["s1"] }, { scope: ["s1", "m"] }, { scope: ["s1", "t"] })).toEqual({ scope: ["s1", "m"] });
    expect(mergeThree({ tagIds: ["a"] }, { tagIds: ["a", "a", "m"] }, { tagIds: ["a", "t"] })).toEqual({ tagIds: ["a", "a", "m"] });
    const phones = (n: string[]) => n.map((number) => ({ number }));
    expect(mergeThree(phones(["1"]), phones(["1", "2"]), phones(["1", "3"]))).toEqual(phones(["1", "2"]));
  });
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
  it("a merge that only reorders records is the same content (no write back, no ping-pong)", async () => {
    const { sameContent } = await import("../src/data/persist");
    expect(sameContent({ l: [{ id: "a" }, { id: "b" }], x: 1 }, { x: 1, l: [{ id: "b" }, { id: "a" }] })).toBe(true);
    expect(sameContent({ l: [{ id: "a" }] }, { l: [{ id: "a" }, { id: "b" }] })).toBe(false);
  });
  it("no base known: nothing of either is dropped", () => {
    expect(mergeThree(undefined, [{ id: "a" }], [{ id: "b" }])).toEqual([{ id: "b" }, { id: "a" }]);
  });
});
