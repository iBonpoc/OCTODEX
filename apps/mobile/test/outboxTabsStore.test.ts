/**
 * #4367 (К1): two windows of the web app (two tabs, a tab and the home-screen app) — each its own copy of the app and of
 * StoreProvider, one device storage and one lock manager between them, as the browser has them. The outbox is merged by
 * id between the windows (persist.ts `shared`) and sent by one window at a time (sendLock.ts, Web Locks `ifAvailable`).
 * Before: each window wrote its whole outbox — an op made in one window without the network was wiped by the other's
 * next write; and with the merge alone both windows would send the same op (an insert, an RPC twice).
 * React's hooks run on test/support/miniReact.ts; the server (repo, ops) and the sign-in are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Ev = { key: string | null; newValue: string | null; storageArea?: unknown };
type Listener = (e: Ev) => void;
const storage = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
// the browser's localStorage of the site (the mark of a send is written to it directly — no event needed here)
const area = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
let writes = 0;
/** the windows whose writes of the outbox the device refuses (full storage) */
const refuseOutbox = new Set<number>();
/** the longest queue the device takes */
let queueRoom = Infinity;
/** writes asked for, refused ones too */
let attempts = 0;
/** …and of the list of refused changes */
const refuseCards = new Set<number>();

/** the browser's lock manager of the site: one holder of a name; `ifAvailable` — null at once when it is held */
const held = new Set<string>();
const locks = {
  request: async (name: string, opts: { ifAvailable?: boolean }, cb: (lock: unknown) => Promise<unknown>) => {
    if (held.has(name)) {
      if (opts.ifAvailable) return cb(null);
      throw new Error("the stand-in waits for no lock");
    }
    held.add(name);
    try {
      return await cb({ name });
    } finally {
      held.delete(name); // the browser lets it go when the callback ends, thrown or not
    }
  },
};
Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true, writable: true });

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
/** one server for both windows */
const server = { sends: [] as { op: { k: string; id?: string }; win: number; d: Deferred<void> }[], loads: 0, held: null as null | { win: number; d: Deferred<unknown> }[] };
const auth = { ready: true, session: {} as object | null, userId: "u1" as string | null, company: { companyId: "c1", role: "owner", companyName: "Co" } as object | null };

type Value = { db: { company?: { name: string } | null }; queue: { id: string }[]; mode: string; saveCompany: (p: object) => unknown; setOnline: (v: boolean) => number; discardOp: (id: string) => boolean };
type P = { children: null };
interface Win {
  n: number;
  listeners: Set<Listener>;
  root: { out: unknown; unmount: () => void };
  settle: () => Promise<void>;
}
const wins: Win[] = [];
const valueOf = (w: Win) => (w.root.out as { props: { value: Value } }).props.value;

/** a new window: a fresh copy of the app's modules; its writes wake the OTHER windows, only when the value changed */
async function openWindow(): Promise<Win> {
  const n = wins.length;
  vi.resetModules();
  const listeners = new Set<Listener>();
  vi.doMock("react", () => import("./support/miniReact"));
  vi.doMock("react/jsx-runtime", () => import("./support/miniReact"));
  vi.doMock("react/jsx-dev-runtime", () => import("./support/miniReact"));
  vi.doMock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
  vi.doMock("@react-native-async-storage/async-storage", () => ({
    default: {
      getItem: async (k: string) => storage.get(k) ?? null,
      setItem: async (k: string, v: string) => {
        attempts++;
        if ((k === "octo.outbox.v1" && (refuseOutbox.has(n) || v.length > queueRoom)) || (k === "octo.cloud.v1.rejected" && refuseCards.has(n))) throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
        writes++;
        const was = storage.get(k);
        storage.set(k, v);
        if (was === v) return;
        for (const w of wins) if (w.listeners !== listeners) for (const f of [...w.listeners]) queueMicrotask(() => f({ key: k, newValue: v, storageArea: area }));
      },
      getAllKeys: async () => [...storage.keys()],
      multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
      removeItem: async (k: string) => void storage.delete(k),
    },
  }));
  vi.doMock("@/cloud/client", () => ({ supabase: {} }));
  vi.doMock("@/cloud/auth", () => ({ useAuth: () => auth }));
  vi.doMock("@/cloud/repo", async () => ({
    ...(await vi.importActual<object>("../src/cloud/repo")),
    loadCompanyDB: async () => {
      server.loads++;
      if (server.held) {
        const d = deferred<unknown>();
        server.held.push({ win: n, d });
        return d.promise;
      }
      await new Promise((r) => setTimeout(r, 50));
      return (await import("../src/data/seed")).makeSeed();
    },
  }));
  vi.doMock("@/cloud/ops", async () => ({
    ...(await vi.importActual<object>("../src/cloud/ops")),
    applyOp: (op: { k: string }) => {
      const d = deferred<void>();
      server.sends.push({ op, win: n, d });
      return d.promise;
    },
    renewSession: async () => {},
    sendVisitPoint: () => new Promise(() => {}),
  }));
  vi.doMock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
  vi.doMock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
  vi.doMock("@/data/outboxRetry", async () => ({ ...(await vi.importActual<object>("../src/data/outboxRetry")), backoffMs: () => 0 }));
  g.localStorage = area;
  g.addEventListener = (t: string, f: Listener) => t === "storage" && listeners.add(f);
  g.removeEventListener = (t: string, f: Listener) => t === "storage" && listeners.delete(f);
  const mini = await import("./support/miniReact");
  const { StoreProvider } = await import("../src/data/store");
  (await import("../src/data/sendLock")).resetSendLock();
  const root = mini.render(StoreProvider as (p: P) => unknown, { children: null });
  const w: Win = { n, listeners, root, settle: mini.settle };
  wins.push(w);
  return w;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settleAll = async () => {
  for (const w of wins) await w.settle();
};
/** time for the outbox tick (1.5 s), writes and events */
const tick = async (ms = 1700) => {
  await wait(ms);
  await settleAll();
  await wait(50);
  await settleAll();
};
const device = () => JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { id: string; op: { k: string } }[];
const op = (id: string) => ({ id, op: { k: "lead.update", id: `l-${id}`, cols: { notes: id } }, at: new Date(Date.now() - 60_000).toISOString(), tries: 0, owner: { userId: "u1", companyId: "c1" } });

beforeEach(() => {
  storage.clear();
  held.clear();
  refuseOutbox.clear();
  refuseCards.clear();
  queueRoom = Infinity;
  server.sends.length = 0;
  server.loads = 0;
  server.held = null;
  writes = 0;
});
afterEach(async () => {
  // a send nobody answered keeps its mark fresh every 30 s (keepMarked) — into the tests after it: answered here
  for (const x of server.sends) x.d.resolve();
  await wait(50);
  for (const w of wins) w.root.unmount();
  wins.length = 0;
});

describe("unit:outboxTabsStore — two windows, one outbox (#4367)", () => {
  it("С1: one op, two windows online — sent once; gone from both windows and the device", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1); // one window holds the lock; the other skips this round
    server.sends[0]!.d.resolve();
    await tick();
    await tick();
    expect(server.sends).toHaveLength(1); // never again, from either window
    expect(device()).toEqual([]);
    expect(valueOf(A).queue).toEqual([]);
    expect(valueOf(B).queue).toEqual([]);
  });

  it("С2: an op made in the window without the network is not wiped by the other window's write", { timeout: 20_000 }, async () => {
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    await tick(300);
    valueOf(A).setOnline(false);
    valueOf(B).setOnline(false);
    await settleAll();
    valueOf(A).saveCompany({ name: "From A" });
    await tick(300);
    valueOf(B).saveCompany({ phone: "555-0100" }); // B made it after hearing A (in turn)
    await tick(300);
    valueOf(A).saveCompany({ email: "a@example.com" }); // and A again: both windows write the whole outbox
    await tick(300);
    expect(device()).toHaveLength(3);
    expect(valueOf(A).queue).toHaveLength(3);
    expect(valueOf(B).queue).toHaveLength(3);
    expect(server.sends).toHaveLength(0);
    // the network is back in B only: B sends all three, each once; A never sends
    valueOf(B).setOnline(true);
    for (let i = 0; i < 3; i++) {
      await tick(200);
      server.sends[i]?.d.resolve();
    }
    await tick();
    expect(server.sends.map((s) => s.win)).toEqual([1, 1, 1]);
    expect(device()).toEqual([]);
    expect(valueOf(A).queue).toEqual([]);
  });

  it("the lock held by another window: this round is skipped, the op is not lost — sent once the lock is free", { timeout: 20_000 }, async () => {
    held.add("octo.outbox.send"); // a third window sends now
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    const A = await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(0);
    expect(valueOf(A).queue).toHaveLength(1);
    held.delete("octo.outbox.send");
    await tick();
    expect(server.sends).toHaveLength(1);
    server.sends[0]!.d.resolve();
    await tick();
    expect(device()).toEqual([]);
  });

  it("a send that fails (no network): the lock is let go — the next round sends it again; still once at a time", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    await openWindow();
    await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    server.sends[0]!.d.reject(new TypeError("Failed to fetch"));
    await tick();
    // the lock was let go: the next round (either window) sends it again — one send at a time
    expect(server.sends.length).toBe(2);
    server.sends[1]!.d.resolve();
    await tick();
    await tick();
    expect(server.sends.length).toBe(2);
    expect(device()).toEqual([]);
  });

  it("an op made in the other window while this one sends: not dropped by the sender's write; sent once after", { timeout: 20_000 }, async () => {
    // the company's cache is there (a live op holds the reload)
    storage.set("octo.cloud.v1.c1.u1", JSON.stringify({ day: "cloud", db: (await import("../src/data/seed")).makeSeed() }));
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    const sender = wins[server.sends[0]!.win]!;
    const other = sender === A ? B : A;
    valueOf(other).saveCompany({ name: "Made meanwhile" });
    await tick(100);
    server.sends[0]!.d.resolve();
    await tick();
    expect(server.sends).toHaveLength(2);
    expect(server.sends[1]!.op.k).toBe("company.save");
    server.sends[1]!.d.resolve();
    await tick();
    await tick();
    expect(server.sends).toHaveLength(2);
    expect(device()).toEqual([]);
    expect(valueOf(A).queue).toEqual([]);
    expect(valueOf(B).queue).toEqual([]);
  });

  it("the writes go quiet once both windows hold the same outbox", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    await openWindow();
    await openWindow();
    await settleAll();
    await tick();
    server.sends[0]!.d.resolve();
    await tick();
    const before = writes;
    await tick();
    await tick();
    // the cache and the outbox are not written back and forth (the poll/refresh may write the cache once)
    expect(writes - before).toBeLessThanOrEqual(2);
  });

  it("«Убрать» in the other window of the op this window is sending: refused (it would reach the server); after the send it is gone (review №1)", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    const other = wins[server.sends[0]!.win] === A ? B : A;
    expect(valueOf(other).discardOp("o1")).toBe(false); // on its way in the sender's window
    expect(device().map((x) => x.id)).toEqual(["o1"]);
    server.sends[0]!.d.resolve();
    await tick();
    await tick();
    expect(server.sends).toHaveLength(1);
    expect(device()).toEqual([]);
    expect(valueOf(other).queue).toEqual([]);
  });

  it("a refused try in the sender does not bring back an op taken back in the other window before the send (review №1)", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1"), op("o2")]));
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    const sentId = (server.sends[0]!.op as { id: string }).id; // l-o1
    expect(sentId).toBe("l-o1");
    const other = wins[server.sends[0]!.win] === A ? B : A;
    expect(valueOf(other).discardOp("o2")).toBe(true); // not on its way: taken back
    await tick(100);
    // o1 refused (a try is noted on it): o2 never comes back with it
    server.sends[0]!.d.reject(Object.assign(new Error("new row violates row-level security policy"), { name: "PermanentError", status: 400, code: "23514" }));
    await tick();
    expect(device().map((x) => x.id)).not.toContain("o2");
    expect(valueOf(A).queue.map((x) => x.id)).not.toContain("o2");
    expect(valueOf(B).queue.map((x) => x.id)).not.toContain("o2");
    expect(server.sends.map((x) => (x.op as { id: string }).id)).not.toContain("l-o2");
  });

  it("the mark of a send left by a window closed mid-send: the next window to take the lock clears it and sends the op", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    storage.set("octo.outbox.sending.v1", JSON.stringify({ id: "o1", at: Date.now() }));
    await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    expect(JSON.parse(storage.get("octo.outbox.sending.v1")!).id).toBe("o1"); // its own mark now
    server.sends[0]!.d.resolve();
    await tick();
    expect(storage.has("octo.outbox.sending.v1")).toBe(false);
    expect(device()).toEqual([]);
  });

  it("#5387: a change refused in one window: one card in both windows and on the device, the queue empty, nothing sent again", { timeout: 30_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([{ ...op("a"), tries: 4 }]));
    const [w1, w2] = [await openWindow(), await openWindow()];
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    server.sends[0]!.d.reject(Object.assign(new Error("no"), { status: 400, code: "22023" }));
    for (let i = 0; i < 4; i++) await tick();
    const cards = (w: Win) => (valueOf(w) as unknown as { rejectedOps: { id: string }[] }).rejectedOps.map((x) => x.id);
    expect(cards(w1)).toHaveLength(1);
    expect(cards(w2)).toEqual(cards(w1));
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected")!)).toHaveLength(1);
    expect(device()).toEqual([]);
    expect(server.sends).toHaveLength(1);
    const quiet = writes;
    await tick();
    expect(writes).toBe(quiet);
  });
  it("#5387: a payment refused, and the device refuses every write of the queue: the other window does not send it", { timeout: 30_000 }, async () => {
    const pay = { ...op("p"), op: { k: "payment.record", id: "00000000-0000-4000-8000-000000000005", invoiceId: "00000000-0000-4000-8000-000000000006", customerId: "c", amountCents: 100, method: "cash" }, tries: 4 };
    storage.set("octo.outbox.v1", JSON.stringify([pay]));
    await openWindow();
    await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    refuseOutbox.add(server.sends[0]!.win);
    server.sends[0]!.d.reject(Object.assign(new Error("no"), { status: 400, code: "22023" }));
    for (let i = 0; i < 3; i++) await tick();
    expect(server.sends).toHaveLength(1);
  });
  it("#5387: the mark «sent» of a refused payment never takes its card out of the queue: room again — the card lands", { timeout: 30_000 }, async () => {
    const pay = { ...op("p"), op: { k: "payment.record", id: "00000000-0000-4000-8000-000000000005", invoiceId: "00000000-0000-4000-8000-000000000006", customerId: "c", amountCents: 100, method: "cash" }, tries: 4 };
    storage.set("octo.outbox.v1", JSON.stringify([pay, op("n")]));
    await openWindow();
    await settleAll();
    await tick();
    refuseOutbox.add(0);
    refuseCards.add(0);
    server.sends[0]!.d.reject(Object.assign(new Error("no"), { status: 400, code: "22023" }));
    await tick();
    expect(JSON.parse(storage.get("octo.outbox.sending.v1")!).sent).toContain("p");
    await tick();
    server.sends[1]!.d.resolve(); // the next round went: it is where what the mark names leaves the queue
    await tick();
    refuseOutbox.clear();
    refuseCards.clear();
    await tick(3300);
    await tick();
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toHaveLength(1);
    expect(device()).toEqual([]);
    expect(server.sends.map((x) => x.op.k)).toEqual(["payment.record", "lead.update"]);
  });
  it("#5387: a full device, no network, another change only in memory: the refused payment is held back in place, and the writes stay few", { timeout: 30_000 }, async () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const pay = { ...op("p"), op: { k: "payment.record", id: id(5), invoiceId: id(6), customerId: "c", amountCents: 100, method: "cash" }, tries: 4 };
    storage.set("octo.outbox.v1", JSON.stringify([pay]));
    const w = await openWindow();
    await settleAll();
    await tick();
    queueRoom = storage.get("octo.outbox.v1")!.length;
    refuseCards.add(0);
    (valueOf(w) as unknown as { addNote: (n: object) => void }).addNote({ subjectType: "customer", subjectId: id(7), body: "only in memory ".repeat(20), visibility: "team" });
    valueOf(w).setOnline(false);
    server.sends[0]!.d.reject(Object.assign(new Error("no"), { status: 400, code: "22023" }));
    await wait(300);
    await settleAll();
    expect(storage.get("octo.outbox.v1")).toContain("Payment.record");
    const from = attempts;
    await wait(1500);
    expect(attempts - from).toBeLessThan(20);
    queueRoom = Infinity;
    refuseCards.clear();
    await tick(3300);
    await tick();
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]")).toHaveLength(1);
    expect(device().map((x) => x.op.k)).toEqual(["note.add"]);
    expect(server.sends.filter((x) => x.op.k === "payment.record")).toHaveLength(1);
  });
  it("the sender's outbox write refused (full storage): the other window never sends the op again (review of #4422 №1)", { timeout: 20_000 }, async () => {
    storage.set("octo.outbox.v1", JSON.stringify([op("o1")]));
    await openWindow();
    await openWindow();
    await settleAll();
    await tick();
    expect(server.sends).toHaveLength(1);
    const s = server.sends[0]!.win;
    refuseOutbox.add(s); // the device is full for the sender's outbox
    server.sends[0]!.d.resolve();
    await tick(300);
    expect(device().map((x) => x.id)).toEqual(["o1"]); // its removal did not land
    expect(JSON.parse(storage.get("octo.outbox.sending.v1")!).sent).toEqual(["o1"]);
    wins[s]!.root.unmount(); // the sender's tab is closed
    await tick();
    await tick();
    expect(server.sends).toHaveLength(1); // never again
    expect(device()).toEqual([]); // the other window wrote it without o1
    expect(storage.has("octo.outbox.sending.v1")).toBe(false); // nothing owed now
  });
  it("#5509 (review №2): a stroke of this window sent by the OTHER one while this one reads the company: that read is not taken, it reads again", { timeout: 30_000 }, async () => {
    type M = { refresh: () => Promise<void>; moduleOp: (k: string, c: object) => unknown; db: { moduleData?: { gutters?: { elements?: { id: string }[] } } } };
    const { makeSeed } = await import("../src/data/seed");
    const E = "22222222-2222-4222-8222-222222222222";
    const company = (elements: { id: string }[] = []) => {
      const seed = makeSeed();
      return { ...seed, moduleData: { gutters: { measurements: [], elements, revisions: [] } }, company: { ...seed.company, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00.000Z", settings: {}, rowVersion: 1 } } } };
    };
    const cached = JSON.stringify({ day: "cloud", db: company() });
    storage.set("octo.cloud.v1.c1.u1", cached);
    server.held = [];
    const A = await openWindow();
    const B = await openWindow();
    await settleAll();
    for (const x of server.held.splice(0)) x.d.resolve(company());
    await settleAll();
    const a = () => valueOf(A) as unknown as M;
    const els = () => (a().db.moduleData?.gutters?.elements ?? []).map((e) => e.id);
    void a().refresh();
    await settleAll();
    const read = server.held.splice(0);
    expect(read.map((x) => x.win)).toEqual([A.n]);
    valueOf(A).setOnline(false); // the other window has the turn
    a().moduleOp("gutters", {
      kind: "element.save", payload: { e: { id: E, measurementId: "11111111-1111-4111-8111-111111111111", kind: "run" } }, now: true,
      apply: (d: { moduleData?: { gutters?: { elements: object[] } } }) => ({ ...d, moduleData: { ...d.moduleData, gutters: { ...d.moduleData!.gutters, elements: [{ id: E }] } } }),
    });
    await tick();
    expect(server.sends.map((x) => [x.win, x.op.k])).toEqual([[B.n, "module.op"]]);
    server.sends[0]!.d.resolve();
    await tick(300);
    expect(valueOf(A).queue).toEqual([]);
    expect(els()).toEqual([E]);
    valueOf(A).setOnline(true);
    server.held.length = 0;
    read[0]!.d.resolve(company()); // taken before the stroke
    await settleAll();
    expect(els()).toEqual([E]);
    const again = server.held.filter((x) => x.win === A.n);
    expect(again).toHaveLength(1);
    again[0]!.d.resolve(company([{ id: E }, { id: "33333333-3333-4333-8333-333333333333" }]));
    await settleAll();
    expect(els()).toHaveLength(2);
  });
});
