/**
 * unit:techCacheStore — #5146: the prices the office's records had on a technician's phone before the update leave the phone at the first
 * start, without the network: neither shown nor kept on the device (data/techCache.ts); what waits to be sent stays and goes as it was.
 * An office person's copy is not touched. Store harness — as in test/estimateTemplateStore.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcCalls: { kind: "rpc" | "from"; name: string; args?: unknown }[] = [];
const rpcError = { next: null as null | { message: string; code?: string; hint?: string } };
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
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (t: string) => { rpcCalls.push({ kind: "from", name: t }); throw new Error("no direct table write"); },
    rpc: (name: string, args: unknown) => { rpcCalls.push({ kind: "rpc", name, args }); return Promise.resolve({ data: null, error: rpcError.next }); },
  },
}));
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
  /** one module's row read again after a settings conflict (review #374 №1) */
  moduleReads: [] as { key: string; d: Deferred<unknown> }[],
};
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => {
    const d = deferred<unknown>();
    server.loads.push(d);
    return d.promise;
  },
  loadCompanyModule: (_c: string, key: string) => {
    const d = deferred<unknown>();
    server.moduleReads.push({ key, d });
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
import { StoreProvider } from "../src/data/store";
import { cloudCacheKey } from "../src/data/cacheKey";
import { OUTBOX_KEY } from "../src/data/outboxOwner";
import { makeSeed } from "../src/data/seed";
import { TECH_PRICES } from "../src/data/techCache";
import type { DB } from "../src/data/types";
import { visitDueCents, withVisitDues } from "../src/features/visitDue";

type Value = { db: DB; setOnline: (v: boolean) => number; deleteChangeOrder: (id: string) => () => void;
  payVisit: (id: string, m: "cash") => () => void; payDeposit: (id: string, m: "cash") => () => void; approveChangeOrder: (id: string, m: "on_site", svg?: string) => { ok: boolean } };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const ME = "u1";
const key = cloudCacheKey("c1", ME);
const signIn = (role: string) => Object.assign(auth, { session: {}, userId: ME, company: { companyId: "c1", role, companyName: "Co" } });
let root: Root<P> | null = null;
beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  rpcCalls.length = 0;
});
afterEach(() => {
  root?.unmount();
  root = null;
  Object.assign(auth, { session: null, userId: null, company: null });
});

/** a phone of the version before: the office's estimate with its prices, a change order of his own waiting in the queue */
const waiting = { id: "op-1", at: 1, userId: ME, companyId: "c1", op: { k: "co.save", id: "co-1", jobId: "j2", lines: [{ id: "a", name: "Mine", quantity: "1", unitPriceCents: 4321 }], expectedCents: 4321 } };
const seedOld = (role: string) => {
  const db = makeSeed();
  const est = db.estimates.find((e) => e.doc && e.status === "approved")!;
  storage.set(key, JSON.stringify({ day: "cloud", role, db: { ...db, me: ME, estimates: [{ ...est, createdBy: "u-office" }] } }));
  storage.set(OUTBOX_KEY, JSON.stringify([waiting]));
  return est;
};
const kept = () => JSON.parse(storage.get(key)!).db as DB;

describe("unit:techCacheStore (#5146)", () => {
  it("a technician: cleaned on the device before any read; the queue is as it was", async () => {
    const est = seedOld("tech");
    expect(est.totalCents).toBeGreaterThan(0);
    signIn("tech");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await vi.waitFor(() => expect(kept().techPrices).toBeGreaterThan(0));
    // no read has landed (none of them is answered here): the copy is clean by itself
    for (const d of [valueOf(r).db, kept()]) {
      expect(d.estimates[0]).toMatchObject({ id: est.id, pricesHidden: true, totalCents: 0 });
      expect(d.estimates[0]!.doc!.options.flatMap((o) => o.lines).every((l) => l.unitPriceCents === 0)).toBe(true);
      expect((d.jobLines ?? []).every((l) => l.priceHidden)).toBe(true);
    }
    // sent as it was made: the queue holds it, or it is on its way
    const inQueue = (JSON.parse(storage.get(OUTBOX_KEY) ?? "[]") as { op: unknown }[]).map((x) => x.op);
    expect([...inQueue, ...server.sends.map((x) => x.op)]).toContainEqual(waiting.op);
  });

  it("the read that lands after the cleaning is kept, not written over by the clean copy", async () => {
    seedOld("tech");
    signIn("tech");
    storage.delete(OUTBOX_KEY);
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(server.loads.length).toBeGreaterThan(0);
    const fresh = { ...makeSeed(), me: ME, techPrices: TECH_PRICES, estimates: [{ ...makeSeed().estimates[0]!, id: "e-read", createdBy: ME }] };
    fresh.members = [{ ...fresh.members[0]!, id: ME, roles: ["tech"] }];
    server.loads.splice(0).forEach((d) => d.resolve(fresh));
    await settle();
    await vi.waitFor(() => expect(kept().estimates.map((e) => e.id)).toEqual(["e-read"]));
    expect(valueOf(r).db.estimates.map((e) => e.id)).toEqual(["e-read"]);
  });

  it("an office person made a technician while the app runs: cleaned at once; made office again — the copy is not touched", async () => {
    const est = seedOld("office");
    signIn("office");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).db.estimates[0]).toMatchObject({ totalCents: est.totalCents });
    signIn("tech");
    r.render();
    await settle();
    expect(valueOf(r).db.estimates[0]).toMatchObject({ pricesHidden: true, totalCents: 0 });
    await vi.waitFor(() => expect(kept().estimates[0]).toMatchObject({ pricesHidden: true, totalCents: 0 }));
    const was = JSON.stringify(kept().estimates);
    signIn("office");
    r.render();
    await settle();
    expect(JSON.stringify(kept().estimates)).toBe(was);
  });

  it("a draft of extra work that is not his: «Удалить» does nothing and queues nothing; his own goes to the queue", async () => {
    signIn("tech");
    const db = { ...makeSeed(), me: ME, techPrices: TECH_PRICES };
    const co = (id: string, more: object) => ({ id, jobId: "j2", status: "draft" as const, lines: [], amountCents: 100, taxCents: 0, ...more });
    storage.set(key, JSON.stringify({ day: "cloud", role: "tech", db: { ...db, changeOrders: [co("co-office", { priceHidden: true }), co("co-mine", {})],
      visits: db.visits.map((v) => (v.jobId === "j2" ? { ...v, start: new Date().toISOString(), assigneeIds: [ME], techId: ME } : v)) } }));
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    valueOf(r).deleteChangeOrder("co-office");
    await settle();
    expect(valueOf(r).db.changeOrders!.map((c) => c.id)).toEqual(["co-office", "co-mine"]);
    valueOf(r).deleteChangeOrder("co-mine");
    await settle();
    expect(valueOf(r).db.changeOrders!.map((c) => c.id)).toEqual(["co-office"]);
    const ops = [...(JSON.parse(storage.get(OUTBOX_KEY) ?? "[]") as { op: { k: string; id: string } }[]).map((x) => x.op), ...server.sends.map((x) => x.op as { k: string; id: string })];
    expect(ops.filter((o) => o.k === "co.delete").every((o) => o.id === "co-mine")).toBe(true);
    expect(ops.some((o) => o.k === "co.delete")).toBe(true);
  });

  /** the store of a technician whose jobs and invoices came without sums (public.tech_jobs, tech_invoices, visit_dues) */
  const openHidden = async (more: (d: DB) => Partial<DB> = () => ({}), rest = 70000) => {
    signIn("tech");
    const seed = makeSeed();
    const d: DB = { ...seed, me: ME, techPrices: TECH_PRICES, pendingPayments: [], jobs: seed.jobs.filter((j) => j.id === "j2").map((j) => ({ ...j, amountCents: 0, amountHidden: true })),
      invoices: [{ id: "dep", customerId: "c2", jobId: "j2", kind: "deposit", totalCents: 0, paidCents: 0, dueDate: "2999-01-01", amountHidden: true, payState: "partial" }],
      visits: seed.visits.filter((v) => v.jobId === "j2").map((v) => ({ ...v, start: new Date().toISOString(), assigneeIds: [ME], techId: ME, step: "signed" as const })) };
    const db = withVisitDues(d, [{ job_id: "j2", invoice_id: "dep", amount_cents: 5000 }, { job_id: "j2", invoice_id: null, amount_cents: rest }]);
    storage.set(key, JSON.stringify({ day: "cloud", role: "tech", db: { ...db, ...more(db) } }));
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    return r;
  };
  const sentOps = () => [...(JSON.parse(storage.get(OUTBOX_KEY) ?? "[]") as { op: Record<string, unknown> }[]).map((x) => x.op), ...server.sends.map((x) => x.op as Record<string, unknown>)];

  it("the money of a visit whose job has no sum here: the server's sum by its parts, then nothing is left", async () => {
    const r = await openHidden();
    const v = valueOf(r).db.visits[0]!;
    expect(visitDueCents(valueOf(r).db, v)).toBe(75000);
    valueOf(r).payVisit(v.id, "cash");
    await settle();
    const op = sentOps().find((o) => o.k === "visit.pay")!;
    expect(op).toMatchObject({ amountCents: 75000, parts: [{ invoiceId: "dep", amountCents: 5000 }, { amountCents: 70000 }] });
    const d = valueOf(r).db;
    expect(d.visits[0]).toMatchObject({ step: "paid", payment: { amountCents: 75000 } });
    expect(visitDueCents(d, d.visits[0]!)).toBe(0);
  });

  it("a minus the client signs, larger than what is left to take: not refused here (the server knows the job's sum), nothing is left", async () => {
    const co = (amountCents: number) => ({ id: "co", jobId: "j2", status: "draft" as const, lines: [], amountCents, taxCents: 0, priceHidden: true as const });
    const r = await openHidden(() => ({ changeOrders: [co(-90000)] }));
    expect(valueOf(r).approveChangeOrder("co", "on_site", "<svg/>").ok).toBe(true);
    await settle();
    expect(valueOf(r).db.jobs[0]).toMatchObject({ amountCents: 0, amountHidden: true });
    expect(sentOps().some((o) => o.k === "co.approve" && o.expectedCents === -90000)).toBe(true);
  });

  it("the deposit of an estimate whose job he does not see: the job made here has no sum of its own, never «$0»", async () => {
    const r = await openHidden((d) => ({ estimates: [{ ...d.estimates.find((e) => e.doc)!, id: "e-dep", createdBy: "u-office", status: "approved", pricesHidden: true, totalCents: 0, depositCents: 4500, depositPaidAt: undefined }] }));
    valueOf(r).payDeposit("e-dep", "cash");
    await settle();
    expect(valueOf(r).db.jobs.find((j) => j.estimateId === "e-dep")).toMatchObject({ amountHidden: true, amountCents: 4500 });
    expect(sentOps().some((o) => o.k === "estimate.deposit" && o.depositCents === 4500)).toBe(true);
  });

  it("the office: the copy is as it was", async () => {
    const est = seedOld("office");
    signIn("office");
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(valueOf(r).db.estimates[0]).toMatchObject({ totalCents: est.totalCents });
    expect(valueOf(r).db.techPrices).toBeUndefined();
    expect(kept().estimates[0]).toMatchObject({ totalCents: est.totalCents });
  });
});
