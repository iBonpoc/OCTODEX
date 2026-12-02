/**
 * #866 (X-06): the time of «work started» and of the signature goes from the phone to the server as is — not the moment
 * the offline queue sends it. An op from an older build (no `at`) sends the send time, as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { table: string; row: Record<string, unknown> }[] = [];
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (row: Record<string, unknown>) => {
        calls.push({ table, row });
        const q = { eq: () => q, then: (ok: (r: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok) };
        return q;
      },
    }),
  },
}));
import { applyOp } from "../src/cloud/ops";

const DONE = "2026-11-20T10:00:00.000Z"; // done offline at 10:00 …
const SENT = new Date("2026-11-20T17:00:00.000Z"); // … sent at 17:00

beforeEach(() => {
  calls.splice(0);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SENT);
});

describe("unit:visitActionAtOps — #866", () => {
  it("«work started» sends the phone time as work_started_at", async () => {
    await applyOp({ k: "visit.step", visitId: "v", to: "working", at: DONE }, "c", "u");
    expect(calls).toEqual([{ table: "visits", row: { work_started_at: DONE } }]);
  });
  it("the signature sends the phone time as signed_at", async () => {
    await applyOp({ k: "visit.sign", visitId: "v", svg: "M0 0", at: DONE }, "c", "u");
    expect(calls).toEqual([{ table: "visits", row: { signed_at: DONE, signature_svg: "M0 0" } }]);
  });
  it("ops queued by an older build (no time): the send time, as before", async () => {
    await applyOp({ k: "visit.step", visitId: "v", to: "working" }, "c", "u");
    await applyOp({ k: "visit.sign", visitId: "v", svg: "M0 0" }, "c", "u");
    expect(calls.map((c) => c.row.work_started_at ?? c.row.signed_at)).toEqual([SENT.toISOString(), SENT.toISOString()]);
  });
});
