/**
 * #795 PR-3: a job's tax, type, category and tags edited on an older copy never silently write over another phone's edit.
 * Not row_version (the server's own writes move it: a status, the contract total recounted on every line) — the op carries
 * what it was edited FROM (`was`, `base`); update_job_checked / set_job_tags (3 arguments) refuse a field changed meanwhile —
 * 40001 + row_version_conflict — and the phone shows a card on the job at once.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const writes: { table: string; kind: string; row?: unknown }[] = [];
const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let rpcError: Record<string, unknown>[] = [];
const chain = (table: string): Record<string, unknown> => {
  const c: Record<string, unknown> = { then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r, j) };
  for (const k of ["insert", "upsert", "update", "delete"]) c[k] = (row?: unknown) => (writes.push({ table, kind: k, row }), c);
  for (const k of ["select", "eq", "neq", "in", "not", "is", "order", "limit", "range"]) c[k] = () => c;
  c.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => chain(t),
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      const error = rpcError.shift() ?? null;
      return Promise.resolve({ data: null, error, status: error ? 400 : 200 });
    },
  },
}));
import { applyOp, PermanentError, type Op } from "../src/cloud/ops";
import { rejectedOf } from "../src/data/outboxRejected";
import { classify } from "../src/data/outboxRetry";

const OLD_SERVER = { code: "PGRST202", message: "Could not find the function" };
const CONFLICT = { code: "40001", message: "the job was changed on another phone", hint: "row_version_conflict" };
const who = { userId: "u-1", companyId: "co-1" };
beforeEach(() => {
  writes.length = 0;
  rpcs.length = 0;
  rpcError = [];
});

describe("unit:opsJobBase — #795 PR-3", () => {
  it("the tax: only what changed goes, with what it held (red before #795: a direct PATCH over another phone's tax)", async () => {
    await applyOp({ k: "job.update", id: "j-1", taxEnabled: true, taxRateBps: 888, taxRatePpm: 88750, was: { taxEnabled: true, taxRateBps: 888, taxRatePpm: 88800 } }, "co-1", "u-1");
    // the basis points go with ppm, even unchanged: another phone's rate in basis points only is a conflict (code-reviewer №1)
    expect(rpcs).toEqual([{ fn: "update_job_checked", args: { p_job_id: "j-1", p_set: { tax_rate_ppm: 88750, tax_rate_bps: 888 }, p_was: { tax_rate_ppm: 88800, tax_rate_bps: 888 } } }]);
    expect(writes).toEqual([]);
  });
  it("a rate in basis points only (an «Отменить» to a job without ppm): ppm goes as null, compared with the ppm it had", async () => {
    await applyOp({ k: "job.update", id: "j-1", taxEnabled: false, taxRateBps: 0, was: { taxEnabled: true, taxRateBps: 950, taxRatePpm: 95000 } }, "co-1", "u-1");
    expect(rpcs[0]!.args).toEqual({ p_job_id: "j-1", p_set: { tax_enabled: false, tax_rate_bps: 0, tax_rate_ppm: null }, p_was: { tax_enabled: true, tax_rate_bps: 950, tax_rate_ppm: 95000 } });
  });
  it("the type and the category: checked the same way; nothing changed — nothing sent", async () => {
    await applyOp({ k: "job.update", id: "j-1", jobTypeId: "t-2", was: { jobTypeId: null } }, "co-1", "u-1");
    await applyOp({ k: "job.category", id: "j-1", serviceCategoryId: null, was: { serviceCategoryId: "s-1" } }, "co-1", "u-1");
    await applyOp({ k: "job.category", id: "j-1", serviceCategoryId: "s-1", was: { serviceCategoryId: "s-1" } }, "co-1", "u-1");
    expect(rpcs).toEqual([
      { fn: "update_job_checked", args: { p_job_id: "j-1", p_set: { job_type_id: "t-2" }, p_was: { job_type_id: null } } },
      { fn: "update_job_checked", args: { p_job_id: "j-1", p_set: { service_category_id: null }, p_was: { service_category_id: "s-1" } } },
    ]);
    expect(writes).toEqual([]);
  });
  it("the tags with the set the phone had: the 3-argument save; none — the 2-argument one", async () => {
    await applyOp({ k: "job.tags", id: "j-1", tagIds: ["a", "b"], base: ["a"] }, "co-1", "u-1");
    await applyOp({ k: "job.tags", id: "j-1", tagIds: ["a"] }, "co-1", "u-1");
    expect(rpcs).toEqual([
      { fn: "set_job_tags", args: { p_job_id: "j-1", p_tag_ids: ["a", "b"], p_base: ["a"] } },
      { fn: "set_job_tags", args: { p_job_id: "j-1", p_tag_ids: ["a"] } },
    ]);
  });
  it("a server before the migration (PGRST202): as before; an older build's op (no `was`) — as before", async () => {
    rpcError = [OLD_SERVER, OLD_SERVER];
    await applyOp({ k: "job.category", id: "j-1", serviceCategoryId: "s-2", was: { serviceCategoryId: null } }, "co-1", "u-1");
    await applyOp({ k: "job.tags", id: "j-1", tagIds: ["a"], base: [] }, "co-1", "u-1");
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["jobs:update"]);
    expect(rpcs.map((r) => Object.keys(r.args).length)).toEqual([3, 3, 2]);
    writes.length = 0;
    await applyOp({ k: "job.update", id: "j-1", description: " Text " }, "co-1", "u-1");
    expect(writes).toEqual([{ table: "jobs", kind: "update", row: { description: "Text" } }]);
  });
  it("another phone changed it: refused for good, a card on the job «Работу изменили на другом телефоне»", async () => {
    for (const op of [
      { k: "job.update", id: "j-1", jobTypeId: "t-2", was: { jobTypeId: null } },
      { k: "job.tags", id: "j-1", tagIds: ["a"], base: [] },
      { k: "job.category", id: "j-1", serviceCategoryId: "s-2", was: { serviceCategoryId: null } },
    ] as Op[]) {
      rpcError = [CONFLICT];
      const e = await applyOp(op, "co-1", "u-1").then(() => undefined, (x: unknown) => x);
      expect(e).toBeInstanceOf(PermanentError);
      expect(classify(e)).toBe("refusal");
      const card = rejectedOf({ id: "q", op, at: "", tries: 0 }, "x", Date.parse("2026-12-17T12:00:00Z"), who, (e as PermanentError).hint);
      expect(card).toMatchObject({ what: "job", href: "/job/j-1", labelKey: "job.rej.changedMeanwhile", reason: "job_changed_meanwhile" });
    }
  });
});
