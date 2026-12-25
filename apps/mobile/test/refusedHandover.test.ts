/**
 * unit:refusedHandover — #5387 PR 1: a change the server refused never leaves the phone before its card is on the device. The op
 * is taken out of the queue and its card put there in ONE write (data/refusedHandover.ts); from the queue the card goes to the
 * list of refused changes, and leaves the queue only once the device has it there. Nothing refused is ever sent again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
/** the keys the device refuses to write (full storage) */
const full = new Set<string>();
/** the device's whole room, characters */
let room = Infinity;
const used = () => [...storage.values()].reduce((n, x) => n + x.length, 0);
/** looked at after every write: what an app killed right then would leave */
let onWrite: (() => void) | null = null;
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      const size = [...storage].reduce((n, [key, x]) => n + (key === k ? 0 : x.length), 0) + v.length;
      if (full.has(k) || size > room) throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
      storage.set(k, v);
      onWrite?.();
    },
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
/** what the server was asked to do; every op is refused for good */
const sends: { k: string }[] = [];
/** another refusal than the usual one, by the kind of the op */
let answer: Record<string, object> = {};
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: async () => company() }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async (op: { k: string }) => {
    sends.push(op);
    throw Object.assign(new Error("no"), { message: "no", status: 400, code: "22023", ...(answer[op.k] ?? {}) });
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
import { countRejected, SIGNOUT_CARDS_KEY, SIGNOUT_DRAFTS_KEY, wipeAfterSignOut } from "../src/cloud/signOutWipe";
import { cardsWaiting, heldBack, heldOnDevice, holdsShorter, isRefused, refusedItem } from "../src/data/refusedHandover";
import { forgetRejected, forgetSharedOps, mineOf, unsentKept, unsentOf, type OwnedItem } from "../src/data/outboxOwner";
import { sendableOf } from "../src/data/outboxParked";
import { nextToSend } from "../src/data/outboxDeps";
import type { RejectedOp } from "../src/data/outboxRejected";
import type { DB } from "../src/data/types";

type Card = RejectedOp;
type Value = { db: DB; addNote: (n: { subjectType: "customer"; subjectId: string; body: string; visibility: "team" }) => unknown; mode: string; rejectedOps: Card[]; queue: { id: string }[]; unsentAll: number; notSavedOnDevice: boolean; dismissRejected: (id: string) => () => unknown };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async (ms = 1700) => {
  await wait(ms);
  await settle();
  await wait(20);
  await settle();
};
let root: Root<P> | null = null;
function company(): DB {
  return { ...makeSeed(), me: "u1", costsVisible: true } as DB;
}
const OUT = "octo.outbox.v1";
const REJ = "octo.cloud.v1.rejected";
const L = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const lead = (n: number, name: string) => ({ k: "lead.add", id: L(n), name, phone: "5555550100", city: "Reno", sourceId: "", message: "roof", cols: {} });
/** an op on its last try: the next «no» is the final one */
const last = (id: string, op: object, owner = { userId: "u1", companyId: "c1" }) => ({ id, op, at: new Date(0).toISOString(), tries: 4, owner }) as unknown as OwnedItem;
const put = (...items: OwnedItem[]) => storage.set(OUT, JSON.stringify(items));
const queueOnDisk = () => JSON.parse(storage.get(OUT) ?? "[]") as OwnedItem[];
const cardsOnDisk = () => JSON.parse(storage.get(REJ) ?? "[]") as Card[];
async function open(who: { userId: string; companyId: string } = { userId: "u1", companyId: "c1" }): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: who.userId, company: { companyId: who.companyId, role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  await wait(20);
  await settle();
  return r;
}
/** the app is killed: only the device stays */
const kill = () => {
  root?.unmount();
  root = null;
};
beforeEach(() => {
  storage.clear();
  full.clear();
  onWrite = null;
  room = Infinity;
  sends.length = 0;
  answer = {};
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(kill);

const card = (id: string, over: Partial<Card> = {}): Card => ({ id, owner: { userId: "u1", companyId: "c1" }, kind: "lead.add", what: "change", href: "/leads", error: "no", at: new Date().toISOString(), ...over }) as Card;

describe("unit:refusedHandover — the card and the queue", () => {
  it("С3: two refused new leads — two cards, both on the device; the queue is empty", { timeout: 20_000 }, async () => {
    put(last("a", lead(1, "Ann")), last("b", lead(2, "Bob")));
    const r = await open();
    await tick();
    await tick();
    expect(valueOf(r).rejectedOps).toHaveLength(2);
    expect(new Set(cardsOnDisk().map((c) => c.id)).size).toBe(2);
    expect(queueOnDisk()).toEqual([]);
    expect(sends).toHaveLength(2);
  });

  it("С4: the same person's two companies: a card of one never takes the place of the other's", { timeout: 20_000 }, async () => {
    put(last("a", { k: "me.name", name: "A" }), last("b", { k: "me.name", name: "B" }, { userId: "u1", companyId: "c2" }));
    await open();
    await tick();
    kill();
    await open({ userId: "u1", companyId: "c2" });
    await tick();
    expect(cardsOnDisk().map((c) => c.owner?.companyId).sort()).toEqual(["c1", "c2"]);
  });

  it("С5: the device refuses the list of cards: the card waits in the queue, is shown, not sent; room again — it lands", { timeout: 40_000 }, async () => {
    full.add(REJ);
    put(last("a", lead(1, "Ann")));
    const r = await open();
    await tick();
    expect(valueOf(r).rejectedOps).toHaveLength(1);
    expect(valueOf(r).notSavedOnDevice).toBe(true);
    expect(cardsOnDisk()).toEqual([]);
    expect(cardsWaiting(queueOnDisk())).toHaveLength(1);
    expect(valueOf(r).queue).toEqual([]);
    expect(valueOf(r).unsentAll).toBe(0);
    // the app is closed: the card is still there, nothing is sent
    kill();
    const again = await open();
    await tick();
    expect(valueOf(again).rejectedOps).toHaveLength(1);
    expect(sends).toHaveLength(1);
    full.clear();
    await tick();
    await tick();
    expect(cardsOnDisk()).toHaveLength(1);
    expect(queueOnDisk()).toEqual([]);
    expect(sends).toHaveLength(1);
  });

  it("С6: after every single write the device has the change or its card — never neither", { timeout: 20_000 }, async () => {
    put(last("a", lead(1, "Ann")));
    const seen: string[] = [];
    onWrite = () => {
      const q = queueOnDisk();
      seen.push(q.some((x) => x.id === "a") ? "change" : cardsWaiting(q).length ? "card in the queue" : cardsOnDisk().length ? "card" : "NOTHING");
    };
    await open();
    await tick();
    expect(seen).not.toContain("NOTHING");
    expect([...new Set(seen)]).toEqual(["change", "card in the queue", "card"]);
  });

  it("С6: killed between the two writes (the card in both places): one card, nothing sent", { timeout: 20_000 }, async () => {
    const c = card("x1");
    put(refusedItem("a", [c]));
    storage.set(REJ, JSON.stringify([c]));
    const r = await open();
    await tick();
    expect(valueOf(r).rejectedOps.map((x) => x.id)).toEqual(["x1"]);
    expect(cardsOnDisk()).toHaveLength(1);
    expect(queueOnDisk()).toEqual([]);
    expect(sends).toEqual([]);
  });

  it("С6: killed right after the first write (the card in the queue only): it is shown and lands, also without the network's answer", { timeout: 20_000 }, async () => {
    put(refusedItem("a", [card("x1")]));
    const r = await open();
    await tick();
    expect(valueOf(r).rejectedOps.map((x) => x.id)).toEqual(["x1"]);
    expect(cardsOnDisk().map((x) => x.id)).toEqual(["x1"]);
    expect(queueOnDisk()).toEqual([]);
  });

  it("another person's waiting card is not shown to me and is kept for them", { timeout: 20_000 }, async () => {
    put(refusedItem("a", [card("theirs", { owner: { userId: "u2", companyId: "c1" } })]));
    const r = await open();
    await tick();
    expect(valueOf(r).rejectedOps).toEqual([]);
    expect(cardsOnDisk().map((x) => x.id)).toEqual(["theirs"]);
  });

  it.each([
    ["payment.record", { k: "payment.record", id: L(5), invoiceId: L(6), customerId: L(7), amountCents: 5000, method: "cash" }],
    ["visit.pay", { k: "visit.pay", visitId: L(5), jobId: L(6), customerId: L(7), invoiceId: L(8), paymentId: L(9), amountCents: 5000, method: "cash" }],
    ["estimate.countersign", { k: "estimate.countersign", id: L(5) }],
  ])("С7: no room even for the card in the queue (%s): shown, never sent again after a restart, and the card is back then", { timeout: 30_000 }, async (_k, op) => {
    put(last("p", op));
    const r = await open();
    room = used();
    await tick();
    expect(valueOf(r).rejectedOps).toHaveLength(1);
    expect(valueOf(r).notSavedOnDevice).toBe(true);
    kill();
    const again = await open();
    await tick();
    expect(sends).toHaveLength(1);
    expect(valueOf(again).rejectedOps).toHaveLength(1);
    expect(valueOf(again).queue).toEqual([]);
    room = Infinity;
    await tick(3200);
    expect(cardsOnDisk()).toHaveLength(1);
    expect(queueOnDisk()).toEqual([]);
    expect(sends).toHaveLength(1);
  });

  it("С5: no room even for the card in the queue, a new lead: what was typed stays on the device, not sent; after a restart the card again", { timeout: 40_000 }, async () => {
    put({ ...last("a", lead(1, "Ann")), at: "2020-01-01T00:00:00.000Z" });
    const r = await open();
    room = used();
    await tick();
    expect(valueOf(r).rejectedOps).toHaveLength(1);
    kill();
    expect(storage.get(OUT)).toContain("Ann");
    room = Infinity;
    const again = await open();
    for (let i = 0; i < 2; i++) await tick();
    expect(valueOf(again).rejectedOps).toHaveLength(1);
    expect(cardsOnDisk()).toHaveLength(1);
    expect(queueOnDisk()).toEqual([]);
    expect(sends).toHaveLength(1);
  });

  it("С7: a full device and another change only in memory: the payment is held back where it lies, its card is not lost", { timeout: 40_000 }, async () => {
    const pay = last("p", { k: "payment.record", id: L(5), invoiceId: L(6), customerId: L(7), amountCents: 5000, method: "cash" });
    put(pay);
    const r = await open();
    room = used();
    // made after the device got full: it is in memory only
    valueOf(r).addNote({ subjectType: "customer", subjectId: L(7), body: "Typed on a full device ".repeat(20), visibility: "team" });
    await tick();
    expect(sends.filter((x) => x.k === "payment.record")).toHaveLength(1);
    expect(storage.get(OUT)).toContain("Payment.record");
    expect(storage.get(OUT)).not.toContain("payment.record");
    await tick();
    expect(valueOf(r).rejectedOps.some((c) => c.kind === "payment.record")).toBe(true);
    kill();
    const again = await open();
    await tick();
    expect(sends.filter((x) => x.k === "payment.record")).toHaveLength(1);
    expect(valueOf(again).rejectedOps.map((c) => c.kind)).toContain("payment.record");
  });

  it.each([
    ["module.saveSettings", (n: number) => ({ k: "module.saveSettings", module: "gutters", settings: { a: n }, baseRowVersion: n })],
    ["catalog.groupPrice", (n: number) => ({ k: "catalog.groupPrice", itemId: L(5), group: "g", priceCents: 100 * n, expectedCents: 100, placeholder: false })],
  ])("a refusal that takes the later writes with it (%s), a full device: none of them goes after a restart, one card", { timeout: 40_000 }, async (k, op) => {
    answer = { [k]: { code: "40001", hint: "row_version_conflict", status: 409 } };
    put(...[1, 2, 3].map((n) => ({ ...last(`w${n}`, op(n)), tries: 0 })));
    const r = await open();
    room = used();
    valueOf(r).addNote({ subjectType: "customer", subjectId: L(7), body: "Typed on a full device ".repeat(60), visibility: "team" });
    await tick();
    expect(storage.get(OUT)).not.toContain("Typed on"); // the whole queue does not fit
    kill();
    // the server has another person's version by now: a later write could fit it and go over it
    answer = {};
    const again = await open();
    await tick();
    expect(sends.filter((x) => x.k === k)).toHaveLength(1);
    expect(valueOf(again).rejectedOps).toHaveLength(1);
  });

  it("С7: a payment's card kept only in memory lands once there is room", { timeout: 30_000 }, async () => {
    put(last("p", { k: "payment.record", id: L(5), invoiceId: L(6), customerId: L(7), amountCents: 5000, method: "cash" }));
    await open();
    room = used();
    await tick();
    room = Infinity;
    await tick(3200);
    expect(cardsOnDisk()).toHaveLength(1);
    expect(sends).toHaveLength(1);
  });

  it("an account deleted before the queue was read (the repeat on start): its waiting card never gets on the list", { timeout: 20_000 }, async () => {
    put(refusedItem("t", [card("theirs", { owner: { userId: "u2", companyId: "c1" } })]), refusedItem("m", [card("mine")]));
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    root = render(StoreProvider as (p: P) => unknown, { children: null });
    forgetSharedOps("u2");
    await settle();
    await tick();
    expect(cardsOnDisk().map((x) => x.id)).toEqual(["mine"]);
    expect(queueOnDisk()).toEqual([]);
  });

  it("С7: a refused payment and a refused signature: one send each, never again — not by time, not after a restart", { timeout: 30_000 }, async () => {
    put(
      last("p", { k: "payment.record", id: L(5), invoiceId: L(6), customerId: L(7), amountCents: 5000, method: "cash" }),
      last("s", { k: "estimate.sign", id: L(8), svg: "<svg/>" }),
    );
    full.add(REJ);
    await open();
    await tick();
    await tick();
    kill();
    await open();
    await tick();
    full.clear();
    await tick();
    await tick();
    expect(sends.map((x) => x.k).sort()).toEqual(["estimate.sign", "payment.record"]);
    expect(cardsOnDisk()).toHaveLength(2);
    // the drawing of the signature is not kept
    expect(JSON.stringify([cardsOnDisk(), queueOnDisk()])).not.toContain("<svg");
  });

  it("«Понятно» on a card the device has not taken: gone for good, also after a restart; «Вернуть» brings it back", { timeout: 30_000 }, async () => {
    full.add(REJ);
    put(last("a", lead(1, "Ann")));
    const r = await open();
    await tick();
    const undo = valueOf(r).dismissRejected(valueOf(r).rejectedOps[0]!.id);
    await tick();
    expect(valueOf(r).rejectedOps).toEqual([]);
    expect(queueOnDisk()).toEqual([]);
    undo();
    await settle();
    expect(valueOf(r).rejectedOps).toHaveLength(1);
  });

  it("«Понятно», then «Вернуть», while the device refuses the list: the card outlives a restart", { timeout: 30_000 }, async () => {
    storage.set(REJ, JSON.stringify([card("x1")]));
    const r = await open();
    const undo = valueOf(r).dismissRejected("x1");
    await tick();
    expect(cardsOnDisk()).toEqual([]);
    full.add(REJ);
    undo();
    await tick();
    kill();
    full.clear();
    const again = await open();
    await tick();
    expect(valueOf(again).rejectedOps.map((x) => x.id)).toEqual(["x1"]);
    expect(cardsOnDisk().map((x) => x.id)).toEqual(["x1"]);
    expect(queueOnDisk()).toEqual([]);
  });

  it("the queue refused with the card in it: written again once there is room, though the list still does not fit", { timeout: 30_000 }, async () => {
    put(last("a", lead(1, "Ann")));
    const r = await open();
    full.add(REJ);
    full.add(OUT);
    await tick();
    expect(valueOf(r).rejectedOps).toHaveLength(1);
    full.delete(OUT);
    await tick(3200);
    expect(cardsWaiting(queueOnDisk())).toHaveLength(1);
    expect(sends).toHaveLength(1);
  });

  it("a refused expense keeps its receipt named, so the sweep of files leaves it", { timeout: 20_000 }, async () => {
    put(last("e", { k: "expense.add", id: L(9), jobId: null, vendor: "HD", category: "materials", amountCents: 4550, receiptFileId: L(10), receiptUri: "file:///app/Caches/ImageManipulator/r1.jpg" }));
    await open();
    await tick();
    expect(cardsOnDisk()).toHaveLength(1);
    expect(JSON.stringify(cardsOnDisk())).toContain("r1.jpg");
  });
});

/** #5387 PR 2: through the store's own calls, five refusals, a restart */
describe("unit:refusedHandover — what was typed is on the card", () => {
  type Calls = {
    addLead: (x: object) => { id: string }; updateLead: (id: string, x: object) => unknown;
    addCustomer: (x: object) => { id: string }; updateCustomer: (id: string, x: object, o: null) => unknown; saveCustomerPeople: (id: string, p: object[], o: null) => unknown;
    addExpense: (x: object, picked?: object) => unknown;
  };
  const calls = (r: Root<P>) => valueOf(r) as unknown as Calls;
  /** until everything queued is refused; then the app is killed and opened again */
  const refusedThenRestart = async (r: Root<P>) => {
    for (let i = 0; i < 12 && (valueOf(r).queue.length || !cardsOnDisk().length || queueOnDisk().length); i++) await tick();
    expect(queueOnDisk()).toEqual([]);
    kill();
    const again = await open();
    await tick();
    return valueOf(again).rejectedOps;
  };
  it("С1: a new lead and its edit — one card with every field, after a restart", { timeout: 40_000 }, async () => {
    const r = await open();
    const { id } = calls(r).addLead({ name: "Ann", phone: "(555) 555-0100", city: "Reno", address: "1 A St", state: "NV", zip: "89501", email: "a@x.co", sourceId: "", message: "roof" });
    calls(r).updateLead(id, { message: "roof and gutters" });
    const cards = await refusedThenRestart(r);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.form).toMatchObject({ k: "lead.new", id, lead: { name: "Ann", phone: "(555) 555-0100", city: "Reno", address: "1 A St", state: "NV", zip: "89501", email: "a@x.co", message: "roof and gutters" } });
    expect(sends.filter((x) => x.k === "lead.update")).toEqual([]);
  });
  it("С2: a new client with two phones (three changes) — one card", { timeout: 40_000 }, async () => {
    const r = await open();
    const { id } = calls(r).addCustomer({ name: "Ann Lee", phone: "5555550100", sourceId: "", address: "1 A St", city: "Reno" });
    calls(r).updateCustomer(id, { firstName: "Ann", lastName: "Lee" }, null);
    calls(r).saveCustomerPeople(id, [{ id: L(2), name: "Ann Lee", role: "main", phones: [{ number: "5555550100", label: "mobile", primary: true }, { number: "5555550101", label: "work" }], emails: [] }], null);
    const cards = await refusedThenRestart(r);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.form).toMatchObject({ k: "client.new", id, client: { firstName: "Ann", lastName: "Lee", address: "1 A St" }, people: [{ phones: [{ number: "5555550100" }, { number: "5555550101" }] }] });
  });
  it("С2: a new expense whose receipt is not prepared yet: the card names the original", { timeout: 40_000 }, async () => {
    const r = await open();
    calls(r).addExpense({ jobId: null, vendor: "Depot", category: "fuel", amountCents: 4550 }, { preparing: { uri: "file:///keep/orig.heic", way: "manipulator", why: "x" } });
    const cards = await refusedThenRestart(r);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ receiptRaw: "file:///keep/orig.heic", form: { k: "expense.new", expense: { vendor: "Depot", category: "fuel", amountCents: 4550 } } });
  });
  it("С4: another person on this phone does not see it; the first one back — sees it", { timeout: 40_000 }, async () => {
    put(last("a", lead(1, "Ann")));
    await open();
    await tick();
    kill();
    const other = await open({ userId: "u2", companyId: "c1" });
    await tick();
    expect(valueOf(other).rejectedOps).toEqual([]);
    kill();
    expect(valueOf(await open()).rejectedOps[0]!.form).toMatchObject({ lead: { name: "Ann" } });
  });
  it("a full device and a receipt not prepared: the change held back still names its file", { timeout: 40_000 }, async () => {
    put(last("e", { k: "expense.add", id: L(9), jobId: null, vendor: "HD", category: "fuel", amountCents: 4550, receiptFileId: L(10), receiptRaw: "file:///keep/orig.heic" }));
    await open();
    room = used();
    await tick();
    kill();
    const again = await open();
    await tick();
    expect(valueOf(again).rejectedOps).toMatchObject([{ receiptRaw: "file:///keep/orig.heic", form: { expense: { vendor: "HD" } } }]);
  });
  it("an edit of a lead through the store: the changed field and what it was", { timeout: 40_000 }, async () => {
    const r = await open();
    await (valueOf(r) as unknown as { refresh: () => Promise<void> }).refresh();
    await settle();
    const l = valueOf(r).db.leads[0]!;
    calls(r).updateLead(l.id, { message: "typed", city: l.city });
    const cards = await refusedThenRestart(r);
    expect(cards[0]!.form).toEqual({ k: "lead.edit", id: l.id, lead: { message: "typed" }, was: { message: l.message || null } });
  });
  it("a full device: the lead held back carries its edits; the card after a restart has them", { timeout: 40_000 }, async () => {
    put(last("a", lead(1, "Ann")), { ...last("b", { k: "lead.update", id: L(1), cols: { message: "gutters too" } }), tries: 0 });
    await open();
    room = used();
    await tick();
    kill();
    expect(storage.get(OUT)).toContain("gutters too");
    const again = await open();
    await tick();
    expect(valueOf(again).rejectedOps.map((c) => c.form)).toMatchObject([{ k: "lead.new", id: L(1), lead: { name: "Ann", message: "gutters too" } }]);
    expect(sends).toHaveLength(1);
  });
});

describe("unit:refusedHandover — a company the person is no longer in", () => {
  it("the open app drops its cards and does not write them back; the open company's stay", { timeout: 20_000 }, async () => {
    const c2 = { userId: "u1", companyId: "c2" };
    storage.set(REJ, JSON.stringify([card("here"), card("gone", { owner: c2 })]));
    put(refusedItem("w", [card("gone-too", { owner: c2 })]));
    const r = await open();
    forgetRejected("u1", Date.now() + 1000, new Set(["c2"]));
    await tick();
    expect(valueOf(r).rejectedOps.map((x) => x.id)).toEqual(["here"]);
    expect(cardsOnDisk().map((x) => x.id)).toEqual(["here"]);
    expect(queueOnDisk()).toEqual([]);
  });
});

describe("unit:refusedHandover — a card waiting in the queue is not a change", () => {
  const who = { userId: "u1", companyId: "c1" };
  const w = refusedItem("a", [card("x1")]);
  it("not counted, not sent, holds nothing", () => {
    const next = last("n", lead(3, "Next"));
    expect(isRefused(w)).toBe(true);
    expect(mineOf([w, next], who)).toEqual([next]);
    expect(unsentOf([w], "u1")).toBe(0);
    expect(unsentKept(JSON.stringify([w, next]), "u1")).toBe(1);
    expect(sendableOf([w, next], who)).toEqual([next]);
    expect(nextToSend([w, next], who, () => false, Date.now())).toBe(next);
  });
  it("an older version: parked for a module nobody has — it is not sent and there is nothing of the refused change to send", async () => {
    expect(w).toMatchObject({ parked: true, op: { k: "module.op" } });
    const { applyOp } = await vi.importActual<{ applyOp: (o: unknown, c: string, u: string) => Promise<unknown> }>("../src/cloud/ops");
    // even let go by a mistake it is refused on the phone: no request (supabase here is an empty object)
    await expect(applyOp(w.op, "c1", "u1")).rejects.toMatchObject({ code: "22023" });
  });
  it("no room for the card: the op itself with a capital in its kind — not longer, not sent by any version, not a change", async () => {
    const pay = last("p", { k: "payment.record", id: L(5), invoiceId: L(6), customerId: L(7), amountCents: 5000, method: "cash" });
    const h = heldBack(pay, [card("x1")]);
    expect(JSON.stringify(h)).toHaveLength(JSON.stringify(pay).length);
    expect([mineOf([h], who), sendableOf([h], who), unsentOf([h], "u1")]).toEqual([[], [], 0]);
    expect(cardsWaiting([h]).map((c) => c.id)).toEqual(["x1"]);
    const { applyOp } = await vi.importActual<{ applyOp: (o: unknown, c: string, u: string) => Promise<unknown> }>("../src/cloud/ops");
    await expect(applyOp(h.op, "c1", "u1")).rejects.toMatchObject({ name: "UnknownOpError" });
  });
  it("a full device: each refusal keeps one record there, the queue gets no longer, no other change is touched", () => {
    const c = card("x1");
    const other = last("other", lead(3, "Next"));
    const waits = refusedItem("w", [c]);
    const len = (q: OwnedItem[]) => JSON.stringify(q).length;
    const cardsOf = (q: OwnedItem[]) => cardsWaiting(q).map((x) => x.id);
    // a group's later writes: the refused one is there, the later ones go
    const [a, b] = [last("a", { k: "catalog.groupPrice", itemId: L(1) }), last("b", { k: "catalog.groupPrice", itemId: L(1) })];
    // an estimate whose card is made from a save only in memory: an earlier one is there
    const [first, memory] = [last("first", { k: "estimate.save", id: L(4), title: "Old" }), last("memory", { k: "estimate.save", id: L(4), title: "New" })];
    // an expense with its corrections is longer than the one there
    const add = last("add", { k: "expense.add", id: L(5), vendor: "HD", category: "materials", jobId: null, amountCents: 5 });
    const merged = { ...add, op: { ...add.op, vendor: "A much longer name" } } as OwnedItem;
    for (const [there, item, gone, keeps] of [
      [[a, b, other], a, ["b"], "a"],
      [[first, other], memory, ["first"], "first"],
      [[add, other], merged, ["upd"], "add"],
    ] as [OwnedItem[], OwnedItem, string[], string][]) {
      const g = { waits, cards: [c], item, gone };
      const whole = heldOnDevice(there, [g], true);
      expect(whole).toEqual([waits, other]);
      const short = heldOnDevice(there, [g], false);
      expect(short.map((x) => x.id)).toEqual([keeps, "other"]);
      expect(len(short)).toBeLessThanOrEqual(len(there));
      expect(cardsOf(short)).toEqual(["x1"]);
      expect(mineOf(short, who)).toEqual([other]);
      // done already: nothing changes
      expect(heldOnDevice(short, [g], true)).toEqual(short);
    }
    // nothing of it there: nothing is added (the queue must get no longer)
    expect(heldOnDevice([other], [{ waits, cards: [c], item: a, gone: [] }], true)).toEqual([other]);
  });
  it("a signature's drawing is longer than its card: the op is not held back for it", () => {
    const sign = last("s", { k: "estimate.approve", id: L(8), svg: "M0 0".repeat(500) });
    expect(holdsShorter(sign, refusedItem("s", [card("x1")]))).toBe(false);
    expect(holdsShorter(last("p", { k: "visit.pay", id: L(5) }), refusedItem("p", [card("x1")]))).toBe(true);
  });
  it("С9: only cards in the queue: it is written empty, not removed (an open window would drop the changes it holds)", async () => {
    put(w);
    storage.set(SIGNOUT_DRAFTS_KEY, "u1");
    storage.set(SIGNOUT_CARDS_KEY, String(Date.now() + 1000));
    await wipeAfterSignOut("u1", { signedIn: () => null, pauseMs: 0 });
    expect(storage.get(OUT)).toBe("[]");
  });
  it("С9: «Выйти и стереть» counts it and takes it; another person's stays; a plain sign-out leaves it", async () => {
    const theirs = refusedItem("b", [card("theirs", { owner: { userId: "u2", companyId: "c1" } })]);
    const n = last("n", lead(3, "Next"));
    put(w, theirs, n);
    // the same card in both places is one
    storage.set(REJ, JSON.stringify([card("x1")]));
    expect(await countRejected("u1")).toBe(1);
    await wipeAfterSignOut("u1", { signedIn: () => null, pauseMs: 0 });
    expect(cardsWaiting(queueOnDisk())).toHaveLength(2);
    storage.set(SIGNOUT_DRAFTS_KEY, "u1");
    storage.set(SIGNOUT_CARDS_KEY, String(Date.now() + 1000));
    await wipeAfterSignOut("u1", { signedIn: () => null, pauseMs: 0 });
    expect(cardsWaiting(queueOnDisk()).map((c) => c.id)).toEqual(["theirs"]);
    expect(queueOnDisk().map((x) => x.id)).toContain("n");
  });
});
