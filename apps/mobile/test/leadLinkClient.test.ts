/**
 * unit:leadLinkClient — #4841 (spec 04 S3): a lead of a person who is a client already is linked to that client, never made a second one.
 * Harness as test/undoOwnStore.test.ts (the demo). Test data.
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
import { docLanguageFor, estimateLanguage, invoiceLanguage, peopleOf } from "../src/data/people";
import { makeSeed } from "../src/data/seed";
import { canArchive } from "../src/features/clients";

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

/** a lead with no client of its own, given the phone of an existing client */
async function leadOfClient(r: Root<P>, over: { status?: string } = {}) {
  const d = () => valueOf(r).db;
  const client = d().customers.find((c) => c.phone && !c.mergedIntoId)!;
  const lead = d().leads.find((l) => !l.customerId && l.status !== "won")!;
  // the same person: the phone and the name (a phone alone is only a warning — see the test below)
  call(r, "updateLead", lead.id, { phone: client.phone, name: client.name });
  await settle();
  if (over.status) {
    call(r, "setCustomerStatus", client.id, over.status);
    await settle();
  }
  return { client, lead, d };
}

describe("unit:leadLinkClient — #4841: a lead of a person who is a client already goes to that client", () => {
  it("the estimate's target is the existing client: no second client, the lead is linked; one «Вернуть» takes the link back", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const n = d().customers.length;
    const t = call(r, "leadEstimateTarget", lead.id) as { customerId: string; propertyId: string; undo: () => boolean };
    await settle();
    expect(t.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().properties.some((p) => p.id === t.propertyId && p.customerId === client.id)).toBe(true);
    expect(t.undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
    expect(d().customers.length).toBe(n);
  });
  it("the builder's plan for such a lead names the existing client and writes nothing", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const before = JSON.stringify({ c: d().customers.length, p: d().properties.length, l: d().leads.find((l) => l.id === lead.id)!.customerId });
    const plan = call(r, "leadEstimatePlan", lead.id) as { customerId: string };
    await settle();
    expect(plan.customerId).toBe(client.id);
    expect(JSON.stringify({ c: d().customers.length, p: d().properties.length, l: d().leads.find((l) => l.id === lead.id)!.customerId })).toBe(before);
  });
  it("a lead won by hand is won at the existing client, not at a second one", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const n = d().customers.length;
    const undo = call(r, "convertLead", lead.id, "Signed (test)") as () => boolean;
    await settle();
    expect(d().customers.length).toBe(n);
    const won = d().leads.find((l) => l.id === lead.id)!;
    expect(won.status).toBe("won");
    expect(won.customerId).toBe(client.id);
    expect(undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
    expect(d().customers.length).toBe(n);
  });
  it("a client «do not service» is NOT linked by itself (the old way, a warning) — by hand «Тот же клиент» links it", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r, { status: "do_not_service" });
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).not.toBe(client.id);
    expect(d().customers.length).toBe(n + 1);
  });
  it("«Тот же клиент»: the chosen client gets the lead (also when it is «do not service»), «Вернуть» takes it back", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r, { status: "do_not_service" });
    const n = d().customers.length;
    const undo = call(r, "linkLeadToClient", lead.id, client.id) as () => boolean;
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
    expect(undo()).toBe(true);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBeUndefined();
  });
  it("a phone alone (another name, no email): NOT linked by itself — a household, a landlord, an office line; «Тот же клиент» links it by hand", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { name: "Zed Unrelated" });
    await settle();
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).not.toBe(client.id);
    expect(d().customers.length).toBe(n + 1);
  });
  it("#5058: the request's language goes on to the client that was there — and a chosen one is never replaced", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const lang = () => d().customers.find((c) => c.id === client.id)!.people?.[0]?.language;
    expect(lang()).toBeUndefined();
    call(r, "updateLead", lead.id, { language: "es", people: undefined });
    await settle();
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(lang()).toBe("es");
    expect(docLanguageFor(d(), { customerId: client.id })).toBe("es");

    const other = d().leads.find((l) => !l.customerId && l.status !== "won")!;
    call(r, "updateLead", other.id, { phone: client.phone, name: client.name, language: "ru", people: undefined });
    await settle();
    call(r, "convertLead", other.id, "Signed (test)");
    await settle();
    expect(lang()).toBe("es");
  });
  it("#5058: a new client from a lead has the request's language also when the lead's people carry none", async () => {
    const r = await demo();
    const d = () => valueOf(r).db;
    const lead = d().leads.find((l) => !l.customerId && l.status !== "won")!;
    const person = { id: "pp-1", name: "Zed Fresh", role: "main", phones: [{ number: "(555) 000-7777", label: "mobile", primary: true }], emails: [] };
    call(r, "updateLead", lead.id, { name: "Zed Fresh", phone: "(555) 000-7777", email: undefined, language: "es", people: [person] });
    await settle();
    const t = call(r, "leadEstimateTarget", lead.id) as { customerId: string };
    await settle();
    expect(docLanguageFor(d(), { customerId: t.customerId })).toBe("es");
  });
  it("#5058: signed in, the ops of a lead that becomes a client carry the request's language to the server", async () => {
    const seed = makeSeed();
    const lead = seed.leads.find((l) => !l.customerId && l.status !== "won")!;
    Object.assign(lead, { name: "Zed Fresh", phone: "(555) 000-7777", email: undefined, language: "es", people: undefined, contacts: undefined });
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((x) => x.resolve(seed));
    await settle();
    expect(valueOf(r).mode).toBe("cloud");
    call(r, "convertLead", lead.id, "Signed (test)");
    await settle();
    // the op as it waits in the queue on the phone (what applyOp gets)
    expect(storage.get("octo.outbox.v1")).toMatch(/"k":"lead\.convert"[^}]*"needCustomer":true[^}]*"language":"es"/);
  });
  it("#5058: signed in, `lead.prospect` waits in the queue with the request's language; `lead.link` — without: the server hands it on (#5062)", async () => {
    const seed = makeSeed();
    const client = seed.customers.find((c) => c.phone && !c.mergedIntoId)!;
    const [fresh, known] = seed.leads.filter((l) => !l.customerId && l.status !== "won");
    Object.assign(fresh!, { name: "Zed Fresh", phone: "(555) 000-7777", email: undefined, language: "es", people: undefined, contacts: undefined });
    Object.assign(known!, { name: client.name, phone: client.phone, email: undefined, language: "es", people: undefined, contacts: undefined });
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    server.loads.splice(0).forEach((x) => x.resolve(seed));
    await settle();
    call(r, "leadEstimateTarget", fresh!.id);
    call(r, "leadEstimateTarget", known!.id);
    await settle();
    const ops = (JSON.parse(storage.get("octo.outbox.v1")!) as unknown);
    const found: Record<string, unknown> = {};
    const walk = (x: unknown) => {
      if (!x || typeof x !== "object") return;
      const k = (x as { k?: unknown }).k;
      if (typeof k === "string") found[k] = (x as { language?: unknown }).language;
      Object.values(x).forEach(walk);
    };
    walk(ops);
    expect(found).toMatchObject({ "lead.prospect": "es" });
    expect("lead.link" in found && found["lead.link"] === undefined).toBe(true);
  });
  it("#5058: «как у компании» chosen on the client after the link stays when the lead is won by hand", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { language: "es", people: undefined });
    await settle();
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    const people = d().customers.find((c) => c.id === client.id)!.people!;
    expect(people[0]!.language).toBe("es");
    call(r, "saveCustomerPeople", client.id, people.map((p, i) => (i === 0 ? { ...p, language: undefined } : p)));
    await settle();
    call(r, "convertLead", lead.id, "Signed (test)");
    await settle();
    expect(d().customers.find((c) => c.id === client.id)!.people![0]!.language).toBeUndefined();
  });
  it("#5062: «как у компании» put back by hand: another Spanish request of the client does not bring Spanish back, its estimate is in the company's language", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "saveCustomerPeople", client.id, [{ id: "11111111-1111-4111-8111-111111111111", name: client.name, role: "main", phones: [{ number: client.phone, label: "mobile", primary: true }], emails: [], language: "ru" }]);
    await settle();
    const main = () => d().customers.find((c) => c.id === client.id)!.people![0]!;
    expect(main().languageSource).toBeUndefined();
    call(r, "saveCustomerPeople", client.id, [{ ...main(), language: undefined }]);
    await settle();
    expect(main()).toMatchObject({ languageSource: "company" });
    call(r, "updateLead", lead.id, { language: "es", people: undefined });
    await settle();
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(main().language).toBeUndefined();
    expect(docLanguageFor(d(), { customerId: client.id, leadId: lead.id })).toBe(docLanguageFor(d(), { customerId: client.id }));
  });
  /** an estimate of this status whose lead is Spanish and linked already; its client has no language (as before the migration) */
  const oldLeadEstimate = (d: () => DB, status: string) => {
    const lead = d().leads.find((l) => !l.customerId && l.status !== "won")!;
    const est = d().estimates.find((e) => e.status === "draft" || e.status === "sent")!;
    Object.assign(lead, { language: "es", people: undefined, contacts: undefined, customerId: est.customerId });
    Object.assign(est, { leadId: lead.id, status, sentAt: status === "draft" ? undefined : "2026-12-01T18:00:00.000Z" });
    const customer = () => d().customers.find((c) => c.id === est.customerId)!;
    Object.assign(customer(), { people: undefined });
    expect(docLanguageFor(d(), { customerId: est.customerId })).toBe("en");
    return { id: est.id, customerId: est.customerId, main: () => customer().people?.[0], now: () => d().estimates.find((e) => e.id === est.id)! };
  };
  it("#5062: the estimate of a linked Spanish lead goes from a draft: the client gets the language", async () => {
    const r = await demo();
    const d = () => valueOf(r).db;
    const e = oldLeadEstimate(d, "draft");
    call(r, "sendEstimate", e.id);
    await settle();
    expect(e.now().status).toBe("sent");
    expect(e.main()).toMatchObject({ language: "es", languageSource: "request" });
    expect(docLanguageFor(d(), { customerId: e.customerId, sentAt: e.now().sentAt })).toBe("es");
  });
  it("#5062: …sent again (it went before): the server writes nothing on the client, nor does the phone — the estimate itself stays Spanish", async () => {
    const r = await demo();
    const d = () => valueOf(r).db;
    const e = oldLeadEstimate(d, "sent");
    call(r, "sendEstimate", e.id);
    await settle();
    expect(e.now()).toMatchObject({ status: "sent", sentAt: "2026-12-01T18:00:00.000Z" });
    expect(e.main()?.language).toBeUndefined();
    expect(e.main()?.languageSource).toBeUndefined();
    expect(estimateLanguage(d(), e.now())).toBe("es");
  });
  it.each(["draft", "sent"])("#5062: signed on site (%s): the client keeps the language they signed in", async (status) => {
    const r = await demo();
    const d = () => valueOf(r).db;
    const e = oldLeadEstimate(d, status);
    call(r, "signEstimate", e.id, "M0 0 L10 10");
    await settle();
    expect(e.now().status).toBe("awaiting_countersign");
    expect(e.main()).toMatchObject({ language: "es", languageSource: "request" });
    expect(docLanguageFor(d(), { customerId: e.customerId })).toBe("es");
  });
  it("#5062: signed on site already — signing again writes nothing on the client (the status stays, as on the server)", async () => {
    const r = await demo();
    const e = oldLeadEstimate(() => valueOf(r).db, "awaiting_countersign");
    call(r, "signEstimate", e.id, "M0 0 L10 10");
    await settle();
    expect(e.main()?.language).toBeUndefined();
  });
  it("#5062: this phone's clock runs behind the server's: an invoice made now is still in the client's language", async () => {
    const r = await demo();
    const d = () => valueOf(r).db;
    const job = d().jobs.find((j) => j.customerId && j.amountCents > 100 && !j.cancelledAt && !d().invoices.some((i) => i.jobId === j.id))!;
    const customer = d().customers.find((c) => c.id === job.customerId)!;
    const mark = new Date(Date.now() + 10 * 60_000).toISOString(); // the server's «now», ten minutes ahead of the phone's
    Object.assign(customer, { people: [{ ...peopleOf(customer)[0]!, language: "es", languageSource: "request", languageSourceAt: mark }] });
    call(r, "issueInvoice", job.id, "progress", 100, "Progress");
    await settle();
    const inv = d().invoices.find((i) => i.jobId === job.id)!;
    expect(invoiceLanguage(d(), inv)).toBe("es");
  });
  it("«Тот же клиент» on a lead of another name still links it (by hand)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { name: "Zed Unrelated" });
    await settle();
    const n = d().customers.length;
    call(r, "linkLeadToClient", lead.id, client.id);
    await settle();
    expect(d().leads.find((l) => l.id === lead.id)!.customerId).toBe(client.id);
    expect(d().customers.length).toBe(n);
  });
  it("a lead of another street: the plan keeps the existing client but a NEW property (the visit never goes to another address)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    call(r, "updateLead", lead.id, { address: "1 Nowhere Rd" });
    await settle();
    const plan = call(r, "leadEstimatePlan", lead.id) as { customerId: string; propertyId: string };
    expect(plan.customerId).toBe(client.id);
    expect(d().properties.some((p) => p.id === plan.propertyId)).toBe(false);
  });
  it("two clients with the phone: never chosen for the person (the old way, the card asks)", async () => {
    const r = await demo();
    const { client, lead, d } = await leadOfClient(r);
    const other = d().customers.find((c) => c.id !== client.id && !c.mergedIntoId)!;
    call(r, "updateCustomer", other.id, { phone: client.phone });
    await settle();
    const n = d().customers.length;
    call(r, "leadEstimateTarget", lead.id);
    await settle();
    expect(d().customers.length).toBe(n + 1);
  });

  describe("#4841, the answer to «Тот же клиент / Новый клиент» goes into the action", () => {
    const unsure = async (r: Root<P>, status?: string) => {
      const x = await leadOfClient(r, status ? { status } : {});
      call(r, "updateLead", x.lead.id, { name: "Zed Unrelated" });
      await settle();
      return { ...x, of: () => x.d().leads.find((l) => l.id === x.lead.id)!, n: x.d().customers.length, statusOf: () => x.d().customers.find((c) => c.id === x.client.id)!.status };
    };
    const book = { start: "2027-03-01T17:00:00.000Z", durationMin: 60, techId: null };
    it.each([
      ["bookLead", (id: string, a: unknown) => [id, book, a]],
      ["convertLead", (id: string, a: unknown) => [id, "Signed (test)", a]],
      ["leadEstimateTarget", (id: string, a: unknown) => [id, undefined, a]],
    ] as const)("%s: «Тот же клиент» — his, one «Вернуть» takes all back; «Новый клиент» — a new one", async (fn, args) => {
      const r = await demo();
      const x = await unsure(r);
      const was = x.of().status;
      const undo = undoOf(call(r, fn, ...args(x.lead.id, { link: x.client.id })));
      await settle();
      expect(x.of().customerId).toBe(x.client.id);
      expect(x.d().customers.length).toBe(x.n);
      expect(undo()).toBe(true);
      await settle();
      expect(x.of().customerId).toBeUndefined();
      expect(x.of().status).toBe(was);
      call(r, fn, ...args(x.lead.id, { not: [x.client.id] }));
      await settle();
      expect(x.of().customerId).not.toBe(x.client.id);
      expect(x.d().customers.length).toBe(x.n + 1);
    });
    it("the plan of the builder follows the answer and writes nothing", async () => {
      const r = await demo();
      const x = await unsure(r);
      expect((call(r, "leadEstimatePlan", x.lead.id, undefined, { link: x.client.id }) as { customerId: string }).customerId).toBe(x.client.id);
      expect((call(r, "leadEstimatePlan", x.lead.id, undefined, { not: [x.client.id] }) as { customerId: string }).customerId).not.toBe(x.client.id);
      await settle();
      expect(x.of().customerId).toBeUndefined();
      expect(x.d().customers.length).toBe(x.n);
    });
    it("an archived client chosen is active again; «Вернуть» puts him back in the archive", async () => {
      const r = await demo();
      const x = await unsure(r);
      const free = x.d().customers.find((c) => !c.mergedIntoId && c.id !== x.client.id && (c.status ?? "active") === "active" && canArchive(x.d(), c.id))!;
      call(r, "setCustomerStatus", free.id, "archived");
      await settle();
      const st = () => x.d().customers.find((c) => c.id === free.id)!.status;
      expect(st()).toBe("archived");
      const undo = undoOf(call(r, "linkLeadToClient", x.lead.id, free.id));
      await settle();
      expect(st()).toBe("active");
      expect(undo()).toBe(true);
      await settle();
      expect(st()).toBe("archived");
      expect(x.of().customerId).toBeUndefined();
    });
    it("a «do not service» client chosen: no visit, no win, no estimate, nothing written", async () => {
      const r = await demo();
      const x = await unsure(r, "do_not_service");
      const visits = x.d().visits.length;
      const a = { link: x.client.id };
      call(r, "bookLead", x.lead.id, book, a);
      call(r, "convertLead", x.lead.id, "Signed (test)", a);
      expect(call(r, "leadEstimateTarget", x.lead.id, undefined, a)).toBeNull();
      await settle();
      expect(x.of().customerId).toBeUndefined();
      expect(x.of().status).not.toBe("won");
      expect(x.d().visits.length).toBe(visits);
      expect(x.d().customers.length).toBe(x.n);
    });
    it("an id that is already somebody's is never given to a new client or property", async () => {
      const r = await demo();
      const x = await unsure(r);
      const p0 = x.d().properties.find((p) => p.customerId === x.client.id)!;
      call(r, "updateLead", x.lead.id, { address: "77 Nowhere Rd", city: "Reno", zip: "89501" });
      await settle();
      const want = { customerId: x.client.id, propertyId: p0.id };
      const a = call(r, "leadEstimateTarget", x.lead.id, want, { link: x.client.id }) as { propertyId: string; undo: () => unknown };
      await settle();
      expect(a.propertyId).not.toBe(p0.id);
      a.undo();
      await settle();
      const b = call(r, "leadEstimateTarget", x.lead.id, want, { not: [x.client.id] }) as { customerId: string; propertyId: string };
      await settle();
      expect(b.customerId).not.toBe(x.client.id);
      for (const rows of [x.d().customers, x.d().properties]) expect(new Set(rows.map((y) => y.id)).size).toBe(rows.length);
    });
    it("the client chosen is gone (merged on another phone): nothing is written, never a new one in his place", async () => {
      const r = await demo();
      const x = await unsure(r);
      expect(call(r, "leadEstimateTarget", x.lead.id, undefined, { link: "gone" })).toBeNull();
      call(r, "convertLead", x.lead.id, "Signed (test)", { link: "gone" });
      await settle();
      expect(x.d().customers.length).toBe(x.n);
      expect(x.of().status).not.toBe("won");
    });
    it("signed in, «Тот же клиент» for an archived client: one op by hand that also wakes him (#5152: no separate «active» to go through when the link is refused)", async () => {
      const seed = makeSeed();
      const client = seed.customers.find((c) => c.phone && !c.mergedIntoId)!;
      client.status = "archived";
      const lead = seed.leads.find((l) => !l.customerId && l.status !== "won")!;
      Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
      const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
      await settle();
      server.loads.splice(0).forEach((y) => y.resolve(seed));
      await settle();
      call(r, "linkLeadToClient", lead.id, client.id);
      await settle();
      const raw = storage.get("octo.outbox.v1")!;
      expect(raw.indexOf('"k":"lead.link"')).toBeGreaterThan(-1);
      expect(raw).not.toContain('"k":"customer.status"');
      expect(valueOf(r).db.customers.find((c) => c.id === client.id)?.status).toBe("active");
      expect(raw).toMatch(/"byHand":true/);
      expect(raw).toMatch(/"activate":true/);
    });
    it("С6. two leads of one person: the second goes to the first one's prospect; «Вернуть» of the first then takes nothing from under it", async () => {
      const r = await demo();
      const d = () => valueOf(r).db;
      const [a, b] = d().leads.filter((l) => !l.customerId && l.status !== "won");
      for (const l of [a!, b!]) call(r, "updateLead", l.id, { name: "Zed Fresh", phone: "(555) 000-7777", email: undefined, people: undefined });
      await settle();
      const first = call(r, "leadEstimateTarget", a!.id) as { customerId: string; undo: () => unknown };
      await settle();
      const second = call(r, "leadEstimateTarget", b!.id) as { customerId: string };
      await settle();
      expect(second.customerId).toBe(first.customerId);
      expect(first.undo()).toBe(false); // «Уже не отменить»: the second lead stands on this client
      await settle();
      const live = d().leads.find((l) => l.id === b!.id)!;
      expect(d().customers.some((c) => c.id === live.customerId)).toBe(true);
      expect(d().properties.some((p) => p.id === live.propertyId)).toBe(true);
    });
  });
});
