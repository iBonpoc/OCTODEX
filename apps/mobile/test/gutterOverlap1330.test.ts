/**
 * #1330 (spec 33 П48): a gutter never lies along another one after ANY gesture — the material would be counted twice. Each path that
 * let it (pull along, swing, corner, the whole gutter, a joint of three) refuses the frame (null: the last frame stays) and says why;
 * the end drag (refused before, silently) now says why too; a drawing with an old overlap stays editable (pulling out of it is allowed).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { finishStroke, grewAlong, HELD_ORIGINAL, moveCorner, moveEnd, moveJoint, moveRun, swingEnd, type Refusal } from "../src/modules/gutters/canvas/edit";
import { alongLenIn, findCorners, overlapsRun, runLengthIn, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, story = 1): DrawnRun => ({ id, a, b, attrs: { ...attrs, story } });
const D = (...runs: DrawnRun[]): Drawing => ({ runs, downspouts: [] });
/** no gutter of the drawing lies along another one */
const clean = (d: Drawing) => d.runs.every((r) => !overlapsRun({ runs: d.runs.filter((x) => x.id !== r.id) }, r.a, r.b, Number(r.attrs.story) || 1, 1));
const total = (d: Drawing) => d.runs.reduce((s, r) => s + runLengthIn(r), 0);

describe("#1330 every gesture refuses a gutter along another (С1–С6)", () => {
  it("С1: pulling an end along its line into the next gutter on that line is refused, and says why", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [300, 0], [600, 0]));
    const why: Refusal = {};
    expect(swingEnd(d, "A", 1, [400, 0], HELD_ORIGINAL, 50, null, why)).toBeNull();
    expect(why.overlap).toBe(true);
    // short of the neighbour: allowed, nothing to say
    const ok: Refusal = {};
    const sw = swingEnd(d, "A", 1, [280, 0], HELD_ORIGINAL, 50, null, ok)!;
    expect(sw && clean(sw.drawing)).toBe(true);
    expect(ok.overlap).toBeUndefined();
  });
  it("С2: swinging an end so that the gutter lies along a far one is refused", () => {
    const d = D(run("A", [0, 0], [0, 200]), run("B", [100, 0], [400, 0]));
    const why: Refusal = {};
    expect(swingEnd(d, "A", 1, [300, 0], null, 50, null, why)).toBeNull();
    expect(why.overlap).toBe(true);
  });
  it("С3: moving a corner so that a side lies along another gutter is refused", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [200, 0], [200, 200]), run("C", [300, 200], [600, 200]));
    const why: Refusal = {};
    expect(moveCorner(d, findCorners(d)[0]!.id, [400, 200], [false, false], 50, null, why)).toBeNull();
    expect(why.overlap).toBe(true);
  });
  it("С4: moving a whole gutter partly onto another is refused (exactly onto — refused before)", () => {
    const d = D(run("E", [0, 0], [300, 0]), run("F", [0, 100], [300, 100]));
    const why: Refusal = {};
    expect(moveRun(d, "F", [100, -100], false, 50, why)).toBeNull();
    expect(why.overlap).toBe(true);
    expect(moveRun(d, "F", [0, -100], false, 50)).toBeNull();
    const ok = moveRun(d, "F", [0, -50], false, 50)!;
    expect(ok && clean(ok.drawing)).toBe(true);
  });
  it("С5: moving a joint of three ends so that a side lies along another gutter is refused", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [200, 0], [200, 200]), run("G", [200, 0], [400, -200]), run("C", [300, 200], [600, 200]));
    const why: Refusal = {};
    expect(moveJoint(d, [200, 0], [400, 200], [], 50, why)).toBeNull();
    expect(why.overlap).toBe(true);
  });
  it("С6: an end dragged into the next gutter stays — and now says why (it was silent)", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [300, 0], [600, 0]));
    const why: Refusal = {};
    expect(moveEnd(d, "A", 1, [400, 0], 1, why)).toBe(d);
    expect(why.overlap).toBe(true);
  });
  it("the lift keeps the last good frame: the material is not counted twice", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [300, 0], [600, 0]));
    const last = swingEnd(d, "A", 1, [240, 0], HELD_ORIGINAL, 50)!.drawing;
    const lifted = finishStroke({ kind: "pull", id: "A", end: 1, before: d, from: [200, 0], held: HELD_ORIGINAL, tol: 50 } as never, last, [400, 0], 1, false, { id: "x", attrs });
    expect(lifted).toBe(last);
    expect(clean(lifted)).toBe(true);
    expect(total(lifted)).toBe(240 + 300);
  });
});

describe("#1330 what is no overlap, and old drawings (С9)", () => {
  it("review: a long gutter laid over a short one is caught either way; across — the finger's width, as a new line (≤ 6″)", () => {
    const o = run("O", [100, 0], [140, 0]);
    // a long one slightly askew: its ends 8″ off O's line (past the finger), O lies on it whole
    expect(grewAlong(D(o, run("R", [0, 50], [300, 60])), D(o, run("R", [0, -8], [300, 8])), 50)).toBe(true);
    // a whole gutter moved 1.5″ beside another — a line could not be drawn there either
    const d = D(run("E", [0, 0], [300, 0]), run("F", [0, 100], [300, 100]));
    expect(moveRun(d, "F", [0, -98.5] as P, false, 50)).toBeNull();
    // 8″ beside it: another gutter, allowed
    expect(moveRun(d, "F", [0, -92], false, 50)).not.toBeNull();
  });
  it("another storey, a parallel gutter, a straight join at a point — no overlap", () => {
    expect(alongLenIn(run("A", [0, 0], [300, 0]), run("B", [100, 0], [400, 0], 2))).toBe(0);
    expect(alongLenIn(run("A", [0, 0], [300, 0]), run("B", [0, 10], [300, 10]))).toBe(0);
    expect(alongLenIn(run("A", [0, 0], [300, 0]), run("B", [300, 0], [600, 0]))).toBe(0);
    expect(alongLenIn(run("A", [0, 0], [300, 0]), run("B", [100, 0], [400, 0]))).toBe(200);
  });
  it("a drawing with an old overlap stays editable: pulling out of it is allowed, pulling deeper is not", () => {
    const d = D(run("A", [0, 0], [400, 0]), run("B", [300, 0], [600, 0]));
    const out = swingEnd(d, "A", 1, [350, 0], HELD_ORIGINAL, 50);
    expect(out).not.toBeNull();
    expect(grewAlong(d, out!.drawing)).toBe(false);
    const why: Refusal = {};
    expect(swingEnd(d, "A", 1, [500, 0], HELD_ORIGINAL, 50, null, why)).toBeNull();
    expect(why.overlap).toBe(true);
    // a gutter elsewhere is moved freely, the old overlap untouched
    const e = D(...d.runs, run("C", [0, 200], [300, 200]));
    expect(moveRun(e, "C", [0, 50], false, 50)).not.toBeNull();
  });
});
