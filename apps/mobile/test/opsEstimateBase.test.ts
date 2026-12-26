/**
 * #795 PR-1 (#2390): an estimate's save made from an older version never silently writes over another phone's edit. The
 * op carries the version it was made from (base); the cloud refuses it for good before anything is written when the
 * server's current version is another one or moved (someone saved or sent it) — 40001 + row_version_conflict, the edits
 * stay on a card («Сделать копию»). Saved: the answer is the version's new row_version (the next save of the phone uses it).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const writes: { table: string; kind: string }[] = [];
const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
const found: Record<string, unknown> = {};
let rpcData: unknown = 7;
const chain = (table: string): Record<string, unknown> => {
  const c: Record<string, unknown> = { then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve({ data: found[table] ?? null, error: null }).then(r, j) };
  for (const k of ["insert", "upsert", "update", "delete"]) c[k] = () => (writes.push({ table, kind: k }), c);
  for (const k of ["select", "eq", "neq", "in", "not", "is", "order", "limit", "range"]) c[k] = () => c;
  c.maybeSingle = () => Promise.resolve({ data: found[table] ?? null, error: null });
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => chain(t),
    rpc: (fn: string, args: Record<string, unknown>) => (rpcs.push({ fn, args }), Promise.resolve({ data: rpcData, error: null, status: 200 })),
  },
}));
import { applyOp, estimateBaseAfter, PermanentError, type Op } from "../src/cloud/ops";
import { rejectedOf } from "../src/data/outboxRejected";
import { classify } from "../src/data/outboxRetry";
import { canChooseSignedMeanwhile, signedMeanwhileAsk } from "../src/features/signedMeanwhileModel";
import { rejectedHint } from "../src/features/attention";

const doc = {
  options: [{ id: "o1", name: "A", lines: [{ id: "l1", name: "Work (test)", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 1000 }] }],
  settings: { tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" }, discount: null },
};
const op = (x: object = {}) =>
  ({ k: "estimate.save", id: "e-1", versionId: "v-new", customerId: "c-1", propertyId: "p-1", title: "T (test)", doc, costs: {}, totalCents: 1000, depositCents: 0, marginPct: null, ...x }) as unknown as Op;
beforeEach(() => {
  writes.length = 0;
  rpcs.length = 0;
  rpcData = 7;
  found.estimates = { status: "draft", current_version_id: "v-1" };
  found.estimate_versions = { locked_at: null, version_no: 1, row_version: 3, updated_by: "u-1" };
});

describe("unit:opsEstimateBase — #795", () => {
  it("another phone saved meanwhile (the version moved): refused for good before anything is written (red before #795)", async () => {
    found.estimate_versions = { locked_at: null, version_no: 1, row_version: 4 };
    const e = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect(e).toBeInstanceOf(PermanentError);
    expect((e as PermanentError).hint).toBe("row_version_conflict");
    expect(classify(e)).toBe("refusal");
    expect(rpcs).toEqual([]);
    // only the estimate's «insert if missing» — no status, no version, no lines
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["estimates:upsert"]);
  });
  it("another version is the current one now (sent and edited elsewhere): refused the same way", async () => {
    found.estimates = { status: "draft", current_version_id: "v-2" };
    const e = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect((e as PermanentError).hint).toBe("row_version_conflict");
    expect(rpcs).toEqual([]);
  });
  it("the base is the server's: one checked save, its answer is the version's new row_version", async () => {
    const r = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1");
    expect(rpcs.map((x) => x.fn)).toEqual(["save_estimate_version"]);
    expect(rpcs[0]!.args).toMatchObject({ p_base_version_id: "v-1", p_base_row_version: 3, p_version_id: "v-1" });
    expect(r).toEqual({ estimate: { id: "e-1", base: { versionId: "v-1", rowVersion: 7 } } });
  });
  it("#5461: the app's own recount waited in the queue while the draft was sent or signed: nothing is written; a draft is saved as any", async () => {
    for (const status of ["sent", "viewed", "awaiting_countersign", "approved", "declined"]) {
      found.estimates = { status, current_version_id: "v-1" };
      const e = await applyOp(op({ auto: true, base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
      expect((e as PermanentError)?.hint, status).toBe("row_version_conflict");
      expect([rpcs, writes], status).toEqual([[], []]);
    }
    found.estimates = { status: "draft", current_version_id: "v-1" };
    await applyOp(op({ auto: true, base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1");
    expect(rpcs.map((x) => x.fn)).toEqual(["save_estimate_version"]);
    // the estimate is not on the server (deleted): the recount does not make it again
    rpcs.length = writes.length = 0;
    delete found.estimates;
    const e = await applyOp(op({ auto: true }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect(e).toBeInstanceOf(PermanentError);
    expect([rpcs, writes]).toEqual([[], []]);
  });
  it("a sent estimate edited: the new version is the base the server answers for", async () => {
    found.estimates = { status: "sent", current_version_id: "v-1" };
    found.estimate_versions = { locked_at: "2026-12-17T08:00:00Z", version_no: 1, row_version: 3 };
    const r = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1");
    expect(r).toEqual({ estimate: { id: "e-1", base: { versionId: "v-new", rowVersion: 7 } } });
  });
  it("a signed estimate edited from an older version: no reopen, the signature stays (nothing written)", async () => {
    found.estimates = { status: "awaiting_countersign", current_version_id: "v-1" };
    found.estimate_versions = { locked_at: "2026-12-17T08:00:00Z", version_no: 1, row_version: 9, updated_by: "u-2" };
    const e = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 }, fromStatus: "awaiting_countersign" }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect((e as PermanentError).hint).toBe("row_version_conflict");
    expect(rpcs).toEqual([]);
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["estimates:upsert"]);
  });
  it("a sent estimate edited from an older version: not turned back into a draft, no new version", async () => {
    found.estimates = { status: "sent", current_version_id: "v-1" };
    found.estimate_versions = { locked_at: "2026-12-17T08:00:00Z", version_no: 1, row_version: 5, updated_by: "u-2" };
    const e = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect((e as PermanentError).hint).toBe("row_version_conflict");
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["estimates:upsert"]);
  });
  it("a repeat of this very save (its answer was lost): no conflict — saved again over what it made (code-reviewer №3)", async () => {
    // the same version, written last by me with this document's save time
    found.estimate_versions = { locked_at: null, version_no: 1, row_version: 4, updated_by: "u-1", saved_at: "2026-12-17T09:00:00Z" };
    await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 }, doc: { ...doc, savedAt: "2026-12-17T09:00:00Z" } }), "co-1", "u-1");
    expect(rpcs[0]!.args).toMatchObject({ p_base_version_id: "v-1", p_base_row_version: 4 });
    // the new version this op made is the current one already (a sent estimate edited)
    rpcs.length = 0;
    found.estimates = { status: "draft", current_version_id: "v-new" };
    found.estimate_versions = { locked_at: null, version_no: 2, row_version: 2, updated_by: "u-1" };
    await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1");
    expect(rpcs[0]!.args).toMatchObject({ p_base_version_id: "v-new", p_base_row_version: 2 });
    // someone else's save with the same moment is still a conflict
    rpcs.length = 0;
    found.estimates = { status: "draft", current_version_id: "v-1" };
    found.estimate_versions = { locked_at: null, version_no: 1, row_version: 4, updated_by: "u-2", saved_at: "2026-12-17T09:00:00Z" };
    const e = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 }, doc: { ...doc, savedAt: "2026-12-17T09:00:00Z" } }), "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect((e as PermanentError).hint).toBe("row_version_conflict");
  });
  it("a server before the 9-argument save answers nothing: the version is read (when I wrote it last) — code-reviewer №6", async () => {
    rpcData = null;
    const r = await applyOp(op({ base: { versionId: "v-1", rowVersion: 3 } }), "co-1", "u-1");
    expect(r).toEqual({ estimate: { id: "e-1", base: { versionId: "v-1", rowVersion: 3 } } });
  });
  it("#5249 С2: no base, I wrote it last (a repeat, my next save) or no version there yet: saved", async () => {
    found.estimate_versions = { locked_at: null, version_no: 1, row_version: 99, updated_by: "u-1" };
    await applyOp(op(), "co-1", "u-1");
    expect(rpcs[0]!.args).toMatchObject({ p_base_version_id: null, p_base_row_version: null });
    rpcs.length = 0;
    found.estimates = { status: "draft", current_version_id: null };
    found.estimate_versions = null;
    await applyOp(op(), "co-1", "u-1");
    expect(rpcs.map((r) => r.fn)).toEqual(["save_estimate_version"]);
  });
  it("#5249: no base, my own sent estimate (its version locked): back to a draft, saved into a new version", async () => {
    found.estimates = { status: "sent", current_version_id: "v-1" };
    found.estimate_versions = { locked_at: "2026-12-17T09:00:00Z", version_no: 1, row_version: 4, updated_by: "u-1" };
    await applyOp(op(), "co-1", "u-1");
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["estimates:upsert", "estimates:update", "estimate_versions:upsert"]);
    expect(rpcs[0]).toMatchObject({ fn: "save_estimate_version", args: { p_version_id: "v-new", p_base_version_id: null } });
  });
  it.each([["another person", "u-2"], ["the server itself", null]])("#5249 С1: no base, %s wrote it last: refused before anything is written (red before)", async (_who, by) => {
    // signed by the client, edited here on purpose: the signature stays; sent: it stays sent, no new version
    for (const [status, x] of [["draft", {}], ["sent", {}], ["awaiting_countersign", { fromStatus: "awaiting_countersign", signedOptionId: "o1" }]] as const) {
      writes.length = 0;
      found.estimates = { status, current_version_id: "v-1" };
      found.estimate_versions = { locked_at: status === "draft" ? null : "2026-12-17T09:00:00Z", version_no: 1, row_version: 4, updated_by: by };
      const e = await applyOp(op(x), "co-1", "u-1").then(() => undefined, (r: unknown) => r);
      expect(e).toBeInstanceOf(PermanentError);
      expect((e as PermanentError).hint).toBe("row_version_conflict");
      expect(classify(e)).toBe("refusal");
      expect(rpcs).toEqual([]);
      expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["estimates:upsert"]);
    }
  });
  it("after another op of mine (a send): the version is taken only when I wrote it last", async () => {
    expect(await estimateBaseAfter("e-1", "u-1")).toEqual({ versionId: "v-1", rowVersion: 3 });
    found.estimate_versions = { row_version: 5, updated_by: "u-2" };
    expect(await estimateBaseAfter("e-1", "u-1")).toBeNull();
  });
  it("the refusal is a card that keeps the edits for «Сделать копию» — its own words, not the signature's", () => {
    const item = { id: "ob-1", op: op({ base: { versionId: "v-1", rowVersion: 3 } }), tries: 4 } as never;
    const rej = rejectedOf(item, "changed", Date.parse("2026-12-17T12:00:00Z"), null, "row_version_conflict")!;
    expect(rej).toMatchObject({ what: "estimate", href: "/estimate/e-1", reason: "estimate_changed_meanwhile", labelKey: "est.rej.changedMeanwhile" });
    expect(rej.estimateEdit).toMatchObject({ title: "T (test)", customerId: "c-1", propertyId: "p-1" });
    expect(canChooseSignedMeanwhile(rej, true)).toBe(true);
    expect(rejectedHint(rej, "director")).toBe("est.rej.changed.why");
    expect(rejectedHint(rej, "director", false)).toBe("est.rej.changed.whyOffice");
    const ask = signedMeanwhileAsk((k) => k, "", true);
    expect([ask.title, ask.text]).toEqual(["est.rej.changed.title", "est.rej.changed.text"]);
  });
});
