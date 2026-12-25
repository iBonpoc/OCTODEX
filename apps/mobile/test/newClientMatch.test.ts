/** unit:newClientMatch — #5119: a client made by hand who may be there already: whom we ask about, and what «Тот же клиент» writes */
import { describe, expect, it } from "vitest";
import type { Customer, DB, Property, Role } from "../src/data/types";
import { newClientMatch, sameClientPlan, type TypedClient } from "../src/features/newClientMatch";

const c = (id: string, name: string, x: Partial<Customer> = {}): Customer => ({ id, name, phone: "", balanceCents: 0, status: "active", ...x }) as Customer;
const p = (id: string, customerId: string, address: string, city = "Pasadena", zip = "91101", x: Partial<Property> = {}): Property => ({ id, customerId, address, city: `${city}, CA ${zip}`, place: { city, zip }, stories: 1, ...x }) as Property;
const base = (customers: Customer[], properties: Property[] = [], x: Partial<DB> = {}): DB => ({ customers, properties, leads: [], visits: [], jobs: [], me: "m1", ...x }) as unknown as DB;
const typed = (x: Partial<TypedClient> = {}): TypedClient => ({ names: ["Maria Lopez"], phones: ["(626) 555-0101"], emails: [], address: "", city: "", ...x });
const ask = (db: DB, w = typed(), role: Role = "director", not?: string[]) => newClientMatch(db, role, w, not).map((f) => [f.customer.id, f.signs.join("+")]);
const phone = { phone: "6265550101" };

describe("whom we ask about", () => {
  it("a sure match is asked about too: the client is never taken silently", () => {
    expect(ask(base([c("a", "Maria Lopez", phone)]))).toEqual([["a", "phone+name"]]);
    expect(ask(base([c("a", "Bob", { email: "m@example.com" })]), typed({ phones: [], emails: ["", " M@Example.com"] }))).toEqual([["a", "email"]]);
  });
  it("beside a sure one, the address with the name is asked about too", () =>
    expect(ask(base([c("a", "Maria Lopez", phone), c("b", "Jose Lopez")], [p("p1", "b", "12 Oak St")]), typed({ address: "12 Oak Street", city: "Pasadena, CA 91101" }))).toEqual([["a", "phone+name"], ["b", "address+nameLike"]]));
  it("the address alone or the name alone stops nothing", () => {
    expect(ask(base([c("a", "Bob Stone")], [p("p1", "a", "12 Oak St")]), typed({ address: "12 Oak St", city: "Pasadena, CA 91101" }))).toEqual([]);
    expect(ask(base([c("a", "Maria Lopez")]))).toEqual([]);
  });
  it("the company's name counts beside the person's", () => expect(ask(base([c("a", "Stone Masonry", phone)]), typed({ names: ["Maria Lopez", "Stone Masonry"] }))).toEqual([["a", "phone+name"]]));
  it("«Новый клиент» is not asked again; a merged card is no client", () => {
    expect(ask(base([c("a", "Bob", phone)]), typed(), "director", ["a"])).toEqual([]);
    expect(ask(base([c("a", "Bob", { ...phone, mergedIntoId: "z" })]))).toEqual([]);
  });
  it("a tech: another's client never shows, his own does — and others do not make a crowd of it", () => {
    const others = Array.from({ length: 6 }, (_, i) => c(`o${i}`, `Other ${i}`, phone));
    expect(ask(base(others), typed(), "tech")).toEqual([]);
    expect(ask(base([...others, c("mine", "Bob Stone", { ...phone, createdBy: "m1" })]), typed(), "tech")).toEqual([["mine", "phone"]]);
  });
});

describe("«Тот же клиент»", () => {
  const oak = p("p1", "a", "12 Oak St");
  const db = base([c("a", "Maria Lopez", { ...phone, email: "m@example.com" })], [oak]);
  const plan = (w: Partial<TypedClient>, o: { db?: DB; role?: Role; goes?: boolean } = {}) => sameClientPlan(o.db ?? db, o.role ?? "director", typed(w), "a", o.goes ?? false);
  it("his address as typed another way is his; nothing is written", () => expect(plan({ address: "12 Oak Street", city: "Pasadena, CA 91101" })).toEqual({ propertyId: "p1", add: undefined, activate: false, left: [] }));
  it("the same street in another city is another address", () => {
    expect(plan({ address: "12 Oak St", city: "Glendale, CA 91204" })).toMatchObject({ propertyId: undefined, add: { address: "12 Oak St", city: "Glendale, CA 91204" } });
    expect(plan({ address: "12 Oak St", city: "Glendale" }).add).toBeTruthy();
  });
  it("no city typed: the street when it is the only one, else a new address", () => {
    expect(plan({ address: "12 oak st" }).propertyId).toBe("p1");
    expect(plan({ address: "12 Oak St" }, { goes: true, db: base(db.customers, [oak, p("p2", "a", "12 Oak St", "Glendale", "91204")]) }).add).toBeTruthy();
  });
  it("#5331: a client with no property and no address typed — nothing empty is written, the address form is to open", () => {
    const bare = base(db.customers, []);
    expect(plan({}, { db: bare, goes: true })).toMatchObject({ propertyId: undefined, add: undefined });
  });
  it("only the city typed: an estimate takes his first address, and one is made when he has none", () => {
    expect(plan({ city: "Pasadena" }, { goes: true })).toMatchObject({ propertyId: "p1", add: undefined, left: [] });
    // another city: never his first address in silence — a new one for the estimate; his card only opens, the city is named
    expect(plan({ city: "Reno, NV 89501" }, { goes: true })).toMatchObject({ propertyId: undefined, add: { address: "", city: "Reno, NV 89501" }, left: [] });
    expect(plan({ city: "Reno, NV 89501" })).toMatchObject({ add: undefined, left: ["Reno"] });
    expect(plan({ city: "Glendale" }, { goes: true, db: base(db.customers, [oak, p("p2", "a", "9 Elm St", "Glendale", "91204")]) })).toMatchObject({ propertyId: "p2", left: [] });
    expect(plan({ city: "Pasadena" }, { goes: true, db: base(db.customers) })).toMatchObject({ propertyId: undefined, add: { address: "", city: "Pasadena" } });
    expect(plan({ city: "Pasadena" }, { db: base(db.customers) }).add).toBeUndefined();
  });
  it("several units of one house: none is chosen for him", () => {
    const units = [p("u4", "a", "12 Oak St", "Pasadena", "91101", { unit: "4" }), p("u5", "a", "12 Oak St", "Pasadena", "91101", { unit: "5" })];
    const w = { address: "12 Oak St", city: "Pasadena, CA 91101" };
    expect(plan(w, { goes: true, db: base(db.customers, units) })).toMatchObject({ propertyId: undefined, add: w });
    expect(plan(w, { db: base(db.customers, units) })).toMatchObject({ propertyId: undefined, add: undefined, left: [] });
    expect(plan(w, { goes: true, db: base(db.customers, [...units, oak]) })).toMatchObject({ propertyId: "p1", add: undefined });
  });
  it("another phone and email are named, never written; his own are not named", () =>
    expect(plan({ phones: ["+1 626 555 0101", "8185550199", ""], emails: ["M@example.com", "new@example.com"] }).left).toEqual(["(818) 555-0199", "new@example.com"]));
  it("archived: active again by the office and sales, not by a tech", () => {
    const arch = base([c("a", "Maria Lopez", { ...phone, status: "archived", createdBy: "m1" })], [oak]);
    for (const role of ["director", "dispatcher", "sales"] as const) expect(plan({}, { db: arch, role }).activate).toBe(true);
    expect(plan({}, { db: arch, role: "tech" }).activate).toBe(false);
  });
  it("«do not service»: an estimate stops; his card only opens, the typed address is named", () => {
    const no = base([c("a", "Maria Lopez", { ...phone, status: "do_not_service" })], [oak]);
    expect(plan({ address: "9 Elm St", city: "Reno" }, { db: no, goes: true })).toEqual({ stop: "refused", activate: false, left: [] });
    expect(plan({ address: "9 Elm St", city: "Reno" }, { db: no })).toEqual({ propertyId: undefined, add: undefined, activate: false, left: ["9 Elm St, Reno"] });
  });
  it("a tech adds an address only when a measurement waits for it", () => {
    expect(plan({ address: "9 Elm St", city: "Reno" }, { role: "tech" })).toMatchObject({ add: undefined, left: ["9 Elm St, Reno"] });
    expect(plan({ address: "9 Elm St", city: "Reno" }, { role: "tech", goes: true })).toMatchObject({ add: { address: "9 Elm St", city: "Reno" }, left: [] });
  });
  it("merged into another meanwhile: nothing", () => expect(plan({}, { db: base([c("a", "Maria", { mergedIntoId: "b" })]) }).stop).toBe("gone"));
});
