/**
 * unit:gutterUnderlayData — 83-1б-1 (#3557, spec 83 §8): the underlay of a measurement on the phone and to the server.
 * Read with checks (a broken one is not drawn, never a wrong number); its own queue op `measurement.underlay` (one column, after
 * `photo.add`: the server's trigger wants the photo's row first, and a refusal must not take the measurement's save with it);
 * `measurement.save` never carries it (old phones and new alike keep it); its photo is not in the measurement's photo strip;
 * «по чертежу» — an underlay and no «tape».
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; verb: string; row?: unknown; eq: [string, unknown][] };
const calls: Call[] = [];
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (table: string) => {
      const c: Call = { table, verb: "", eq: [] };
      calls.push(c);
      const chain = {
        upsert: (row: unknown) => ((c.verb = "upsert"), (c.row = row), chain),
        update: (row: unknown) => ((c.verb = "update"), (c.row = row), chain),
        eq: (k: string, v: unknown) => (c.eq.push([k, v]), chain),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve({ error: null, status: 204 }).then(ok, no),
      };
      return chain;
    },
  },
}));

import { byPlan, gutterData, guttersOps, K, loadGutters, measurementFromRow, measurementToDb, ownFields, photosOf, rebuildOp, setUnderlay } from "../src/modules/gutters/data";
import { underlayFromJson, type Underlay } from "../src/modules/gutters/canvas/underlay";
import type { DB } from "../src/data/types";
import { markUndo } from "../src/data/undo";

const U: Underlay = {
  photoId: "p-plan",
  corners: [[100, 120], [3900, 80], [3950, 2900], [60, 2950]],
  paper: "tabloid",
  landscape: true,
  scale: { a: [1, 14], b: [11, 14], lengthIn: 480 },
};
const M = { id: "m1", label: null, status: "draft" as const, propertyId: null, leadId: "l1", accuracy: "rough" as const };

function fakeStore(m: Record<string, unknown> = M) {
  const s = {
    db: {
      moduleData: { gutters: { measurements: [m], elements: [] } },
      files: [
        { id: "p1", kind: "photo", measurementId: "m1", at: "2026-12-19T01:00:00Z" },
        { id: "p-plan", kind: "photo", measurementId: "m1", at: "2026-12-19T01:01:00Z" },
      ],
    } as unknown as DB,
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
beforeEach(() => void (calls.length = 0));

describe("underlayFromJson — what is read is drawn, or nothing", () => {
  it("a whole underlay as kept; unknown keys left out", () => {
    expect(underlayFromJson({ ...U, opacity: 0.5, at: [12, -30], extra: 1 })).toEqual({ ...U, opacity: 0.5, at: [12, -30] });
  });
  it("without what the server requires, or with corners that are no sheet — null", () => {
    for (const bad of [null, 1, [], {}, { ...U, photoId: "" }, { ...U, paper: "b5" }, { ...U, corners: U.corners.slice(0, 3) },
      { ...U, corners: [[0, 0], [10, 10], [10, 0], [0, 10]] }, { ...U, corners: [[0, 0], [1, 0], ["x", 1], [0, 1]] }])
      expect(underlayFromJson(bad)).toBeNull();
  });
  it("a scale that gives no number is no scale (calibrate again); an opacity or a place that is not one is left out", () => {
    expect(underlayFromJson({ ...U, scale: { a: [1, 1], b: [1, 1], lengthIn: 480 } })!.scale).toBeNull();
    expect(underlayFromJson({ ...U, scale: { a: [1, 1], b: [9, 1], lengthIn: 0 } })!.scale).toBeNull();
    expect(underlayFromJson({ ...U, scale: undefined })!.scale).toBeNull();
    const u = underlayFromJson({ ...U, opacity: 2, at: [1, Number.NaN], landscape: "yes" })!;
    expect(u).not.toHaveProperty("opacity");
    expect(u).not.toHaveProperty("at");
    expect(u.landscape).toBe(false);
  });
});

describe("the read: the column, checked", () => {
  it("loadGutters asks for underlay; a good one comes, a broken one does not", async () => {
    let cols = "";
    const g = await loadGutters({
      live: async (t: string, c: string) => (t === "gutter_measurements" ? ((cols = c), [{ id: "m1", status: "draft", underlay: U }, { id: "m2", status: "draft", underlay: { photoId: "x" } }]) : []),
    } as never);
    expect(cols).toContain("underlay");
    expect(g.measurements[0]!.underlay).toEqual(U);
    expect(g.measurements[1]).not.toHaveProperty("underlay");
    expect(measurementFromRow({ id: "m3", status: "draft", underlay: null })).not.toHaveProperty("underlay");
  });
  it("measurement.save never carries it: old and new phones alike leave the column alone", () => {
    const m = { ...M, underlay: U };
    expect(ownFields(m)).not.toHaveProperty("underlay");
    expect(measurementToDb(m, "c1")).not.toHaveProperty("underlay");
  });
});

describe("setUnderlay — its own op", () => {
  it("put: on the phone at once, one op with the measurement's id and the underlay, its own key; «Вернуть» takes it back", () => {
    const st = fakeStore();
    const undo = setUnderlay(st, "m1", U);
    expect(gutterData(st.db).measurements[0]!.underlay).toEqual(U);
    expect(st.ops).toEqual([{ kind: K.mUnderlay, payload: { id: "m1", underlay: U }, coalesceKey: "underlay:m1" }]);
    expect(st.ops[0]!.coalesceKey).not.toBe("m1"); // never folded into measurement.save
    undo!();
    expect(gutterData(st.db).measurements[0]).not.toHaveProperty("underlay");
  });
  it("removed: null goes (the column cleared); the same again or an unknown measurement — no op", () => {
    const st = fakeStore({ ...M, underlay: U });
    expect(setUnderlay(st, "m1", { ...U })).toBeNull();
    expect(setUnderlay(st, "m9", U)).toBeNull();
    setUnderlay(st, "m1", null);
    expect(st.ops).toEqual([{ kind: K.mUnderlay, payload: { id: "m1", underlay: null }, coalesceKey: "underlay:m1" }]);
    expect(gutterData(st.db).measurements[0]).not.toHaveProperty("underlay");
  });
  it("a folded op written again from the phone: the underlay now (or null); the measurement gone — cannot", () => {
    const st = fakeStore({ ...M, underlay: U });
    expect(rebuildOp({ kind: K.mUnderlay, payload: { id: "m1", underlay: null } }, st.db)).toEqual({ id: "m1", underlay: U });
    const none = fakeStore();
    expect(rebuildOp({ kind: K.mUnderlay, payload: { id: "m1", underlay: U } }, none.db)).toEqual({ id: "m1", underlay: null });
    expect(rebuildOp({ kind: K.mUnderlay, payload: { id: "m9", underlay: U } }, st.db)).toBeNull();
  });
});

describe("guttersOps measurement.underlay → one column of my company's row", () => {
  const run = async (p: PromiseLike<{ error: unknown }>) => void (await p);
  const ctx = { companyId: "c1", userId: "u1", run };
  it("an update of underlay only", async () => {
    await guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: U } }, ctx);
    await guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: null } }, ctx);
    expect(calls.map((c) => [c.table, c.verb, c.row, c.eq])).toEqual([
      ["gutter_measurements", "update", { underlay: U }, [["id", "m1"], ["company_id", "c1"]]],
      ["gutter_measurements", "update", { underlay: null }, [["id", "m1"], ["company_id", "c1"]]],
    ]);
  });
  it("no id, or an underlay that is not one — the phone's «no», nothing sent", async () => {
    for (const payload of [{ underlay: U }, { id: "m1", underlay: { photoId: "x" } }, { id: "m1" }])
      await expect(guttersOps({ kind: K.mUnderlay, payload }, ctx)).rejects.toMatchObject({ name: "PermanentError" });
    expect(calls).toEqual([]);
  });
});

describe("the photo strip and «по чертежу»", () => {
  it("the underlay's photo is not a photo of the measurement", () => {
    expect(photosOf(fakeStore({ ...M, underlay: U }).db, "m1").map((f) => f.id)).toEqual(["p1"]);
    expect(photosOf(fakeStore().db, "m1").map((f) => f.id)).toEqual(["p1", "p-plan"]);
  });
  it("by the plan: an underlay and not checked with a tape", () => {
    expect(byPlan({ ...M, underlay: U })).toBe(true);
    expect(byPlan({ ...M, underlay: U, accuracy: "tape" })).toBe(false);
    expect(byPlan(M)).toBe(false);
  });
});
