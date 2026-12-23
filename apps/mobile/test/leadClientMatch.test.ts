/** unit:leadClientMatch — #4841: who of the clients a lead may be: linked by itself, asked «Это он / Новый клиент», only a hint, or no one */
import { describe, expect, it } from "vitest";
import type { Customer, DB, Lead, Property } from "../src/data/types";
import { CROWD, sameAddress } from "../src/features/clientDuplicates";
import { agreesName, clientPropertyFor, leadClientMatch, sameName, sharesName } from "../src/features/leads";
import { choiceStands, cleanDrafts, draftCtx, draftTarget, findDraft, isPicked } from "../src/features/estimateDraft";
import { leavesOrphans } from "../src/data/undoRefs";
import { newDoc } from "../src/features/estimateDoc";

const c = (id: string, name: string, x: Partial<Customer> = {}): Customer => ({ id, name, phone: "", balanceCents: 0, status: "active", ...x }) as Customer;
const p = (id: string, customerId: string, address: string, zip = "91101", unit?: string): Property => ({ id, customerId, address, city: `Pasadena, CA ${zip}`, place: { city: "Pasadena", zip }, unit, stories: 1 }) as Property;
const lead = (x: Partial<Lead> = {}): Lead => ({ id: "l1", name: "Maria Lopez", phone: "(626) 555-0101", city: "", status: "new", receivedAt: "2026-12-20T12:00:00Z", ...x }) as Lead;
const at = { address: "12 Oak Street", city: "Pasadena", zip: "91101" };
const run = (customers: Customer[], l: Lead, properties: Property[] = [], not?: string[]) => {
  const m = leadClientMatch({ customers, properties }, l, not);
  return { act: m.act, link: m.customer?.id, ask: m.ask.map((f) => [f.customer.id, f.signs.join("+")]), hints: m.hints.map((f) => [f.customer.id, f.signs.join("+")]) };
};

describe("linked by itself: one live client, sure", () => {
  it("the same email, whatever the name", () => expect(run([c("a", "Bob Stone", { email: "m@example.com " })], lead({ phone: "", email: "m@example.com" }))).toMatchObject({ act: "link", link: "a" }));
  it("the same phone and a name in common", () => expect(run([c("a", "Lopez, M.", { phone: "+1 626 555 0101" })], lead())).toMatchObject({ act: "link", link: "a" }));
});
describe("asked before the action", () => {
  it("one phone and one surname, the first names differ (a couple): asked, and the row says «similar name»", () => {
    for (const n of ["David Mitchell", "D. Mitchell"]) expect(run([c("a", "Sarah Mitchell", { phone: "6265550101" })], lead({ name: n }))).toMatchObject({ act: "ask", link: undefined, ask: [["a", "phone+nameLike"]] });
    // the same person, written shorter or the other way round; another person of the client's card counts too
    for (const n of ["Sarah", "S. Mitchell", "Mitchell, Sarah", "Sarah Ann Mitchell"]) expect(run([c("a", "Sarah Mitchell", { phone: "6265550101" })], lead({ name: n }))).toMatchObject({ act: "link", link: "a" });
    expect(agreesName("S. D.", ["Sarah Davis"])).toBe(false);
  });
  it("a phone under another name", () => expect(run([c("a", "Bob Stone", { phone: "6265550101" })], lead())).toMatchObject({ act: "ask", ask: [["a", "phone"]] }));
  it("«LLC» is no one's name", () => {
    expect(sharesName("Lopez LLC", ["Stone LLC"])).toBe(false);
    expect(run([c("a", "Stone Co", { phone: "6265550101" })], lead({ name: "Lopez Co" }))).toMatchObject({ act: "ask" });
  });
  it("two clients with the phone or the email", () => expect(run([c("a", "Maria Lopez", { phone: "6265550101" }), c("b", "Bob", { email: "m@example.com" })], lead({ email: "m@example.com" })).ask.map((x) => x[0])).toEqual(["a", "b"]));
  it.each(["archived", "do_not_service"] as const)("a client %s, however sure", (status) => expect(run([c("a", "Maria Lopez", { phone: "6265550101", email: "m@example.com", status })], lead({ email: "m@example.com" }))).toMatchObject({ act: "ask", link: undefined, ask: [["a", "email+phone+name"]] }));
  it("the address and the name together", () => expect(run([c("a", "Jose Lopez")], lead(at), [p("p1", "a", "12 Oak St")])).toMatchObject({ act: "ask", ask: [["a", "address+nameLike"]] }));
});
describe("only a hint", () => {
  it("the address alone; the whole name alone", () => {
    expect(run([c("a", "Bob Stone")], lead(at), [p("p1", "a", "12 Oak St")])).toMatchObject({ act: "none", hints: [["a", "address"]] });
    expect(run([c("a", "Lopez Maria")], lead())).toMatchObject({ act: "none", hints: [["a", "name"]] });
  });
  it("a surname alone, one word, a typo — nothing", () => {
    expect(run([c("a", "Jose Lopez"), c("b", "Maria Lopes")], lead())).toMatchObject({ act: "none", hints: [] });
    expect(sameName("Mike", ["Mike"])).toBe(false);
  });
  it("beside a sure client the hint stays a hint", () => expect(run([c("a", "Maria Lopez", { phone: "6265550101" }), c("b", "Bob Stone")], lead(at), [p("p1", "b", "12 Oak St")])).toMatchObject({ act: "link", link: "a", hints: [["b", "address"]] }));
});
describe("no one", () => {
  it("a lead with a client; a merged card", () => {
    expect(run([c("a", "Maria Lopez", { phone: "6265550101" })], lead({ customerId: "z" })).act).toBe("none");
    expect(run([c("a", "Maria Lopez", { phone: "6265550101", mergedIntoId: "z" })], lead()).act).toBe("none");
  });
  it("«Новый клиент» is not asked again — only another client is", () => {
    const a = c("a", "Bob Stone", { phone: "6265550101" });
    expect(run([a], lead(), [], ["a"])).toMatchObject({ act: "none", ask: [] });
    expect(run([a, c("b", "Ann Reed", { phone: "6265550101" })], lead(), [], ["a"])).toMatchObject({ act: "ask", ask: [["b", "phone"]] });
  });
  it("a manager's phone on many cards is not a sign; the one with the name is", () => {
    const many = Array.from({ length: CROWD + 1 }, (_, i) => c(`c${i}`, `Tenant${i} Unit`, { phone: "6265550101" }));
    expect(run(many, lead())).toMatchObject({ act: "none", ask: [], hints: [] });
    expect(run([...many, c("m", "Maria Lopez", { phone: "6265550101" })], lead())).toMatchObject({ act: "link", link: "m" });
  });
  it("the same with an email", () => {
    const many = Array.from({ length: CROWD + 1 }, (_, i) => c(`c${i}`, `Tenant${i} Unit`, { email: "office@example.com" }));
    expect(run(many, lead({ phone: "", email: "office@example.com" }))).toMatchObject({ act: "none", ask: [], hints: [] });
  });
  it("a trade or a small word is no one's name", () => {
    for (const [a, b] of [["Stone Roofing", "Lopez Roofing"], ["Ana de la Cruz", "Juan de la Rosa"]]) expect(run([c("a", a!, { phone: "6265550101" })], lead({ name: b }))).toMatchObject({ act: "ask" });
  });
  it("many namesakes are not hints", () => expect(run(Array.from({ length: CROWD + 1 }, (_, i) => c(`c${i}`, "Maria Lopez")), lead()).hints).toEqual([]));
});
describe("the same address", () => {
  it("street words, a unit only when both have one, ZIP before the city", () => {
    expect(sameAddress(at, p("x", "a", "12 oak st.", "91101", "4"))).toBe(true);
    expect(sameAddress({ ...at, address: "12 Oak St Apt 4" }, p("x", "a", "12 Oak St", "91101", "4"))).toBe(true);
    expect(sameAddress({ ...at, address: "12 Oak St", unit: "5" }, p("x", "a", "12 Oak St", "91101", "4"))).toBe(false);
    expect(sameAddress(at, p("x", "a", "12 Oak St", "90001"))).toBe(false);
    expect(sameAddress({ ...at, zip: "" }, p("x", "a", "12 Oak St"))).toBe(true);
    expect(sameAddress({ address: "Oak St", city: "Pasadena" }, p("x", "a", "Oak St"))).toBe(false);
  });
  it("«12 Oak Street» of a lead is the client's «12 Oak St», not a second property", () => {
    const db = { properties: [p("p0", "a", "1 Elm Ave"), p("p1", "a", "12 Oak St")] };
    expect(clientPropertyFor(db, "a", at)?.id).toBe("p1");
    expect(clientPropertyFor(db, "a", { ...at, zip: "90001" })).toBeUndefined();
  });
});
describe("a lead's estimate draft survives the lead getting its client", () => {
  const draft = (x: object = {}) => ({ ctx: "new|l1|||", at: new Date().toISOString(), estimateId: "e1", customerId: "ghost", propertyId: "ghost-p", title: "Roof", doc: newDoc(), checkPrice: [], ...x });
  it("found by the lead alone, also one an older build kept under a client", () => {
    const ctx = draftCtx({ leadId: "l1", customerId: "a", propertyId: "p1" });
    expect(ctx).toBe(draftCtx({ leadId: "l1" }));
    for (const old of ["new|l1|||", "new|l1|a|p1|"]) expect(findDraft(cleanDrafts([draft({ ctx: old })]), ctx, Date.now(), () => false)?.estimateId).toBe("e1");
    expect(cleanDrafts([draft({ ctx: "new||a|p1|" })])[0]!.ctx).toBe("new||a|p1|");
  });
  it("«Новый клиент» is kept with it", () => expect(cleanDrafts([draft({ notClients: ["a", 5] })])[0]!.notClients).toEqual(["a"]));
  it("the client it was to make is gone — the lead's client of now; one chosen by hand stays", () => {
    const has = { customer: (id: string) => id !== "ghost", property: (id: string, cid: string) => id === "p1" && cid === "a" };
    const now = { customerId: "a", propertyId: "p1" };
    expect(draftTarget(draft(), has, now)).toEqual(now);
    expect(draftTarget({ customerId: "b", propertyId: "pb" }, has, now)).toEqual({ customerId: "b", propertyId: "pb" });
    expect(draftTarget({ customerId: "a", propertyId: "gone" }, has, now)).toEqual(now);
  });
  it("the lead has got ANOTHER client since: the estimate is his; a client the person chose knowing about it stays", () => {
    const has = { customer: () => true, property: () => true };
    const now = { customerId: "z", propertyId: "pz", leadClient: "z" };
    const a = { customerId: "a", propertyId: "p1" };
    for (const d of [a, { ...a, picked: true }, { ...a, picked: true, leadClient: "y" }, { ...a, leadClient: "z" }]) expect(draftTarget(d, has, now)).toEqual({ customerId: "z", propertyId: "pz" });
    expect(draftTarget({ ...a, picked: true, leadClient: "z" }, has, now)).toEqual(a);
    expect(choiceStands(a, undefined)).toBe(true);
  });
  it("a choice is of the client on the screen: «Начать заново», another client in his place, or he was merged — it is no choice any more", () => {
    const all = [{ id: "a" }, { id: "m", mergedIntoId: "a" }];
    expect(isPicked("a", "a", all)).toBe(true);
    expect(isPicked("a", "new", all)).toBe(false);
    expect(isPicked("m", "m", all)).toBe(false);
    expect(isPicked(undefined, "a", all)).toBe(false);
  });
});

describe("«Вернуть» of a made client", () => {
  const db = (x: Partial<DB>) => ({ customers: [], properties: [], leads: [], estimates: [], jobs: [], visits: [], invoices: [], ...x }) as unknown as DB;
  it("leavesOrphans: a made client something later stands on is not taken away", () => {
    const prev = db({});
    const next = db({ customers: [c("a", "Ann")], properties: [p("p1", "a", "1 A St")] });
    expect(leavesOrphans(prev, next, db({}))).toBe(false);
    expect(leavesOrphans(prev, next, db({ leads: [lead({ customerId: "a" })] }))).toBe(true);
    expect(leavesOrphans(prev, next, db({ visits: [{ id: "v", propertyId: "p1" }] as never }))).toBe(true);
    // it is still there after the undo (another action's), or nothing was made
    expect(leavesOrphans(prev, next, db({ customers: next.customers, properties: next.properties, leads: [lead({ customerId: "a" })] }))).toBe(false);
    expect(leavesOrphans(next, next, db({ leads: [lead({ customerId: "a" })] }))).toBe(false);
  });
});
