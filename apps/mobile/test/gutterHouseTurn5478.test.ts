import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { themes } from "@octo/design-tokens";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { framesOf } from "../src/modules/gutters/three/frames";
import { houseOf } from "../src/modules/gutters/three/house";
import { houseMarks } from "../src/modules/gutters/three/marks";
import { boxOf, dashes, facePath, joined, type Box, type Mark } from "../src/modules/gutters/three/strokes";
import { behindOf, bestLook, byStorey, centred, farToNear, lensFor, shadowOf, toEye, treeOf, turned } from "../src/modules/gutters/three/view3";

/** #5478 (the founder 26.12: «начал греться телефон, когда я открываю 3D»): what one step of a finger costs in 3D — one picture a frame, few paths. */
describe("the steps of a finger are taken once a frame", () => {
  let frame: (() => void) | null = null;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { frame = f; return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => { frame = null; });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); frame = null; });
  const made = () => { let x = 0, puts = 0; const busy: boolean[] = []; const f = framesOf<number>((g) => { puts++; x = g(x); }, (on) => busy.push(on), 220); return { f, busy, at: () => [x, puts] }; };

  it("ten steps between two frames — one picture with all ten in it", () => {
    const { f, busy, at } = made();
    for (let i = 0; i < 10; i++) f.add((x) => x + 1);
    expect(at()).toEqual([0, 0]);
    frame!();
    expect(at()).toEqual([10, 1]);
    expect(busy).toEqual([true]);
  });
  it("the hand lets go: the last steps are taken at once, the house is at rest", () => {
    const { f, busy, at } = made();
    f.add((x) => x + 1);
    f.rest();
    expect(at()).toEqual([1, 1]);
    expect(busy).toEqual([true, false]);
    vi.advanceTimersByTime(1000);
    expect([at(), busy]).toEqual([[1, 1], [true, false]]); // at rest nothing is painted
  });
  it("the wheel stops: at rest a moment later", () => {
    const { f, busy } = made();
    f.add((x) => x + 1);
    frame!();
    vi.advanceTimersByTime(219);
    expect(busy).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(busy).toEqual([true, false]);
  });
  it("the house is closed in the middle of a turn: nothing comes after", () => {
    const { f, busy, at } = made();
    f.add((x) => x + 1);
    f.stop();
    vi.advanceTimersByTime(1000);
    expect([at(), busy]).toEqual([[0, 0], [true]]);
  });
});

const look = (m: Mark) => [m.fill, m.stroke, m.w, m.cap].join("|");
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const pictures = (id: (typeof DEMO_HOUSES)[number]) => {
  const h = houseOf(demoHouseOf(id)), lens = lensFor(h.parts, 390, 520, 16), tree = treeOf(byStorey(h.parts)), home = centred(h.parts, bestLook(h.parts), lens, 16);
  return [0, 1, 2, 3].map((k) => {
    const l = turned(home, k * 70, k * 9), eye = toEye(l), order = farToNear(tree, eye);
    return houseMarks({ order, behind: behindOf(order, l, lens, 8), shadow: shadowOf(h.parts), look: l, lens, eye, c: themes.dark, name: "dark", line: () => "#123456", far: (c) => c, dimmed: (_own, c) => c });
  });
};
describe("while it turns, the marks of one look are one path", () => {
  it.each(DEMO_HOUSES)("%s: every mark is there once, and none is painted over one that lay on it", (id) => {
    for (const x of pictures(id)) for (const all of [x.ground, x.marks]) {
      // each mark's path is a word of its own: where it went is read back
      const named = all.map((m, i) => ({ ...m, dash: undefined, d: `<${i}>` })), out = joined(named);
      const at = new Map(out.flatMap((g, n) => [...g.d.matchAll(/<(\d+)>/g)].map((w) => [Number(w[1]), n] as const)));
      expect(out.map((g) => g.d).join("").match(/<\d+>/g)).toHaveLength(all.length);
      for (let j = 0; j < all.length; j++) for (let i = 0; i < j; i++)
        if (look(named[i]!) !== look(named[j]!) && meet(all[i]!.box, all[j]!.box)) expect(at.get(i)!, `${i} under ${j}`).toBeLessThan(at.get(j)!);
    }
  });
  it("a house of eight walls: a third fewer paths", () => {
    for (const id of ["h08", "h15"] as const) for (const x of pictures(id)) {
      const n = (f: (m: Mark[]) => number) => f(x.ground) + f(x.marks) + f(x.behindMarks) + f(x.throughMarks);
      expect(n((m) => joined(m).length), id).toBeLessThanOrEqual(n((m) => m.length) * 0.67);
    }
  });
  it("a house of three hundred parts: its pictures are worked out in time", () => {
    pictures("h14"); // the first one also warms the code
    const took = [0, 1, 2, 3, 4].map(() => { const t = performance.now(); for (const x of pictures("h14")) for (const m of [x.ground, x.marks, x.behindMarks, x.throughMarks]) joined(m); return performance.now() - t; });
    // four pictures and the house itself; the quickest of five — a busy machine does not decide
    expect(Math.min(...took)).toBeLessThan(200);
  });
  it("dashes are pieces of their own, from the start of each line; two faces go the same way round", () => {
    expect(dashes("M0 0L10 0", [4, 3])).toBe("M0.0 0.0L4.0 0.0M7.0 0.0L10.0 0.0");
    expect(dashes("M0 0L5 0L5 5", [4, 3])).toBe("M0.0 0.0L4.0 0.0M5.0 2.0L5.0 5.0");
    const sq = [[0, 0], [1, 0], [1, 1]] as const;
    expect(facePath(sq)).toBe(facePath([sq[2], sq[1], sq[0]].reverse()));
    expect(facePath([...sq].reverse())).toBe("M0.0 0.0L1.0 0.0L1.0 1.0Z");
    expect(boxOf([[1, 2], [3, 0]], 1)).toEqual([0, -1, 4, 3]);
  });
});
