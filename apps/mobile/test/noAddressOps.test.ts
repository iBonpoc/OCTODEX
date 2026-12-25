/**
 * unit:noAddressOps — #5331 (founder 24.12: «А если я не знаю адреса»): a client without an address gets no property on the server
 * (public.add_customer takes a null p_property_id); an op queued by an older build, with the property's id and no address, still makes
 * it — what waits behind it (an estimate, a job) is of that id. A «—» the server writes into a NOT NULL column is read as «no address»,
 * in the app and on the client's page; a real address is never touched. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { table: string; how: string; row: Record<string, unknown> }[] = [];
const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
const answer = { rpc: null as null | { code: string; message: string } };
const rows: Record<string, Record<string, unknown>[]> = {};
vi.mock("../src/cloud/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "is", "order", "limit", "in", "not", "range", "gte", "select"]) b[m] = () => b;
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: answer.rpc }).then(ok);
      return b;
    },
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "is", "order", "limit", "in", "not", "range", "gte", "or", "neq", "select", "maybeSingle"]) b[m] = () => b;
      for (const how of ["insert", "update", "upsert"]) b[how] = (row: Record<string, unknown>) => (calls.push({ table, how, row }), b);
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok);
      return b;
    },
  },
}));
import { applyOp } from "../src/cloud/ops";
import { loadCompanyDB } from "../src/cloud/repo";
import { joinAddress, propertySub, storedAddress } from "../src/features/addressLine";
import { propertyMapQuery, propertyTitle } from "../src/features/properties";
import { uuidsOf } from "../src/data/outboxDeps";

const SRC = "7d3f1c2a-1b2c-4d5e-8f90-123456789abc";
const PID = "0a3f1c2a-1b2c-4d5e-8f90-123456789abc";
const client = { k: "customer.create", customerId: "c-1", contactId: "k-1", name: "Ann Lee (test)", phone: "", email: "ann@example.com", sourceId: SRC, address: "", city: "" };
const won = { k: "lead.convert", leadId: "l-1", needCustomer: true, customerId: "c-1", contactId: "k-1", noteId: "n-1", name: "Ann Lee (test)", phone: "", email: "ann@example.com", sourceId: SRC, address: "", city: "", note: "Signed (test)" };
const send = (op: object) => applyOp(op as never, "co", "u");
const made = (table: string) => calls.filter((x) => x.table === table);

beforeEach(() => {
  calls.splice(0);
  rpcs.splice(0);
  answer.rpc = null;
  for (const k of Object.keys(rows)) delete rows[k];
});

describe("unit:noAddressOps — #5331: what goes to the server", () => {
  it("customer.create without an address: p_property_id is null (sent, not left out — the function has no default for it)", async () => {
    await send(client);
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0]).toMatchObject({ fn: "add_customer", args: { p_property_id: null, p_address: null, p_city: null } });
    expect(calls).toEqual([]);
  });
  it("the same on a server without add_customer: the client and the person, no «—» address", async () => {
    answer.rpc = { code: "PGRST202", message: "Could not find the function" };
    await send(client);
    expect(calls.map((x) => x.table)).toEqual(["customers", "contacts", "customers"]);
  });
  it("an op of an older build (the property's id, no address): the property is made as before — what waits behind it needs that id", async () => {
    await send({ ...client, propertyId: PID });
    expect(rpcs[0]!.args.p_property_id).toBe(PID);
    expect(uuidsOf({ ...client, propertyId: PID }).has(PID)).toBe(true);
  });
  it("an address typed goes whole; only the city — the city is the street line, as before", async () => {
    await send({ ...client, propertyId: PID, address: "5 Pine St", city: "Pasadena" });
    await send({ ...client, propertyId: PID, city: "Pasadena" });
    expect(rpcs.map((x) => [x.args.p_property_id, x.args.p_address, x.args.p_city])).toEqual([[PID, "5 Pine St", "Pasadena"], [PID, "Pasadena", "Pasadena"]]);
  });
  it("lead.convert without an address: no property; the lead's own property_id is not written over", async () => {
    await send(won);
    expect(made("properties")).toEqual([]);
    const lead = made("leads")[0]!.row;
    expect(lead).toMatchObject({ status: "won", customer_id: "c-1" });
    expect("property_id" in lead).toBe(false);
  });
  it("lead.convert of an older build, and one with an address: the property and the lead's link to it, as before", async () => {
    await send({ ...won, propertyId: PID });
    await send({ ...won, propertyId: PID, address: "5 Pine St", city: "Pasadena" });
    expect(made("properties").map((x) => [x.row.id, x.row.address_line1])).toEqual([[PID, "—"], [PID, "5 Pine St"]]);
    expect(made("leads").filter((x) => "customer_id" in x.row).map((x) => x.row.property_id)).toEqual([PID, PID]);
  });
});

describe("unit:noAddressOps — #5331: the server's «—» is no address", () => {
  const prop = (over: Record<string, unknown>) => ({ id: PID, customer_id: "c-1", address_line1: "—", address_city: "—", address_state: "CA", address_zip: null, stories: 1, ...over });
  const read = async (over: Record<string, unknown>) => {
    rows.properties = [prop(over)];
    return (await loadCompanyDB("co-1", "u-me")).properties[0]!;
  };
  it("no street, no city: nothing is shown and there is no route — the state alone is the server's guess, kept for the form only", async () => {
    const p = await read({});
    expect(p).toMatchObject({ address: "", city: "", place: { city: "", state: "CA" } });
    expect([propertyTitle(p), propertyMapQuery(p), propertySub(p)]).toEqual(["", "", undefined]);
  });
  it("a part that is there stays: the street without a city, the ZIP without both", async () => {
    expect(await read({ address_line1: "5 Pine St", address_zip: "91101" })).toMatchObject({ address: "5 Pine St", city: "CA 91101" });
    expect(await read({ address_zip: "91101" })).toMatchObject({ address: "", city: "CA 91101" });
  });
  it("a real address is as it was, a dash inside it too", async () => {
    const p = await read({ address_line1: "12 Oak St — rear", address_city: "Winston-Salem", address_state: "NC", address_zip: "27101" });
    expect(p).toMatchObject({ address: "12 Oak St — rear", city: "Winston-Salem, NC 27101", place: { city: "Winston-Salem", state: "NC", zip: "27101" } });
  });
  it("review 1: «—» as a piece between commas (the client's form wrote «—, CA» back into the city) is cut out, the rest stays", () => {
    const at = (street: string, city: string, state = "CA", zip: string | null = null) => storedAddress({ street, city, state, zip });
    expect(at("—", "—, CA")).toEqual({ address: "", city: "", place: { city: "", state: "CA", zip: undefined } });
    expect(at("5 Pine St", "—, CA 91101")).toEqual({ address: "5 Pine St", city: "CA 91101", place: { city: "", state: "CA", zip: "91101" } });
    expect(at("5 Pine St, —, CA", "—").address).toBe("5 Pine St, CA");
    expect(at("5 Pine St", "Pasadena, —").place.city).toBe("Pasadena");
    expect(at("5 Pine St,Unit 2", "Pasadena").address).toBe("5 Pine St,Unit 2");
    // a copy on the phone read before the update
    expect(joinAddress("5 Pine St", "—, CA")).toBe("5 Pine St, CA");
  });
  it("storedAddress: null and spaces are empty as well", () => {
    expect(storedAddress({ street: " — ", city: null, state: undefined, zip: "" })).toEqual({ address: "", city: "", place: { city: "", state: undefined, zip: undefined } });
  });
});
