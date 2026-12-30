/**
 * unit:purchaseOrdersStore — spec 37 SUP2: the purchase order mutations of the store. Locally at once (offline), one
 * po.save per change, po.receive per marking with «Отменить» as a reverse call; only the office makes orders, the
 * tech receives; a server without the table gets nothing. Harness as test/checklistStore.test.ts.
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
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<unknown> }[] };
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
    const d = deferred<unknown>();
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
import { DEFAULT_PO_TAX_PPM } from "@octo/estimating-engine";
import { poToRow } from "../src/features/purchaseOrderRows";
import { PermanentError } from "../src/cloud/ops";
import type { RejectedOp } from "../src/data/outboxRejected";
import { poHtml } from "../src/features/poPdf";
import { orderRejectedLines, orderUndoneLines } from "../src/features/purchaseOrders";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, Job, PurchaseOrder } from "../src/data/types";

type Value = {
  db: DB;
  rejectedOps: RejectedOp[];
  mode: string;
  refresh: () => Promise<void>;
  setOnline: (on: boolean) => void;
  makeJobOrders: (jobId: string) => { ids: string[]; made: number; updated: number; waits: string[]; reason?: string; undo: () => boolean | undefined };
  syncJobDrafts: (jobId: string) => { ok: true; updated: number; gone: string[]; undo: () => boolean | undefined } | { ok: false; reason: string };
  settleDraftLine: (orderId: string, lineId: string, how: "update" | "keep") => { ok: boolean; reason?: string };
  answerEarlierOrders: (jobId: string, what: { catalogItemId: string }, qty: string) => { ok: boolean; reason?: string };
  jobOrderPlan: (jobId: string) => { behind: { orderId: string; lineId: string; now: string }[]; rows: { ready: boolean; order: string }[] };
  savePurchaseOrder: (o: PurchaseOrder, basket?: string[]) => () => void;
  answerNeed: (jobId: string, what: { catalogItemId: string }, by: "order" | "measured") => { ok: true; undo: () => boolean | undefined } | { ok: false; reason: string };
  setJobMaterial: (jobId: string, what: { catalogItemId: string }, d: { ownQty?: string; skipped?: boolean }) => { ok: true; undo: () => boolean | undefined } | { ok: false; reason: string };
  sendPurchaseOrder: (id: string) => PurchaseOrder | null;
  unsendPurchaseOrder: (sent: PurchaseOrder) => () => boolean | undefined;
  cancelPurchaseOrder: (id: string) => void;
  receivePurchaseOrder: (id: string, lines: { id: string; received: string }[]) => () => void;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
const drain = async () => {
  for (let i = 0; i < 4; i++) {
    await tick();
    server.sends.forEach((x) => x.d.resolve(undefined));
  }
  await tick();
};
let root: Root<P> | null = null;

const S1 = "00000000-0000-4000-8000-0000000007a1";
const JOB = "00000000-0000-4000-8000-0000000007b1";
function company(): DB {
  const db = makeSeed();
  const item: CatalogItem = { id: "00000000-0000-4000-8000-0000000007c1", kind: "material", name: "Hanger (test)", unit: "ea", priceCents: 0, costCents: 37, supplierId: S1, packSize: "50", purchaseUnit: "box" };
  const est = {
    ...db.estimates[0]!, id: "00000000-0000-4000-8000-0000000007d1", status: "approved",
    doc: { settings: {} as never, options: [{ id: "o", name: "O", lines: [{ id: "l", name: "Hanger", group: "material", quantity: "65", unit: "ea", unitPriceCents: 0, catalogItemId: item.id }] }] },
    approval: { optionId: "o", addonIds: [], signerName: "C", signature: "", at: "", channel: "on_site", totalCents: 0, depositCents: 0 },
  } as unknown as Estimate;
  const job = { ...db.jobs[0]!, id: JOB, estimateId: est.id } as Job;
  return {
    ...db, me: "u1", catalog: [item, ...db.catalog], estimates: [est, ...db.estimates], jobs: [job, ...db.jobs],
    suppliers: [{ id: S1, name: "ABC Supply (test)", phone: "555", active: true }], purchaseOrders: [], costsVisible: true,
  };
}
const orders = (r: Root<P>) => valueOf(r).db.purchaseOrders ?? [];

async function signedIn(over: Partial<DB> = {}, role = "owner"): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role, companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...over }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:purchaseOrdersStore — spec 37 SUP2", () => {
  it("«Заказ поставщику» of a job: a draft per supplier with packs and the expected cost; a second tap opens the same", async () => {
    const r = await signedIn();
    const { ids } = valueOf(r).makeJobOrders(JOB);
    await settle();
    expect(ids).toHaveLength(1);
    expect(orders(r)[0]).toMatchObject({ jobId: JOB, supplierId: S1, status: "draft", lines: [{ qty: "2", unit: "box", bomQty: "65", costCents: 1850 }] });
    const again = valueOf(r).makeJobOrders(JOB);
    expect(again.ids).toEqual(ids);
    expect(again.made).toBe(0);
    await settle();
    expect(orders(r)).toHaveLength(1);
    await tick();
    expect(server.sends.map((s) => s.op.k)).toEqual(["po.save"]);
  });
  it("#4985 a new order from a job carries the tax rate (10.25 %) — on the phone and in the row the server gets", async () => {
    const r = await signedIn();
    const [id] = valueOf(r).makeJobOrders(JOB).ids;
    await settle();
    expect(orders(r).find((o) => o.id === id)?.taxRatePpm).toBe(DEFAULT_PO_TAX_PPM);
    await tick();
    const sent = server.sends.find((x) => x.op.k === "po.save")!.op as unknown as { order: PurchaseOrder };
    expect(sent.order.taxRatePpm).toBe(DEFAULT_PO_TAX_PPM);
    expect(poToRow(sent.order, "c1").tax_rate_ppm).toBe(102500);
  });
  it("send: the supplier's snapshot, revision 1, sent; a closed or empty order is not sent", async () => {
    const r = await signedIn();
    const [id] = valueOf(r).makeJobOrders(JOB).ids;
    expect(valueOf(r).sendPurchaseOrder(id!)).toBeTruthy();
    await settle();
    expect(orders(r)[0]).toMatchObject({ status: "sent", revision: 1, supplierName: "ABC Supply (test)", supplierPhone: "555" });
    valueOf(r).cancelPurchaseOrder(id!);
    await settle();
    expect(orders(r)[0]!.status).toBe("cancelled");
    expect(valueOf(r).sendPurchaseOrder(id!)).toBeNull();
  });
  it("the tech marks what came: partially → received, one po.receive each; «Отменить» sends what was before", async () => {
    const o: PurchaseOrder = {
      id: "00000000-0000-4000-8000-0000000007e1", jobId: JOB, supplierId: S1, status: "sent", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t", rowVersion: 3,
      lines: [
        { id: "00000000-0000-4000-8000-0000000007f1", position: 0, name: "A", qty: "2", unit: "box", receivedQty: "0", checkPack: false },
        { id: "00000000-0000-4000-8000-0000000007f2", position: 1, name: "B", qty: "1", unit: "ea", receivedQty: "0", checkPack: false },
      ],
    };
    const r = await signedIn({ purchaseOrders: [o] }, "tech");
    valueOf(r).receivePurchaseOrder(o.id, [{ id: o.lines[0]!.id, received: "2" }]);
    await settle();
    expect(orders(r)[0]!.status).toBe("partially_received");
    const undo = valueOf(r).receivePurchaseOrder(o.id, [{ id: o.lines[1]!.id, received: "1" }]);
    await settle();
    expect(orders(r)[0]!.status).toBe("received");
    await drain();
    undo();
    await settle();
    expect(orders(r)[0]!.status).toBe("partially_received");
    await drain();
    const rec = server.sends.filter((s) => s.op.k === "po.receive").map((s) => s.op.lines);
    expect(rec[rec.length - 1]).toEqual([{ id: o.lines[1]!.id, received: "0" }]);
    // each marking carries the row_version the phone knows (3, 4, 5): the server refuses a stale one (#461 №3)
    expect(server.sends.filter((s) => s.op.k === "po.receive").map((s) => s.op.rowVersion)).toEqual([3, 4, 5]);
  }, 30000);
  it("the tech does not take a received order back (the office does)", async () => {
    const o = { id: "00000000-0000-4000-8000-0000000007e2", jobId: JOB, supplierId: S1, status: "received", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t",
      lines: [{ id: "00000000-0000-4000-8000-0000000007f3", position: 0, name: "A", qty: "1", unit: "ea", receivedQty: "1", checkPack: false }] } as PurchaseOrder;
    const r = await signedIn({ purchaseOrders: [o] }, "tech");
    valueOf(r).receivePurchaseOrder(o.id, [{ id: o.lines[0]!.id, received: "0" }]);
    await settle();
    expect(orders(r)[0]!.status).toBe("received");
  });
  it("the tech and sales make no orders; a server without the table — nothing is written", async () => {
    for (const role of ["tech", "sales"]) {
      const r = await signedIn({}, role);
      expect(valueOf(r).makeJobOrders(JOB).ids, role).toEqual([]);
      root?.unmount();
      root = null;
    }
    const r = await signedIn({ purchaseOrdersLegacy: true });
    expect(valueOf(r).makeJobOrders(JOB).ids).toEqual([]);
    await tick();
    expect(server.sends).toEqual([]);
  });

  // #5318 PR 90-1 (spec 90): decisions about a job's materials
  const ITEM = "00000000-0000-4000-8000-0000000007c1";
  const undoOf = (x: ReturnType<Value["setJobMaterial"]>) => {
    if (!x.ok) throw new Error(x.reason);
    return x.undo;
  };
  const mats = (r: Root<P>) => (valueOf(r).db.jobMaterials ?? []).map((m) => [m.catalogItemId, m.ownQty, m.skipped]);
  it("#5318: the paper is what went: a line another phone added while the form was open is in both", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await drain();
    const form = structuredClone(orders(r)[0]!);
    const extra = { ...form.lines[0]!, id: "00000000-0000-4000-8000-0000000007f6", catalogItemId: undefined, name: "Sealant (other phone)", bomQty: undefined, position: 1 };
    const done = valueOf(r).refresh();
    await settle();
    server.loads.splice(0).forEach((d) => d.resolve({ ...company(), purchaseOrders: [{ ...form, lines: [...form.lines, extra] }] }));
    await done;
    await settle();
    server.sends.length = 0;
    valueOf(r).savePurchaseOrder({ ...form, note: "gate 4" }, []);
    const went = valueOf(r).sendPurchaseOrder(form.id)!;
    await drain();
    const op = server.sends.map((s) => s.op as unknown as { k: string; send?: true; order: PurchaseOrder }).filter((o) => o.k === "po.save" && o.send).at(-1)!;
    expect(went.lines.map((l) => [l.id, l.qty, l.note])).toEqual(op.order.lines.map((l) => [l.id, l.qty, l.note]));
    expect(went).toMatchObject({ note: "gate 4", status: "sent", revision: op.order.revision, sentAt: op.order.sentAt });
    const html = poHtml(valueOf(r).db, went, { name: "Co", contacts: [], licenses: [] } as never, { lang: "en", prices: false });
    for (const l of op.order.lines) expect(html).toContain(l.name.split(" (")[0]);
    expect(op.order.lines).toHaveLength(2);
  }, 60000);
  it("#5318: our own is kept at once, sent as one job.material, and taken off the order; «Вернуть» takes it back", async () => {
    const r = await signedIn();
    const undo = undoOf(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" }));
    await settle();
    expect(mats(r)).toEqual([[ITEM, "20", false]]);
    expect(undo()).toBe(true);
    await settle();
    expect(mats(r)).toEqual([]);
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    valueOf(r).makeJobOrders(JOB);
    await settle();
    expect(orders(r)[0]!.lines).toMatchObject([{ qty: "1", bomQty: "45", packSize: "50" }]);
    await drain();
    expect(server.sends.map((s) => s.op.k)).toEqual(["job.material", "po.save"]);
    expect(server.sends[0]!.op).toMatchObject({ jobId: JOB, save: { catalogItemId: ITEM, ownQty: "20", needSeen: "65" }, gone: [] });
  }, 30000);
  it("#5318: decided again — the same record, whoever made it first (another phone's, read from the server)", async () => {
    const theirs = { id: `${JOB}|${ITEM}`, jobId: JOB, catalogItemId: ITEM, ownQty: "5", skipped: false, needSeen: "65" };
    const r = await signedIn({ jobMaterials: [theirs] });
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { skipped: true });
    await settle();
    expect(mats(r)).toEqual([[ITEM, "0", true]]);
    expect(valueOf(r).makeJobOrders(JOB).ids).toEqual([]);
  });
  it("#5318: the tech and sales decide nothing; a server without the table — nothing is written", async () => {
    for (const [over, role, reason] of [[{}, "tech", "role"], [{}, "sales", "role"], [{ jobMaterialsLegacy: true }, "owner", "old_server"]] as const) {
      const r = await signedIn(over, role);
      expect(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" })).toEqual({ ok: false, reason });
      await settle();
      expect(mats(r), role).toEqual([]);
      root?.unmount();
      root = null;
    }
    await tick();
    expect(server.sends).toEqual([]);
  });
  it("#5318: refused is not done: more than the job needs, a material it does not need", async () => {
    const r = await signedIn();
    expect(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "66" })).toEqual({ ok: false, reason: "bad_quantity" });
    expect(valueOf(r).setJobMaterial(JOB, { catalogItemId: "none" }, { ownQty: "1" })).toEqual({ ok: false, reason: "not_needed" });
    await tick();
    expect(server.sends).toEqual([]);
  });
  it("#5318: back in the order — the decision is taken out here and on the server; nothing was decided — nothing is sent", async () => {
    const theirs = { id: `${JOB}|${ITEM}`, jobId: JOB, catalogItemId: ITEM, ownQty: "0", skipped: true, needSeen: "65" };
    const r = await signedIn({ jobMaterials: [theirs] });
    expect(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { skipped: false })).toMatchObject({ ok: true });
    await settle();
    expect(mats(r)).toEqual([]);
    expect(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { skipped: false })).toMatchObject({ ok: true });
    await drain();
    expect(server.sends.map((s) => s.op)).toEqual([{ k: "job.material", jobId: JOB, gone: [theirs], part: "own" }]);
  }, 30000);
  it("#5318: «Вернуть» after the decision was sent — too late, the phone keeps what the server has", async () => {
    const r = await signedIn();
    const undo = undoOf(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" }));
    await drain();
    expect(undo()).toBe(false);
    await settle();
    expect(mats(r)).toEqual([[ITEM, "20", false]]);
    expect(server.sends.map((s) => s.op.k)).toEqual(["job.material"]);
  }, 30000);
  const readNow = async (r: Root<P>, over: Partial<DB>) => {
    const done = valueOf(r).refresh();
    await settle();
    expect(server.loads.length).toBeGreaterThan(0);
    server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...over }));
    await done;
    await settle();
  };
  const theirs5 = { id: `${JOB}|${ITEM}`, jobId: JOB, catalogItemId: ITEM, ownQty: "5", skipped: false, needSeen: "65" };
  it("#5318: a read that began before the decision does not undo it", async () => {
    const r = await signedIn({ jobMaterials: [theirs5] });
    void valueOf(r).refresh();
    await settle();
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    expect(server.loads.length).toBeGreaterThan(0);
    server.loads.splice(0).forEach((d) => d.resolve({ ...company(), jobMaterials: [theirs5] }));
    await settle();
    expect(mats(r)).toEqual([[ITEM, "20", false]]);
  });
  it("#5318: a decision the server keeps failing on («stuck») stays over a read: made, and taken out", async () => {
    for (const [ownQty, shown] of [["20", [[ITEM, "20", false]]], ["0", []]] as const) {
      const r = await signedIn({ jobMaterials: [theirs5] });
      valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty });
      const real = Date.now();
      const spy = vi.spyOn(Date, "now");
      for (const ahead of [0, 60_000, 11 * 60_000]) {
        spy.mockReturnValue(real + ahead);
        valueOf(r).setOnline(true);
        await settle();
        expect(server.sends.length, `${ownQty} ${ahead}`).toBeGreaterThan(0);
        server.sends.splice(0).forEach((x) => x.d.resolve(Promise.reject(Object.assign(new Error("status 500"), { name: "ServerError", status: 500, code: "57014" })) as never));
        await settle();
      }
      spy.mockRestore();
      await readNow(r, { jobMaterials: [theirs5] });
      expect(mats(r), ownQty).toEqual(shown);
      root?.unmount();
      root = null;
      storage.clear();
      server.sends.length = 0;
    }
  });
  it("#5318: two people: my decision, then the other's read from the server — one record, the last one's", async () => {
    const r = await signedIn();
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    await drain();
    await readNow(r, { jobMaterials: [{ id: `${JOB}|${ITEM}`, jobId: JOB, catalogItemId: ITEM, ownQty: "0", skipped: true, needSeen: "65" }] });
    expect(mats(r)).toEqual([[ITEM, "0", true]]);
    expect(valueOf(r).makeJobOrders(JOB).ids).toEqual([]);
    // …and mine again over his: the same record
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "7" });
    await settle();
    expect(mats(r)).toEqual([[ITEM, "7", false]]);
  }, 30000);

  // #5318 PR 90-3: the drafts follow the need
  const qtyOf = (r: Root<P>) => orders(r).map((o) => [o.status, ...o.lines.map((l) => l.qty)]);
  const withNeed = (quantity: string): Partial<DB> => {
    const db = company();
    const e = db.estimates[0]!;
    return { estimates: [{ ...e, doc: { ...e.doc!, options: e.doc!.options.map((x) => ({ ...x, lines: x.lines.map((l) => ({ ...l, quantity })) })) } } as Estimate, ...db.estimates.slice(1)] };
  };
  it("PR 90-3: a decision changes the open draft at once, one «Вернуть» for both; sent — «Заказать» orders nothing twice", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "2"]]);
    const undo = undoOf(valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" }));
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "1"]]);
    expect(undo()).toBe(true);
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "2"]]);
    expect(mats(r)).toEqual([]);
    valueOf(r).sendPurchaseOrder(orders(r)[0]!.id);
    await settle();
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [], made: 0, updated: 0, waits: [] });
    expect(orders(r)).toHaveLength(1);
  });
  it("PR 90-3: the estimate grew: the draft follows; the same again — nothing is sent; a sent order — a new draft with the rest", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await drain();
    const mine = orders(r);
    await readNow(r, { ...withNeed("165"), purchaseOrders: mine });
    expect(valueOf(r).syncJobDrafts(JOB)).toMatchObject({ ok: true, updated: 1, gone: [] });
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "4"]]);
    await drain();
    const sent = server.sends.length;
    expect(valueOf(r).syncJobDrafts(JOB)).toMatchObject({ ok: true, updated: 0 });
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ made: 0, updated: 0, ids: [mine[0]!.id] });
    await tick();
    expect(server.sends).toHaveLength(sent);
    valueOf(r).sendPurchaseOrder(mine[0]!.id);
    await tick();
    // the queue knows it is the sending, not an edit of a sent order (ops.ts sendOrder)
    expect(server.sends[server.sends.length - 1]!.op).toMatchObject({ k: "po.save", send: true, order: { status: "sent", revision: 1 } });
    await drain();
    await readNow(r, { ...withNeed("265"), purchaseOrders: orders(r) });
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ made: 1, updated: 0 });
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "2"], ["sent", "4"]]);
  }, 60000);
  it("PR 90-3: his own number is not touched: said, and «update» / «keep»", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await settle();
    const cur = orders(r)[0]!;
    valueOf(r).savePurchaseOrder({ ...cur, lines: [{ ...cur.lines[0]!, qty: "9" }] });
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "9"]]);
    const [b] = valueOf(r).jobOrderPlan(JOB).behind;
    expect(b).toMatchObject({ now: "1" });
    expect(valueOf(r).settleDraftLine(b!.orderId, "none", "update")).toEqual({ ok: false, reason: "not_behind" });
    expect(valueOf(r).settleDraftLine(b!.orderId, b!.lineId, "update")).toMatchObject({ ok: true });
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "1"]]);
  });
  it("PR 90-3: the basket in a draft is «do not order»: it does not come back; «Вернуть» brings the line and the decision back", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await settle();
    const o = orders(r)[0]!;
    const undo = valueOf(r).savePurchaseOrder({ ...o, lines: [] }, [o.lines[0]!.id]) as () => boolean | undefined;
    await settle();
    expect(mats(r)).toEqual([[ITEM, "0", true]]);
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [], made: 0, updated: 0 });
    expect(undo()).toBe(true);
    await settle();
    expect(mats(r)).toEqual([]);
    expect(qtyOf(r)).toEqual([["draft", "2"]]);
    // …and later, from the list: «order it» — the line is in the draft again
    valueOf(r).savePurchaseOrder({ ...orders(r)[0]!, lines: [] }, orders(r)[0]!.lines.map((l) => l.id));
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { skipped: false });
    await settle();
    expect(qtyOf(r)).toEqual([["draft", "2"]]);
  });
  it("#5314: …and the same while the drafts are not counted: the estimate is not on the phone, the job is finished", async () => {
    const made = await signedIn();
    valueOf(made).makeJobOrders(JOB);
    await settle();
    const o = orders(made)[0]!;
    made.unmount();
    const all = company();
    for (const [why, over] of [["need_unknown", { estimates: [] }], ["job_closed", { jobs: all.jobs.map((j) => (j.id === JOB ? { ...j, status: "done" as const } : j)) }]] as const) {
      storage.clear();
      const r = await signedIn({ ...over, purchaseOrders: [o] } as Partial<DB>);
      expect(valueOf(r).syncJobDrafts(JOB)).toEqual({ ok: false, reason: why });
      const undo = valueOf(r).savePurchaseOrder({ ...o, lines: [] }, [o.lines[0]!.id]) as () => boolean | undefined;
      await settle();
      expect(mats(r), why).toEqual([[ITEM, "0", true]]);
      expect(undo()).toBe(true);
      await settle();
      expect(mats(r), why).toEqual([]);
      r.unmount();
    }
    root = null;
  });
  it("№1: the form was opened on a draft, the order is sent now: not a line of it is written or sent; a card says so and keeps what was typed; «send» of that form sends nothing", async () => {
    const r = await signedIn();
    const { ids } = valueOf(r).makeJobOrders(JOB);
    await settle();
    const form = structuredClone(orders(r)[0]!);
    expect(valueOf(r).sendPurchaseOrder(ids[0]!)).toBeTruthy();
    await settle();
    const was = structuredClone(orders(r)[0]!);
    await drain();
    server.sends.length = 0;
    valueOf(r).savePurchaseOrder({ ...form, note: "Gate 12", lines: form.lines.map((l) => ({ ...l, qty: "9" })) });
    expect(valueOf(r).sendPurchaseOrder(ids[0]!)).toBeNull();
    await settle();
    expect(orders(r)[0]).toMatchObject({ status: "sent", revision: was.revision, lines: [{ qty: was.lines[0]!.qty }] });
    expect(orders(r)[0]!.note).toBeUndefined();
    await tick();
    expect(server.sends).toHaveLength(0);
    const card = valueOf(r).rejectedOps.find((r) => r.href === `/purchase-order/${ids[0]}`)!;
    expect(card).toMatchObject({ reason: "po_sent", labelKey: "po.rej.title", orderEdit: { note: "Gate 12", lines: [{ qty: "9" }] } });
    expect(orderRejectedLines(orders(r)[0], card.orderEdit!, [], (k, p) => `${k} ${Object.values(p).join(" ")}`, (d) => d)).toEqual(["po.rej.line Hanger (test) 9 box", "po.rej.note Gate 12"]);
    // …the supplier, the way it comes, the address and the tax of the form too — only what is another there
    valueOf(r).savePurchaseOrder({ ...form, supplierId: "s2", fulfillment: "pickup", deliverTo: "12 Oak St", neededOn: "2026-12-30", taxRatePpm: 95000 });
    await settle();
    const all = valueOf(r).rejectedOps.filter((x) => x.href === `/purchase-order/${ids[0]}`);
    expect(all).toHaveLength(1);
    expect(orderRejectedLines(orders(r)[0], all[0]!.orderEdit!, [{ id: "s2", name: "Beacon (test)", active: true }] as DB["suppliers"], (k, p) => `${k} ${Object.values(p).join(" ")}`.trim(), (d) => d))
      .toEqual(["po.rej.supplier Beacon (test)", "po.rej.fulfillment po.fulfillment.pickup", "po.rej.deliverTo 12 Oak St", "po.rej.date 2026-12-30", "po.rej.tax 9.5"]);
    expect(JSON.stringify(all[0]!.orderEdit)).not.toMatch(/cents/i);
    // the order itself is not locked by it
    expect(valueOf(r).sendPurchaseOrder(ids[0]!)).toBeTruthy();
  }, 60000);
  it("№1: the server refuses the save of a draft that was sent: the card at once, no second try, the order is read again", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await settle();
    await drain();
    server.sends.length = 0;
    const o = orders(r)[0]!;
    valueOf(r).savePurchaseOrder({ ...o, lines: o.lines.map((l) => ({ ...l, qty: "9" })) });
    await settle();
    await tick();
    expect(server.sends).toHaveLength(1);
    const loads = server.loads.length;
    server.sends[0]!.d.reject(new PermanentError("sent", 400, "P0001", "po_sent"));
    await tick();
    await tick();
    expect(server.sends).toHaveLength(1);
    expect(server.loads.length).toBeGreaterThan(loads);
    expect(valueOf(r).rejectedOps).toMatchObject([{ reason: "po_sent", orderEdit: { lines: [{ qty: "9" }] } }]);
  }, 60000);
  it("PR 90-3: a line that came while the form was open is not the basket: kept, nothing is decided", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await drain();
    const form = orders(r)[0]!;
    const extra = { ...form.lines[0]!, id: "00000000-0000-4000-8000-0000000007f6", catalogItemId: undefined, name: "Sealant (test)", bomQty: undefined, position: 1 };
    // the form holds only the sealant it was opened with; the hanger line came after that
    await readNow(r, { purchaseOrders: [{ ...form, lines: [...form.lines, extra] }] });
    valueOf(r).savePurchaseOrder({ ...form, note: "gate 4", lines: [extra] }, []);
    await settle();
    expect(orders(r)[0]!.lines.map((l) => l.name)).toEqual(["Sealant (test)", form.lines[0]!.name]);
    expect(mats(r)).toEqual([]);
    // a screen that does not say what the basket took (as now): the line goes, as before, and nothing is decided
    valueOf(r).savePurchaseOrder({ ...orders(r)[0]!, lines: [extra] });
    await settle();
    expect(orders(r)[0]!.lines).toHaveLength(1);
    expect(mats(r)).toEqual([]);
  }, 30000);
  it("PR 90-3: the other phone's draft of the same (both without a network): one stays, one goes, nothing twice", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await drain();
    const mine = orders(r)[0]!;
    const theirs = { ...mine, id: "00000000-0000-4000-8000-0000000007e9", createdAt: "2020-01-01T00:00:00Z", lines: mine.lines.map((l) => ({ ...l, id: "00000000-0000-4000-8000-0000000007f9" })) };
    await readNow(r, { purchaseOrders: [mine, theirs] });
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [theirs.id], made: 0, updated: 1 });
    await settle();
    expect(orders(r).map((o) => [o.id, o.status, o.lines.length])).toEqual([[mine.id, "cancelled", 0], [theirs.id, "draft", 1]]);
  }, 30000);
  it("PR 90-3: an earlier order that does not say how much: not ordered until answered", async () => {
    const old = { id: "00000000-0000-4000-8000-0000000007e8", jobId: JOB, supplierId: S1, status: "sent", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t",
      lines: [{ id: "00000000-0000-4000-8000-0000000007f8", position: 0, catalogItemId: ITEM, name: "Hanger (test)", qty: "1", unit: "box", receivedQty: "0", checkPack: true }] } as PurchaseOrder;
    const r = await signedIn({ purchaseOrders: [old] });
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [], waits: [ITEM] });
    expect(valueOf(r).answerEarlierOrders(JOB, { catalogItemId: ITEM }, "50")).toMatchObject({ ok: true });
    await settle();
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ made: 1, waits: [] });
    await settle();
    expect(orders(r)[0]!.lines).toMatchObject([{ qty: "1", bomQty: "15" }]);
    await drain();
    expect(server.sends[0]!.op).toMatchObject({ k: "job.material", save: { ownQty: "0", ordered: { qty: "50", basis: `${old.lines[0]!.id}:1` } } });
  }, 30000);
  it("PR 90-3: the drafts are left as they are: the tech, an older server, no estimate here, the job is done", async () => {
    const db = company();
    const draft = { id: "00000000-0000-4000-8000-0000000007e7", jobId: JOB, supplierId: S1, status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "t",
      lines: [{ id: "00000000-0000-4000-8000-0000000007f7", position: 0, catalogItemId: ITEM, name: "Hanger (test)", qty: "1", bomQty: "40", unit: "box", receivedQty: "0", checkPack: false, packSize: "50" }] } as PurchaseOrder;
    for (const [over, role, reason] of [
      [{}, "tech", "role"], [{ purchaseOrdersLegacy: true }, "owner", "old_server"], [{ estimates: [] }, "owner", "need_unknown"],
      [{ jobs: [{ ...db.jobs[0]!, status: "done" }] }, "owner", "job_closed"],
    ] as const) {
      const r = await signedIn({ purchaseOrders: [draft], ...(over as Partial<DB>) }, role);
      expect(valueOf(r).syncJobDrafts(JOB)).toEqual({ ok: false, reason });
      if (role === "owner") valueOf(r).makeJobOrders(JOB);
      await settle();
      expect(orders(r).find((o) => o.id === draft.id)!.lines, reason).toEqual(draft.lines);
      root?.unmount();
      root = null;
    }
  });

  it("#5533: a completed job, 60 more agreed since: the order is of these 60; agreed before it was completed — nothing", async () => {
    const all = company(), jobs = all.jobs.map((j) => (j.id === JOB ? { ...j, status: "done" as const, completedAt: "2026-12-20T18:00:00Z" } : j));
    const late = (approvedAt: string) => [{ id: "00000000-0000-4000-8000-0000000007a9", jobId: JOB, status: "approved" as const, approvedAt, amountCents: 0, taxCents: 0, lines: [{ id: "a", name: "Hanger (test)", quantity: "60", unitPriceCents: 0, item: { id: ITEM, unit: "ea" } }] }];
    for (const [at, want] of [["2026-12-22T18:00:00Z", { made: 1 }], ["2026-12-19T18:00:00Z", { made: 0, reason: "job_closed" }]] as const) {
      storage.clear();
      const r = await signedIn({ jobs, changeOrders: late(at) });
      expect(valueOf(r).makeJobOrders(JOB)).toMatchObject(want);
      await settle();
      expect(orders(r).flatMap((o) => o.lines.map((l) => [l.qty, l.bomQty]))).toEqual(want.made ? [["2", "60"]] : []);
      r.unmount();
    }
    root = null;
  });

  it("#5533: a draft of before the job was completed is not touched: the 60 agreed since are a draft of their own, counted again and again", async () => {
    const all = company(), jobs = all.jobs.map((j) => (j.id === JOB ? { ...j, status: "done" as const, completedAt: "2026-12-20T18:00:00Z" } : j));
    const old = { id: "00000000-0000-4000-8000-0000000007a8", jobId: JOB, supplierId: S1, status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "2026-12-10T10:00:00Z",
      lines: [{ id: "00000000-0000-4000-8000-0000000007a7", position: 0, catalogItemId: ITEM, name: "Hanger (test)", qty: "2", bomQty: "65", unit: "box", itemUnit: "ea", packSize: "50", receivedQty: "0", checkPack: false }] } as unknown as PurchaseOrder;
    const r = await signedIn({ jobs, purchaseOrders: [old], changeOrders: [{ id: "00000000-0000-4000-8000-0000000007a9", jobId: JOB, status: "approved", approvedAt: "2026-12-22T18:00:00Z", amountCents: 0, taxCents: 0, lines: [{ id: "a", name: "Hanger (test)", quantity: "60", unitPriceCents: 0, item: { id: ITEM, unit: "ea" } }] }] });
    for (let i = 0; i < 3; i++) {
      valueOf(r).makeJobOrders(JOB);
      valueOf(r).syncJobDrafts(JOB);
      await settle();
      expect(orders(r).map((o) => [o.id === old.id, ...o.lines.map((l) => l.bomQty)]).sort()).toEqual([[false, "60"], [true, "65"]]);
    }
  });

  it("№2: the app's own change sends only the line it changed; the server's draft is another — read, and counted again from it; three times at most", async () => {
    const r = await signedIn();
    valueOf(r).makeJobOrders(JOB);
    await drain();
    server.sends.length = 0;
    const mine = orders(r)[0]!;
    const tape = { id: "00000000-0000-4000-8000-0000000007f5", position: 1, name: "Tape (test)", qty: "3", unit: "ea", receivedQty: "0", checkPack: true };
    const theirs = { ...mine, rowVersion: 7, lines: [mine.lines[0]!, tape] };
    const own = [{ id: `${JOB}|${ITEM}`, jobId: JOB, catalogItemId: ITEM, ownQty: "20", skipped: false, needSeen: "65" }];
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    await tick();
    server.sends.shift()!.d.resolve(undefined); // the decision
    await settle();
    for (let i = 1; i <= 3; i++) {
      await tick();
      const [s] = server.sends.splice(0);
      expect(s!.op, `try ${i}`).toMatchObject({ k: "po.save", auto: { jobId: JOB, lines: [mine.lines[0]!.id], seen: [{ qty: "2" }] } });
      if (i > 1) expect((s!.op.order as PurchaseOrder).rowVersion).toBe(8);
      s!.d.resolve({ recount: { jobId: JOB } });
      await tick();
      server.loads.splice(0).forEach((d) => d.resolve({ ...company(), purchaseOrders: [theirs], jobMaterials: own }));
      await settle();
    }
    await tick();
    expect(server.sends).toEqual([]);
    expect(orders(r)[0]!.lines.map((l) => [l.name, l.qty])).toEqual([[mine.lines[0]!.name, "2"], ["Tape (test)", "3"]]);
  }, 60000);
  it("№11: the need cannot be told: no new draft, and why; the drafts there are can be opened", async () => {
    const e = company().estimates[0]!;
    const two = { ...e, approval: undefined, doc: { ...e.doc!, options: [e.doc!.options[0]!, { ...e.doc!.options[0]!, id: "o2" }] } } as Estimate;
    const r = await signedIn({ estimates: [two] });
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [], made: 0, updated: 0, reason: "need_unknown" });
    await settle();
    expect(orders(r)).toEqual([]);
  });

  // #5318: two phones sent one order. The other's (box 20) is on the server; this one, without a network, did more with its own
  const PO1 = "00000000-0000-4000-8000-0000000007d1";
  const PO2 = "00000000-0000-4000-8000-0000000007d2";
  const lineOf = (po: string) => po.slice(0, -2) + (po === PO1 ? "e1" : "e2");
  const draftOf = (id: string): PurchaseOrder => ({
    id, supplierId: S1, status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "2026-12-25T10:00:00Z", rowVersion: 2,
    lines: [{ id: lineOf(id), position: 0, name: "Box (test)", qty: "5", unit: "box", receivedQty: "0", checkPack: false, costCents: 1234 }],
  });
  const byB = (more: Partial<PurchaseOrder> = {}): PurchaseOrder => ({ ...draftOf(PO1), status: "sent", revision: 1, sentAt: "2026-12-25T11:00:00Z", rowVersion: 5, lines: [{ ...draftOf(PO1).lines[0]!, qty: "20" }], ...more });
  const one = (r: Root<P>, id = PO1) => orders(r).find((o) => o.id === id)!;
  const withQty = (o: PurchaseOrder, qty: string): PurchaseOrder => ({ ...o, lines: o.lines.map((l) => ({ ...l, qty })) });
  const queued = () => (JSON.parse(storage.get("octo.outbox.v1") ?? "[]") as { op: { k: string; id?: string; order?: PurchaseOrder } }[]).map((x) => `${x.op.k} ${(x.op.order?.id ?? x.op.id ?? "").slice(-2)}`);
  const refusal = (hint: string) => new PermanentError("no", 400, "P0001", hint);
  /** the server: PO1 is the other phone's (`hint`), anything else is taken; what went to it, by order */
  const serve = async (hint = "po_sent_twice", rounds = 6) => {
    const got: string[] = [];
    for (let i = 0; i < rounds; i++) {
      await tick();
      for (const s of server.sends.splice(0)) {
        const id = ((s.op.order as PurchaseOrder | undefined)?.id ?? s.op.id) as string;
        got.push(`${s.op.k} ${id?.slice(-2)}`);
        if (id === PO1 && got.filter((x) => x.endsWith("d1")).length === 1) s.d.reject(refusal(hint));
        else s.d.resolve(undefined);
      }
    }
    return got;
  };
  const offline = async () => {
    const r = await signedIn({ purchaseOrders: [draftOf(PO1), draftOf(PO2)] });
    valueOf(r).setOnline(false);
    await settle();
    return r;
  };
  const sendMine = async (r: Root<P>, qty = "7", id = PO1) => {
    valueOf(r).savePurchaseOrder(withQty(one(r, id), qty));
    expect(valueOf(r).sendPurchaseOrder(id)).toBeTruthy();
    await settle();
  };
  const goOnline = async (r: Root<P>) => {
    valueOf(r).setOnline(true);
    await settle();
  };
  const cards = (r: Root<P>) => valueOf(r).rejectedOps.filter((x) => x.href === `/purchase-order/${PO1}`);
  const undone = (r: Root<P>, now?: PurchaseOrder) => orderUndoneLines(now, cards(r)[0]!.orderUndone ?? {}, (k, p) => `${k} ${Object.values(p).join(" ")}`.trim());

  it.each([1, 2])("sent twice, revision %i: the edits after the refused sending do not go over the other phone's order; the card has the last form", async (rev) => {
    const r = await offline();
    // no save of the draft before it: the sending is the first op
    expect(valueOf(r).sendPurchaseOrder(PO1)).toBeTruthy();
    await settle();
    if (rev === 2) valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).savePurchaseOrder({ ...withQty(one(r), "9"), note: "Gate 12" });
    await settle();
    const undoLate = valueOf(r).savePurchaseOrder({ ...withQty(one(r), "8"), note: "Gate 14" }) as () => boolean | undefined;
    await goOnline(r);
    expect(await serve()).toEqual(["po.save d1"]);
    expect(queued()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "po_sent_twice", labelKey: "po.rej.sendTitle", orderEdit: { note: "Gate 14", lines: [{ qty: "8" }] } }]);
    expect(cards(r)[0]!.orderUndone).toBeUndefined();
    expect(JSON.stringify(cards(r))).not.toMatch(/1234|cents/i);
    undoLate();
    await settle();
    expect(queued()).toEqual([]);
    // the server's is read: now a new edit goes over it, knowingly
    await readNow(r, { purchaseOrders: [byB()] });
    expect(one(r)).toMatchObject({ rowVersion: 5, lines: [{ qty: "20" }] });
    valueOf(r).savePurchaseOrder(withQty(one(r), "8"));
    await tick();
    expect(server.sends.map((x) => x.op)).toMatchObject([{ k: "po.save", order: { rowVersion: 6, sentAt: "2026-12-25T11:00:00Z", lines: [{ qty: "8" }] } }]);
  }, 60000);
  // #5411: «Отмечен отправленным · Вернуть»
  it("#5411 С1, С6: sent and taken back without the network: a draft at once, both ops go in their order, each with its version", async () => {
    const r = await offline();
    const before = one(r);
    const sent = valueOf(r).sendPurchaseOrder(PO1)!;
    await settle();
    const undo = valueOf(r).unsendPurchaseOrder(sent);
    expect(undo()).toBe(true);
    await settle();
    expect(one(r)).toEqual({ ...before, rowVersion: 4 });
    // a second tap does nothing
    expect(undo()).toBeFalsy();
    expect(queued()).toEqual(["po.save d1", "po.unsend d1"]);
    await goOnline(r);
    await drain();
    expect(server.sends.map((x) => x.op)).toMatchObject([{ k: "po.save", send: true, order: { status: "sent", rowVersion: 3 } }, { k: "po.unsend", id: PO1, rowVersion: 3 }]);
    expect(queued()).toEqual([]);
    // С7: sent again as the first time
    expect(valueOf(r).sendPurchaseOrder(PO1)).toMatchObject({ status: "sent", revision: 1, rowVersion: 5 });
  }, 60000);
  it("#5411: nothing to take back: «version 2», the tech; too late: the order was changed or received since", async () => {
    const r = await offline();
    const first = valueOf(r).sendPurchaseOrder(PO1)!;
    await settle();
    const late = valueOf(r).unsendPurchaseOrder(first);
    const second = valueOf(r).sendPurchaseOrder(PO1)!;
    await settle();
    expect(second.revision).toBe(2);
    expect(valueOf(r).unsendPurchaseOrder(second)()).toBeFalsy();
    expect(late()).toBeFalsy();
    const other = valueOf(r).sendPurchaseOrder(PO2)!;
    await settle();
    valueOf(r).receivePurchaseOrder(PO2, [{ id: lineOf(PO2), received: "1" }]);
    await settle();
    expect(valueOf(r).unsendPurchaseOrder(other)()).toBeFalsy();
    expect(queued().filter((x) => x.startsWith("po.unsend"))).toEqual([]);
    expect([one(r).status, one(r, PO2).status]).toEqual(["sent", "partially_received"]);
    root?.unmount();
    const tech = await signedIn({ purchaseOrders: [byB()] }, "tech");
    expect(valueOf(tech).unsendPurchaseOrder(byB())()).toBeFalsy();
    expect(one(tech).status).toBe("sent");
  }, 60000);
  it("#5411 С2: the server refuses «Вернуть»: a card at once, what was built on it goes with it, the server's order is read", async () => {
    const r = await offline();
    const sent = valueOf(r).sendPurchaseOrder(PO1)!;
    await settle();
    valueOf(r).unsendPurchaseOrder(sent)();
    await settle();
    valueOf(r).savePurchaseOrder({ ...withQty(one(r), "9"), note: "Gate 12" });
    await settle();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "9" }]);
    await goOnline(r);
    await tick();
    server.sends.splice(0).forEach((s) => s.d.resolve(undefined));
    expect(await serve("po_unsend_stale")).toEqual(["po.unsend d1"]);
    expect(queued()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "po_unsend_stale", labelKey: "po.rej.receiveTitle", orderEdit: { note: "Gate 12", lines: [{ qty: "9" }] }, orderUndone: { received: [{ qty: "9" }] } }]);
    await readNow(r, { purchaseOrders: [byB({ status: "partially_received" })] });
    expect(one(r)).toMatchObject({ status: "partially_received", rowVersion: 5 });
    root?.unmount();
    storage.clear();
    // …alone
    const r2 = await offline();
    const s2 = valueOf(r2).sendPurchaseOrder(PO1)!;
    await settle();
    valueOf(r2).unsendPurchaseOrder(s2)();
    await goOnline(r2);
    await tick();
    server.sends.splice(0).forEach((s) => s.d.resolve(undefined));
    expect(await serve("po_unsend_stale")).toEqual(["po.unsend d1"]);
    expect(cards(r2)).toMatchObject([{ kind: "po.unsend", reason: "po_unsend_stale", labelKey: "po.rej.unsendTitle" }]);
    expect(cards(r2)[0]).not.toHaveProperty("orderUndone");
  }, 90000);
  it("#5411: an edit of a sent order says so (an old phone's never sends a draft again); a draft's and a sending do not", async () => {
    const r = await signedIn({ purchaseOrders: [byB(), draftOf(PO2)] });
    valueOf(r).savePurchaseOrder({ ...one(r), note: "x" });
    valueOf(r).savePurchaseOrder({ ...one(r, PO2), note: "x" });
    valueOf(r).sendPurchaseOrder(PO2);
    await drain();
    valueOf(r).cancelPurchaseOrder(PO1);
    await drain();
    expect(server.sends.map((x) => x.op.of)).toEqual(["sent", undefined, undefined, "sent"]);
  }, 60000);
  it.each([false, true])("#5411 С3: the form was opened on the sent order, the sending is taken back on another phone: «Сохранить» / «Отправить» (%s) do not send it; a card (red before)", async (andSend) => {
    const r = await signedIn({ purchaseOrders: [byB()] });
    const form = { ...one(r), note: "typed" };
    await readNow(r, { purchaseOrders: [{ ...draftOf(PO1), rowVersion: 6 }] });
    valueOf(r).savePurchaseOrder(form);
    if (andSend) expect(valueOf(r).sendPurchaseOrder(PO1)).toBeNull();
    await settle();
    expect(one(r)).toMatchObject({ status: "draft", rowVersion: 6 });
    expect(queued()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "po_unsent", orderEdit: { note: "typed" } }]);
  }, 60000);
  it("#5411, #5379: the materials of the job after «Вернуть» are as before the sending: the same draft, nothing is ordered twice", async () => {
    const r = await signedIn();
    const [id] = valueOf(r).makeJobOrders(JOB).ids;
    await settle();
    const before = valueOf(r).jobOrderPlan(JOB);
    const lines = orders(r)[0]!.lines;
    const sent = valueOf(r).sendPurchaseOrder(id!)!;
    await settle();
    expect(valueOf(r).jobOrderPlan(JOB)).not.toEqual(before);
    valueOf(r).unsendPurchaseOrder(sent)();
    await settle();
    expect(valueOf(r).jobOrderPlan(JOB)).toEqual(before);
    expect(valueOf(r).makeJobOrders(JOB)).toMatchObject({ ids: [id], made: 0, updated: 0 });
    await settle();
    expect(orders(r)).toHaveLength(1);
    expect(orders(r)[0]!.lines).toEqual(lines);
  }, 60000);
  it("sent twice, then cancelled: the other phone's order is not cancelled; the card says the cancel is not done", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await goOnline(r);
    expect(await serve()).toEqual(["po.save d1"]);
    expect(cards(r)).toMatchObject([{ reason: "po_sent_twice", labelKey: "po.rej.cancelTitle", orderUndone: { cancel: true } }]);
    expect(undone(r, byB())).toEqual(["po.rej.undoneCancel"]);
    expect(undone(r, byB({ status: "cancelled" }))).toEqual([]);
  }, 60000);
  it("sent twice, then «Получено»: nothing is marked in the other phone's order; the card says how much came; a marking taken back is not said", async () => {
    const r = await offline();
    await sendMine(r);
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "3" }]);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "7" }]);
    await goOnline(r);
    // the save of the draft goes by (this phone's sending carries it), the sending is refused
    for (let i = 0; i < 2; i++) {
      await tick();
      const [s] = server.sends.splice(0);
      if (s!.op.send) s!.d.reject(refusal("po_sent_twice"));
      else s!.d.resolve(undefined);
    }
    expect(await serve()).toEqual([]);
    expect(cards(r)).toMatchObject([{ labelKey: "po.rej.receiveTitle", orderEdit: { lines: [{ qty: "7" }] }, orderUndone: { received: [{ name: "Box (test)", qty: "7", unit: "box" }] } }]);
    expect(undone(r, byB())).toEqual(["po.rej.undoneReceive", "po.rej.line Box (test) 7 box"]);
    // he marked it again: said no more
    expect(undone(r, byB({ lines: [{ ...byB().lines[0]!, receivedQty: "7" }] }))).toEqual([]);
    root?.unmount();
    storage.clear();
    const r2 = await offline();
    valueOf(r2).sendPurchaseOrder(PO1);
    await settle();
    const undo = valueOf(r2).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "3" }]) as () => unknown;
    await settle();
    undo();
    await goOnline(r2);
    expect(await serve()).toEqual(["po.save d1"]);
    expect(cards(r2)[0]).toMatchObject({ labelKey: "po.rej.sendTitle" });
    expect(cards(r2)[0]!.orderUndone).toBeUndefined();
  }, 90000);
  it("two orders in turn: only the refused one's ops leave, the other's go in their order", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).sendPurchaseOrder(PO2);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "3" }]);
    await settle();
    valueOf(r).receivePurchaseOrder(PO2, [{ id: lineOf(PO2), received: "5" }]);
    await settle();
    valueOf(r).setJobMaterial(JOB, { catalogItemId: ITEM }, { ownQty: "20" });
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await goOnline(r);
    expect(await serve("po_sent_twice", 8)).toEqual(["po.save d1", "po.save d2", "po.receive d2", "job.material undefined"]);
    expect(cards(r)).toHaveLength(1);
    expect(valueOf(r).rejectedOps).toHaveLength(1);
  }, 90000);
  it.each([["po_sent", "sent"], ["po_receiving", "partially_received"]])("a draft's save refused (%s), then a cancel: the order is not cancelled either", async (hint) => {
    const r = await offline();
    valueOf(r).savePurchaseOrder(withQty(one(r), "9"));
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await goOnline(r);
    expect(await serve(hint)).toEqual(["po.save d1"]);
    expect(cards(r)).toMatchObject([{ reason: hint, labelKey: "po.rej.cancelTitle", orderEdit: { lines: [{ qty: "9" }] }, orderUndone: { cancel: true } }]);
  }, 60000);
  it("refused, the server's order is not read yet: a new edit, sending, marking or cancel goes nowhere, it is on the card", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await goOnline(r);
    expect(await serve("po_sent_twice", 2)).toEqual(["po.save d1"]);
    valueOf(r).setOnline(false);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "5" }]);
    await settle();
    valueOf(r).savePurchaseOrder(withQty(one(r), "6"));
    expect(valueOf(r).sendPurchaseOrder(PO1)).toBeNull();
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await settle();
    expect(queued()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "po_sent_twice", labelKey: "po.rej.receiveTitle", orderUndone: { cancel: true, received: [{ qty: "5" }] } }]);
    // a form still open from that version, saved after the read: not over the other phone's order either
    const form = { ...one(r), note: "old form" };
    await goOnline(r);
    await readNow(r, { purchaseOrders: [byB()] });
    valueOf(r).savePurchaseOrder(form);
    await settle();
    expect(queued()).toEqual([]);
    expect(one(r).note).toBeUndefined();
    // another refusal: a card of its own, without what the first one says is not done; the first stays until he puts it away
    expect(cards(r)).toMatchObject([{ orderUndone: { cancel: true, received: [{ qty: "5" }] } }, { reason: "po_sent_twice", labelKey: "po.rej.sendTitle", orderEdit: { note: "old form" } }]);
    expect(cards(r)[1]!.orderUndone).toBeUndefined();
  }, 60000);
  it("the app closed at any moment of it: the ops are all there or none is, and none only with the card on the device; opened again — one card, nothing goes", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "3" }]);
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await settle();
    expect(queued()).toHaveLength(3);
    const seen: Map<string, string>[] = [];
    const set = storage.set.bind(storage);
    storage.set = (k, v) => {
      set(k, v);
      seen.push(new Map(storage));
      return storage;
    };
    await goOnline(r);
    await serve();
    storage.set = set;
    const at = (m: Map<string, string>) => [JSON.parse(m.get("octo.outbox.v1") ?? "[]").length, JSON.parse(m.get("octo.cloud.v1.rejected") ?? "[]").length].join();
    expect([...new Set(seen.map(at))]).toEqual(["3,0", "3,1", "0,1"]);
    // the worst of them: the card is kept, the ops are still there
    root?.unmount();
    storage.clear();
    seen.find((m) => at(m) === "3,1")!.forEach((v, k) => set(k, v));
    server.sends.length = server.loads.length = 0;
    const again = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    expect(await serve()).toEqual(["po.save d1"]);
    expect(queued()).toEqual([]);
    expect(cards(again)).toMatchObject([{ labelKey: "po.rej.receiveTitle", orderUndone: { cancel: true, received: [{ qty: "3" }] } }]);
  }, 90000);

  /** refused, and the server's order is not read */
  const unread = async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await goOnline(r);
    await serve("po_sent_twice", 2);
    valueOf(r).setOnline(false);
    await settle();
    return r;
  };
  it("review 1: not read yet, a form typed, then a cancel and a sending: the card keeps the form", async () => {
    const r = await unread();
    valueOf(r).savePurchaseOrder({ ...withQty(one(r), "9"), note: "Gate 14" });
    await settle();
    valueOf(r).cancelPurchaseOrder(PO1);
    await settle();
    const mine = { orderEdit: { note: "Gate 14", lines: [{ qty: "9" }] }, orderUndone: { cancel: true } };
    expect(cards(r)).toMatchObject([mine]);
    expect(valueOf(r).sendPurchaseOrder(PO1)).toBeNull();
    await settle();
    expect(cards(r)).toMatchObject([mine]);
  }, 60000);
  it("review 2: closed right after the queue was written, opened without the network: the order is «not read» there, a cancel goes nowhere", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    await wait(400);
    const seen: Map<string, string>[] = [];
    const set = storage.set.bind(storage);
    storage.set = (k, v) => {
      set(k, v);
      seen.push(new Map(storage));
      return storage;
    };
    await goOnline(r);
    await serve();
    storage.set = set;
    const snap = seen.find((m) => JSON.parse(m.get("octo.outbox.v1") ?? "[]").length === 0)!;
    root?.unmount();
    storage.clear();
    snap.forEach((v, k) => set(k, v));
    server.sends.length = server.loads.length = 0;
    const again = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    valueOf(again).setOnline(false);
    await settle();
    expect(one(again)).toMatchObject({ status: "sent", rowVersion: -1 });
    valueOf(again).cancelPurchaseOrder(PO1);
    await settle();
    expect(queued()).toEqual([]);
    expect(cards(again)).toMatchObject([{ orderUndone: { cancel: true } }]);
  }, 60000);
  it("review 3: the device does not take the card (full): the ops stay in the queue; there is room again — one card, and they leave", async () => {
    const r = await offline();
    valueOf(r).sendPurchaseOrder(PO1);
    await settle();
    valueOf(r).receivePurchaseOrder(PO1, [{ id: lineOf(PO1), received: "3" }]);
    await settle();
    const set = storage.set.bind(storage);
    storage.set = (k, v) => {
      if (k === "octo.cloud.v1.rejected") throw new Error("quota");
      return set(k, v);
    };
    await goOnline(r);
    const refuseAll = async (rounds: number) => {
      for (let i = 0; i < rounds; i++) {
        await tick();
        server.sends.splice(0).forEach((s) => s.d.reject(refusal("po_sent_twice")));
      }
    };
    await refuseAll(3);
    expect(queued()).toEqual(["po.save d1", "po.receive d1"]);
    storage.set = set;
    await refuseAll(3);
    expect(queued()).toEqual([]);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected")!)).toMatchObject([{ orderUndone: { received: [{ qty: "3" }] } }]);
  }, 60000);
  it("review 4: the marking corrected down (7 → 3) is not done while the order says 7", async () => {
    const at = (receivedQty: string) => byB({ status: "partially_received", lines: [{ ...byB().lines[0]!, receivedQty }] });
    const say = (o: PurchaseOrder) => orderUndoneLines(o, { received: [{ id: lineOf(PO1), name: "Box", qty: "3", unit: "box" }] }, (k) => k);
    expect(say(at("7"))).toEqual(["po.rej.undoneReceive", "po.rej.line"]);
    expect(say(at("3.000"))).toEqual([]);
  });
  it("review 5: another person's card of the same order on this phone: not his reason, not touched", async () => {
    const theirs = { id: `po-u9-${PO1}-q`, owner: { userId: "u9", companyId: "c1" }, kind: "po.save", what: "change", href: `/purchase-order/${PO1}`, reason: "po_receiving", error: "x", at: new Date().toISOString(), orderEdit: { note: "theirs", lines: [] }, orderUndone: { cancel: true } };
    storage.set("octo.cloud.v1.rejected", JSON.stringify([theirs]));
    const r = await signedIn({ purchaseOrders: [{ ...byB(), rowVersion: -1 }] });
    valueOf(r).setOnline(false);
    await settle();
    valueOf(r).savePurchaseOrder({ ...one(r), note: "mine" });
    await settle();
    expect(cards(r)).toMatchObject([{ reason: "po_sent_twice", labelKey: "po.rej.sendTitle", orderEdit: { note: "mine" } }]);
    expect(cards(r)[0]!.orderUndone).toBeUndefined();
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected")!)[0]).toEqual(theirs);
  });
});
