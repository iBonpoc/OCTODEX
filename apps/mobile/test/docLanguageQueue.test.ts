/**
 * #5046 (rules 6, 7): the office's client form without network — `customer.create`, then `customer.people` with the
 * language on the main person, as the two ops stand in the queue (written and read back as JSON). The one-op way of the
 * tech and of «Новая работа» (`customer.create` with `language`) — `techAddsClientsStore.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
vi.mock("../src/cloud/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      return Promise.resolve({ data: null, error: null, status: 200 });
    },
  },
}));
import { applyOp, type Op } from "../src/cloud/ops";

beforeEach(() => {
  rpcs.length = 0;
});

describe("unit:docLanguageQueue — #5046", () => {
  it("sent from the queue: the person's language reaches save_customer_people after the client is made", async () => {
    const id = "c5046000-0000-4000-8000-000000000001";
    const person = { id: "c5046000-0000-4000-8000-000000000002", name: "Rosa Diaz", role: "main" as const, phones: [], emails: [], language: "es" as const };
    const queue = JSON.parse(
      JSON.stringify([
        { k: "customer.create", customerId: id, contactId: "k-1", propertyId: "p-1", name: "Rosa Diaz", phone: "(818) 555-0146", sourceId: "", address: "5 Oak St", city: "" },
        { k: "customer.people", id, people: [person] },
      ] satisfies Op[]),
    ) as Op[];
    for (const op of queue) await applyOp(op, "co-1", "u-1");
    expect(rpcs.map((r) => r.fn)).toEqual(["add_customer", "save_customer_people"]);
    expect(rpcs[1]!.args).toEqual({ p_customer_id: id, p_people: [person] });
  });
});
