/**
 * unit:estimateForClient — #5243 (docs/specs/49 §14): the store names the client the person saw; the estimate given to another one is not sent, not signed; the
 * server's refusal is a card at once and does not hold the queue. Harness as test/leadLinkClient.test.ts. Test data.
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
const links: unknown[][] = [];
vi.mock("@/cloud/estimateLink", () => ({ publishEstimateLinkRpc: async (...a: unknown[]) => (links.push(a), { ok: true, token: "k".repeat(48) }) }));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import type { DB } from "../src/data/types";
import { sameClient } from "../src/features/clients";
import { clientOpened } from "../src/data/estimateClient";
import { localPortal } from "../src/cloud/portal";
import { NO_UNDO } from "../src/data/undo";
import { makeSeed } from "../src/data/seed";

type Value = { db: DB; mode: string; refresh: () => Promise<void>; [k: string]: unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
async function demo(): Promise<Root<P>> {
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  expect(valueOf(r).mode).toBe("demo");
  return r;
}
type Fn = (...a: unknown[]) => unknown;
const call = (r: Root<P>, name: string, ...a: unknown[]) => (valueOf(r)[name] as Fn)(...a);
const undoOf = (x: unknown): (() => unknown) => (typeof x === "function" ? (x as () => unknown) : (x as { undo: () => unknown }).undo);

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  links.length = 0;
  Object.assign(auth, { ready: true, session: null, company: null, userId: null });
});
afterEach(() => {
  root?.unmount?.();
  root = null;
});

type Item = { op: { k: string } & Record<string, unknown> };
const queued = (k: string): Item["op"][] => {
  const out: Item["op"][] = [];
  const walk = (x: unknown): void => {
    if (!x || typeof x !== "object") return;
    if ((x as { k?: unknown }).k === k) out.push(x as Item["op"]);
    Object.values(x).forEach(walk);
  };
  walk(JSON.parse(storage.get("octo.outbox.v1") ?? "[]"));
  return out;
};
/** signed in: a draft of client A, another client B */
async function cloud(role = "owner", over: (seed: DB, id: string) => void = () => {}): Promise<{ r: Root<P>; id: string; a: string; b: string; d: () => DB }> {
  const seed = makeSeed();
  const e = seed.estimates.find((x) => x.status === "draft" && x.doc) ?? seed.estimates.find((x) => x.doc)!;
  Object.assign(e, { status: "draft", sentAt: undefined, lastSentAt: undefined, token: undefined, approval: undefined });
  const b = seed.customers.find((c) => c.id !== e.customerId && !c.mergedIntoId)!;
  Object.assign(auth, { session: {}, userId: seed.me, company: { companyId: "c1", role, companyName: "Co" } });
  over(seed, e.id);
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((x) => x.resolve(seed));
  await settle();
  return { r, id: e.id, a: e.customerId, b: b.id, d: () => valueOf(r).db };
}

describe("unit:estimateForClient — whom the person saw", () => {
  it("С1: the send names the client and its own id; each new send — a new one", async () => {
    const { r, id, a } = await cloud();
    call(r, "sendEstimate", id, "t".repeat(24), a);
    await settle();
    const [op] = queued("estimate.send").length ? queued("estimate.send") : server.sends.map((s) => s.op).filter((o) => o.k === "estimate.send");
    expect(op).toMatchObject({ id, customerId: a });
    expect(String(op!.opId)).toMatch(/^[0-9a-f-]{36}$/);
    call(r, "sendEstimate", id, "t".repeat(24), a);
    await settle();
    const ids = new Set([...queued("estimate.send"), ...server.sends.map((s) => s.op).filter((o) => o.k === "estimate.send")].map((o) => o.opId));
    expect(ids.size).toBe(2);
  });
  it("С1, С3: the client has changed while the SMS window or the signature stood open — nothing is written, nothing is queued", async () => {
    const { r, id, a, b, d } = await cloud();
    const place = d().properties.find((p) => p.customerId === b)?.id ?? d().estimates.find((e) => e.id === id)!.propertyId;
    const e = d().estimates.find((x) => x.id === id)!;
    call(r, "saveEstimate", { id, customerId: b, propertyId: place, clientFrom: { customerId: a, propertyId: d().estimates.find((x) => x.id === id)!.propertyId }, title: e.title, doc: e.doc, leadId: e.leadId });
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.customerId).toBe(b);
    expect(call(r, "sendEstimate", id, "t".repeat(24), a)).toBe(NO_UNDO);
    expect(call(r, "signEstimate", id, "M0 0 L7 7", a)).toBe(NO_UNDO);
    expect(call(r, "approveEstimate", id, { optionId: e.doc!.options[0]!.id, addonIds: [], signerName: "A", signature: "M0 0 L7 7", channel: "on_site" }, a)).toBe(NO_UNDO);
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.status).toBe("draft");
    expect([...queued("estimate.send"), ...queued("estimate.sign"), ...queued("estimate.approve")]).toEqual([]);
  });
  /** what the store put into the queue (or gave to the sender already) */
  const put = (k: string) => [...queued(k), ...server.sends.map((x) => x.op).filter((o) => o.k === k)][0];
  const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
  const named = (op: Item["op"] | undefined, customerId: string) => {
    expect(op, "the op is queued").toBeTruthy();
    expect(op!.customerId).toBe(customerId);
    expect(String(op!.opId)).toMatch(UUID);
  };
  it("С3: every signature and the deposit name the client and their own id — without them the server does not compare", async () => {
    const one = await cloud();
    call(one.r, "signEstimate", one.id, "M0 0 L7 7", one.a);
    await settle();
    named(put("estimate.sign"), one.a);
    root?.unmount?.(); storage.clear(); server.sends.length = 0;

    const two = await cloud();
    const doc = two.d().estimates.find((x) => x.id === two.id)!.doc!;
    call(two.r, "approveEstimate", two.id, { optionId: doc.options[0]!.id, addonIds: [], signerName: "A", signature: "M0 0 L7 7", channel: "on_site" }, two.a);
    await settle();
    named(put("estimate.approve"), two.a);
    call(two.r, "countersignEstimate", two.id, "M1 1 L7 7");
    await settle();
    named(put("estimate.countersign"), two.a);
    root?.unmount?.(); storage.clear(); server.sends.length = 0;

    const three = await cloud("owner", (seed, id) => {
      Object.assign(seed.estimates.find((x) => x.id === id)!, { status: "approved", depositCents: 5000 });
      seed.jobs = seed.jobs.filter((j) => j.estimateId !== id);
    });
    call(three.r, "payDeposit", three.id, "cash");
    await settle();
    named(put("estimate.deposit"), three.a);
  });
  it("С3: the deposit a salesman takes on the invoice names them too", async () => {
    const { r, id, a, d } = await cloud("sales", (seed, est) => {
      const e = seed.estimates.find((x) => x.id === est)!;
      Object.assign(e, { status: "approved", depositCents: 5000, createdBy: seed.me });
      const job = { ...seed.jobs[0]!, id: "job-5243", estimateId: est, customerId: e.customerId, propertyId: e.propertyId, moneyHidden: undefined };
      seed.jobs = [...seed.jobs.filter((j) => j.estimateId !== est), job];
      seed.invoices = [...seed.invoices, { ...seed.invoices[0]!, id: "inv-5243", jobId: job.id, customerId: e.customerId, kind: "deposit", totalCents: 5000, paidCents: 0, paidAt: undefined }];
    });
    expect(d().invoices.some((i) => i.id === "inv-5243")).toBe(true);
    call(r, "payDeposit", id, "cash");
    await settle();
    named(put("estimate.deposit"), a);
  });
  it("С5: the link is asked for the client on the sheet, after the lead's move that waits in the queue", async () => {
    const { r, id, b, d } = await cloud("owner", (seed, est) => {
      const e = seed.estimates.find((x) => x.id === est)!;
      const lead = seed.leads.find((l) => l.status !== "won")!;
      Object.assign(lead, { customerId: e.customerId, propertyId: e.propertyId });
      seed.estimates = seed.estimates.filter((x) => x.id === est || x.leadId !== lead.id);
      seed.visits = seed.visits.filter((v) => v.leadId !== lead.id);
      Object.assign(e, { leadId: lead.id });
    });
    const lead = d().estimates.find((x) => x.id === id)!.leadId!;
    expect(call(r, "moveLeadClient", lead, { customerId: b })).not.toBe(NO_UNDO);
    await settle();
    const asked = call(r, "publishEstimateLink", id, b) as Promise<unknown>;
    await settle();
    expect(server.sends.map((x) => x.op.k)).toContain("lead.move");
    expect(links).toEqual([]);
    server.sends.splice(0).forEach((x) => x.d.resolve());
    await settle();
    await expect(asked).resolves.toEqual({ ok: true, token: "k".repeat(48) });
    expect(links).toEqual([[id, b]]);
  });
  it("С2: a card merged since is the same client — once, twice; a loop ends", () => {
    const c = (id: string, mergedIntoId?: string) => ({ id, mergedIntoId });
    const db = { customers: [c("a", "b"), c("b", "c"), c("c"), c("x", "y"), c("y", "x")] } as unknown as DB;
    expect(["a", "b", "c"].map((s) => sameClient(db, s, "c"))).toEqual([true, true, true]);
    expect([sameClient(db, "c", "a"), sameClient(db, "x", "c"), sameClient(db, undefined, "c"), sameClient(db, "a", undefined)]).toEqual([false, false, false, false]);
  });
  it("the link of the first client leaves the draft with him", async () => {
    const { r, id, b, d } = await cloud();
    const e = d().estimates.find((x) => x.id === id)!;
    call(r, "sendEstimate", id, "t".repeat(24), e.customerId);
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.token).toBeTruthy();
    const place = d().properties.find((p) => p.customerId === b)?.id ?? e.propertyId;
    const sent = d().estimates.find((x) => x.id === id)!;
    Object.assign(sent, { status: "draft" });
    call(r, "saveEstimate", { id, customerId: b, propertyId: place, clientFrom: { customerId: d().estimates.find((x) => x.id === id)!.customerId, propertyId: d().estimates.find((x) => x.id === id)!.propertyId }, title: e.title, doc: e.doc });
    await settle();
    expect(d().estimates.find((x) => x.id === id)!.token).toBeUndefined();
  });
});

describe("unit:estimateForClient — «Updated» on the client's page (#5381)", () => {
  const page = (d: DB, id: string) => localPortal(d, d.estimates.find((x) => x.id === id)!.token!, "Co", true)!;
  const edit = async (r: Root<P>, d: () => DB, id: string, over: object = {}) => {
    const e = d().estimates.find((x) => x.id === id)!;
    call(r, "saveEstimate", { id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: e.doc, leadId: e.leadId, ...over });
    await settle();
  };
  const send = async (r: Root<P>, id: string, to: string) => {
    call(r, "sendEstimate", id, undefined, to);
    await settle();
    await new Promise((f) => setTimeout(f, 5));
  };
  it("sent again by the same link — said; after a revoke or for another client — not", async () => {
    const { r, id, a, b, d } = await cloud();
    await send(r, id, a);
    expect(page(d(), id).updatedAt).toBeUndefined();
    await edit(r, d, id);
    await send(r, id, a);
    expect(page(d(), id).updatedAt).toBeTruthy();
    call(r, "revokeEstimateLink", id);
    await edit(r, d, id);
    await send(r, id, a);
    expect(page(d(), id)).toMatchObject({ status: "sent" });
    expect(page(d(), id).updatedAt).toBeUndefined();
    await edit(r, d, id); // the client changes in a draft only
    const from = d().estimates.find((x) => x.id === id)!;
    await edit(r, d, id, { customerId: b, propertyId: d().properties.find((p) => p.customerId === b)?.id ?? from.propertyId, clientFrom: { customerId: a, propertyId: from.propertyId } });
    await send(r, id, b);
    expect(page(d(), id)).toMatchObject({ status: "sent" });
    expect(page(d(), id).updatedAt).toBeUndefined();
  });
});

describe("unit:estimateForClient — the server's refusal", () => {
  it("С1: one try, a card with the reason, and the next op goes on", async () => {
    const { r, id, a, d } = await cloud();
    call(r, "sendEstimate", id, "t".repeat(24), a);
    call(r, "updateLead", d().leads[0]!.id, { name: "Next Op" });
    await settle();
    void call(r, "syncNow");
    await settle();
    const i = server.sends.findIndex((s) => s.op.k === "estimate.send");
    expect(i).toBeGreaterThan(-1);
    server.sends[i]!.d.reject(Object.assign(new Error("the estimate has another client now"), { code: "22023", hint: "estimate_client_changed", status: 400 }));
    await settle();
    void call(r, "syncNow");
    await settle();
    expect(server.sends.filter((s) => s.op.k === "estimate.send")).toHaveLength(1);
    expect(server.sends.some((s) => s.op.k === "lead.update")).toBe(true);
    const cards = JSON.parse(storage.get("octo.cloud.v1.rejected") ?? "[]") as { reason?: string; labelKey?: string; href?: string }[];
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ reason: "estimate_client_changed", labelKey: "est.rej.notSent", href: `/estimate/${id}` });
  });
});

/** #5245 (docs/specs/49 §14): whose estimate a save says it is, and what the queue does when the server refuses the client the person chose */
describe("unit:estimateClientSave — a client chosen without the network", () => {
  const est = (d: () => DB, id: string) => d().estimates.find((x) => x.id === id)!;
  const pair = (e: { customerId: string; propertyId: string }) => ({ customerId: e.customerId, propertyId: e.propertyId });
  /** two clients with an address besides the estimate's own */
  const others = (d: () => DB, a: string) => {
    const with_ = d().customers.filter((c) => c.id !== a && !c.mergedIntoId && d().properties.some((p) => p.customerId === c.id));
    return with_.slice(0, 2).map((c) => ({ customerId: c.id, propertyId: d().properties.find((p) => p.customerId === c.id)!.id })) as [{ customerId: string; propertyId: string }, { customerId: string; propertyId: string }];
  };
  const priced = (e: { doc?: unknown }, note: string) => ({ ...(e.doc as object), note });
  const saves = () => [...server.sends.map((x) => x.op).filter((o) => o.k === "estimate.save")];
  const waiting = () => queued("estimate.save");
  /** the queue sends (never awaited: the answer is the test's) */
  const go = async (r: Root<P>) => {
    void (valueOf(r).syncNow as () => Promise<void>)();
    await settle();
  };
  const refuse = async (hint?: string) => {
    const x = server.sends.splice(0)[0]!;
    x.d.reject(Object.assign(new Error("no"), { name: "PermanentError", status: 400, code: "22023", ...(hint ? { hint } : {}) }));
    await settle();
  };
  const cards = (r: Root<P>) => (valueOf(r).rejectedOps as { reason?: string; labelKey?: string; estimateEdit?: { customerId: string; doc: { note?: string } } }[]).filter((x) => x.estimateEdit);

  it("С1: the client not touched — the save says so, also when the screen is behind the store; a module cannot change him", async () => {
    const { r, id, a, d } = await cloud();
    const at = pair(est(d, id));
    const [b] = others(d, a);
    const save = (x: object) => call(r, "saveEstimate", { id, title: "T", doc: est(d, id).doc, ...x });
    save({ ...at, clientFrom: at });
    await go(r); // #5571: on its way — the next one is a save of its own
    save(b); // no clientFrom: a module's save with a client of its own
    await settle();
    expect(est(d, id).customerId).toBe(a);
    const all = [...saves(), ...waiting()];
    expect(all.length).toBeGreaterThanOrEqual(2);
    for (const op of all) expect(op).toMatchObject({ ...at, clientFrom: at });
  });
  it("С6: the editor was opened with A, the estimate is B's now — the save keeps B", async () => {
    const { r, id, a, b, d } = await cloud("owner", (seed, e) => {
      const x = seed.estimates.find((y) => y.id === e)!;
      const to = seed.customers.find((c) => c.id !== x.customerId && !c.mergedIntoId)!;
      Object.assign(x, { customerId: to.id });
    });
    const now = pair(est(d, id));
    expect(now.customerId).toBe(a);
    const old = { customerId: b, propertyId: "old-place" };
    call(r, "saveEstimate", { id, title: "T", doc: est(d, id).doc, ...old, clientFrom: old });
    await settle();
    expect(pair(est(d, id))).toEqual(now);
    expect([...saves(), ...waiting()][0]).toMatchObject({ ...now, clientFrom: now });
  });
  it("С2: A → V, then an edit; the server has another client: both leave, one card with the last edit, the phone has A again; a later save of V's lines is refused too", async () => {
    const { r, id, a, d } = await cloud();
    const at = pair(est(d, id));
    const [v] = others(d, a);
    const doc = est(d, id).doc;
    call(r, "saveEstimate", { id, title: "T", doc: priced({ doc }, "one"), ...v, clientFrom: at });
    await settle();
    call(r, "saveEstimate", { id, title: "T", doc: priced({ doc }, "two"), ...v, clientFrom: v });
    await settle();
    const opened = clientOpened(est(d, id));
    await go(r);
    expect(saves()[0]).toMatchObject({ ...v, clientFrom: at });
    await refuse("estimate_client_changed");
    expect(waiting()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "estimate_client_changed", labelKey: "est.rej.editsNotSaved", estimateEdit: { customerId: v.customerId, doc: { note: "two" } } }]);
    expect(pair(est(d, id))).toEqual(at);
    // С10: the estimate opened again before it is read again: its save names a version the server never had
    expect(est(d, id).serverVersion?.rowVersion).toBe(-1);
    call(r, "saveEstimate", { id, title: "T", doc: est(d, id).doc, ...at, clientFrom: at, base: est(d, id).serverVersion });
    await settle();
    expect([...saves(), ...waiting()].at(-1)).toMatchObject({ ...at, base: { rowVersion: -1 } });
    // …and an editor still open with V (or its draft after a restart): «V, as it was opened» is not «nobody touched the client»
    expect(opened).toEqual({ ...v, unsent: at });
    call(r, "saveEstimate", { id, title: "T", doc: priced({ doc }, "three"), ...v, clientFrom: opened });
    await settle();
    expect([...saves(), ...waiting()].at(-1)).toMatchObject({ ...v, clientFrom: at });
  });
  it("С4: A → V → A: V is refused, the return to A still goes and changes no client; no card", async () => {
    const { r, id, a, d } = await cloud();
    const at = pair(est(d, id));
    const [v] = others(d, a);
    const doc = est(d, id).doc;
    call(r, "saveEstimate", { id, title: "T", doc: priced({ doc }, "one"), ...v, clientFrom: at });
    await settle();
    await go(r); // #5571: V is on its way — the return goes after it, not in its place
    const undo = undoOf(call(r, "saveEstimate", { id, title: "T", doc: priced({ doc }, "back"), ...at, clientFrom: v }));
    await refuse("estimate_client_changed");
    expect(cards(r)).toEqual([]);
    const left = [...saves(), ...waiting()];
    expect(left[0]).toMatchObject({ ...at, clientFrom: at, doc: { note: "back" } });
    // «Вернуть» of the return: it would show the refused client with nothing in the queue — it does nothing
    undo();
    await settle();
    expect(est(d, id).customerId).toBe(a);
    expect([...saves(), ...waiting()].length).toBeGreaterThan(0);
  });
  it("С4а (#5571): A → V → A while both wait: one save, and it changes no client", async () => {
    const { r, id, a, d } = await cloud();
    const at = pair(est(d, id));
    const [v] = others(d, a);
    call(r, "saveEstimate", { id, title: "T", doc: priced(est(d, id), "one"), ...v, clientFrom: at });
    await settle();
    call(r, "saveEstimate", { id, title: "T", doc: priced(est(d, id), "back"), ...at, clientFrom: { ...v, unsent: at } });
    await settle();
    expect(waiting()).toHaveLength(1);
    expect(waiting()[0]).toMatchObject({ ...at, clientFrom: at, doc: { note: "back" } });
    expect(est(d, id)).toMatchObject(at);
    expect(est(d, id).clientUnsent).toBeUndefined();
  });
  it("«Отменить изменение…» of the stuck choice of V: his lines do not stay in the queue as «nobody touched the client»", async () => {
    const { r, id, a, d } = await cloud();
    const at = pair(est(d, id));
    const [v] = others(d, a);
    call(r, "saveEstimate", { id, title: "T", doc: priced(est(d, id), "one"), ...v, clientFrom: at });
    await settle();
    call(r, "saveEstimate", { id, title: "T", doc: priced(est(d, id), "two"), ...v, clientFrom: { ...v, unsent: at } });
    await settle();
    const first = (JSON.parse(storage.get("octo.outbox.v1")!) as { id: string }[])[0]!;
    expect(call(r, "discardOp", first.id)).toBe(true);
    await settle();
    expect(waiting()).toEqual([]);
    // opened again before anything is read: the first client, and a version no save passes with
    expect(est(d, id)).toMatchObject({ ...at, serverVersion: { rowVersion: -1 } });
    expect(clientOpened(est(d, id))).toEqual(at);
  });
  it("a new estimate and its client changed at once, all without the network: one save makes it for the last client (#5571)", async () => {
    const { r, a, id, d } = await cloud();
    const at = pair(est(d, id));
    const [v] = others(d, a);
    const doc = est(d, id).doc;
    const made = "e5245000-0000-4000-8000-000000000001";
    call(r, "saveEstimate", { id: made, title: "T", doc, ...at });
    await settle();
    call(r, "saveEstimate", { id: made, title: "T", doc, ...v, clientFrom: at });
    await settle();
    const q = waiting().filter((o) => o.id === made);
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject(v);
    expect(q[0]).not.toHaveProperty("clientFrom");
  });
  it("«Сделать копию» of the refused edits: to the lead's client now, his tax (exempt — none)", async () => {
    let to: { customerId: string; propertyId: string } | undefined;
    const { r, id, a, d } = await cloud("owner", (seed, x) => {
      const e = seed.estimates.find((y) => y.id === x)!;
      const c = seed.customers.filter((y) => y.id !== e.customerId && !y.mergedIntoId && seed.properties.some((p) => p.customerId === y.id))[1]!;
      to = { customerId: c.id, propertyId: seed.properties.find((p) => p.customerId === c.id)!.id };
      c.taxExempt = true;
      const lead = seed.leads.find((l) => l.status !== "won")!;
      Object.assign(lead, to);
      Object.assign(e, { leadId: lead.id });
      e.doc!.settings.tax = { ...e.doc!.settings.tax, enabled: true, rateBps: 950 };
    });
    const at = pair(est(d, id));
    const v = others(d, a).find((x) => x.customerId !== to!.customerId)!;
    call(r, "saveEstimate", { id, title: "T", doc: est(d, id).doc, ...v, clientFrom: at });
    await settle();
    await go(r);
    await refuse("estimate_client_changed");
    const rid = (valueOf(r).rejectedOps as { id: string }[])[0]!.id;
    const made = call(r, "copyRejectedEstimate", rid) as { estimateId: string };
    await settle();
    const copy = est(d, made.estimateId);
    expect(pair(copy)).toEqual(to);
    expect(copy.doc!.settings.tax.enabled).toBe(false);
  });
  it("«Сделать копию» (#5154): the copy is a new estimate — the company's tax of now, not the one the refused edits had", async () => {
    const { r, id, a, d } = await cloud("owner", (seed, x) => {
      const e = seed.estimates.find((y) => y.id === x)!;
      const c = seed.customers.filter((y) => y.id !== e.customerId && !y.mergedIntoId && seed.properties.some((p) => p.customerId === y.id))[1]!;
      const lead = seed.leads.find((l) => l.status !== "won")!;
      Object.assign(lead, { customerId: c.id, propertyId: seed.properties.find((p) => p.customerId === c.id)!.id });
      Object.assign(e, { leadId: lead.id });
      e.doc!.settings.tax = { ...e.doc!.settings.tax, enabled: true, rateBps: 950 };
      seed.company!.estimate.salesTax = { enabled: true, ratePpm: 88750 };
    });
    const at = pair(est(d, id));
    const v = others(d, a)[0]!;
    call(r, "saveEstimate", { id, title: "T", doc: est(d, id).doc, ...v, clientFrom: at });
    await settle();
    await go(r);
    await refuse("estimate_client_changed");
    const rid = (valueOf(r).rejectedOps as { id: string }[])[0]!.id;
    const made = call(r, "copyRejectedEstimate", rid) as { estimateId: string };
    await settle();
    expect(est(d, made.estimateId).doc!.settings.tax).toMatchObject({ enabled: true, ratePpm: 88750 });
  });
  it("С9: any other refusal, after its tries: the client and the lines leave together, the words are kept", async () => {
    const { r, id, a, d } = await cloud("owner", (seed, e) => void Object.assign(seed.estimates.find((x) => x.id === e)!, { serverVersion: { versionId: "v1", rowVersion: 2 } }));
    const at = pair(est(d, id));
    const [v] = others(d, a);
    call(r, "saveEstimate", { id, title: "T", doc: priced(est(d, id), "one"), ...v, clientFrom: at });
    await settle();
    for (let i = 0; i < 5; i++) {
      if (!server.sends.length) await go(r);
      expect(server.sends.length, `try ${i + 1}`).toBeGreaterThan(0);
      const x = server.sends.splice(0)[0]!;
      x.d.reject(Object.assign(new Error("customer_do_not_service"), { name: "PermanentError", status: 400, code: "P0001" }));
      await settle();
    }
    expect(waiting()).toEqual([]);
    expect(cards(r)).toMatchObject([{ reason: "estimate_not_saved", labelKey: "est.rej.editsNotSaved", estimateEdit: { doc: { note: "one" } } }]);
    expect(pair(est(d, id))).toEqual(at);
  });
});
