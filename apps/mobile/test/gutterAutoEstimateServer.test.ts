/**
 * Review K1 of #3186 (handoff-tester; spec 70 §5, §8 «повтор не даёт дубля»): two phones press «Готово» offline on the same lead
 * and both make the SAME estimate id (newEstimateId, gutterAutoEstimate.test.ts). On the way to the server the estimate row goes
 * as an insert that leaves an existing row as it is (upsert on id, ignoreDuplicates = ON CONFLICT DO NOTHING): the second phone's
 * save never makes a second estimate — it is a new version of the one already there (another person's — a card, #5249). This test holds that contract of
 * cloud/ops saveEstimate; if it changes, the one-estimate rule of #3027 breaks.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const writes: { table: string; kind: string; row?: unknown; opts?: unknown }[] = [];
const rows: Record<string, unknown> = { estimate_versions: { locked_at: null, version_no: 1, updated_by: "u-1" }, estimate_options: [] };
const calls: { fn: string; args: unknown }[] = [];
let estimateRow: { status: string; current_version_id: string | null; customer_id: string; property_id: string } | null = null;
const chain = (table: string): Record<string, unknown> => {
  let write = false;
  const result = () =>
    Promise.resolve(write ? { data: null, error: null } : { data: table === "estimates" ? estimateRow : rows[table] ?? null, count: 0, error: null });
  const c: Record<string, unknown> = { then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => result().then(r, j) };
  for (const k of ["insert", "upsert", "update", "delete"])
    c[k] = (row?: unknown, opts?: unknown) => {
      write = true;
      writes.push({ table, kind: k, row, opts });
      // the server: ON CONFLICT (id) DO NOTHING — the first insert makes the row, a second one with the same id leaves it
      if (table === "estimates" && k === "upsert" && !estimateRow) {
        const r = row as { customer_id: string; property_id: string };
        estimateRow = { status: "draft", current_version_id: "v-1", customer_id: r.customer_id, property_id: r.property_id };
      }
      return c;
    };
  for (const k of ["select", "eq", "neq", "in", "not", "is", "order", "limit", "range"]) c[k] = () => c;
  c.maybeSingle = () => result();
  c.single = () => result();
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => chain(t), rpc: (fn: string, args: unknown) => (calls.push({ fn, args }), Promise.resolve({ data: null, error: null })) },
}));

import { applyOp, type Op } from "../src/cloud/ops";

const save = (versionId: string) =>
  ({
    k: "estimate.save", id: "4bf4b712-0000-5000-8000-000000003186", versionId, customerId: "c-1", propertyId: "p-1", leadId: "l-1", title: "Gutters", costs: {}, totalCents: 0, depositCents: 0, marginPct: null,
    doc: {
      options: [{ id: "o1", name: "A", lines: [{ id: `l-${versionId}`, name: "Gutter", group: "material", quantity: "10", unit: "ft", unitPriceCents: 1000 }] }],
      settings: { tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" }, discount: null },
    },
  }) as unknown as Op;

beforeEach(() => {
  writes.length = 0;
  calls.length = 0;
  estimateRow = null;
});

describe("unit:gutterAutoEstimateServer — the same estimate id from two phones is one estimate on the server", () => {
  it("the estimate row goes as an insert that keeps an existing row (upsert on id, ignoreDuplicates)", async () => {
    await applyOp(save("v-a"), "co-1", "u-1");
    const ins = writes.filter((w) => w.table === "estimates" && (w.kind === "insert" || w.kind === "upsert"));
    expect(ins).toHaveLength(1);
    expect(ins[0]!.kind).toBe("upsert");
    expect(ins[0]!.opts).toEqual({ onConflict: "id", ignoreDuplicates: true });
  });
  it("the same person's second phone, the same id: no second row asked for — its lines go as a version of the one estimate", async () => {
    await applyOp(save("v-a"), "co-1", "u-1");
    await applyOp(save("v-b"), "co-1", "u-1");
    const estimateWrites = writes.filter((w) => w.table === "estimates" && (w.kind === "insert" || w.kind === "upsert"));
    expect(estimateWrites.every((w) => w.kind === "upsert" && (w.opts as { ignoreDuplicates?: boolean }).ignoreDuplicates === true)).toBe(true);
    expect(new Set(estimateWrites.map((w) => (w.row as { id: string }).id)).size).toBe(1);
    // the second save is not dropped: its lines reach the server
    const versions = calls.filter((c) => c.fn === "save_estimate_version");
    expect(versions.map((c) => (c.args as { p_estimate_id: string }).p_estimate_id)).toEqual([estimateWrites[0]!.row && (estimateWrites[0]!.row as { id: string }).id, (estimateWrites[0]!.row as { id: string }).id]);
    expect(JSON.stringify(versions[1]!.args)).toContain("l-v-b");
  });
  it("#5249: another person's phone made the same estimate first — his lines stay, the second person's go to a card, never over them", async () => {
    await applyOp(save("v-a"), "co-1", "u-1");
    const before = calls.length;
    const e = await applyOp(save("v-b"), "co-1", "u-2").then(() => undefined, (x: unknown) => x);
    expect((e as { hint?: string }).hint).toBe("row_version_conflict");
    expect(calls).toHaveLength(before);
    expect(new Set(writes.filter((w) => w.table === "estimates").map((w) => (w.row as { id: string }).id)).size).toBe(1);
  });
});
