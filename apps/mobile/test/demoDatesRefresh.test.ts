/**
 * unit:demoDatesRefresh — #4680: the demo is seeded once and its dates grew old (a lead «waiting 27 days», last month's visits
 * «did not happen»). Opened on a later day, the records the person has not touched get today's dates; changed, new and deleted
 * ones stay as the person left them. Red before. Harness as test/demoKeepStore.test.ts.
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
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((a) => (resolve = a));
  return { promise, resolve };
};
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<void> }[] };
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
  applyOp: (op: { k: string }) => {
    const d = deferred<void>();
    server.sends.push({ op: op as { k: string } & Record<string, unknown>, d });
    return d.promise;
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import { demoToday } from "../src/features/zone";

type Value = { db: DB; mode: string };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

const DAY = 86_400_000;
/** the demo seeded `days` ago, as it lies on the phone */
function oldDemo(days: number, lang: "en" | "ru" = "en"): DB {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() - days * DAY);
  const db = makeSeed(lang);
  vi.useRealTimers();
  return db;
}
/** the app opened on this record: waits until the lead the person has not touched is fresh (or gives up) */
async function open(db: DB): Promise<DB> {
  storage.set("octo.db.v5", JSON.stringify({ day: "2026-11-01", db }));
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  const fresh = () => r.out && Date.now() - Date.parse(valueOf(r).db.leads.find((l) => l.id === "l2")!.receivedAt) < DAY;
  for (let i = 0; i < 40 && !fresh(); i++) {
    await settle();
    await new Promise((res) => setTimeout(res, 20));
  }
  return valueOf(r).db;
}
const minutesSince = (iso: string) => Math.round((Date.now() - Date.parse(iso)) / 60_000);

describe("unit:demoDatesRefresh — #4680", () => {
  for (const lang of ["en", "ru"] as const) {
    it(`a demo of 30 days ago (${lang}) opens as of today: the lead waits minutes, the visits are today and ahead`, async () => {
      const db = await open(oldDemo(30, lang));
      expect(minutesSince(db.leads.find((l) => l.id === "l2")!.receivedAt)).toBe(22);
      expect(demoToday(Date.parse(db.visits.find((v) => v.id === "v1")!.start))).toBe(demoToday());
      expect(Date.parse(db.visits.find((v) => v.id === "v7")!.start)).toBeGreaterThan(Date.now());
      expect(Date.now() - Date.parse(db.estimates.find((e) => e.id === "e2")!.sentAt!)).toBeLessThan(4 * DAY);
    });
  }

  it("what the person changed, added or deleted stays; the rest is fresh — also on the next day after", async () => {
    const old = oldDemo(30);
    const moved = "2026-10-05T17:00:00.000Z";
    const db: DB = {
      ...old,
      visits: old.visits.map((v) => (v.id === "v2" ? { ...v, start: moved } : v)),
      leads: [...old.leads.filter((l) => l.id !== "l4").map((l) => (l.id === "l1" ? { ...l, name: "My renamed lead" } : l)), { ...old.leads[0]!, id: "l-mine" }],
    };
    const got = await open(db);
    expect(got.visits.find((v) => v.id === "v2")!.start).toBe(moved);
    expect(got.leads.find((l) => l.id === "l1")!.receivedAt).toBe(old.leads[0]!.receivedAt);
    expect(got.leads.find((l) => l.id === "l-mine")!.receivedAt).toBe(old.leads[0]!.receivedAt);
    expect(got.leads.some((l) => l.id === "l4")).toBe(false);
    expect(minutesSince(got.leads.find((l) => l.id === "l2")!.receivedAt)).toBe(22);
    // the phone keeps the fresh copy: the next open counts from it, not from the first seed
    const kept = () => minutesSince((JSON.parse(storage.get("octo.db.v5")!) as { db: DB }).db.leads.find((l) => l.id === "l2")!.receivedAt);
    for (let i = 0; i < 60 && kept() !== 22; i++) await new Promise((res) => setTimeout(res, 20));
    expect(kept()).toBe(22);
  });

  it("a renamed checklist template does not keep the visits old; a changed invoice keeps its payment's date", async () => {
    const old = oldDemo(30, "ru");
    const db: DB = {
      ...old,
      checklistTemplates: old.checklistTemplates!.map((t) => ({ ...t, name: "Мой список" })),
      invoices: old.invoices.map((i) => (i.id === "i3" ? { ...i, title: "My title" } : i)),
    };
    const got = await open(db);
    expect(demoToday(Date.parse(got.visits.find((v) => v.id === "v1")!.start))).toBe(demoToday());
    expect(got.payments.find((p) => p.id === "pay3")!.at).toBe(old.payments.find((p) => p.id === "pay3")!.at);
    expect(Date.now() - Date.parse(got.payments.find((p) => p.id === "pay4")!.at)).toBeLessThan(DAY);
  });

  it("a demo of today is not rewritten", async () => {
    const seed = makeSeed();
    const got = await open(seed);
    expect(got.leads.map((l) => l.receivedAt)).toEqual(seed.leads.map((l) => l.receivedAt));
  });
});
