/**
 * unit:techAddsClientsOps — #4503: «＋ Новый клиент» and a new address reach the server through the two server functions
 * that only insert (public.add_customer / public.add_property, migration 20261118080000) — the tech has no right to the
 * table writes; a server before that migration (no such function, PGRST202) gets the writes as before; a save of an
 * address that is there (or an op of an older build) stays the upsert. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { table: string; how: string; row: Record<string, unknown> }[] = [];
const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
const answer = { rpc: null as null | { code: string; message: string } };
const thenable = (error: unknown) => ({ then: (ok: (r: { error: unknown }) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ error }).then(ok, bad) });
vi.mock("../src/cloud/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      return thenable(answer.rpc);
    },
    from: (table: string) => {
      const done = (how: string, row: Record<string, unknown>) => {
        calls.push({ table, how, row });
        const q = { eq: () => q, then: thenable(null).then };
        return q;
      };
      return {
        update: (row: Record<string, unknown>) => done("update", row),
        upsert: (row: Record<string, unknown>) => done("upsert", row),
        insert: (row: Record<string, unknown>) => done("insert", row),
      };
    },
  },
}));
import { applyOp } from "../src/cloud/ops";
import { classify } from "../src/data/outboxRetry";

const SRC = "7d3f1c2a-1b2c-4d5e-8f90-123456789abc";
const create = { k: "customer.create", customerId: "c-1", contactId: "k-1", propertyId: "p-1", name: "Ann Lee (test)", phone: "(818) 555-0100", sourceId: SRC, address: "5 Pine St", city: "Pasadena" } as const;
const prop = { id: "p-2", customerId: "c-1", address: "7 Pine St", city: "Pasadena, CA 91101", stories: 2, place: { city: "Pasadena", state: "CA", zip: "91101" }, label: "Back house", contactIds: ["k-1"] };

beforeEach(() => {
  calls.splice(0);
  rpcs.splice(0);
  answer.rpc = null;
});

describe("unit:techAddsClientsOps — #4503", () => {
  it("customer.create: one public.add_customer with the ids from the phone; no table write", async () => {
    await applyOp(create as never, "co", "u");
    expect(rpcs).toEqual([
      {
        fn: "add_customer",
        args: {
          p_customer_id: "c-1", p_contact_id: "k-1", p_property_id: "p-1", p_company_id: "co", p_name: "Ann Lee (test)",
          p_phone: "(818) 555-0100", p_email: null, p_source_id: SRC, p_address: "5 Pine St", p_city: "Pasadena",
          p_state: null, p_zip: null, p_status: "active",
        },
      },
    ]);
    expect(calls).toEqual([]);
  });
  it("customer.create on a server without the function (PGRST202): the four writes, as before", async () => {
    answer.rpc = { code: "PGRST202", message: "Could not find the function" };
    await applyOp(create as never, "co", "u");
    expect(calls.map((x) => `${x.how} ${x.table}`)).toEqual(["upsert customers", "upsert contacts", "update customers", "upsert properties"]);
  });
  it.each([
    ["42501", "not allowed"],
    ["22023", "a client needs a name"],
  ])("customer.create refused by the server (%s %s): a refusal — never «sent», never retried forever", async (code, message) => {
    answer.rpc = { code, message };
    const e = await applyOp(create as never, "co", "u").then(() => null, (x: unknown) => x);
    expect(e).toBeTruthy();
    expect(classify(e)).toBe("refusal");
    expect(calls).toEqual([]);
  });
  it("a new address (isNew): one public.add_property with its parts; no upsert", async () => {
    await applyOp({ k: "property.save", property: prop, isNew: true } as never, "co", "u");
    expect(rpcs).toEqual([
      {
        fn: "add_property",
        args: {
          p_property_id: "p-2", p_customer_id: "c-1", p_address: "7 Pine St", p_unit: null, p_city: "Pasadena", p_state: "CA",
          p_zip: "91101", p_label: "Back house", p_kind: null, p_access_notes: null, p_contact_ids: ["k-1"], p_stories: 2,
        },
      },
    ]);
    expect(calls).toEqual([]);
  });
  it("a new address on a server without the function (PGRST202): the upsert, as before", async () => {
    answer.rpc = { code: "PGRST202", message: "Could not find the function" };
    await applyOp({ k: "property.save", property: prop, isNew: true } as never, "co", "u");
    expect(calls.map((x) => `${x.how} ${x.table}`)).toEqual(["upsert properties"]);
  });
  it("a save of an address that is there (or an older op without isNew): the upsert, no function", async () => {
    await applyOp({ k: "property.save", property: prop } as never, "co", "u");
    expect(rpcs).toEqual([]);
    expect(calls.map((x) => `${x.how} ${x.table}`)).toEqual(["upsert properties"]);
  });
});
