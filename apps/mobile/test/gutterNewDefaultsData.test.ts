/**
 * unit:gutterNewDefaultsData — #4996 (К1): «Для новых …» (the properties of new gutters / downspouts of one drawing) kept WITH THE
 * MEASUREMENT (`gutter_measurements.new_defaults`, migration 20261220200000), not on one phone: read with the measurement, its own queue
 * op `measurement.newDefaults` (one column, as the underlay), `measurement.save` never carries it (old phones keep it), a stuck one laid
 * over the read (#812 replay), folded by its own key.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; verb: string; row?: unknown; eq: [string, unknown][] };
const calls: Call[] = [];
const answer = { rows: [{ id: "m1" }] as unknown[] };
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (table: string) => {
      const c: Call = { table, verb: "", eq: [] };
      calls.push(c);
      const chain = {
        upsert: (row: unknown) => ((c.verb = "upsert"), (c.row = row), chain),
        update: (row: unknown) => ((c.verb = "update"), (c.row = row), chain),
        eq: (k: string, v: unknown) => (c.eq.push([k, v]), chain),
        select: () => ((c.verb += "+select"), chain),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve({ error: null, status: 200, data: answer.rows }).then(ok, no),
      };
      return chain;
    },
  },
}));

import { duplicateMeasurement, gutterData, guttersOps, K, loadGutters, measurementFromRow, measurementToDb, ownFields, putSaved, rebuildOp, replayGutters, setNewDefaults, type GutterData } from "../src/modules/gutters/data";
import { newDefaultsFit, newDefaultsFromJson, type NewDefaults } from "../src/modules/gutters/canvas/toolDefaults";
import type { RunAttrs } from "../src/modules/gutters/canvas/attrs";
import { MODULE_CHOICES, newDsAttrs } from "../src/modules/gutters/settings";
import type { DB } from "../src/data/types";
import { markUndo } from "../src/data/undo";

const ND: NewDefaults = { run: { profile: "k", size: "6", material: "aluminum", color: "brown", story: 1 } as unknown as RunAttrs };
const M = { id: "m1", label: null, status: "draft" as const, propertyId: null, leadId: "l1", accuracy: "rough" as const };

function fakeStore(m: Record<string, unknown> = M) {
  const s = {
    db: { moduleData: { gutters: { measurements: [m], elements: [] } }, leads: [], files: [] } as unknown as DB,
    ops: [] as { kind: string; payload: Record<string, unknown>; coalesceKey?: string }[],
    moduleOp(_m: string, ch: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB; coalesceKey?: string }) {
      const before = s.db;
      s.db = ch.apply(s.db);
      s.ops.push({ kind: ch.kind, payload: ch.payload, ...(ch.coalesceKey ? { coalesceKey: ch.coalesceKey } : {}) });
      return markUndo(() => ((s.db = before), s.ops.pop(), true));
    },
  };
  return s;
}
beforeEach(() => void ((calls.length = 0), (answer.rows = [{ id: "m1" }])));

describe("newDefaultsFromJson — what is read is used, or nothing", () => {
  it("only run / ds objects; nothing set, not an object, or other keys alone — undefined", () => {
    expect(newDefaultsFromJson({ ...ND, extra: 1 })).toEqual(ND);
    expect(newDefaultsFromJson({ ds: { shape: "rect" } })).toEqual({ ds: { shape: "rect" } });
    for (const bad of [null, 1, "x", [], {}, { run: "k" }, { run: [] }, { other: {} }]) expect(newDefaultsFromJson(bad)).toBeUndefined();
  });
  it("the size the phone queues: below the column's 4 KB (security-check №3)", () => {
    expect(newDefaultsFit(ND)).toBe(true);
    expect(newDefaultsFit({ run: { note: "x".repeat(3600) } as unknown as RunAttrs })).toBe(false);
  });
  it("security-check №2: only plain values (a word, a number, yes / no); a downspout's own (outlet only, a chain…) never comes", () => {
    expect(newDefaultsFromJson({ run: { profile: "k", size: { x: 1 }, list: [1], n: Number.NaN, story: 1, hidden: true } })).toEqual({ run: { profile: "k", story: 1, hidden: true } });
    // a field the company's new one has as a group keeps a group (and only a group)
    const like = newDsAttrs(MODULE_CHOICES) as unknown as Record<string, unknown>;
    const group = Object.keys(like).find((k) => like[k] && typeof like[k] === "object" && !Array.isArray(like[k]));
    if (group) {
      expect(newDefaultsFromJson({ ds: { shape: "round", [group]: like[group] } })?.ds).toHaveProperty(group);
      expect(newDefaultsFromJson({ ds: { shape: "round", [group]: "x" } })?.ds).not.toHaveProperty(group);
    }
    expect(newDefaultsFromJson({ ds: { shape: "round", outletOnly: true, chain: true, auto: true } })).toEqual({ ds: { shape: "round" } });
    expect(newDefaultsFromJson({ run: { size: { x: 1 } } })).toBeUndefined();
  });
});

describe("the read: the column with the measurement", () => {
  it("loadGutters asks for new_defaults; a good one comes, a broken one does not", async () => {
    let cols = "";
    const g = await loadGutters({
      live: async (t: string, c: string) => (t === "gutter_measurements" ? ((cols = c), [{ id: "m1", status: "draft", new_defaults: ND }, { id: "m2", status: "draft", new_defaults: { run: "k" } }]) : []),
    } as never);
    expect(cols).toContain("new_defaults");
    expect(g.measurements[0]!.newDefaults).toEqual(ND);
    expect(g.measurements[1]).not.toHaveProperty("newDefaults");
    expect(measurementFromRow({ id: "m3", status: "draft", new_defaults: null })).not.toHaveProperty("newDefaults");
  });
  it("measurement.save never carries it: old and new phones alike leave the column alone; the phone's save keeps the row's", () => {
    const m = { ...M, newDefaults: ND };
    expect(ownFields(m)).not.toHaveProperty("newDefaults");
    expect(measurementToDb(m, "c1")).not.toHaveProperty("new_defaults");
    const g: GutterData = { measurements: [m], elements: [] };
    expect(putSaved({ ...M, label: "Front" })(g).measurements[0]).toEqual({ ...M, label: "Front", newDefaults: ND });
  });
});

describe("setNewDefaults — its own op", () => {
  it("set: on the phone at once, one op with the measurement's id, its own key (never folded into measurement.save); «Вернуть» takes it back", () => {
    const st = fakeStore();
    const undo = setNewDefaults(st, "m1", ND);
    expect(gutterData(st.db).measurements[0]!.newDefaults).toEqual(ND);
    expect(st.ops).toEqual([{ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: ND }, coalesceKey: "newDefaults:m1" }]);
    (undo as () => unknown)();
    expect(gutterData(st.db).measurements[0]).not.toHaveProperty("newDefaults");
  });
  it("cleared («Как в настройках компании» for both): null goes; the same again, an unknown measurement or over the size — no op", () => {
    const st = fakeStore({ ...M, newDefaults: ND });
    expect(setNewDefaults(st, "m1", { ...ND })).toBeNull();
    expect(setNewDefaults(st, "m9", {})).toBeNull();
    expect(setNewDefaults(st, "m1", { run: { note: "x".repeat(5000) } as unknown as RunAttrs })).toBeNull();
    setNewDefaults(st, "m1", {});
    expect(st.ops).toEqual([{ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: null }, coalesceKey: "newDefaults:m1" }]);
    expect(gutterData(st.db).measurements[0]).not.toHaveProperty("newDefaults");
  });
  it("a folded op written again from the phone: the choice now (or null); the measurement gone — cannot", () => {
    const st = fakeStore({ ...M, newDefaults: ND });
    expect(rebuildOp({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: null } }, st.db)).toEqual({ id: "m1", newDefaults: ND });
    expect(rebuildOp({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: ND } }, fakeStore().db)).toEqual({ id: "m1", newDefaults: null });
    expect(rebuildOp({ kind: K.mNewDefaults, payload: { id: "m9", newDefaults: ND } }, st.db)).toBeNull();
  });
});

describe("code review №3: «Дублировать» — the copy draws its new ones as the original", () => {
  it("the copy's row, then its own «Для новых …» op; none on the original — no op", () => {
    const st = fakeStore({ ...M, newDefaults: ND });
    let n = 0;
    const r = duplicateMeasurement(st as never, "m1", () => `c${++n}`)!;
    expect(st.ops.map((o) => o.kind)).toEqual([K.mSave, K.mNewDefaults]);
    expect(st.ops[1]).toEqual({ kind: K.mNewDefaults, payload: { id: r.id, newDefaults: ND }, coalesceKey: `newDefaults:${r.id}` });
    expect(gutterData(st.db).measurements.find((x) => x.id === r.id)?.newDefaults).toEqual(ND);
    const plain = fakeStore();
    duplicateMeasurement(plain as never, "m1", () => `c${++n}`);
    expect(plain.ops.map((o) => o.kind)).toEqual([K.mSave]);
  });
});

describe("#812: a stuck one laid over the read (replay)", () => {
  const read: GutterData = { measurements: [{ ...M }], elements: [] };
  it("set and cleared as the phone has them; an unknown measurement or a broken choice — as read", () => {
    const put = replayGutters(read, { kind: K.mNewDefaults, payload: { id: "m1", newDefaults: ND } }) as GutterData;
    expect(put.measurements[0]!.newDefaults).toEqual(ND);
    expect((replayGutters(put, { kind: K.mNewDefaults, payload: { id: "m1", newDefaults: null } }) as GutterData).measurements[0]).not.toHaveProperty("newDefaults");
    expect(replayGutters(read, { kind: K.mNewDefaults, payload: { id: "m9", newDefaults: ND } })).toBe(read);
    expect((replayGutters(read, { kind: K.mNewDefaults, payload: { id: "m1", newDefaults: { run: "k" } } }) as GutterData).measurements[0]).not.toHaveProperty("newDefaults");
  });
});

describe("guttersOps measurement.newDefaults → one column of my company's row", () => {
  const run = async (p: PromiseLike<{ error: unknown }>) => void (await p);
  const ctx = { companyId: "c1", userId: "u1", run };
  it("an update of new_defaults only", async () => {
    await guttersOps({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: ND } }, ctx);
    await guttersOps({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: null } }, ctx);
    expect(calls.map((c) => [c.table, c.verb, c.row, c.eq])).toEqual([
      ["gutter_measurements", "update+select", { new_defaults: ND }, [["id", "m1"], ["company_id", "c1"]]],
      ["gutter_measurements", "update+select", { new_defaults: null }, [["id", "m1"], ["company_id", "c1"]]],
    ]);
  });
  it("a row I may not see (RLS): refused, not a silent «done»", async () => {
    answer.rows = [];
    await expect(guttersOps({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: ND } }, ctx)).rejects.toMatchObject({ name: "PermanentError", code: "42501" });
  });
  it("broken or over the size, however it got there — the phone's «no», nothing sent", async () => {
    await expect(guttersOps({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: { run: "k" } } }, ctx)).rejects.toMatchObject({ code: "22023" });
    await expect(guttersOps({ kind: K.mNewDefaults, payload: { id: "m1", newDefaults: { run: { note: "x".repeat(5000) } } } }, ctx)).rejects.toMatchObject({ code: "22023" });
    expect(calls).toEqual([]);
  });
});
