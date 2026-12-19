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

import { byPlan, gutterData, guttersOps, K, loadGutters, measurementFromRow, measurementToDb, ownFields, photosOf, rebuildOp, removePlan, setUnderlay, UNDERLAY_TOO_BIG } from "../src/modules/gutters/data";
import { underlayFromJson, type Underlay } from "../src/modules/gutters/canvas/underlay";
import type { DB } from "../src/data/types";
import { markUndo, type GuardedUndo } from "../src/data/undo";
import { makeModuleStore } from "../src/modules/gutters/canvas/moduleStore";
import { coalesceAt } from "../src/data/outboxCoalesce";
import type { Op } from "../src/cloud/ops";
import type { OwnedItem } from "../src/data/outboxOwner";

const PLAN = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
const U: Underlay = {
  photoId: PLAN,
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
      leads: [],
      files: [
        { id: "p1", kind: "photo", measurementId: "m1", at: "2026-12-19T01:00:00Z" },
        { id: PLAN, kind: "photo", measurementId: "m1", at: "2026-12-19T01:01:00Z" },
      ],
    } as unknown as DB,
    ops: [] as { kind: string; payload: Record<string, unknown>; coalesceKey?: string }[],
    moduleOp(_m: string, ch: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB; coalesceKey?: string }) {
      const before = s.db;
      s.db = ch.apply(s.db);
      s.ops.push({ kind: ch.kind, payload: ch.payload, ...(ch.coalesceKey ? { coalesceKey: ch.coalesceKey } : {}) });
      return markUndo(() => ((s.db = before), s.ops.pop(), true));
    },
    undoTogether: (parts: readonly (GuardedUndo | null | undefined)[]) => markUndo(() => (parts.slice().reverse().forEach((u) => u?.()), true)),
  };
  return s;
}
beforeEach(() => void ((calls.length = 0), (answer.rows = [{ id: "m1" }])));

describe("underlayFromJson — what is read is drawn, or nothing", () => {
  it("a whole underlay as kept; keys of a newer version kept as they came (rule 16: written back, never wiped)", () => {
    expect(underlayFromJson({ ...U, opacity: 0.5, at: [12, -30], rotation: 90 })).toEqual({ ...U, opacity: 0.5, at: [12, -30], rotation: 90 });
    // a known key with a bad value is dropped, not kept as «unknown»
    expect(underlayFromJson({ ...U, opacity: 7 })).not.toHaveProperty("opacity");
  });
  it("without what the server requires, or with corners that are no sheet — null", () => {
    for (const bad of [null, 1, [], {}, { ...U, photoId: "" }, { ...U, photoId: "p-plan" }, { ...U, paper: "b5" }, { ...U, corners: U.corners.slice(0, 3) },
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
    (undo as () => unknown)();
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

describe("removePlan — «Убрать план»: the underlay and its photo go together, one «Вернуть»", () => {
  it("both ops queued, the plan's photo gone from the phone; the undo puts the row and the photo back", () => {
    const st = fakeStore({ ...M, underlay: U });
    const undo = removePlan(st, "m1");
    expect(st.ops.map((o) => o.kind)).toEqual([K.mUnderlay, K.pRemove]);
    expect(gutterData(st.db).measurements[0]).not.toHaveProperty("underlay");
    expect((st.db.files ?? []).some((f) => f.id === PLAN)).toBe(false);
    expect((st.db.files ?? []).some((f) => f.id === "p1")).toBe(true);
    undo!();
    expect(gutterData(st.db).measurements[0]!.underlay).toEqual(U);
    expect((st.db.files ?? []).some((f) => f.id === PLAN)).toBe(true);
    expect(st.ops).toEqual([]);
  });
  it("no underlay, or no such measurement — nothing", () => {
    const st = fakeStore();
    expect(removePlan(st, "m1")).toBeNull();
    expect(removePlan(fakeStore({ ...M, underlay: U }), "m9")).toBeNull();
    expect(st.ops).toEqual([]);
  });
});

describe("the canvas's save keeps it (review №1)", () => {
  it("a drawing change (ready → draft) and a new name: measurement.save on the phone leaves the underlay, its photo stays out of the strip", async () => {
    const st = fakeStore({ ...M, status: "ready", underlay: U });
    const ms = makeModuleStore(() => st as never, "m1");
    await ms.load();
    const E = { id: "e1", measurementId: "m1", kind: "run" as const, geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" as const };
    await ms.save({ ...M, label: "Front" }, { save: [E], remove: [] });
    const m = gutterData(st.db).measurements[0]!;
    expect(m).toMatchObject({ status: "draft", label: "Front", underlay: U });
    expect(st.ops.filter((o) => o.kind === K.mSave).every((o) => !("underlay" in (o.payload.m as object)))).toBe(true);
    expect(photosOf(st.db, "m1").map((f) => f.id)).toEqual(["p1"]);
    expect(byPlan(m)).toBe(true);
  });
  it("a sheet that is no sheet from the screen is never queued (the server would refuse it and hold the queue)", () => {
    const st = fakeStore();
    expect(setUnderlay(st, "m1", { ...U, corners: [[0, 0], [10, 10], [10, 0], [0, 10]] })).toBeNull();
    expect(setUnderlay(st, "m1", { ...U, corners: [[Number.NaN, 0], [1, 0], [1, 1], [0, 1]] })).toBeNull();
    expect(st.ops).toEqual([]);
  });
  it("an underlay over 4 KB (keys of a newer version kept as they came) is never queued; one under it is", () => {
    const st = fakeStore();
    expect(setUnderlay(st, "m1", { ...U, extra: "x".repeat(5000) })).toBe(UNDERLAY_TOO_BIG); // said, not «nothing changed» (null)
    expect(setUnderlay(st, "m1", { ...U, corners: [[0, 0], [10, 10], [10, 0], [0, 10]] })).toBeNull();
    expect(st.ops).toEqual([]);
    expect(setUnderlay(st, "m1", { ...U, extra: "x".repeat(200) })).not.toBeNull();
    expect(st.ops).toHaveLength(1);
  });
  it("the same underlay with its keys in another order — no op", () => {
    const st = fakeStore({ ...M, underlay: U });
    const { photoId, ...rest } = U;
    expect(setUnderlay(st, "m1", { ...rest, photoId } as Underlay)).toBeNull();
  });
});

describe("the queue: a new underlay is not folded in front of its own photo (coalesceAt)", () => {
  const who = { userId: "u1", companyId: "c1" };
  const P2 = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  const M1 = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";
  const uOp = (photoId: string): Op => ({ k: "module.op", module: "gutters", kind: K.mUnderlay, payload: { id: M1, underlay: { ...U, photoId } }, coalesceKey: `underlay:${M1}` }) as Op;
  const item = (id: string, op: Op, made?: string[]): OwnedItem => ({ id, op, owner: who, ...(made ? { made } : {}) }) as OwnedItem;
  it("the photo of the new one between them — not folded (it would go before its photo); nothing between — folded", () => {
    const photo = item("q2", { k: "module.op", module: "gutters", kind: K.pAdd, payload: { f: { id: P2, measurementId: M1 } } } as Op, [P2]);
    expect(coalesceAt([item("q1", uOp(PLAN)), photo], uOp(P2), who, null)).toBe(-1);
    expect(coalesceAt([item("q1", uOp(PLAN))], uOp(PLAN), who, null)).toBe(0);
  });
});

describe("guttersOps measurement.underlay → one column of my company's row", () => {
  const run = async (p: PromiseLike<{ error: unknown }>) => void (await p);
  const ctx = { companyId: "c1", userId: "u1", run };
  it("an update of underlay only", async () => {
    await guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: U } }, ctx);
    await guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: null } }, ctx);
    expect(calls.map((c) => [c.table, c.verb, c.row, c.eq])).toEqual([
      ["gutter_measurements", "update+select", { underlay: U }, [["id", "m1"], ["company_id", "c1"]]],
      ["gutter_measurements", "update+select", { underlay: null }, [["id", "m1"], ["company_id", "c1"]]],
    ]);
  });
  it("a row I may not see (RLS): no row changed — refused, not a silent «done» (review №4)", async () => {
    answer.rows = [];
    await expect(guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: U } }, ctx)).rejects.toMatchObject({ name: "PermanentError", code: "42501" });
  });
  it("an op over the size, however it got there — the phone's «no», nothing sent", async () => {
    await expect(guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: { ...U, extra: "x".repeat(5000) } } }, ctx)).rejects.toMatchObject({ name: "PermanentError", code: "22023" });
    expect(calls).toEqual([]);
  });
  it("its refusal (22023) does not take the measurement's save with it: the save goes on its own and never carries the underlay", async () => {
    await expect(guttersOps({ kind: K.mUnderlay, payload: { id: "m1", underlay: { photoId: "x" } } }, ctx)).rejects.toMatchObject({ code: "22023" });
    await guttersOps({ kind: K.mSave, payload: { m: ownFields({ ...M, underlay: U }) } }, ctx);
    expect(calls.map((c) => [c.table, c.verb])).toEqual([["gutter_measurements", "upsert"]]);
    expect(calls[0]!.row).not.toHaveProperty("underlay");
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
    expect(photosOf(fakeStore().db, "m1").map((f) => f.id)).toEqual(["p1", PLAN]);
  });
  it("by the plan: an underlay and not checked with a tape", () => {
    expect(byPlan({ ...M, underlay: U })).toBe(true);
    expect(byPlan({ ...M, underlay: U, accuracy: "tape" })).toBe(false);
    expect(byPlan(M)).toBe(false);
  });
});
