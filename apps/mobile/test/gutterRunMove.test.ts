/**
 * #4099 (founder 10.12: «А что происходит, когда долго нажимаешь на Gathers? У нас нет ничего. Может быть, его можно приподнять и
 * перетащить в таком случае?»; spec 33 П35, variant А of the lead): a long press on the middle of a gutter takes it WHOLE — it keeps its
 * length and direction, goes by the finger's move, held on a step of 45°; its downspouts ride on it; a joined end takes its neighbours
 * along (a corner — the neighbour's near end, a joint of three — every end there), their far ends stay; the chain goes no further.
 * Rule 27 (a gesture): the point under the finger, no jump at the touch, the same frame again for the same finger, the limits.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { finishStroke, liftTarget, MIN_RUN_IN, moveRun, type Stroke } from "../src/modules/gutters/canvas/edit";
import { findCorners, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, extra: Partial<DrawnRun> = {}): DrawnRun => ({ id, a, b, attrs, ...extra });
const ds = (id: string, runId: string, atIn: number) => ({ id, runId, atIn, attrs: {} }) as unknown as Drawing["downspouts"][number];
const get = (d: Drawing, id: string) => d.runs.find((r) => r.id === id)!;
const len = (r: DrawnRun) => Math.round(Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]));
const NARROW = 0.001; // a window this narrow holds nothing: the move is free

/** a U: the front wall F (0,0)→(600,0), the sides L (0,300)→(0,0) and R (600,0)→(600,300); a gutter S far off, not joined */
const U = (): Drawing => ({
  runs: [run("L", [0, 300], [0, 0]), run("F", [0, 0], [600, 0]), run("R", [600, 0], [600, 300]), run("S", [2000, 0], [2400, 0])],
  downspouts: [],
});

describe("liftTarget: the middle of a gutter", () => {
  it("the middle takes the whole gutter; its ends stay an end (a cap) — «новая линия» / «потянуть»", () => {
    const one: Drawing = { runs: [run("a", [0, 0], [300, 0])], downspouts: [] };
    expect(liftTarget(one, [150, 0], 10)).toEqual({ kind: "run", id: "a" });
    expect(liftTarget(one, [300, 0], 10)).toEqual({ kind: "end", id: "a", end: 1 });
    expect(liftTarget(one, [150, 200], 10)).toBeNull(); // the air
  });
});

describe("moveRun", () => {
  it("a free gutter moves whole — the same length and direction, by the finger's move, whole inches", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [300, 0], { lengthIn: 300 })], downspouts: [] };
    const mv = moveRun(d, "a", [40.4, 70.6], false, NARROW)!;
    expect(mv.key).toBe(false);
    expect(get(mv.drawing, "a")).toMatchObject({ a: [40, 71], b: [340, 71], lengthIn: 300 });
  });
  it("no jump at the touch: no move — the same drawing", () => {
    const d = U();
    expect(moveRun(d, "F", [0, 0])!.drawing).toBe(d);
    expect(moveRun(d, "F", [0.3, -0.2], false, NARROW)!.drawing).toBe(d); // under half an inch rounds to nothing
  });
  it("the same finger, the same frame (a re-render never resets it): moved from the drawing as it was before the drag", () => {
    expect(moveRun(U(), "F", [30, -80], false, NARROW)).toEqual(moveRun(U(), "F", [30, -80], false, NARROW));
  });
  it("the magnet: near an axis the move is held on it (a wall pushed straight out), a held one is left only past the wider window", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [300, 0])], downspouts: [] };
    const on = moveRun(d, "a", [6, 100], false, 50)!; // ≈ 3.4° off the axis down
    expect(on.key).toBe(90);
    expect(get(on.drawing, "a").a).toEqual([0, 100]);
    // 14° off: outside the window entered fresh (12°), inside the one to leave (18°)
    const off = [Math.round(100 * Math.sin((14 * Math.PI) / 180)), Math.round(100 * Math.cos((14 * Math.PI) / 180))] as P;
    expect(moveRun(d, "a", off, false, 50)!.key).toBe(false);
    expect(moveRun(d, "a", off, 90, 50)!.key).toBe(90);
    // a diagonal is a step too
    expect(moveRun(d, "a", [70, 72], false, 50)!.key).toBe(45);
  });
  it("С3: a corner takes the neighbour's near end along; its far end stays; the chain goes no further (the far gutter S stays)", () => {
    const mv = moveRun(U(), "F", [0, -100], false, NARROW)!.drawing; // the front wall pushed out by 100″
    expect(get(mv, "F")).toMatchObject({ a: [0, -100], b: [600, -100] });
    expect(get(mv, "L")).toMatchObject({ a: [0, 300], b: [0, -100], lengthIn: 400 });
    expect(get(mv, "R")).toMatchObject({ a: [600, -100], b: [600, 300], lengthIn: 400 });
    expect(get(mv, "S")).toEqual(get(U(), "S"));
    // still two corners, now at the new points
    expect(findCorners(mv).map((c) => c.at).sort()).toEqual([[0, -100], [600, -100]].sort());
  });
  it("С4: a joint of three at an end moves whole with it — every end there follows, every far end stays", () => {
    const d: Drawing = { runs: [run("F", [0, 0], [300, 0]), run("A", [300, 0], [600, 0]), run("B", [300, 0], [300, 400]), run("C", [0, 400], [0, 0])], downspouts: [] };
    const mv = moveRun(d, "F", [0, -50], false, NARROW)!.drawing;
    expect(get(mv, "A")).toMatchObject({ a: [300, -50], b: [600, 0] });
    expect(get(mv, "B")).toMatchObject({ a: [300, -50], b: [300, 400], lengthIn: 450 });
    expect(get(mv, "C")).toMatchObject({ a: [0, 400], b: [0, -50] });
  });
  it("a free end (a cap) and an end split by the user take nothing", () => {
    const split: Drawing = { runs: [run("F", [0, 0], [600, 0], { attrs: { ...attrs, openEnds: { a: true } } }), run("L", [0, 300], [0, 0])], downspouts: [] };
    const mv = moveRun(split, "F", [0, -100], false, NARROW)!.drawing;
    expect(get(mv, "L")).toEqual(get(split, "L"));
  });
  it("the downspouts: the gutter's own ride on it; a neighbour's keep their distance from its far end", () => {
    const d = { ...U(), downspouts: [ds("d1", "F", 200), ds("d2", "L", 50), ds("d3", "R", 250)] };
    const mv = moveRun(d, "F", [0, -100], false, NARROW)!.drawing;
    const at = (id: string) => mv.downspouts.find((s) => s.id === id)!.atIn;
    expect(at("d1")).toBe(200); // on F: the same place on it
    expect(at("d2")).toBe(50); // L's «b» moved: measured from «a», its far end — the same
    expect(at("d3")).toBe(350); // R's «a» moved 100″ away: 250 + 100 from the moved end, the same from the far one
  });
  it("the limits: a neighbour shorter than MIN_RUN_IN, turned over, a corner laid flat, onto another gutter's end — null (the last frame stays)", () => {
    expect(moveRun(U(), "F", [0, 300 - MIN_RUN_IN + 1], false, NARROW)).toBeNull(); // the sides L, R too short
    expect(moveRun(U(), "F", [0, 400], false, NARROW)).toBeNull(); // past the far ends: turned over
    const L2: Drawing = { runs: [run("F", [0, 0], [600, 0]), run("N", [600, 0], [900, 10])], downspouts: [] };
    expect(moveRun(L2, "F", [0, 9], false, NARROW)).toBeNull(); // F and N nearly in one line (a turn under MIN_TURN_DEG)
    const near: Drawing = { runs: [run("F", [0, 0], [300, 0]), run("X", [300, 100], [500, 100])], downspouts: [] };
    expect(moveRun(near, "F", [0, 100], false, NARROW)).toBeNull(); // F's end onto X's end: a joint is made only by drawing
  });
  it("the stroke ends where the last frame was (finishStroke, the same math): no jump on the lift; a cancel gives the drawing back", () => {
    const before = U();
    const g: Stroke = { kind: "run", id: "F", before, from: [300, 0], held: false, tol: NARROW };
    const p: P = [330, -90];
    expect(finishStroke(g, before, p, 10, false, { id: "n", attrs })).toEqual(moveRun(before, "F", [30, -90], false, NARROW)!.drawing);
    expect(finishStroke(g, before, p, 10, true, { id: "n", attrs })).toBe(before);
  });
  it("other gutters' lengths are untouched; the moved one keeps its own measured length", () => {
    const d: Drawing = { ...U(), runs: U().runs.map((r) => (r.id === "F" ? { ...r, lengthIn: 601 } : r)) };
    const mv = moveRun(d, "F", [10, -100], false, NARROW)!.drawing;
    expect(get(mv, "F").lengthIn).toBe(601);
    expect(len(get(mv, "F"))).toBe(600);
  });
});
