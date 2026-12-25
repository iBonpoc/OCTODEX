/** unit:newLeadFound — #4841, PR 3: what the new lead's form says of the clients and leads that are there already: the same rule as the card */
import { describe, expect, it } from "vitest";
import type { Customer, DB, Lead, Property } from "../src/data/types";
import { CROWD } from "../src/features/clientDuplicates";
import { byAddressOnly, newLeadFound, type TypedLead } from "../src/features/lead/newLeadFound";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const c = (id: string, name: string, x: Partial<Customer> = {}): Customer => ({ id, name, phone: "", balanceCents: 0, status: "active", ...x }) as Customer;
const home = { id: "p1", customerId: "a", address: "12 Oak St", city: "Pasadena, CA 91101", place: { city: "Pasadena", zip: "91101" }, stories: 1 } as Property;
const other = (x: Partial<Lead> = {}): Lead => ({ id: "l9", name: "Ann Reed", phone: "(626) 555-0101", city: "", status: "new", receivedAt: "2026-12-19T12:00:00Z", ...x }) as Lead;
const db = (x: Partial<DB>): DB => ({ me: "u1", customers: [], properties: [], leads: [], jobs: [], visits: [], estimates: [], activities: [], tasks: [], ...x }) as unknown as DB;
const typed = (x: Partial<TypedLead> = {}): TypedLead => ({ phone: "", name: "", email: "", address: "", city: "", zip: "", ...x });
const run = (d: DB, x: Partial<TypedLead>, role: "director" | "tech" = "director") => {
  const r = newLeadFound(d, role, typed(x), NOW);
  return { linked: r.linked, asks: r.asks, clients: r.clients.map((f) => [f.customer.id, f.signs.join("+")]), leads: r.leads.map((l) => l.id) };
};

describe("the form finds by every sign", () => {
  it("nothing typed — nothing found", () => expect(run(db({ customers: [c("a", "")], leads: [other({ phone: "" })] }), {})).toEqual({ linked: undefined, asks: false, clients: [], leads: [] }));
  it("the email alone (it was not looked at)", () => expect(run(db({ customers: [c("a", "Bob Stone", { email: "m@example.com" })] }), { email: " M@example.com" })).toMatchObject({ linked: "a", clients: [["a", "email"]] }));
  it("#5331: a lead with an email only finds another lead by it", () => expect(run(db({ leads: [other({ phone: "", email: "ann@example.com" })] }), { name: "Zed", email: "Ann@example.com " }).leads).toEqual(["l9"]));
  it("the phone and the name: the lead goes to him by itself", () => expect(run(db({ customers: [c("a", "Maria Lopez", { phone: "6265550101" })] }), { phone: "(626) 555-0101", name: "Maria" })).toMatchObject({ linked: "a", asks: false }));
  it("the phone under another name: asked later", () => expect(run(db({ customers: [c("a", "Bob Stone", { phone: "6265550101" })] }), { phone: "(626) 555-0101", name: "Maria" })).toMatchObject({ linked: undefined, asks: true, clients: [["a", "phone"]] }));
  it("the address alone and the name alone are hints", () => {
    const d = db({ customers: [c("a", "Bob Stone"), c("b", "Maria Lopez")], properties: [home] });
    expect(run(d, { name: "Maria Lopez", address: "12 Oak Street", city: "Pasadena", zip: "91101" })).toMatchObject({ linked: undefined, asks: false, clients: [["a", "address"], ["b", "name"]] });
  });
  it("the ZIP typed digit by digit: the block does not go and come (review of #5207); another whole ZIP — another address", () => {
    const d = db({ customers: [c("a", "Bob Stone")], properties: [home] });
    const at = (zip: string) => run(d, { address: "12 Oak St", city: "Pasadena", zip }).clients;
    for (const zip of ["", "9", "91", "9110", "91101", "91101-", "91101-12", "91101-1234"]) expect(at(zip), zip).toEqual([["a", "address"]]);
    expect(at("90210")).toEqual([]);
  });
  it("where the block stands: found by the address alone — under the address; anything else — under «Кто»", () => {
    const d = db({ customers: [c("a", "Bob Stone", { phone: "6265550101" })], properties: [home], leads: [other({ phone: "(626) 555-0199" })] });
    const at = (x: Partial<TypedLead>) => byAddressOnly(newLeadFound(d, "director", typed(x), NOW));
    const street = { address: "12 Oak St", city: "Pasadena" };
    expect(at(street)).toBe(true);
    expect([at({}), at({ phone: "6265550101" }), at({ ...street, name: "Bob Stone" }), at({ ...street, phone: "6265550199" })]).toEqual([false, false, false, false]);
  });
  it("«do not service» goes first, each client once", () => {
    const d = db({ customers: [c("a", "Maria Lopez", { phone: "6265550101" }), c("x", "Maria Lopez", { phone: "6265550101", status: "do_not_service" })] });
    expect(run(d, { phone: "6265550101", name: "Maria Lopez" })).toMatchObject({ asks: true, clients: [["x", "phone+name"], ["a", "phone+name"]] });
  });
});
describe("the order and the crowd, as on the card", () => {
  it("a namesake who is not served stands under the client with the phone", () => {
    const d = db({ customers: [c("x", "Maria Lopez", { status: "do_not_service" }), c("a", "Maria Lopez", { phone: "6265550101" })] });
    expect(run(d, { phone: "6265550101", name: "Maria Lopez" })).toMatchObject({ linked: "a", clients: [["a", "phone+name"], ["x", "name"]] });
  });
  it("a phone of more than CROWD cards asks nothing, the clients are still shown", () => {
    const d = db({ customers: Array.from({ length: CROWD + 1 }, (_, i) => c(`c${i}`, `Office ${i}x`, { phone: "6265550101" })) });
    const r = run(d, { phone: "6265550101", name: "Zed" });
    expect(r).toMatchObject({ linked: undefined, asks: false });
    expect(r.clients).toHaveLength(CROWD + 1);
  });
});
describe("a lead without a client", () => {
  it("with the same phone or email is shown", () => {
    expect(run(db({ leads: [other()] }), { phone: "6265550101" }).leads).toEqual(["l9"]);
    expect(run(db({ leads: [other({ phone: "", email: "ann@example.com" })] }), { email: "ann@example.com" }).leads).toEqual(["l9"]);
  });
  it("a tech: his leads only, as on the lead's card; the clients without the rule", () => {
    const d = db({ leads: [other({ assigneeId: "u2" }), other({ id: "mine", assigneeId: "u1" })], customers: [c("a", "Bob Stone", { phone: "6265550101" }), c("b", "Maria Lopez")] });
    expect(run(d, { phone: "6265550101", name: "Maria Lopez" }, "tech")).toEqual({ linked: undefined, asks: false, clients: [["a", ""]], leads: ["mine"] });
  });
});
