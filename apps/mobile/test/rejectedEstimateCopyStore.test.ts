/**
 * unit:rejectedEstimateCopyStore — #2478 (спека 65 §3.5, С7, В3): the client signed while the phone's edits of a sent
 * estimate waited; the server refused the save (estimate_signed_meanwhile) and the card keeps the edits. «Сделать копию»
 * makes a new draft estimate from them (same client, place, lead, title; fresh ids; costs) — through the queue like any
 * save (rule 6) — and the card goes; «Вернуть» takes both back (rule 5). Harness as test/estimateSaveFromStatusStore.test.ts.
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
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { forgetRejected } from "../src/data/outboxOwner";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB, EstimateDoc } from "../src/data/types";

type Value = {
  db: DB;
  mode: string;
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string }) => () => boolean;
  estimateTerms: (at: { customerId?: string; leadId?: string }) => { text: string; lang: string };
  estimateTermsOnClientChange: (cur: string | undefined, at: { from: { customerId?: string }; to: { customerId?: string } }) => string;
  [k: string]: unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

function company(): DB {
  const d = makeSeed();
  const c = d.customers[0]!;
  void c;
  return { ...d, me: "u1", costsVisible: true } as DB;
}
async function signedIn(over: Partial<DB> = {}): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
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


const OWNER = { userId: "u1", companyId: "c1" };
const signedDoc = (d: DB) => d.estimates.find((e) => e.doc)!;
function refused(d: DB) {
  const e = signedDoc(d);
  const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, unitCostCents: undefined })) })) } as EstimateDoc;
  const line = doc.options[0]!.lines[0]!;
  return {
    e, line,
    rec: {
      id: "ob-9", owner: OWNER, kind: "estimate.save", what: "estimate", href: `/estimate/${e.id}`, labelKey: "est.rej.signedMeanwhile",
      reason: "estimate_signed_meanwhile", error: "refused", at: new Date().toISOString(),
      estimateEdit: { title: "Edited offline (test)", customerId: e.customerId, propertyId: e.propertyId, leadId: "lead-x", doc, costs: { [line.id]: 4321 } },
    },
  };
}

describe("unit:rejectedEstimateCopyStore — #5152: the cards leave the device", () => {
  const KEY = "octo.cloud.v1.rejected";
  const onDisk = () => (JSON.parse(storage.get(KEY) ?? "[]") as { id: string }[]).map((x) => x.id);
  it("older than 30 days: gone from the device on start, whoever's; the fresh ones stay", async () => {
    const { rec } = refused(company());
    const old = new Date(Date.now() - 31 * 24 * 3600_000).toISOString();
    storage.set(KEY, JSON.stringify([{ ...rec, id: "old", at: old }, { ...rec, id: "old-2", owner: { userId: "u2", companyId: "c1" }, at: old }, rec, { ...rec, id: "undated", at: "" }]));
    await signedIn();
    await settle();
    expect(onDisk()).toEqual(["ob-9", "undated"]);
  });
  it("the sign-out that erases: mine leave the open app and the device, another person's stay", async () => {
    const { rec } = refused(company());
    storage.set(KEY, JSON.stringify([rec, { ...rec, id: "z", owner: { userId: "u2", companyId: "c1" } }]));
    const r = await signedIn();
    forgetRejected("u1", Date.now());
    await settle();
    expect(valueOf(r).rejectedOps).toEqual([]);
    expect(onDisk()).toEqual(["z"]);
  });
  it("«Вернуть» of a card pressed after the erasing sign-out does not put it back; a card made later is kept", async () => {
    const { rec } = refused(company());
    storage.set(KEY, JSON.stringify([rec, { ...rec, id: "later", at: new Date(Date.now() + 60_000).toISOString() }]));
    const r = await signedIn();
    const undo = (valueOf(r).dismissRejected as (id: string) => () => unknown)("ob-9");
    await settle();
    forgetRejected("u1", Date.now());
    await settle();
    undo();
    await settle();
    expect(onDisk()).toEqual(["later"]);
  });
  it("told while the list is still loading: applied to what the load brings", async () => {
    const { rec } = refused(company());
    storage.set(KEY, JSON.stringify([rec]));
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    root = render(StoreProvider as (p: P) => unknown, { children: null });
    forgetRejected("u1", Date.now());
    await settle();
    expect(onDisk()).toEqual([]);
  });
});

describe("unit:rejectedEstimateCopyStore — #2478", () => {
  it("«Сделать копию»: a new draft with the edits goes to the queue, the card goes, the signed one is untouched", async () => {
    const { e, line, rec } = refused(company());
    storage.set("octo.cloud.v1.rejected", JSON.stringify([rec]));
    const r = await signedIn();
    expect((valueOf(r).rejectedOps as { id: string }[]).map((x) => x.id)).toEqual(["ob-9"]);
    const before = JSON.stringify(valueOf(r).db.estimates.find((x) => x.id === e.id));
    const out = (valueOf(r).copyRejectedEstimate as (id: string) => { estimateId: string } | null)("ob-9")!;
    await settle();
    expect(out.estimateId).not.toBe(e.id);
    const copy = valueOf(r).db.estimates.find((x) => x.id === out.estimateId)!;
    expect(copy).toMatchObject({ status: "draft", customerId: e.customerId, propertyId: e.propertyId, title: "Edited offline (test)", leadId: "lead-x" });
    expect(copy.doc!.options[0]!.lines.map((l) => l.id)).not.toContain(line.id);
    expect(copy.doc!.options[0]!.lines[0]!.unitCostCents).toBe(4321);
    expect(JSON.stringify(valueOf(r).db.estimates.find((x) => x.id === e.id))).toBe(before);
    expect(valueOf(r).rejectedOps).toEqual([]);
    await tick();
    const op = server.sends.find((x) => x.op.k === "estimate.save")!.op;
    expect(op).toMatchObject({ id: out.estimateId, customerId: e.customerId, leadId: "lead-x", title: "Edited offline (test)" });
    expect(Object.values(op.costs as Record<string, number>)).toContain(4321);
    expect("fromStatus" in op).toBe(false);
  });
  it("«Вернуть» takes the copy and the card back", async () => {
    const { rec } = refused(company());
    storage.set("octo.cloud.v1.rejected", JSON.stringify([rec]));
    const r = await signedIn();
    const n = valueOf(r).db.estimates.length;
    const out = (valueOf(r).copyRejectedEstimate as (id: string) => { estimateId: string; undo: () => unknown } | null)("ob-9")!;
    await settle();
    expect(valueOf(r).db.estimates.length).toBe(n + 1);
    out.undo();
    await settle();
    expect(valueOf(r).db.estimates.length).toBe(n);
    expect((valueOf(r).rejectedOps as { id: string }[]).map((x) => x.id)).toEqual(["ob-9"]);
  });
  it("no such card, or a card without edits: nothing", async () => {
    const { rec } = refused(company());
    const { estimateEdit: _e, ...bare } = rec;
    storage.set("octo.cloud.v1.rejected", JSON.stringify([{ ...bare, id: "ob-8" }]));
    const r = await signedIn();
    const copy = valueOf(r).copyRejectedEstimate as (id: string) => unknown;
    expect(copy("nope")).toBeNull();
    expect(copy("ob-8")).toBeNull();
  });
  it("#5152: another phone linked the lead first — the link and the estimate behind it are refused; what was typed is on the card, the draft goes to the lead's client", async () => {
    const seed = company();
    const [a, b] = seed.customers.filter((c) => !c.mergedIntoId && c.status !== "do_not_service" && seed.properties.some((p) => p.customerId === c.id));
    const place = seed.properties.find((p) => p.customerId === b!.id)!;
    const lead = seed.leads.find((l) => !l.customerId)!;
    const doc = signedDoc(seed).doc!;
    const item = (id: string, op: object) => ({ id, op, at: new Date(0).toISOString(), tries: 4, owner: OWNER });
    const NEW = { est: "11111111-1111-4111-8111-111111111111", prop: "22222222-2222-4222-8222-222222222222" };
    storage.set("octo.outbox.v1", JSON.stringify([
      item("ob-link", { k: "lead.link", leadId: lead.id, customerId: a!.id, propertyId: NEW.prop, newProperty: { address: "1 New St", city: "Reno" }, byHand: true }),
      item("ob-est", { k: "estimate.save", id: NEW.est, versionId: "v1", customerId: a!.id, propertyId: NEW.prop, leadId: lead.id, title: "Typed offline (test)", doc, costs: {}, totalCents: 100, depositCents: 0, marginPct: null }),
    ]));
    const theirs = { ...seed, leads: seed.leads.map((l) => (l.id === lead.id ? { ...l, customerId: b!.id, propertyId: place.id } : l)) };
    const r = await signedIn(theirs);
    const no = { message: "no", status: 400, code: "22023" };
    for (let k = 0; k < 12 && !(valueOf(r).rejectedOps as { reason?: string }[]).some((x) => x.reason === "estimate_not_saved"); k++) {
      for (const x of server.sends.splice(0)) x.d.reject(Object.assign(new Error("no"), no));
      server.loads.splice(0).forEach((d) => d.resolve(theirs));
      await tick();
    }
    const card = (valueOf(r).rejectedOps as { id: string; reason?: string; estimateEdit?: { title: string } }[]).find((x) => x.reason === "estimate_not_saved")!;
    expect(card.estimateEdit?.title).toBe("Typed offline (test)");
    server.loads.splice(0).forEach((d) => d.resolve(theirs));
    await settle();
    const out = (valueOf(r).copyRejectedEstimate as (id: string) => { estimateId: string } | null)(card.id)!;
    await settle();
    expect(valueOf(r).db.estimates.find((x) => x.id === out.estimateId)).toMatchObject({ status: "draft", title: "Typed offline (test)", customerId: b!.id, propertyId: place.id, leadId: lead.id });
    expect((valueOf(r).rejectedOps as { id: string }[]).some((x) => x.id === card.id)).toBe(false);
  }, 40_000);
  it("#5618 С1, С2: two saves in the queue refused one after the other — one card; refused again with other edits after a restart — both stay", async () => {
    const seed = company();
    const e = seed.estimates.find((x) => x.doc && x.status === "draft") ?? signedDoc(seed);
    const at = (q: string, savedAt: string) => ({ ...e.doc!, savedAt, options: e.doc!.options.map((o, i) => (i ? o : { ...o, lines: o.lines.map((l, j) => (j ? l : { ...l, quantity: q })) })) });
    const item = (id: string, q: string, savedAt: string) => ({ id, at: new Date(0).toISOString(), tries: 4, owner: OWNER, op: { k: "estimate.save", id: e.id, versionId: `v-${id}`, base: { versionId: "v0", rowVersion: 1 }, customerId: e.customerId, propertyId: e.propertyId, title: "T", doc: at(q, savedAt), costs: {}, totalCents: 1, depositCents: 0, marginPct: null } });
    const kept = (r: Root<P>) => (valueOf(r).rejectedOps as { estimateEdit?: { doc: EstimateDoc } }[]).flatMap((x) => (x.estimateEdit ? [String(x.estimateEdit.doc.options[0]!.lines[0]!.quantity)] : []));
    const refuseAll = async (r: Root<P>, n: number) => {
      for (let k = 0, no = 0; k < 20 && no < n; k++) {
        for (const x of server.sends.splice(0)) { x.d.reject(Object.assign(new Error("no"), { message: "no", status: 400, code: "22023", hint: "property_deleted" })); no += 1; }
        await settle();
        server.loads.splice(0).forEach((d) => d.resolve(seed));
        await tick();
      }
    };
    storage.set("octo.outbox.v1", JSON.stringify([item("ob-1", "71", "2026-12-26T10:00:01.000Z"), item("ob-2", "72", "2026-12-26T10:00:02.000Z")]));
    let r = await signedIn(seed);
    await refuseAll(r, 2);
    expect(kept(r)).toEqual(["72"]);
    r.unmount();
    root = null;
    storage.set("octo.outbox.v1", JSON.stringify([item("ob-3", "73", "2026-12-26T11:00:00.000Z")]));
    r = await signedIn(seed);
    await refuseAll(r, 1);
    expect(kept(r)).toEqual(["72", "73"]);
    expect(JSON.parse(storage.get("octo.cloud.v1.rejected")!)).toHaveLength(2);
  }, 40_000);
  it("#5618 С4: the edits of a card sent again wait in the queue, then others are typed — neither replaces the other; both refused — both cards", async () => {
    const seed = company();
    const e = seed.estimates.find((x) => x.doc && x.status === "draft") ?? signedDoc(seed);
    const at = (q: string, savedAt: string) => ({ ...e.doc!, savedAt, options: e.doc!.options.map((o, i) => (i ? o : { ...o, lines: o.lines.map((l, j) => (j ? l : { ...l, quantity: q })) })) });
    const base = { versionId: "v0", rowVersion: 1 };
    const live = { ...seed, estimates: seed.estimates.map((x) => (x.id === e.id ? { ...x, serverVersion: base } : x)) };
    const op = { k: "estimate.save", id: e.id, versionId: "v-77", base, customerId: e.customerId, propertyId: e.propertyId, title: "T", doc: at("77", "2026-12-26T10:00:01.000Z"), costs: {}, totalCents: 1, depositCents: 0, marginPct: null };
    storage.set("octo.cloud.v1.rejected", JSON.stringify([{ id: `trash-u1-est-${e.id}~old`, owner: OWNER, kind: "estimate.save", what: "change", href: "/settings/trash", reason: "customer_in_trash", error: "x", at: new Date().toISOString(), again: { parent: { kind: "customer", id: e.customerId }, op } }]));
    const r = await signedIn(live);
    expect((valueOf(r).resendAfterTrash as (id: string) => boolean)(`trash-u1-est-${e.id}~old`)).toBe(true);
    await settle();
    valueOf(r).saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: "T", doc: at("84", "") });
    await settle();
    const no = () => Object.assign(new Error("no"), { message: "no", status: 400, code: "22023", hint: "property_deleted" });
    const kept = () => (valueOf(r).rejectedOps as { estimateEdit?: { doc: EstimateDoc } }[]).flatMap((x) => (x.estimateEdit ? [String(x.estimateEdit.doc.options[0]!.lines[0]!.quantity)] : []));
    for (let k = 0; k < 14 && kept().length < 2; k++) {
      await tick();
      server.sends.splice(0).forEach((x) => x.d.reject(no()));
      await settle();
      server.loads.splice(0).forEach((d) => d.resolve(live));
      await settle();
    }
    expect(kept()).toEqual(["77", "84"]);
  }, 40_000);
});
