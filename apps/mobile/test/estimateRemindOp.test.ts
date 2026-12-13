/** #2802 part Б: «Напомнить» of a sent estimate — the op the queue sends (as invoice.remind, test/invoiceRemind.test.ts). */
import { describe, expect, it, vi } from "vitest";

const calls: { table: string; row: Record<string, unknown> }[] = [];
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (table: string) => ({
      upsert: (row: Record<string, unknown>) => {
        calls.push({ table, row });
        return { then: (ok: (r: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok) };
      },
    }),
  },
}));
import { applyOp } from "../src/cloud/ops";

/** #2802 part Б: «Напомнить» of a sent estimate is an event in the client's feed — the server's row, as the invoice's (no migration) */
describe("ops: estimate.remind", () => {
  it("an outgoing event in the client's feed, linked to the estimate", async () => {
    calls.splice(0);
    await applyOp({ k: "estimate.remind", activityId: "a2", customerId: "c1", estimateId: "e1", channel: "sms", at: "2026-12-13T18:00:00Z" }, "co", "u");
    expect(calls).toEqual([
      { table: "activities", row: { id: "a2", company_id: "co", subject_type: "customer", subject_id: "c1", kind: "sms", direction: "out", at: "2026-12-13T18:00:00Z", meta: { estimateId: "e1", reminder: "1" } } },
    ]);
  });
});
