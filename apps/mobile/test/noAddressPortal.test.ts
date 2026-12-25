/** unit:noAddressPortal — #5331: the client's page and its PDF never show the server's «—» (or the state it guessed) as an address. Test data. */
import { describe, expect, it, vi } from "vitest";

const reply = { property: {} as Record<string, unknown> };
vi.mock("../src/cloud/client", () => ({
  supabase: { rpc: async () => ({ data: { number: "EST-1", title: "Gutters (test)", status: "sent", customer: { name: "Ann Lee (test)" }, company: { name: "Co" }, invoices: [], ...reply }, error: null }) },
}));
import * as portal from "../src/cloud/portal";

const placeOf = async (property: Record<string, unknown>) => {
  reply.property = property;
  return ((await portal.fetchPortal("token-test")) as { property: { address: string; city?: string } }).property;
};
describe("unit:noAddressPortal", () => {
  it("«—» is empty", async () => {
    expect(await placeOf({ address: "—", city: "—", state: "CA", zip: null })).toEqual({ address: "", city: "" });
  });
  it("a real address is as it was", async () => {
    expect(await placeOf({ address: "5 Elm Ave", city: "Clovis", state: "CA", zip: "93611" })).toEqual({ address: "5 Elm Ave", city: "Clovis, CA 93611" });
  });
});
