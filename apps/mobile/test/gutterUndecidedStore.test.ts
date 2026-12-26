/** unit:gutterUndecidedStore — #5314: what is not chosen, through the store (harness as test/gutterDeleteMeasurement.test.ts) */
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
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, PurchaseOrder } from "../src/data/types";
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
  sendEstimate: (id: string, token: string | undefined, seen: string) => () => void;
  approveEstimate: (id: string, a: object, seen: string) => () => void;
  signEstimate: (id: string, svg: string, seen?: string) => () => void;
  publishEstimateLink: (id: string, seen: string) => Promise<{ ok: boolean }>;
  makeJobOrders: (jobId: string) => { ids: string[]; made: number; reason?: string };
  syncJobDrafts: (jobId: string) => { ok: boolean; reason?: string };
  setJobMaterial: (jobId: string, what: { catalogItemId: string; variant?: { attr: string; value: string } }, d: { ownQty?: string; skipped?: boolean }) => { ok: boolean };
  jobOrderPlan: (jobId: string) => { rows: { key: string }[] };
  savePurchaseOrder: (o: PurchaseOrder, basket?: string[]) => () => boolean | undefined;
  sendPurchaseOrder: (id: string) => PurchaseOrder | null;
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

import { GUTTER_PARTS_VERSION, computeGutterParts } from "@octo/estimating-engine";
import gutters from "../src/modules/gutters/module";
import { gutterData } from "../src/modules/gutters/data";
import { addDownspout } from "../src/modules/gutters/canvas/edit";
import { toElements } from "../src/modules/gutters/canvas/model";
import { makeModuleStore, restoreStatus } from "../src/modules/gutters/canvas/moduleStore";
import { makeSaver } from "../src/modules/gutters/canvas/draftStore";
import { dsFor, runFor } from "../src/modules/gutters/canvas/toolDefaults";
import { answersToDefaults, chooseOpen, type MaterialAnswers } from "../src/modules/gutters/draw/materialAnswers";
import { countOfDrawing } from "../src/modules/gutters/drawingCount";
import { linesFromParts, resyncAll } from "../src/modules/gutters/estimate";
import { recountsNow } from "../src/modules/gutters/estimateLink";
import { chosenEstimate } from "../src/modules/gutters/purchase";
import { matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { choicesFor } from "../src/modules/gutters/settings";
import { jobMaterialNeeds } from "../src/features/purchaseOrders";
import { tFor } from "../src/i18n/translate";
import { materialsBlock } from "../src/features/jobMaterialsView";
import { moduleDef, modulePurchaseHold, registerModule } from "../src/modules/registry";

if (!moduleDef("gutters")) registerModule(gutters);
const MID = "m-5314";
const ch = choicesFor({});
const en = tFor("en");
const CHOSEN: MaterialAnswers = { run: { profile: "k", size: "5", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "@run" } };
const NO_SIZE: MaterialAnswers = { ...CHOSEN, run: { ...CHOSEN.run, size: "@later" } };
const NO_COLOR: MaterialAnswers = { ...CHOSEN, run: { ...CHOSEN.run, color: "@later" } };
const drawing = (a: MaterialAnswers, id = "r1", y = 0): Drawing => {
  const nd = answersToDefaults(ch, a);
  return addDownspout({ runs: [{ id, a: [0, y], b: [480, y], attrs: runFor(ch, 1, nd) }], downspouts: [] }, `d-${id}`, [100, y], 20, dsFor(ch, nd), ch);
};
const both = (a: Drawing, b: Drawing): Drawing => ({ ...a, runs: [...a.runs, ...b.runs], downspouts: [...a.downspouts, ...b.downspouts] });
// the company's list: an item for every colour of each part of a 5″ and a 6″ gutter
const catalog = missingItems(
  "co-5314",
  ["5", "6"].flatMap((size) => computeGutterParts(toMeasurement(drawing({ ...CHOSEN, run: { ...CHOSEN.run, size } }))).parts.filter((p) => p.kind !== "labor" && p.use !== "purchase").map((part) => ({ key: matchKey(part), part }))),
  [], (p) => partName(en, p),
).map((i) => ({ ...i, priceCents: 900, supplierId: undefined }));
/** the lines «Смета» writes for a drawing: a line that waits for a choice keeps the gutters it is of */
const linesOf = (d: Drawing) =>
  resyncAll([], linesFromParts(computeGutterParts(toMeasurement(d)).parts, catalog, (p) => partName(en, p), () => globalThis.crypto.randomUUID(), undefined, MID, "2026-12-20T10:00:00.000Z", GUTTER_PARTS_VERSION), undefined, catalog, undefined, countOfDrawing(d, undefined)).lines;

/** a company with one measurement and an estimate of `written` in `status`; the drawing now — `drawn` */
async function start(status: Estimate["status"], written: Drawing, drawn: Drawing = written, mStatus: "draft" | "ready" = "ready", edit: (ls: ReturnType<typeof linesOf>) => ReturnType<typeof linesOf> = (ls) => ls) {
  // a start of its own: nothing kept on the phone from the one before in the same test
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  signIn("u1", "c1", "owner");
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const seed = makeSeed();
  const e0 = seed.estimates.find((e) => e.doc?.options?.length === 1 && seed.jobs.some((j) => j.estimateId === e.id)) ?? seed.estimates.find((e) => e.doc?.options?.length === 1)!;
  const o = e0.doc!.options[0]!;
  const est = { ...e0, status, sentAt: status === "draft" ? undefined : "2026-12-20T10:00:00.000Z", approval: undefined, signature: undefined, doc: { ...e0.doc!, options: [{ ...o, sections: undefined, lines: edit(linesOf(written)) }] } } as unknown as Estimate;
  const job = { ...seed.jobs[0]!, id: "j-5314", estimateId: est.id };
  const m = { id: MID, label: null, status: mStatus, propertyId: est.propertyId, leadId: null };
  const moduleData = { gutters: { measurements: [m], elements: toElements(drawn, MID), revisions: [] } };
  server.loads.splice(0).forEach((d) => d.resolve({ ...seed, me: "u1", catalog, estimates: seed.estimates.map((e) => (e.id === est.id ? est : e)), jobs: [...seed.jobs, job], purchaseOrders: [], moduleData, company: { ...seed.company, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00.000Z", settings: {}, rowVersion: 1 } } } }));
  await settle();
  return { v: () => valueOf(r), eid: est.id, seen: est.customerId, est: () => valueOf(r).db.estimates.find((x) => x.id === est.id)! };
}

describe("#5314: the store refuses what waits for a choice, whoever asks", () => {
  const sign = { optionId: "", addonIds: [], signerName: "A", signature: "<svg/>", channel: "on_site" as const };
  it("п.1: send, send again, the signature on site, the older signature — online and offline: nothing changes, nothing waits in the queue", async () => {
    for (const status of ["draft", "sent"] as const) {
      for (const online of [true, false]) {
        const { v, eid, seen, est } = await start(status, drawing(NO_SIZE));
        expect(est().status).toBe(status);
        v().setOnline(online);
        await settle();
        const was = JSON.stringify(est());
        v().sendEstimate(eid, undefined, seen);
        v().approveEstimate(eid, { ...sign, optionId: est().doc!.options[0]!.id }, seen);
        v().signEstimate(eid, "<svg/>", seen);
        await settle();
        expect(JSON.stringify(est()), `${status} ${online}`).toBe(was);
        expect(v().queue).toEqual([]);
        expect(server.sends).toEqual([]);
        expect((await v().publishEstimateLink(eid, seen)).ok).toBe(false);
        root?.unmount();
        root = null;
      }
    }
  });
  it("п.1: the same estimate chosen — it goes", async () => {
    const { v, eid, seen, est } = await start("draft", drawing(CHOSEN));
    v().sendEstimate(eid, undefined, seen);
    await settle();
    expect(est().status).toBe("sent");
  });
});

describe("#5314: a choice made from the estimate", () => {
  it("п.3: only a draft is counted again at once; what the client has in hand is not made a draft", async () => {
    const d = await start("draft", drawing(NO_COLOR));
    expect(recountsNow(d.v().db, MID)).toBe(true);
    root?.unmount();
    const s = await start("sent", drawing(NO_COLOR));
    expect(recountsNow(s.v().db, MID)).toBe(false);
  });
  it("п.4: «Вернуть» gives the drawing AND the measurement's state back", async () => {
    const open = drawing(NO_COLOR);
    const { v } = await start("draft", open);
    const saver = makeSaver(makeModuleStore(() => v() as never, MID));
    const m = gutterData(v().db).measurements[0]!;
    saver.seed(toElements(open, MID), m);
    await saver.flush(m, toElements(chooseOpen(open, { run: { color: "brown" }, ds: {} }, ch), MID));
    await settle();
    expect(gutterData(v().db).measurements[0]!.status).toBe("draft");
    await saver.flush(m, toElements(open, MID)).then(() => restoreStatus(v() as never, MID, "ready"));
    await settle();
    expect(gutterData(v().db).measurements[0]!.status).toBe("ready");
    expect(gutterData(v().db).elements.map((x) => x.attrs)).toEqual(toElements(open, MID).map((x) => x.attrs));
  });
});

describe("#5314 п.6: the supplier's order", () => {
  const ordered = (v: Value) => (v.db.purchaseOrders ?? []).flatMap((o) => o.lines);
  const item = (part: string, size: string, profile?: string) => catalog.find((c) => c.attributes?.part === part && c.attributes?.size === size && (!profile || c.attributes?.profile === profile))!;
  it("ревью 2 п.4: something is not chosen — no order at all, never a part of it; chosen — one order with everything", async () => {
    const d = both(drawing({ ...CHOSEN, run: { ...CHOSEN.run, size: "6" } }, "r1"), drawing(NO_COLOR, "r2", 300));
    const { v } = await start("approved", d);
    expect(v().makeJobOrders("j-5314")).toMatchObject({ ids: [], made: 0 });
    await settle();
    expect(ordered(v())).toEqual([]);
    expect(modulePurchaseHold(v().db, "j-5314")!.href).toMatch(/choose=1/);
    // the same answer wherever the order is counted: the list, the drafts there are, a decision about a material
    const job = v().db.jobs.find((j) => j.id === "j-5314")!;
    expect([v().makeJobOrders("j-5314").reason, v().syncJobDrafts("j-5314"), materialsBlock(v().db, job, true)]).toEqual(["not_chosen", { ok: false, reason: "not_chosen" }, "not_chosen"]);
    expect(v().setJobMaterial("j-5314", { catalogItemId: item("gutter", "6", "k").id, variant: { attr: "color", value: "white" } }, { ownQty: "5" })).toMatchObject({ ok: true });
    await settle();
    expect(ordered(v())).toEqual([]);
    expect(v().jobOrderPlan("j-5314").rows.some((r) => /TBD|~/.test(r.key))).toBe(false);
    const saver = makeSaver(makeModuleStore(() => v() as never, MID));
    const m = gutterData(v().db).measurements[0]!;
    saver.seed(toElements(d, MID), m);
    await saver.flush(m, toElements(chooseOpen(d, { run: { color: "brown" }, ds: { color: "@run" } }, ch), MID));
    await settle();
    expect(modulePurchaseHold(v().db, "j-5314")).toBeNull();
    expect(materialsBlock(v().db, job, true)).toBeNull();
    expect(v().makeJobOrders("j-5314").made).toBeGreaterThan(0);
    await settle();
    const ids = ordered(v()).map((l) => l.catalogItemId);
    for (const [part, size] of [["gutter", "6"], ["gutter", "5"], ["end_cap", "6"], ["end_cap", "5"]] as const) expect(ids, `${part} ${size}`).toContain(item(part, size, "k").id);
  });
  it("ревью 2 п.6: the order is the same whenever the colour was chosen — an extra not taken and a deleted part are not in it, two gutters of one kind add up", async () => {
    const answer = { run: { color: "brown" }, ds: { color: "@run" } };
    const BROWN: MaterialAnswers = { ...CHOSEN, run: { ...CHOSEN.run, color: "brown" } };
    for (const taken of [true, false]) {
    const got: string[][] = [];
    for (const [was, now] of [
      [both(drawing(BROWN), drawing(BROWN, "r2", 300)), both(drawing(BROWN), drawing(BROWN, "r2", 300))],
      [both(drawing(BROWN), drawing(NO_COLOR, "r2", 300)), chooseOpen(both(drawing(BROWN), drawing(NO_COLOR, "r2", 300)), answer, ch)],
      [both(drawing(NO_COLOR), drawing(NO_COLOR, "r2", 300)), chooseOpen(both(drawing(NO_COLOR), drawing(NO_COLOR, "r2", 300)), answer, ch)],
    ] as const) {
      const part = (l: { source?: unknown }) => /part=(\w+)/.exec(String((l.source as { key?: string })?.key))?.[1];
      const { v } = await start("approved", was, now, "ready", (ls) => ls.filter((l) => part(l) !== "hanger").map((l) => (part(l) === "end_cap" ? { ...l, optional: !taken, selected: false } : l)));
      v().makeJobOrders("j-5314");
      await settle();
      got.push(ordered(v()).map((l) => `${l.name} ×${l.qty}`).sort());
      root?.unmount();
      root = null;
    }
    expect(got[0]!.length).toBeGreaterThan(1);
    expect(got[0]!.join()).not.toMatch(taken ? /hanger/i : /end cap|hanger/i);
    if (taken) expect(got[0]!.join()).toMatch(/end cap/i);
    expect(got[1]).toEqual(got[0]);
    expect(got[2]).toEqual(got[0]);
    }
  });
  /** the drafts are made, then a wall without a colour is drawn; `choose` — its colour is chosen, the drafts are counted again */
  const heldDraft = async () => {
    const was = drawing(CHOSEN), d = both(was, drawing(NO_COLOR, "r2", 300));
    const { v } = await start("approved", was);
    const sup = v().db.suppliers![0]!.id;
    v().makeJobOrders("j-5314");
    await settle();
    const mine = () => v().db.purchaseOrders!.filter((o) => o.jobId === "j-5314");
    for (const o of mine()) v().savePurchaseOrder({ ...o, supplierId: sup });
    await settle();
    const saver = makeSaver(makeModuleStore(() => v() as never, MID));
    const m = gutterData(v().db).measurements[0]!;
    saver.seed(toElements(was, MID), m);
    const draw = async () => { await saver.flush(m, toElements(d, MID)); await settle(); };
    const choose = async () => {
      await saver.flush(m, toElements(chooseOpen(d, { run: { color: "brown" }, ds: { color: "@run" } }, ch), MID));
      await settle();
      expect(v().syncJobDrafts("j-5314")).toMatchObject({ ok: true });
      await settle();
    };
    return { v, sup, mine, draw, choose };
  };
  it("ревью 4 п.1: a draft is not sent while a wall has no colour, whoever asks; chosen — it is; sent already — again; an order a person wrote — as before", async () => {
    const { v, sup, mine, draw, choose } = await heldDraft();
    const id = mine()[0]!.id;
    await draw();
    expect(modulePurchaseHold(v().db, "j-5314")).not.toBeNull();
    expect(v().sendPurchaseOrder(id)).toBeNull();
    // «Сохранить» and then «Отправить», and a save that says «sent» by itself
    v().savePurchaseOrder({ ...mine()[0]!, note: "to the gate" });
    expect(v().sendPurchaseOrder(id)).toBeNull();
    v().savePurchaseOrder({ ...mine()[0]!, status: "sent" });
    await settle();
    expect(mine()[0]).toMatchObject({ status: "draft", revision: 0, note: "to the gate" });
    // …not of the drawing
    const own: PurchaseOrder = { ...mine()[0]!, id: "po-own", rowVersion: undefined, lines: [{ id: "l-own", position: 0, name: "Ladder", qty: "1", unit: "ea", receivedQty: "0", checkPack: false }] };
    v().savePurchaseOrder(own);
    v().savePurchaseOrder({ ...own, id: "po-stock", jobId: undefined });
    expect(v().sendPurchaseOrder("po-own")).toMatchObject({ status: "sent" });
    expect(v().sendPurchaseOrder("po-stock")).toMatchObject({ status: "sent", supplierId: sup });
    await choose();
    expect(v().sendPurchaseOrder(id)).toMatchObject({ status: "sent", revision: 1 });
    // a new choice open after it went: sending it again is allowed
    await draw();
    expect(modulePurchaseHold(v().db, "j-5314")).not.toBeNull();
    expect(v().sendPurchaseOrder(id)).toMatchObject({ status: "sent", revision: 2 });
  });
  it("ревью 4 п.2: the basket while a choice is open is «do not order»: chosen — it does not come back; «Вернуть» — it does", async () => {
    // an outlet (its colour is not asked) and the gutter itself
    for (const part of ["outlet", "gutter"]) for (const back of [false, true]) {
      const { v, mine, draw, choose } = await heldDraft();
      const it = catalog.find((c) => c.attributes?.part === part && ordered(v()).some((l) => l.catalogItemId === c.id))!;
      await draw();
      const o = mine().find((x) => x.lines.some((l) => l.catalogItemId === it.id))!;
      const out = o.lines.filter((l) => l.catalogItemId === it.id);
      const undo = v().savePurchaseOrder({ ...o, lines: o.lines.filter((l) => !out.includes(l)) }, out.map((l) => l.id));
      await settle();
      expect(v().db.jobMaterials?.filter((x) => x.jobId === "j-5314")).toMatchObject([{ catalogItemId: it.id, skipped: true }]);
      if (back) expect(undo()).toBe(true);
      await settle();
      await choose();
      const v0 = out[0]!.variant?.value;
      expect(ordered(v()).some((l) => l.catalogItemId === it.id && l.variant?.value === v0), `${part} ${back ? "back" : "not ordered"}`).toBe(back);
      root?.unmount();
      root = null;
    }
  });
  it("the colour chosen after the signature: each part once, in the chosen colour, as much as the estimate has", async () => {
    const open = drawing(NO_COLOR);
    const { v } = await start("approved", open, chooseOpen(open, { run: { color: "brown" }, ds: { color: "@run" } }, ch));
    const need = new Set(jobMaterialNeeds(v().db, "j-5314").map((n) => n.catalogItemId));
    v().makeJobOrders("j-5314");
    await settle();
    const ls = ordered(v());
    const count = (id: string) => ls.filter((l) => l.catalogItemId === id).length;
    // #5445: a strap is made of the coil — in the estimate, never bought
    const strap = catalog.find((c) => c.attributes?.part === "ds_strap_made")!.id;
    expect([need.has(strap), count(strap)]).toEqual([true, 0]);
    need.delete(strap);
    for (const id of need) expect([id, count(id)]).toEqual([id, 1]);
    const caps = ls.find((l) => l.catalogItemId === catalog.find((c) => c.attributes?.part === "end_cap" && c.attributes?.size === "5" && c.attributes?.profile === "k")!.id)!;
    expect(caps.name).toMatch(/brown$/);
  });
  it("ревью 3 п.5: two «на выбор» lines of one part, the client took one — its pieces once, the other's never, whichever was taken", () => {
    const WHITE: MaterialAnswers = { ...CHOSEN, run: { ...CHOSEN.run, color: "white" } };
    const written = both(drawing(WHITE), drawing(NO_COLOR, "r2", 300));
    const drawn = chooseOpen(written, { run: { color: "white" }, ds: { color: "@run" } }, ch);
    const cap = (l: { source?: unknown }) => /part=end_cap/.test(String((l.source as { key?: string })?.key));
    const lines = linesOf(written).map((l) => (cap(l) ? { ...l, optional: true, selected: false } : l));
    const caps = lines.filter(cap);
    expect(caps.map((l) => [l.quantity, !!l.source!.open])).toHaveLength(2);
    const db = { catalog, company: undefined, moduleData: { gutters: { measurements: [], elements: toElements(drawn, MID), revisions: [] } } } as never;
    for (const taken of [[caps[0]!.id], [caps[1]!.id], [], caps.map((l) => l.id)]) {
      const e = { id: "e-5", status: "approved", approval: { addonIds: taken }, doc: { options: [{ id: "o1", name: "A", lines }] } } as never;
      const out = chosenEstimate({ estimateId: "e-5" }, db, e).doc!.options[0]!.lines.filter(cap);
      // what the order takes: obligatory lines and the extras the client took (features/purchaseOrders)
      const bought = out.filter((l) => !l.optional || taken.includes(l.id)).reduce((n, l) => n + Number(l.quantity), 0);
      expect([taken.length, bought]).toEqual([taken.length, taken.length * 2]);
      expect(out.reduce((n, l) => n + Number(l.quantity), 0)).toBe(4);
      expect(out.some((l) => String((l.source as { key?: string }).key).includes("TBD"))).toBe(false);
    }
  });
});
