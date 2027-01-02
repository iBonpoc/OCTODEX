/** #5588: what the app asks of the server about a webhook's link — today's «new link» call stays as it was. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: [] as unknown[][], rows: [] as unknown[], row: null as unknown }));
vi.mock("../src/cloud/client", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order"]) q[k] = () => q;
  q.limit = async () => ({ data: h.rows, error: null });
  q.maybeSingle = async () => ({ data: h.row, error: null });
  return { supabase: { from: () => q, rpc: async (...a: unknown[]) => (h.rpc.push(a), { data: { id: "e1", token: "t" }, error: null }) } };
});
import { createEndpoint, listSignals, oldLink, oldLinkUntil, rotateEndpoint } from "../src/cloud/intakeSettings";

describe("a webhook's link (#5588)", () => {
  beforeEach(() => void (h.rpc.length = 0));
  it("a new link: one argument as before — the old one stops at once; keepOld asks to keep it", async () => {
    await rotateEndpoint("e1");
    await rotateEndpoint("e1", { keepOld: true });
    expect(h.rpc).toEqual([["intake_endpoint_rotate", { p_endpoint_id: "e1" }], ["intake_endpoint_rotate", { p_endpoint_id: "e1", p_stop_old: false }]]);
  });
  it("made by the Thumbtack screen — with its mark; any other call is the one of before", async () => {
    await createEndpoint("c1", "webhook", "s1");
    await createEndpoint("c1", "webhook", "s1", "thumbtack");
    const was = { p_company_id: "c1", p_kind: "webhook", p_source_id: "s1" };
    expect(h.rpc).toEqual([["intake_endpoint_create", was], ["intake_endpoint_create", { ...was, p_made_for: "thumbtack" }]]);
  });
  it("what came, by kind; a kind of a newer server is «other»", async () => {
    h.rows = [{ endpoint_id: "e1", kind: "message", at: "2027-01-01T00:00:00Z" }, { endpoint_id: "e1", kind: "booking", at: "2026-12-31T00:00:00Z" }, { endpoint_id: "e1", kind: "unknown", at: "2026-12-30T00:00:00Z", by_old_link: true }];
    expect(await listSignals("c1")).toEqual([{ endpointId: "e1", kind: "message", at: "2027-01-01T00:00:00Z" }, { endpointId: "e1", kind: "other", at: "2026-12-31T00:00:00Z" }, { endpointId: "e1", kind: "unknown", at: "2026-12-30T00:00:00Z", byOldLink: true }]);
  });
  it("the old link: until when it works, null when it does not", async () => {
    const at = new Date(Date.now() + 86_400_000).toISOString();
    for (const [row, want] of [[{ prev_valid_until: at }, at], [{ prev_valid_until: "2020-01-01T00:00:00Z" }, null], [{ prev_valid_until: null }, null], [null, null]] as const) {
      h.row = row;
      expect(await oldLinkUntil("e1")).toBe(want);
    }
  });
  it("…and its state: an ended one is not «none» — nothing has come by the new link yet", async () => {
    const at = new Date(Date.now() + 86_400_000).toISOString();
    for (const [until, want] of [[at, { state: "works", until: at }], ["2020-01-01T00:00:00Z", { state: "expired", until: "2020-01-01T00:00:00Z" }], [null, { state: "none" }]] as const) {
      h.row = { prev_valid_until: until };
      expect(await oldLink("e1")).toEqual(want);
    }
  });
});
