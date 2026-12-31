/**
 * unit:opsTrash — #5432 the sending of «Удалить» and «Вернуть» (cloud/ops.ts): one call of the server's pair, its refusal is a card with the
 * reason at once; #4561, #5513: an estimate in «Корзина» takes no save — a card with the typed kept, not a silent loss.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { fn: string; args: unknown }[] = [];
const writes: string[] = [];
let answer: { data: unknown; error: unknown; status?: number } = { data: [], error: null };
/** the answers of a pack sent in parts, in order; then `answer` */
let parts: (typeof answer)[] = [];
let estimate: Record<string, unknown> = {};
const chain = (table: string): Record<string, unknown> => {
  let write = false;
  const result = () => Promise.resolve(write ? { data: null, error: null } : { data: table === "estimates" ? estimate : null, count: 0, error: null });
  const c: Record<string, unknown> = { then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => result().then(r, j) };
  for (const k of ["insert", "upsert", "update", "delete"]) c[k] = () => ((write = true), writes.push(`${table}.${k}`), c);
  for (const k of ["select", "eq", "neq", "in", "not", "is", "order", "limit", "range"]) c[k] = () => c;
  c.maybeSingle = () => result();
  c.single = () => result();
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => chain(t), rpc: (fn: string, args: unknown) => (calls.push({ fn, args }), Promise.resolve(parts.shift() ?? answer)) },
}));

import { applyOp, type Op } from "../src/cloud/ops";
import { isTrashRefusal } from "../src/data/outboxRetry";

beforeEach(() => {
  calls.length = 0;
  writes.length = 0;
});

describe("unit:opsTrash — #5432", () => {
  it("into «Корзина» and back — the server's pair", async () => {
    answer = { data: [{ id: "a", ok: true, reason: null }], error: null };
    await applyOp({ k: "trash.put", kind: "lead", ids: ["a"] }, "c", "u");
    await applyOp({ k: "trash.restore", kind: "lead", ids: ["a"] }, "c", "u");
    expect(calls).toEqual([{ fn: "trash_items", args: { p_kind: "lead", p_ids: ["a"] } }, { fn: "trash_restore", args: { p_kind: "lead", p_ids: ["a"] } }]);
  });
  it("the server's reason is a refusal at once; «refused» — tried again", async () => {
    answer = { data: [{ id: "a", ok: true, reason: null }, { id: "b", ok: false, reason: "hasDocs" }], error: null };
    const e = await applyOp({ k: "trash.put", kind: "lead", ids: ["a", "b"] }, "c", "u").then(() => null, (x: unknown) => x);
    expect(e).toMatchObject({ hint: "trash_hasDocs" });
    expect(isTrashRefusal(e)).toBe(true);
    expect(isTrashRefusal({ hint: "trash_refused" })).toBe(false);
  });
  it("a pack: every refused one is named with its own reason; one of the moment — the pack is tried again", async () => {
    answer = { data: [{ id: "a", ok: false, reason: "hasDocs" }, { id: "b", ok: true, reason: null }, { id: "c", ok: false, reason: "noRight" }], error: null };
    const send = () => applyOp({ k: "trash.put", kind: "lead", ids: ["a", "b", "c"] }, "c", "u").then(() => null, (x: unknown) => x);
    expect(await send()).toMatchObject({ hint: "trash_hasDocs", no: [{ id: "a", hint: "trash_hasDocs" }, { id: "c", hint: "trash_noRight" }] });
    answer = { data: [{ id: "a", ok: false, reason: "hasDocs" }, { id: "c", ok: false, reason: "refused" }], error: null };
    expect(isTrashRefusal(await send())).toBe(false);
  });
  it("more than the server takes at once (500) goes in parts", async () => {
    answer = { data: [], error: null };
    const ids = Array.from({ length: 620 }, (_, i) => `l${i}`);
    await applyOp({ k: "trash.put", kind: "lead", ids }, "c", "u");
    expect(calls.map((x) => (x.args as { p_ids: string[] }).p_ids.length)).toEqual([500, 120]);
    expect(calls.flatMap((x) => (x.args as { p_ids: string[] }).p_ids)).toEqual(ids);
  });
  it("the second part refused whole: the names of the first are kept with it; no answer — the plain failure, the pack goes again", async () => {
    const ids = Array.from({ length: 620 }, (_, i) => `l${i}`);
    const send = () => applyOp({ k: "trash.put", kind: "lead", ids }, "c", "u").then(() => null, (x: unknown) => x);
    const first = { data: [{ id: "l3", ok: false, reason: "hasDocs" }], error: null };
    parts = [first, { data: null, error: { message: "permission denied", code: "42501" }, status: 403 }];
    expect(await send()).toMatchObject({ code: "42501", status: 403, no: [{ id: "l3", hint: "trash_hasDocs" }], whole: ids.slice(500) });
    parts = [first, { data: null, error: { message: "busy" }, status: 503 }];
    const e = await send();
    expect(e).toMatchObject({ status: 503 });
    expect(e).not.toHaveProperty("no");
  });
  it("С5: a save of an estimate that is in «Корзина»: refused with its own reason, no version is written", async () => {
    estimate = { status: "draft", current_version_id: "v0", customer_id: "c1", property_id: "p1", deleted_at: "2026-12-30T00:00:00Z" };
    const doc = { options: [{ id: "o1", name: "A", lines: [] }], settings: { tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" }, discount: null } };
    const op = { k: "estimate.save", id: "e-1", versionId: "v-1", customerId: "c1", propertyId: "p1", title: "T", doc, costs: {}, totalCents: 0, depositCents: 0, marginPct: null } as unknown as Op;
    const e = await applyOp(op, "c", "u").then(() => null, (x: unknown) => x);
    expect(e).toMatchObject({ hint: "estimate_in_trash" });
    expect(isTrashRefusal(e)).toBe(true);
    expect(calls.map((x) => x.fn)).not.toContain("save_estimate_version");
    expect(writes.filter((w) => w.startsWith("estimate_"))).toEqual([]);
  });
});
