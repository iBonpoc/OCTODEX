/** #5523: tracing with the aim — what it is held by, the line it leads, «Назад», «Добавить угол» (spec 91, С8–С15) */
import { describe, expect, it } from "vitest";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";
import { commitAuto } from "../src/modules/gutters/canvas/autoDs";
import { moveJoint } from "../src/modules/gutters/canvas/edit";
import { runLengthIn } from "../src/modules/gutters/geometry";
import { aimLen, aimTarget, aimWord, leadTo, penBook, penLine, penNow, splitMiddle, tooNear, withWaiting, type Pen } from "../src/modules/gutters/canvas/trace";

const attrs = (story = 1) => ({ story }) as DrawnRun["attrs"];
const run = (id: string, a: P, b: P, story = 1): DrawnRun => ({ id, a, b, attrs: attrs(story) });
const D = (...runs: DrawnRun[]): Drawing => ({ runs, downspouts: [] });
const EMPTY = D();
const pen = (at: P, from: Pen["from"] = null, story: Pen["story"] = 1, base = EMPTY): Pen => ({ at, from, story, base });
const base = { tool: "line" as const, pen: null, story: 1 as const, px: 1, photo: false };

describe("aimTarget: what holds the aim", () => {
  it("nothing drawn: the sheet's own point, a whole inch", () => expect(aimTarget(EMPTY, [10.4, 20.6], base)).toEqual({ p: [10, 21], kind: "free" }));
  it("blank sheet: a side is straight and of whole feet", () => expect(aimTarget(EMPTY, [123, 2], { ...base, pen: pen([0, 0]) })).toMatchObject({ p: [120, 0], kind: "ang" }));
  it("the last point still under the aim: nothing holds it, the sheet is not taken a foot away", () => expect(aimTarget(EMPTY, [3, 2], { ...base, pen: pen([0, 0]) })).toEqual({ p: [3, 2], kind: "free" }));
  it("over a photo the first side is the house's own: no angle, no whole feet", () => expect(aimTarget(EMPTY, [123, 2], { ...base, photo: true, pen: pen([0, 0]) })).toEqual({ p: [123, 2], kind: "free" }));
  const one = D(run("a", [0, 0], [240, 0]));
  const led = pen([240, 0], { id: "a", end: 1 });
  it("a corner of 90° is said; a house at an angle goes by its own side", () => {
    expect(aimTarget(one, [243, -100], { ...base, photo: true, pen: led })).toMatchObject({ kind: "ang", deg: 90, p: [240, -100] });
    const slant = D(run("a", [0, 0], [240, 60]));
    const t = aimTarget(slant, [240 + 30, 60 - 118], { ...base, photo: true, pen: pen([240, 60], { id: "a", end: 1 }) })!;
    expect(t.deg).toBe(90);
    expect(Math.abs((t.p[0] - 240) * 240 + (t.p[1] - 60) * 60)).toBeLessThan(240); // square to the side before it, to an inch
  });
  it("far off a step nothing holds it over a photo", () => expect(aimTarget(one, [300, -90], { ...base, photo: true, pen: led })?.kind).toBe("free"));
  it("no line led: a free end is «go on», a joint is a mere point, another storey's end is no end", () => {
    expect(aimTarget(one, [245, 5], base)).toEqual({ p: [240, 0], kind: "cont", run: { id: "a", end: 1 } });
    const bent = D(run("a", [0, 0], [240, 0]), run("b", [240, 0], [240, -120]));
    expect(aimTarget(bent, [245, 5], base)).toEqual({ p: [240, 0], kind: "vert" });
    expect(aimTarget(one, [245, 5], { ...base, story: 2 })?.kind).toBe("vert");
  });
  it("just finished: that end is not offered till the aim has left it", () => expect(aimTarget(one, [245, 5], { ...base, rest: [240, 0] })?.kind).toBe("vert"));
  it("a line led: another line's end joins, its own beginning closes — from the third point", () => {
    const two = D(run("a", [0, 0], [240, 0]), run("z", [600, 0], [600, 300]));
    expect(aimTarget(two, [606, 4], { ...base, pen: led })).toEqual({ p: [600, 0], kind: "join", run: { id: "z", end: 0 }, deg: 180 });
    expect(aimTarget(one, [4, 4], { ...base, pen: led })?.kind).not.toBe("close");
    const bent = D(run("a", [0, 0], [240, 0]), run("b", [240, 0], [240, -240]));
    expect(aimTarget(bent, [6, -6], { ...base, pen: pen([240, -240], { id: "b", end: 1 }) })).toEqual({ p: [0, 0], kind: "close", deg: 45 });
  });
  it("square to the line's beginning: the crossing holds it", () => {
    const bent = D(run("a", [0, 0], [240, 0]), run("b", [240, 0], [240, -243]));
    expect(aimTarget(bent, [5, -243], { ...base, photo: true, pen: pen([240, -243], { id: "b", end: 1 }) })).toMatchObject({ p: [0, -243], kind: "ang", lined: [0, 0] });
  });
  it("on another gutter's body: where the held side meets it", () => {
    const d = D(run("a", [0, 0], [240, 0]), run("w", [100, -200], [500, -205]));
    expect(aimTarget(d, [242, -198], { ...base, pen: led })).toMatchObject({ on: true, kind: "ang", p: [240, -202] });
  });
  it("the window is of pixels: far out it is wider in inches", () => {
    expect(aimTarget(one, [270, 0], base)?.kind).toBe("free");
    expect(aimTarget(one, [270, 0], { ...base, px: 3 })?.kind).toBe("cont");
  });
  it("downspout: the nearest gutter; one stands there — said; no gutter near — none", () => {
    const d = { ...one, downspouts: [{ id: "s", runId: "a", atIn: 60 }] } as unknown as Drawing;
    expect(aimTarget(d, [120, 20], { ...base, tool: "ds" })).toMatchObject({ p: [120, 0], run: { id: "a" }, there: false });
    expect(aimTarget(d, [64, 3], { ...base, tool: "ds" })?.there).toBe(true);
    expect(aimTarget(d, [120, 60], { ...base, tool: "ds" })).toBeNull();
  });
});

describe("the button's word", () => {
  const w = (kind: Parameters<typeof aimWord>[0], o: Partial<Parameters<typeof aimWord>[1]> = {}) => aimWord(kind, { tool: "line", pen: false, any: false, ...o });
  it("says what the press does", () => {
    expect(w(null)).toBe("point");
    expect(w({ kind: "free" }, { any: true })).toBe("newLine");
    expect(w({ kind: "ang" }, { any: true, pen: true })).toBe("point");
    expect(w({ kind: "close" }, { pen: true })).toBe("close");
    expect(w({ kind: "ds", there: true }, { tool: "ds" })).toBe("there");
    expect(w(null, { tool: "ds" })).toBe("ds");
  });
});

describe("leadTo: the side to the aim", () => {
  const n = { id: "n", attrs: attrs() };
  it("the first side is a gutter of the line's storey", () => {
    const r = leadTo(EMPTY, pen([0, 0], null, 2), { p: [240, 0], kind: "ang" }, n);
    expect(r).toMatchObject({ from: { id: "n", end: 1 } });
    expect("d" in r && r.d.runs[0]).toMatchObject({ a: [0, 0], b: [240, 0], attrs: { story: 2 } });
  });
  it("straight on — the same gutter, longer; a little aside — another one, exactly to the aim", () => {
    const one = D(run("a", [0, 0], [240, 0])), led = pen([240, 0], { id: "a", end: 1 });
    const on = leadTo(one, led, { p: [360, 0], kind: "ang", deg: 180 }, n);
    expect("d" in on && on.d.runs).toMatchObject([{ id: "a", b: [360, 0] }]);
    const aside = leadTo(one, led, { p: [360, 12], kind: "free" }, n);
    expect("d" in aside && aside.d.runs.map((r) => r.b)).toEqual([[240, 0], [360, 12]]);
  });
  it("along a gutter that is there — nothing, and why", () => {
    const one = D(run("a", [0, 0], [240, 0]));
    expect(leadTo(one, pen([240, 0], { id: "a", end: 1 }), { p: [0, 0], kind: "vert" }, n)).toHaveProperty("why");
  });
  it("two points in one place are refused before it", () => {
    expect(tooNear(pen([0, 0]), { p: [6, 0], kind: "free" }, 1)).toBe(true);
    expect(tooNear(pen([0, 0]), { p: [40, 0], kind: "free" }, 5)).toBe(true);
    expect(tooNear(pen([0, 0]), { p: [40, 0], kind: "free" }, 1)).toBe(false);
  });
});

describe("the line led", () => {
  const bent = D(run("a", [0, 0], [240, 0]), run("b", [240, -240], [240, 0]));
  const led = pen([240, -240], { id: "b", end: 0 });
  it("its points from the last to the first, whichever way each gutter was drawn", () => expect(penLine(bent, led)).toEqual({ points: [[240, -240], [240, 0], [0, 0]], runs: ["b", "a"], first: { id: "a", end: 0 } }));
  it("its end moved by hand — it goes on from there; joined or taken away — no line", () => {
    const moved = D(bent.runs[0]!, { ...bent.runs[1]!, a: [240, -300] });
    expect(penNow(moved, led)).toMatchObject({ at: [240, -300] });
    expect(penNow(D(bent.runs[0]!), led)).toBeNull();
    expect(penNow(D(...bent.runs, run("c", [240, -240], [0, -240])), led)).toBeNull();
  });
  it("«Назад» brings back where the line goes on from; a finished one stays finished", () => {
    const book = penBook(), done = { ...bent };
    book.put(bent, led);
    book.put(done, null);
    expect(book.at(bent)).toBe(led);
    expect(book.at(done)).toBeNull();
  });
});

describe("the downspouts of a line not over", () => {
  let n = 0;
  const o = { spacingIn: 600, edgeIn: 36, attrs: { size: "2x3", shape: "rect", tailShoe: false } as never, ch: undefined, newId: () => `ds${++n}` };
  it("are in every write with the same ids, and the line over brings those very ones", () => {
    const one = D(run("a", [0, 0], [240, 0])), two = D(...one.runs, run("b", [240, 0], [240, -240]));
    const w1 = commitAuto(withWaiting(one, []), EMPTY, false, o);
    expect(w1.downspouts).toHaveLength(1);
    const w2 = commitAuto(withWaiting(two, w1.downspouts), EMPTY, false, o);
    expect(w2.downspouts.map((x) => x.id)).toEqual(w1.downspouts.map((x) => x.id));
    expect(commitAuto(withWaiting(two, w2.downspouts), EMPTY, false, o).downspouts.map((x) => x.id)).toEqual(["ds1"]);
  });
  it("a gutter taken back takes its own away; one on the drawing already is not put twice", () => {
    const d = D(run("a", [0, 0], [240, 0])), x = { id: "s", runId: "gone", atIn: 1 } as never, y = { id: "t", runId: "a", atIn: 1 } as never;
    expect(withWaiting(d, [x])).toBe(d);
    expect(withWaiting({ ...d, downspouts: [y] }, [y]).downspouts).toHaveLength(1);
  });
});

describe("the reviews of #5619", () => {
  const n = { id: "n", attrs: attrs() };
  it("whole feet aslant are whole: 1–60 ft at 45°, as said and as kept", () => {
    for (let ft = 1; ft <= 60; ft++) {
      const k = (ft * 12) / Math.SQRT2, led = pen([0, 0]), a = aimTarget(EMPTY, [k, k], { ...base, px: 0.2, pen: led })!, r = leadTo(EMPTY, led, a, n);
      expect(aimLen(led, a), `${ft} ft said`).toBe(ft * 12);
      expect("d" in r && runLengthIn(r.d.runs[0]!), `${ft} ft kept`).toBe(ft * 12);
    }
  });
  const split = D({ ...run("a", [0, 0], [240, 0]), attrs: { ...attrs(), openEnds: { b: true } } }, { ...run("b", [240, 0], [240, -240]), attrs: { ...attrs(), openEnds: { a: true } } });
  it("a corner taken apart: its two ends are not led on from, and a line does not run through it", () => {
    expect(aimTarget(split, [240, 0], base)?.kind).toBe("vert");
    expect(penLine(split, pen([240, -240], { id: "b", end: 1 })).runs).toEqual(["b"]);
  });
  it("straight on over a corner of another storey: the same gutter, longer", () => {
    const d = D(run("up", [0, 0], [240, 0], 2), run("x", [240, 0], [240, 120]), run("y", [240, 0], [400, 0]));
    const r = leadTo(d, pen([240, 0], { id: "up", end: 1 }, 2), { p: [360, 0], kind: "ang", deg: 180 }, n);
    expect("d" in r && r.d.runs.filter((q) => q.attrs.story === 2)).toMatchObject([{ id: "up", b: [360, 0] }]);
  });
  it("the closing side says its corner too", () => {
    const d = D(run("a", [0, 0], [240, 0]), run("b", [240, 0], [240, -240]), run("c", [240, -240], [0, -240]));
    expect(aimTarget(d, [5, -4], { ...base, pen: pen([0, -240], { id: "c", end: 1 }) })).toEqual({ p: [0, 0], kind: "close", deg: 90 });
  });
});

describe("«Добавить угол»", () => {
  const d: Drawing = {
    runs: [{ ...run("a", [0, 0], [240, 0]), lengthIn: 241, noCap: [true, false], attrs: { ...attrs(), cornerDeg: { b: 92 }, dsAutoOff: 1 } as DrawnRun["attrs"] }],
    downspouts: [{ id: "s", runId: "a", atIn: 36 }, { id: "t", runId: "a", atIn: 200 }] as unknown as Drawing["downspouts"],
  };
  const r = splitMiddle(d, "a", "n")!;
  it("two halves of the same length in all, the ends and the downspouts where they were", () => {
    expect(r.at).toEqual([120, 0]);
    expect(r.d.runs.map((x) => [x.id, x.a, x.b])).toEqual([["a", [0, 0], [120, 0]], ["n", [120, 0], [240, 0]]]);
    expect(r.d.runs.reduce((s, x) => s + x.lengthIn!, 0)).toBe(241);
    expect(r.d.runs[0]!.noCap).toEqual([true, false]);
    expect(r.d.runs[1]!.noCap).toBeUndefined();
    expect(r.d.runs[1]!.attrs.cornerDeg).toEqual({ b: 92 });
    expect(r.d.runs[0]!.attrs.cornerDeg).toBeUndefined();
    expect(r.d.runs.map((x) => x.attrs.dsAutoOff)).toEqual([1, undefined]);
    expect(r.d.downspouts.map((s) => [s.runId, s.atIn])).toEqual([["a", 36], ["n", 79]]);
  });
  it("the joint between them is pulled: both ends go, the far ones stay", () => {
    const mv = moveJoint(r.d, r.at, [120, 60], [], 1)!;
    expect(mv.drawing.runs.map((x) => [x.a, x.b])).toEqual([[[0, 0], [120, 60]], [[120, 60], [240, 0]]]);
  });
  it("too short to be two — not offered", () => expect(splitMiddle(D(run("a", [0, 0], [20, 0])), "a", "n")).toBeNull());
});
