/**
 * unit:gutterPlanBegin — «Обвести по фото» on a drawing with no line yet (#3557, founder 24.12). Before: the canvas writes a measurement with its first
 * line only, so a plan had nothing to hang on (`setUnderlay` of an unknown measurement — nothing) and a needless gutter was drawn first.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import type { DB } from "../src/data/types";
import { markUndo } from "../src/data/undo";
import { fitView, toPlan, toScreen } from "../src/modules/gutters/canvas/scene";
import { makeSaver } from "../src/modules/gutters/canvas/draftStore";
import { toElements } from "../src/modules/gutters/canvas/model";
import { makeModuleStore } from "../src/modules/gutters/canvas/moduleStore";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import type { NewDefaults } from "../src/modules/gutters/canvas/toolDefaults";
import { calibrate, type Pt } from "../src/modules/gutters/canvas/underlay";
import { planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { gutterData, K, removePlan, setUnderlay } from "../src/modules/gutters/data";
import { putPlan, takePhotoOff } from "../src/modules/gutters/draw/planBegin";
import type { ModuleStore } from "../src/modules/registry";
import { runLengthIn, type DrawnRun } from "../src/modules/gutters/geometry";

const PLAN = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
const M = { id: "m1", label: null, status: "draft" as const, propertyId: null, leadId: "l1", accuracy: "rough" as const };
const ND: NewDefaults = { run: { profile: "k", size: "6", material: "aluminum", color: "brown", story: 1 } as never };
const U = { photoId: PLAN, ...shotSheet(9 / 19.5)!, scale: null };

/** a store as a screen holds it: `db` is the copy of the render — it does not change under the hand (the live one is `now()`) */
function screenStore(active = true) {
  let live = { moduleData: { gutters: { measurements: [], elements: [] } }, leads: [], files: [], estimates: [] } as unknown as DB;
  const ops: { kind: string; payload: Record<string, unknown> }[] = [];
  const moduleOp: ModuleStore["moduleOp"] = (_m, ch) => {
    if (!active) return null;
    const before = live;
    live = ch.apply(live);
    ops.push({ kind: ch.kind, payload: ch.payload });
    return markUndo(() => ((live = before), true));
  };
  const undoTogether: ModuleStore["undoTogether"] = (parts) => markUndo(() => (parts.slice().reverse().forEach((u) => u?.()), true));
  return { ops, now: () => live, set: (f: (d: DB) => DB) => void (live = f(live)), render: (): ModuleStore => ({ db: live, moduleOp, undoTogether }) };
}
const ME = { role: "owner", me: "u1" };
const put = (s: ReturnType<typeof screenStore>, x: object = {}) => putPlan(s.render(), { measurementId: "m1", uri: "blob:x", at: "2026-12-25T01:00:00Z", underlay: U, fresh: { m: M, newDefaults: ND }, ...x });

describe("the plan of a drawing with no line", () => {
  it("why it could not be: with nothing drawn the canvas writes nothing, and a plan does not go on a measurement that is not there", async () => {
    const s = screenStore();
    expect(await makeSaver(makeModuleStore(() => s.render(), "m1")).flush(M, [])).toBe("nothing");
    expect(setUnderlay(s.render(), "m1", U)).toBeNull();
    expect(s.ops).toEqual([]);
  });
  it("the measurement, «для новых», the photo, the plan — in this order; no element", async () => {
    const s = screenStore();
    expect(await put(s)).toBe(true);
    expect(s.ops.map((o) => o.kind)).toEqual([K.mSave, K.mNewDefaults, K.pAdd, K.mUnderlay]);
    const g = gutterData(s.now());
    expect(g.measurements).toHaveLength(1);
    expect(g.measurements[0]).toMatchObject({ ...M, underlay: U, newDefaults: ND });
    expect(g.elements).toEqual([]);
    expect(s.now().files).toMatchObject([{ id: PLAN, measurementId: "m1", kind: "photo" }]);
  });
  it("nothing chosen before — nothing written for it; a measurement that is there is not written again", async () => {
    const s = screenStore();
    await put(s, { fresh: { m: M, newDefaults: {} } });
    expect(s.ops.map((o) => o.kind)).toEqual([K.mSave, K.pAdd, K.mUnderlay]);
    setUnderlay(s.render(), "m1", null);
    s.ops.length = 0;
    expect(await put(s, { fresh: undefined })).toBe(true);
    expect(s.ops.map((o) => o.kind)).toEqual([K.pAdd, K.mUnderlay]);
  });
  it("«Убрать фото» of a drawing with a line leaves the measurement", async () => {
    const s = screenStore();
    await put(s);
    await makeSaver(makeModuleStore(() => s.render(), "m1")).flush(M, toElements({ runs: [{ id: "r", a: [0, 0], b: [100, 0], attrs: {} as never }], downspouts: [] }, "m1"));
    removePlan(s.render(), "m1");
    expect(gutterData(s.now()).measurements.map((m) => [m.id, m.underlay])).toEqual([["m1", undefined]]);
  });
  it("another photo: the one before goes, one «Вернуть» puts the plan and its photo back (review B5)", async () => {
    const s = screenStore();
    await put(s);
    const full = s.now();
    let undo: (() => unknown) | undefined;
    const NEW = "1b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
    expect(await put(s, { underlay: { ...U, photoId: NEW }, onReplaced: (u: () => unknown) => (undo = u) })).toBe(true);
    expect(s.now().files!.map((f) => f.id)).toEqual([NEW]);
    expect(gutterData(s.now()).measurements[0]!.underlay!.photoId).toBe(NEW);
    undo!();
    expect(s.now()).toEqual(full);
  });
  it("«Убрать фото»: the plan and its photo go, «Вернуть» puts both back", async () => {
    const s = screenStore();
    await put(s);
    const full = s.now();
    const undo = takePhotoOff(s.render() as never, "m1", ME);
    // nothing else was in it: no empty draft is left (review B7)
    expect(gutterData(s.now()).measurements).toEqual([]);
    expect(s.now().files).toEqual([]);
    undo!();
    expect(s.now()).toEqual(full);
  });
  // review of #5363 №1: «Убрать фото» took the whole measurement away in silence whenever this phone saw no line in it
  const onlyPhoto = (s: ReturnType<typeof screenStore>) => {
    const undo = takePhotoOff(s.render() as never, "m1", ME)!;
    const kept = [gutterData(s.now()).measurements.map((m) => [m.id, m.underlay]), s.now().files, s.ops.some((o) => o.kind === K.mRemove)];
    undo();
    return kept;
  };
  const LEFT = [[["m1", undefined]], [], false];
  it("«Убрать фото»: an estimate stands on the measurement, signed, a draft or declined — only the photo goes", async () => {
    for (const status of ["approved", "signed_pending_countersign", "sent", "draft", "declined"]) {
      const s = screenStore();
      await put(s);
      s.set((d) => ({ ...d, estimates: [{ id: "e1", status, number: "EST-1", createdBy: "u1", doc: { options: [{ id: "o", lines: [{ id: "l", source: { module: "gutters", measurementId: "m1", key: "gutter" } }] }] } }] }) as never);
      expect([status, onlyPhoto(s)]).toEqual([status, LEFT]);
    }
  });
  it("«Убрать фото»: another phone traced the walls and this one has not got them yet — only the photo goes", async () => {
    // the measurement came with its photo and its ruler from the other phone
    const s = screenStore();
    s.set((d) => ({ ...d, moduleData: { gutters: { measurements: [{ ...M, id: "m1", underlay: { ...U, trace: true, scale: { a: [2, 3], b: [14, 3], lengthIn: 720 } } }], elements: [] } }, files: [{ id: PLAN, measurementId: "m1", kind: "photo" }] }) as never);
    expect(onlyPhoto(s)).toEqual(LEFT);
    // made here, but its ruler is set: from then on anybody may trace over it
    const mine = screenStore();
    await put(mine);
    setUnderlay(mine.render(), "m1", { ...U, scale: { a: [2, 3], b: [14, 3], lengthIn: 720 } });
    expect(onlyPhoto(mine)).toEqual(LEFT);
  });
  it("«Убрать фото»: the measurement was there before the photo, or has another photo — only this photo goes", async () => {
    const was = screenStore();
    was.set((d) => ({ ...d, moduleData: { gutters: { measurements: [{ ...M, id: "m1" }], elements: [] } } }) as never);
    await put(was, { fresh: undefined });
    expect(onlyPhoto(was)).toEqual(LEFT);
    const two = screenStore();
    await put(two);
    two.set((d) => ({ ...d, files: [...d.files!, { id: "f2", measurementId: "m1", kind: "photo" }] }) as never);
    takePhotoOff(two.render() as never, "m1", ME);
    expect([gutterData(two.now()).measurements.length, two.now().files!.map((x) => x.id)]).toEqual([1, ["f2"]]);
  });
  it("a wrong plan or a module that is off leaves nothing behind", async () => {
    for (const [s, x] of [[screenStore(), { underlay: { ...U, more: "x".repeat(5000) } }], [screenStore(), { underlay: { ...U, corners: [] } }], [screenStore(false), {}], [screenStore(), { fresh: undefined }]] as const) {
      expect(await put(s, x)).toBe(false);
      expect(s.ops).toEqual([]);
    }
  });
  it("the first line after it: only the line goes — the measurement keeps its plan, its lead and «для новых»", async () => {
    const s = screenStore();
    const saver = makeSaver(makeModuleStore(() => s.render(), "m1"));
    await put(s);
    s.ops.length = 0;
    const run = { id: "r1", a: [0, 0], b: [720, 0], attrs: ND.run } as unknown as DrawnRun;
    expect(await saver.flush(M, toElements({ runs: [run], downspouts: [] }, "m1"))).toBe("saved");
    expect(s.ops.map((o) => o.kind)).toEqual([K.eSave]);
    expect(gutterData(s.now()).measurements[0]).toMatchObject({ leadId: "l1", underlay: U, newDefaults: ND });
    expect(gutterData(s.now()).elements).toHaveLength(1);
  });
});

describe("the wall the scale was set on, traced on the canvas, is as long as was said", () => {
  for (const [w, h, ft] of [[390, 844, 60], [820, 900, 60], [1280, 900, 27.5]] as const)
    it(`${w}: ${ft}′ — within a screen pixel at each end and the inch the drawing keeps`, () => {
      const a: Pt = [2, 3], b: Pt = [14.5, 3];
      const u = { ...shotSheet(9 / 19.5)!, scale: { a, b, lengthIn: ft * 12 } };
      const view = fitView(planBounds(u) as [number, number][], { w, h }, { t: 80, r: 24, b: 120, l: 24 });
      const k = calibrate(a, b, ft * 12)!;
      // the finger lands on whole pixels of the wall's ends as the plan shows them
      const at = (p: Pt) => toPlan(view, toScreen(view, [p[0] * k, -p[1] * k]).map(Math.round) as [number, number]);
      const [e] = toElements({ runs: [{ id: "r", a: at(a), b: at(b), attrs: {} } as never], downspouts: [] }, "m");
      const got = runLengthIn({ a: e!.geom.a, b: e!.geom.b } as DrawnRun);
      expect(Math.abs(got - ft * 12)).toBeLessThanOrEqual(1 / view.k + 1);
    });
});
