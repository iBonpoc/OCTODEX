/**
 * #4367 (К1): the outbox, the queue and the refused list (strict keys) of two windows of the web app merge by id
 * (`shared`), as the caches do since #4363 — each window its own copy of the app, one device storage; a write wakes only
 * the OTHER windows and only when the value changed (HTML). Lesson of CHECKS §9 №170: in turn, made → removed, the key
 * removed, the writes go quiet; plus what only the outbox needs: `sync` (the store's ref), `pull` and `commit` (the window
 * that sends under the lock), a broken record never merged. The lock itself: test/sendLock.test.ts; the store with two
 * windows: test/outboxTabsStore.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

type Ev = { key: string | null; newValue: string | null; storageArea?: unknown };
type Listener = (e: Ev) => void;
const storage = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
const area = { getItem: (k: string) => storage.get(k) ?? null };
let writes = 0;
/** writes the browser has not told the other windows of yet (`hold` — their events wait: crossed writes) */
let hold = false;
const late: (() => void)[] = [];

interface Win {
  listeners: Set<Listener>;
  usePersistentState: typeof import("../src/data/persist").usePersistentState;
  render: typeof import("./support/miniReact").render;
  settle: typeof import("./support/miniReact").settle;
}
const wins: Win[] = [];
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
        if (was === v) return;
        for (const w of wins)
          if (w.listeners !== listeners)
            for (const f of [...w.listeners]) {
              const tell = () => f({ key: k, newValue: v, storageArea: area });
              if (hold) late.push(tell);
              else queueMicrotask(tell);
            }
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

interface Op { id: string; tries?: number; op?: string }
const KEY = "octo.outbox.v1";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Tabs = { pull: () => void; commit: (v: Op[]) => Promise<void> };
type O = [Op[], (n: Op[] | ((p: Op[]) => Op[])) => void, boolean, unknown, Tabs];
const ids = (l: Op[]) => l.map((x) => x.id).sort();

afterEach(() => {
  storage.clear();
  wins.length = 0;
  writes = 0;
  hold = false;
  late.length = 0;
});

/** two windows on one outbox; each keeps a ref of its own, like the store's outboxRef (`sync`) */
async function twoWindows(start: Op[] | null, opts: { shared?: boolean; changed?: (b: unknown, m: unknown) => boolean } = { shared: true }) {
  if (start) storage.set(KEY, JSON.stringify(start));
  const refs = { a: [] as Op[], b: [] as Op[] };
  const A = await openWindow();
  const a = A.render(() => A.usePersistentState<Op[]>(KEY, [], { immediate: true, strict: true, ...opts, sync: (m) => (refs.a = m(refs.a)) }), {});
  const B = await openWindow();
  const b = B.render(() => B.usePersistentState<Op[]>(KEY, [], { immediate: true, strict: true, ...opts, sync: (m) => (refs.b = m(refs.b)) }), {});
  const pass = async (ms = 50) => {
    await wait(ms);
    await A.settle();
    await B.settle();
  };
  await pass(0);
  refs.a = (a.out as O)[0];
  refs.b = (b.out as O)[0];
  return {
    a: () => (a.out as O)[0],
    b: () => (b.out as O)[0],
    setA: (f: (p: Op[]) => Op[]) => (a.out as O)[1](f),
    setB: (f: (p: Op[]) => Op[]) => (b.out as O)[1](f),
    tabsA: () => (a.out as O)[4],
    refs,
    pass,
    device: () => JSON.parse(storage.get(KEY) ?? "null") as Op[] | null,
    quiet: async () => {
      const n = writes;
      await pass(300);
      await pass(300);
      return writes - n;
    },
    close: () => {
      a.unmount();
      b.unmount();
    },
  };
}
const add = (id: string) => (l: Op[]) => [...l, { id }];
const drop = (id: string) => (l: Op[]) => l.filter((x) => x.id !== id);

describe("unit:persistTabsQueue — the outbox of two windows merges by id (#4367)", () => {
  it("С2: each window adds an op at the same time without the network: both ops in both windows and on the device; quiet", async () => {
    const t = await twoWindows([]);
    t.setA(add("a1"));
    t.setB(add("b1"));
    await t.pass();
    await t.pass();
    expect(ids(t.a())).toEqual(["a1", "b1"]);
    expect(ids(t.b())).toEqual(["a1", "b1"]);
    expect(ids(t.device()!)).toEqual(["a1", "b1"]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("С3 in turn: A adds, B hears and adds, A adds again — all three stay; quiet", async () => {
    const t = await twoWindows([]);
    t.setA(add("a1"));
    await t.pass();
    t.setB(add("b1"));
    await t.pass();
    t.setA(add("a2"));
    await t.pass();
    expect(ids(t.a())).toEqual(["a1", "a2", "b1"]);
    expect(ids(t.b())).toEqual(["a1", "a2", "b1"]);
    expect(ids(t.device()!)).toEqual(["a1", "a2", "b1"]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("С4 made → removed: an op sent (removed) in A never comes back from B — B's next write neither", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    t.setA(drop("o1")); // A sent it
    await t.pass();
    expect(t.b()).toEqual([]);
    t.setB(add("b1"));
    await t.pass();
    expect(ids(t.device()!)).toEqual(["b1"]);
    expect(ids(t.a())).toEqual(["b1"]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("crossed writes: A removes the sent op while B adds one, B's write before A's event came — neither is undone", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    hold = true; // the events are late
    t.setA(drop("o1"));
    await t.pass();
    t.setB(add("b1"));
    await t.pass();
    hold = false;
    for (const f of late.splice(0)) f();
    await t.pass();
    await t.pass();
    expect(ids(t.device()!)).toEqual(["b1"]);
    expect(ids(t.a())).toEqual(["b1"]);
    expect(ids(t.b())).toEqual(["b1"]);
    t.close();
  });

  it("default `changed` (any field): a record changed in B while A removed it stays", async () => {
    const t = await twoWindows([{ id: "o1", tries: 0 }]);
    t.setB((l) => l.map((x) => (x.id === "o1" ? { ...x, tries: 9 } : x)));
    t.setA(drop("o1"));
    await t.pass();
    await t.pass();
    expect(t.device()).toEqual([{ id: "o1", tries: 9 }]);
    expect(t.a()).toEqual([{ id: "o1", tries: 9 }]);
    t.close();
  });

  it("С5 the key removed by the other window (a wipe): this window drops it, its ref too, and writes nothing of it back", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    storage.delete(KEY);
    for (const w of wins) for (const f of [...w.listeners]) f({ key: KEY, newValue: null, storageArea: area });
    await t.pass();
    expect(t.a()).toEqual([]);
    expect(t.refs.a).toEqual([]);
    expect(storage.has(KEY)).toBe(false);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("sync: the other window's op lands in the caller's ref at once — a whole value set from the ref afterwards keeps it", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    t.setB(add("b1"));
    await t.pass();
    expect(ids(t.refs.a)).toEqual(["b1", "o1"]);
    // the store's way: the ref changed, then the whole value set from it (before: B's op was dropped by such a write)
    t.refs.a = t.refs.a.filter((x) => x.id !== "o1");
    t.setA(() => t.refs.a);
    await t.pass();
    expect(ids(t.device()!)).toEqual(["b1"]);
    expect(ids(t.b())).toEqual(["b1"]);
    t.close();
  });

  it("pull: what the other window wrote is taken now, before its event comes; commit: written now, settled when on the device", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    hold = true;
    t.setB(add("b1"));
    await t.pass();
    expect(ids(t.refs.a)).toEqual(["o1"]); // its event is late
    t.tabsA().pull();
    expect(ids(t.refs.a)).toEqual(["b1", "o1"]);
    const p = t.tabsA().commit(t.refs.a.filter((x) => x.id !== "o1"));
    await p;
    expect(ids(t.device()!)).toEqual(["b1"]); // on the device before the lock would go
    hold = false;
    for (const f of late.splice(0)) f();
    await t.pass();
    await t.pass();
    expect(ids(t.a())).toEqual(["b1"]);
    expect(ids(t.b())).toEqual(["b1"]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("a broken record (not JSON) written there is never merged: this window keeps its own", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    storage.set(KEY, "{broken");
    for (const w of wins) for (const f of [...w.listeners]) f({ key: KEY, newValue: "{broken", storageArea: area });
    await t.pass();
    expect(ids(t.a())).toEqual(["o1"]);
    expect(ids(t.refs.a)).toEqual(["o1"]);
    t.close();
  });

  it("without `shared` (as before #4367): the other window's op is not taken in", async () => {
    const t = await twoWindows([], { shared: false });
    t.setB(add("b1"));
    await t.pass();
    expect(t.a()).toEqual([]);
    expect(t.refs.a).toEqual([]);
    t.close();
  });

  it("old data reads as before (rule 16): an outbox written by an older build loads whole", async () => {
    const t = await twoWindows([{ id: "o1", tries: 2 }, { id: "o2" }]);
    expect(t.a()).toEqual([{ id: "o1", tries: 2 }, { id: "o2" }]);
    expect(t.b()).toEqual([{ id: "o1", tries: 2 }, { id: "o2" }]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("`changed` (the outbox: the op itself): removed in B while A noted a try on it — stays removed, in both directions", async () => {
    const opOnly = (b: unknown, m: unknown) => JSON.stringify({ ...(b as Op), tries: 0 }) !== JSON.stringify({ ...(m as Op), tries: 0 });
    const t = await twoWindows([{ id: "o1", tries: 0 }, { id: "o2", tries: 0 }], { shared: true, changed: opOnly });
    t.setB(drop("o1")); // taken back in B
    t.setA((l) => l.map((x) => (x.id === "o1" ? { ...x, tries: 1 } : x))); // a refusal noted in A at the same time
    await t.pass();
    await t.pass();
    expect(ids(t.device()!)).toEqual(["o2"]);
    expect(ids(t.a())).toEqual(["o2"]);
    expect(ids(t.b())).toEqual(["o2"]);
    expect(await t.quiet()).toBe(0);
    t.close();
  });

  it("`changed` (the outbox): a newer full write folded into the op in B while A sent the old one — stays, to be sent", async () => {
    const opOnly = (b: unknown, m: unknown) => (b as Op).op !== (m as Op).op;
    const t = await twoWindows([{ id: "o1", op: "v1" }], { shared: true, changed: opOnly });
    t.setB((l) => l.map((x) => (x.id === "o1" ? { ...x, op: "v2" } : x)));
    t.setA(drop("o1"));
    await t.pass();
    await t.pass();
    expect(t.device()).toEqual([{ id: "o1", op: "v2" }]);
    expect(t.a()).toEqual([{ id: "o1", op: "v2" }]);
    t.close();
  });

  it("commit of what the state holds already writes nothing (each send round commits — no write each 1.5 s, review Ж2)", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    const n = writes;
    await t.tabsA().commit(t.a());
    await t.tabsA().commit([...t.a()]);
    await t.pass();
    expect(writes - n).toBe(0);
    t.close();
  });

  it("commit after the key was removed by the other window: nothing written back (review М2)", async () => {
    const t = await twoWindows([{ id: "o1" }]);
    storage.delete(KEY);
    for (const w of wins) for (const f of [...w.listeners]) f({ key: KEY, newValue: null, storageArea: area });
    await t.pass();
    await t.tabsA().commit([]);
    await t.pass();
    expect(storage.has(KEY)).toBe(false);
    t.close();
  });
});

