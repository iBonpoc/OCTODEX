/**
 * unit:leadMove — #4841 «Не тот клиент?» (docs/specs/04 §16): the lead with its draft and visit goes to another client, a new one or none.
 * The demo does what the server does (T789), the refusals are the server's words. Harness as test/leadLinkClient.test.ts. Test data.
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
import { StoreProvider } from "../src/data/store";
import type { DB } from "../src/data/types";
import { leadMoveBlock, leadMoveNext, type LeadMoveTo } from "../src/data/leadMove";
import { createdOf } from "../src/data/outboxDeps";
import { rejectedOf } from "../src/data/outboxRejected";
import { opOnForeignDeal } from "../src/data/salesForeign";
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
  Object.assign(auth, { ready: true, session: null, company: null, userId: null });
});
afterEach(() => {
  root?.unmount?.();
  root = null;
});

const AT = "2026-12-24T12:00:00.000Z";
type Any = Record<string, unknown>;
/** a lead at client A with one draft and one planned visit; B — another client with a place; both are older than the lead */
function scene(over: { estimate?: Any; visit?: Any; lead?: Any; a?: Any; b?: Any } = {}): DB {
  const d = makeSeed();
  const est = d.estimates[0]!;
  const vis = d.visits[0]!;
  const client = (id: string, phone: string, x: Any = {}) => ({ id, name: `T ${id}`, phone, balanceCents: 0, status: "active", sourceId: d.sources[0]!.id, createdAt: "2026-01-01T00:00:00.000Z",
    people: [{ id: `${id}-m`, name: `T ${id}`, role: "main", phones: [{ number: phone, label: "mobile", primary: true }], emails: [] }], ...x });
  const place = (id: string, customerId: string) => ({ id, customerId, address: `${id} St`, city: "Pasadena, CA", stories: 1 });
  return {
    ...d,
    customers: [client("A", "+13235550001", over.a), client("B", "+13235550002", over.b)],
    properties: [place("Ap", "A"), place("Bp", "B")],
    leads: [{ ...d.leads[0]!, id: "L", name: "Lee Park", phone: "+13235550009", email: undefined, address: undefined, people: undefined, language: undefined, receivedAt: "2026-12-01T00:00:00.000Z", status: "booked", customerId: "A", propertyId: "Ap", ...over.lead }],
    estimates: over.estimate === null ? [] : [{ ...est, id: "E", customerId: "A", propertyId: "Ap", leadId: "L", status: "draft", token: "first-client", sentAt: undefined, lastSentAt: undefined, ...over.estimate }],
    visits: [{ ...vis, id: "V", jobId: undefined, leadId: "L", propertyId: "Ap", step: "scheduled", closed: undefined, kind: "inspection", customerNotifiedAt: AT, ...over.visit }],
    jobs: [], invoices: [],
  } as unknown as DB;
}
const none = (d: DB): DB => ({ ...d, estimates: [], visits: [] });
const block = (d: DB, to: LeadMoveTo) => leadMoveBlock(d, d.leads[0]!, to);

describe("unit:leadMove — why a lead may not go (the server's words, T789)", () => {
  it("a draft and a planned visit go; the client who was not told yet", () => {
    expect(block(scene(), { customerId: "B" })).toBeNull();
    expect(block(scene(), "new")).toBeNull();
  });
  it.each([
    ["a sent estimate", scene({ estimate: { status: "sent", sentAt: AT } }), "lead_estimate_sent"],
    ["С21: a draft that went out once", scene({ estimate: { lastSentAt: AT } }), "lead_estimate_sent"],
    ["the tech is on his way", scene({ visit: { step: "en_route" } }), "lead_visit_started"],
    ["a visit of a job", scene({ visit: { jobId: "J" } }), "lead_has_job"],
    ["a won lead", scene({ lead: { status: "won" } }), "lead_is_won"],
    ["a draft of a third client", scene({ estimate: { customerId: "C" } }), "lead_estimate_other_client"],
    ["another person's deal", scene({ estimate: { moneyHidden: true } }), "lead_estimate_not_yours"],
    ["«do not service» with a draft", scene({ b: { status: "do_not_service" } }), "lead_client_no_service"],
  ])("%s", (_n, d, why) => expect(block(d, { customerId: "B" })).toBe(why));
  it("«do not service»: a bare lead may go; without a client — only a bare lead", () => {
    expect(block(none(scene({ b: { status: "do_not_service" } })), { customerId: "B" })).toBeNull();
    expect(block(scene(), null)).toBe("lead_unlink_has_work");
    expect(block(none(scene()), null)).toBeNull();
  });
  it("С23: the client made from this lead is merged, not left empty — an older one with the same number is not «made here»", () => {
    const his = { phone: "+13235550009", people: [{ id: "k", name: "Renamed", role: "main", phones: [{ number: "(323) 555-0009", label: "mobile" }], emails: [] }] };
    expect(block(scene({ a: { ...his, createdAt: "2026-12-02T00:00:00.000Z" } }), { customerId: "B" })).toBe("lead_client_made_here");
    expect(block(scene({ a: his }), { customerId: "B" })).toBeNull();
  });
});

describe("unit:leadMove — what the phone writes at once", () => {
  it("С19: the lead, the draft and the visit are at B's place; «the client is told» is off; A keeps nothing of the request's language", () => {
    const d = scene({ lead: { language: "es" }, a: { people: [{ id: "A-m", name: "T A", role: "main", phones: [], emails: [], language: "es", languageSource: "request", languageSourceAt: AT }] }, b: { status: "archived", statusReason: "x" } });
    const n = leadMoveNext(d, "L", { customerId: "B", propertyId: "Bp" }, { activityId: "act", at: AT });
    expect(n.leads[0]).toMatchObject({ customerId: "B", propertyId: "Bp" });
    // #5243: the link made for A is not B's
    expect(n.estimates[0]).toMatchObject({ customerId: "B", propertyId: "Bp", token: undefined });
    expect(n.visits[0]).toMatchObject({ propertyId: "Bp", customerNotifiedAt: undefined });
    expect(n.customers.find((c) => c.id === "A")!.people![0]).toEqual({ id: "A-m", name: "T A", role: "main", phones: [], emails: [] });
    const b = n.customers.find((c) => c.id === "B")!;
    expect([b.status, b.statusReason, b.people![0]!.language]).toEqual(["active", undefined, "es"]);
    expect(n.activities.find((a) => a.id === "act")).toMatchObject({ kind: "edited", subjectId: "L", meta: { what: "client", from: "A", to: "B" } });
  });
  it("a language chosen by hand, or one another lead of A asked in, stays", () => {
    const people = (x: Any) => ({ people: [{ id: "A-m", name: "T A", role: "main", phones: [], emails: [], language: "es", ...x }] });
    const hand = leadMoveNext(scene({ lead: { language: "es" }, a: people({}) }), "L", { customerId: "B", propertyId: "Bp" }, { activityId: "x", at: AT });
    expect(hand.customers[0]!.people![0]!.language).toBe("es");
    const d = scene({ lead: { language: "es" }, a: people({ languageSource: "request", languageSourceAt: AT }) });
    const two = leadMoveNext({ ...d, leads: [...d.leads, { ...d.leads[0]!, id: "L2" }] }, "L", { customerId: "B", propertyId: "Bp" }, { activityId: "x", at: AT });
    expect(two.customers[0]!.people![0]!.language).toBe("es");
  });
});

describe("unit:leadMove — the store: one action, one «Вернуть», one op", () => {
  /** a lead of the demo at its first client, with a draft and an inspection */
  async function linked(r: Root<P>) {
    const d = () => valueOf(r).db;
    const lead = d().leads.find((l) => !l.customerId && l.status !== "won")!;
    const [a, b] = d().customers.filter((c) => !c.mergedIntoId && c.status !== "archived" && c.status !== "do_not_service" && d().properties.some((p) => p.customerId === c.id));
    call(r, "linkLeadToClient", lead.id, a!.id);
    await settle();
    return { d, lead, a: a!, b: b! };
  }
  it("to another client: a place is made when he has none on the lead's street; «Вернуть» brings all back", async () => {
    const r = await demo();
    const { d, lead, a, b } = await linked(r);
    const before = { places: d().properties.length, clients: d().customers.length };
    const undo = call(r, "moveLeadClient", lead.id, { customerId: b.id }) as () => boolean;
    await settle();
    const l = d().leads.find((x) => x.id === lead.id)!;
    expect(l.customerId).toBe(b.id);
    expect(d().properties.find((p) => p.id === l.propertyId)!.customerId).toBe(b.id);
    expect(undo()).toBe(true);
    await settle();
    expect(d().leads.find((x) => x.id === lead.id)!.customerId).toBe(a.id);
    expect({ places: d().properties.length, clients: d().customers.length }).toEqual(before);
  });
  it("С24: to a new client: he is made from the lead; without a client: none is left; the same client, a lead without one — nothing", async () => {
    const r = await demo();
    const { d, lead, a, b } = await linked(r);
    expect(call(r, "moveLeadClient", lead.id, { customerId: a.id })).toBe(NO_UNDO);
    const n = d().customers.length;
    const undo = call(r, "moveLeadClient", lead.id, "new") as () => boolean;
    await settle();
    expect(d().customers.length).toBe(n + 1);
    expect(d().customers.find((c) => c.id === d().leads.find((x) => x.id === lead.id)!.customerId)).toMatchObject({ name: lead.name, status: "prospect" });
    expect(undo()).toBe(true);
    await settle();
    call(r, "moveLeadClient", lead.id, null);
    await settle();
    expect(d().leads.find((x) => x.id === lead.id)).toMatchObject({ customerId: undefined, propertyId: undefined });
    expect(call(r, "moveLeadClient", lead.id, { customerId: b.id })).toBe(NO_UNDO);
  });
});

describe("unit:leadMove — С23 in the store", () => {
  it("the client an estimate has just made from the lead is not left empty: refused, as on the server", async () => {
    const r = await demo();
    const lead = valueOf(r).db.leads.find((l) => !l.customerId && l.status !== "won" && l.phone)!;
    call(r, "leadEstimateTarget", lead.id, undefined, { not: valueOf(r).db.customers.map((c) => c.id) });
    await settle();
    const l = valueOf(r).db.leads.find((x) => x.id === lead.id)!;
    expect(l.customerId).toBeTruthy();
    const other = valueOf(r).db.customers.find((c) => c.id !== l.customerId && !c.mergedIntoId)!;
    expect(leadMoveBlock(valueOf(r).db, l, { customerId: other.id })).toBe("lead_client_made_here");
    expect(call(r, "moveLeadClient", lead.id, { customerId: other.id })).toBe(NO_UNDO);
  });
});

describe("unit:leadMove — the queue", () => {
  const op = { k: "lead.move", leadId: "L", moveId: "m", fromCustomerId: "A", toCustomerId: "N", propertyId: "Np", newProperty: { address: "1 St", city: "Reno" }, newClient: true } as const;
  const [N, Np] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
  it("it makes the new client and his place: what is saved for them waits for it; to an existing one — nothing is made", () => {
    expect([...createdOf({ id: "x", op: { ...op, toCustomerId: N, propertyId: Np }, at: AT, tries: 0 } as never)]).toEqual([N, Np]);
    expect([...createdOf({ id: "x", op: { k: "lead.move", leadId: "L", moveId: "m", fromCustomerId: "A", toCustomerId: N, propertyId: Np }, at: AT, tries: 0 } as never)]).toEqual([]);
  });
  it("С22: a refusal is a card on the lead with the reason; an old edit of the draft keeps what was typed", () => {
    const item = (o: unknown) => ({ id: "ob", op: o, at: AT, tries: 1 }) as never;
    expect(rejectedOf(item(op), "x", 0, null, "lead_estimate_sent")).toMatchObject({ what: "change", href: "/lead/L", labelKey: "leadMove.rej.title", reason: "lead_estimate_sent" });
    expect(rejectedOf(item({ k: "lead.book", leadId: "L" }), "x", 0, null, "lead_client_changed")).toMatchObject({ href: "/lead/L", reason: "lead_client_changed" });
    const d = scene();
    const save = { k: "estimate.save", id: "E", customerId: "A", propertyId: "Ap", leadId: "L", title: "typed", doc: d.estimates[0]!.doc };
    expect(rejectedOf(item(save), "x", 0, null, "lead_client_changed")).toMatchObject({ what: "estimate", reason: "estimate_not_saved", estimateEdit: { title: "typed", leadId: "L" } });
  });
  it("a salesman does not queue a move of a lead with another person's deal", () => {
    expect(opOnForeignDeal(scene({ estimate: { moneyHidden: true } }), op)).toBe(true);
    expect(opOnForeignDeal(scene(), op)).toBe(false);
  });
});
