/** unit:leadMoveOp — #4841: `lead.move` is one call of move_lead_client; any refusal, a server without the function too, is the op's failure */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));
import { applyOp } from "../src/cloud/ops";

beforeEach(() => { rpc.mockReset(); from.mockReset(); });
const move = { k: "lead.move", leadId: "l", moveId: "m", fromCustomerId: "a", toCustomerId: "b", propertyId: "p" } as const;

describe("unit:leadMoveOp", () => {
  it("С19, С24: to a client, with a new place; to none", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    await applyOp({ ...move, newClient: true, newProperty: { address: "1 Main St", city: "Reno", state: "nv" } }, "co", "u");
    await applyOp({ k: "lead.move", leadId: "l", moveId: "m2", fromCustomerId: "a" }, "co", "u");
    expect(rpc.mock.calls).toEqual([
      ["move_lead_client", { p_lead_id: "l", p_from_customer_id: "a", p_to_customer_id: "b", p_property_id: "p", p_new_property: { address: "1 Main St", city: "Reno", state: "nv", zip: null }, p_new_client: true, p_move_id: "m" }],
      ["move_lead_client", { p_lead_id: "l", p_from_customer_id: "a", p_to_customer_id: null, p_property_id: null, p_new_property: null, p_new_client: false, p_move_id: "m2" }],
    ]);
  });
  it.each(["22023", "PGRST202"])("%s — refused, no table is written", async (code) => {
    rpc.mockResolvedValue({ data: null, error: { code, message: "x" }, status: 400 });
    await expect(applyOp(move, "co", "u")).rejects.toBeTruthy();
    expect(from).not.toHaveBeenCalled();
  });
});
