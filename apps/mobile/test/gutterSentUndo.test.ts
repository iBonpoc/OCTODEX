/**
 * unit:gutterSentUndo — #4490 (из #4486/#4472, правило 15): выход с холста добавляет замер в ОТПРАВЛЕННУЮ смету лида (#3048 А) и
 * показывает тост «Замер добавлен в смету № … · Вернуть» (`r.undo`). «Вернуть» через настоящий стор (офлайн и с сетью) возвращает
 * и строки сметы, и её статус: «отправлена», та же отметка отправки, не «Изменена после отправки». Обвязка — как test/gutterDeleteMeasurement.test.ts.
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
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null, accessDenied: undefined as undefined | (() => void), membershipStamp: undefined as number | undefined };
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
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate } from "../src/data/types";
import type { ModuleEstimateStore, ModuleStore } from "../src/modules/registry";

type Value = {
  db: DB;
  setOnline: (v: boolean) => number;
  saveCatalogItem: (it: CatalogItem) => () => void;
  saveGroupPrice: (itemId: string, v: { priceCents: number; placeholder?: boolean; costCents?: number; vendorTaxBps?: number; markupBps?: number }) => () => void;
  rejectedOps: { labelKey?: string; kind?: string; href?: string; groupPrice?: { group: string; mineCents: number } }[];
  moduleOp: ModuleStore["moduleOp"];
  undoTogether: NonNullable<ModuleStore["undoTogether"]>;
  saveEstimate: ModuleEstimateStore["saveEstimate"];
  queue: { id: string; label: string }[];
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const signIn = (userId: string, companyId: string, role = "owner") => Object.assign(auth, { session: {}, userId, company: { companyId, role, companyName: "Co" } });
const signOut = () => Object.assign(auth, { session: null, userId: null, company: null, accessDenied: undefined, membershipStamp: undefined });
let root: Root<P> | null = null;
beforeEach(() => {
  storage.clear();
  rpcError.next = null;
  server.loads.length = 0;
  server.sends.length = 0;
  rpcCalls.length = 0;
  signOut();
});
afterEach(() => {
  root?.unmount();
  root = null;
});

import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { makeEstimate, ofMeasurement, type MakeResult } from "../src/modules/gutters/estimateLink";
import { putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { sampleJob } from "../src/modules/gutters/prices";
import { changedAfterSend, estimateView } from "../src/features/estimateStatus";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";

const SENT_AT = "2026-12-10T18:00:00.000Z";
const parts = computeGutterParts(sampleJob({})).parts;
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;

/** a lead with its sent estimate (one line of its own), the measurement of that lead — no estimate of its own */
async function startSent() {
  signIn("u1", "c1", "owner");
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const seed = makeSeed();
  const lead = seed.leads[0]!;
  const e0 = seed.estimates.find((e) => e.doc?.options?.[0]?.lines?.length)!;
  const est: Estimate = { ...e0, id: "e-4490", status: "sent", sentAt: SENT_AT, lastSentAt: undefined, leadId: lead.id, doc: { ...e0.doc!, savedAt: "2026-12-10T17:00:00.000Z" } };
  const m: MeasurementRow = { id: "m-4490", label: null, status: "draft", propertyId: null, leadId: lead.id };
  const moduleData = withGutterData({ ...seed, moduleData: { ...(seed.moduleData ?? {}), gutters: { measurements: [], elements: [], revisions: [] } } } as DB, putMeasurement(m)).moduleData;
  server.loads.splice(0).forEach((d) => d.resolve({
    ...seed,
    // only this estimate on the lead: the measurement joins it (estimateTarget «join»)
    estimates: [...seed.estimates.filter((e) => e.leadId !== lead.id), est],
    moduleData,
    company: { ...seed.company, modules: { ...(seed.company?.modules ?? {}), gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00.000Z", settings: {}, rowVersion: 1 } } },
  }));
  await settle();
  return { v: () => valueOf(r), m };
}
const input = (m: MeasurementRow) => ({ m, elements: [], parts, catalog: [] as CatalogItem[], name, fallbackTitle: "Gutters", section: "Gutters" });
const ok = (r: MakeResult) => {
  if (!r.ok) throw new Error(`not made: ${r.reason}`);
  return r;
};
const theEstimate = (db: DB) => db.estimates.find((e) => e.id === "e-4490")!;

describe("unit:gutterSentUndo — #4490: «Вернуть» после входа замера в отправленную смету лида", () => {
  for (const online of [false, true]) {
    it(`${online ? "с сетью" : "без сети"}: вход меняет смету («Изменена после отправки»), «Вернуть» — строки, статус «отправлена» и отметка отправки как были`, async () => {
      const { v, m } = await startSent();
      if (!online) {
        v().setOnline(false);
        await settle();
      }
      const before = theEstimate(v().db);
      expect(before.status).toBe("sent");
      expect(changedAfterSend(before)).toBe(false);

      const r = ok(makeEstimate(v() as unknown as Parameters<typeof makeEstimate>[0], input(m)));
      await settle();
      expect(r).toMatchObject({ estimateId: "e-4490", joined: true });
      const joined = theEstimate(v().db);
      expect(joined.doc!.options[0]!.lines.some((l) => ofMeasurement(l, m.id))).toBe(true);
      expect(changedAfterSend(joined)).toBe(true);
      expect(estimateView(joined).l).toBe("oc.est.changedAfterSend");

      r.undo();
      await settle();
      const back = theEstimate(v().db);
      expect(back.doc!.options[0]!.lines.some((l) => ofMeasurement(l, m.id))).toBe(false);
      expect(back.doc!.options[0]!.lines.map((l) => l.id)).toEqual(before.doc!.options[0]!.lines.map((l) => l.id));
      expect([back.status, back.sentAt, back.lastSentAt]).toEqual(["sent", SENT_AT, undefined]);
      expect(changedAfterSend(back)).toBe(false);
      expect(estimateView(back).l).toBe(estimateView(before).l);
      expect(back.totalCents).toBe(before.totalCents);
    });
  }
});
