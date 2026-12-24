import { describe, expect, it } from "vitest";
import type { Drawing, P } from "../src/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { hipRoof, type P3 } from "../src/modules/gutters/three/roof";
import { houseOf, ROOF_RISE, STORY_IN, type Part } from "../src/modules/gutters/three/house";
import { farToNear, firstLook, lensFor, project, TILT_MAX, TILT_MIN, toEye, treeOf, turned, zoomed, ZOOM_MAX } from "../src/modules/gutters/three/view3";

/** The house in volume (the 3D trial): the roof, the walls, the downspouts, the turn under the finger and what covers what. */
const ft = (p: number[][]): P[] => p.map(([x, y]) => [x! * 12, y! * 12]);
const planArea = (f: readonly P3[]) => Math.abs(f.reduce((s, p, i) => { const q = f[(i + 1) % f.length]!; return s + p[0] * q[1] - p[1] * q[0]; }, 0) / 2);
const area = (ps: P[]) => planArea(ps.map(([x, y]) => [x, y, 0] as P3));
const SHAPES: Record<string, P[]> = {
  box: ft([[0, 0], [40, 0], [40, 30], [0, 30]]),
  square: ft([[0, 0], [30, 0], [30, 30], [0, 30]]),
  L: ft([[0, 0], [60, 0], [60, 24], [28, 24], [28, 50], [0, 50]]),
  T: ft([[0, 0], [60, 0], [60, 24], [40, 24], [40, 44], [20, 44], [20, 24], [0, 24]]),
  U: ft([[0, 0], [70, 0], [70, 50], [46, 50], [46, 20], [22, 20], [22, 50], [0, 50]]),
  cut: ft([[0, 0], [56, 0], [56, 26], [64, 34], [64, 52], [30, 52], [30, 40], [0, 40]]),
  plus: ft([[20, 0], [40, 0], [40, 20], [60, 20], [60, 40], [40, 40], [40, 60], [20, 60], [20, 40], [0, 40], [0, 20], [20, 20]]),
};
const run = (id: string, a: P, b: P, story = 1) => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS, story } });
const ring = (ps: P[], story = 1, pre = "w") => ps.map((a, i) => run(`${pre}${i}`, a, ps[(i + 1) % ps.length]!, story));
const ds = (id: string, runId: string, atIn: number, over: object = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...over });
const of = (h: { parts: Part[] }, kind: Part["kind"]) => h.parts.filter((p) => p.kind === kind);

describe("the roof over a closed outline", () => {
  for (const [name, ps] of Object.entries(SHAPES))
    it(`${name}: covers the outline exactly, both ways round, every piece flat at one slope`, () => {
      for (const o of [ps, [...ps].reverse()]) {
        const roof = hipRoof(o, 120, ROOF_RISE);
        expect(roof.reduce((s, f) => s + planArea(f), 0)).toBeCloseTo(area(ps), -1);
        for (const f of roof) {
          const [a, b, c] = f as [P3, P3, P3];
          const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])] as const;
          expect(Math.hypot(n[0], n[1]) / Math.abs(n[2])).toBeCloseTo(ROOF_RISE, 3);
          for (const p of f) expect(Math.abs((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2]) / Math.hypot(...n)).toBeLessThan(0.1);
        }
      }
    });
  it("the ridge is half the width up: 40 × 30 — 15 ft at the slope", () => {
    expect(Math.max(...hipRoof(SHAPES.box!, 120, ROOF_RISE).flat().map((p) => p[2]))).toBeCloseTo(120 + 180 * ROOF_RISE, 3);
  });
  it("an outline that crosses itself has no roof", () => {
    expect(hipRoof(ft([[0, 0], [40, 0], [0, 30], [40, 30]]), 120, ROOF_RISE)).toEqual([]);
  });
});

describe("the house of a drawing", () => {
  const two: Drawing = {
    runs: [...ring(SHAPES.cut!), ...ring(ft([[8, 8], [44, 8], [44, 32], [8, 32]]), 2, "u")],
    downspouts: [ds("d1", "w0", 36), ds("d2", "u0", 100), ds("d3", "u0", 200, { bottom: { kind: "lower_roof" } }), ds("d4", "w1", 60, { outletOnly: true })] as never,
  };
  it("each gutter at its storey's height, outside the wall by its size; its number and place the drawing's", () => {
    const h = houseOf(two);
    const g = of(h, "gutter");
    expect(g).toHaveLength(12);
    expect(g[0]!.pts).toEqual([[0, -5, STORY_IN], [672, -5, STORY_IN]]);
    expect(g[8]!.pts.every((p) => p[2] === 2 * STORY_IN)).toBe(true);
    expect(h).toMatchObject({ open: false, roof: true });
  });
  it("a downspout stands where the person put it and goes to the ground, or onto the lower roof; an outlet alone has no pipe", () => {
    const d = of(houseOf(two), "ds") as (Part & { id: string })[];
    expect(d.map((x) => x.id)).toEqual(["d1", "d2", "d3"]);
    expect(d[0]!.pts).toEqual([[36, -5, STORY_IN], [36, -5, 0]]);
    expect(d[1]!.pts[1]![2]).toBe(0);
    // 8 ft − 5″ in from the lower side: the lower roof there is that much × the slope over its eave
    expect(d[2]!.pts[1]![2]).toBeCloseTo(STORY_IN + 91 * ROOF_RISE, 3);
  });
  it("onto the lower roof with no lower house drawn: as long as in the estimate", () => {
    const h = houseOf({ runs: ring(SHAPES.box!, 2), downspouts: [ds("d", "w0", 60, { bottom: { kind: "lower_roof" } })] as never });
    expect(of(h, "ds")[0]!.pts[1]![2]).toBe(STORY_IN);
  });
  it("an open line: its walls and gutters, no roof made up", () => {
    const h = houseOf({ runs: ring(SHAPES.box!).slice(0, 3), downspouts: [] });
    expect([of(h, "wall").length, of(h, "gutter").length, of(h, "roof").length, h.open, h.roof]).toEqual([3, 3, 0, true, false]);
  });
  it("nothing drawn, a branched line, a gutter of no length: no throw", () => {
    expect(houseOf({ runs: [], downspouts: [] }).parts).toEqual([]);
    expect(houseOf({ runs: [run("a", [0, 0], [100, 0]), run("b", [0, 0], [0, 100]), run("c", [0, 0], [-100, 0]), run("z", [5, 5], [5, 5])], downspouts: [] }).roof).toBe(false);
  });
});

describe("looking at it", () => {
  const h = houseOf({ runs: ring(SHAPES.box!), downspouts: [ds("front", "w0", 240), ds("behind", "w2", 240)] as never });
  const lens = lensFor(h.parts, 390, 600, 24);
  /** the point of the house nearest to the eye */
  const nearest = (l: ReturnType<typeof firstLook>) => { const e = toEye(l); return h.parts.flatMap((p) => p.pts).reduce((a, b) => (b[0] * e[0] + b[1] * e[1] + b[2] * e[2] > a[0] * e[0] + a[1] * e[1] + a[2] * e[2] ? b : a)); };
  it("the side facing us goes with the finger, from every side: right — right, down — down", () => {
    for (let a = 0; a < 12; a++) {
      const l = { ...firstLook(), turn: (a * Math.PI) / 6, tilt: 0.3 };
      const p = nearest(l);
      const was = project(p, l, lens);
      expect(project(p, turned(l, 20, 0), lens)[0]).toBeGreaterThan(was[0]);
      expect(project(p, turned(l, -20, 0), lens)[0]).toBeLessThan(was[0]);
      expect(project(p, turned(l, 0, 20), lens)[1]).toBeGreaterThan(was[1]);
    }
  });
  it("the tilt stops from above and near the ground; the scale stops too; the place under the fingers stays", () => {
    expect(turned(firstLook(), 0, 9999).tilt).toBe(TILT_MAX);
    expect(turned(firstLook(), 0, -9999).tilt).toBe(TILT_MIN);
    expect(zoomed(firstLook(), 99).zoom).toBe(ZOOM_MAX);
    const p: P3 = [480, 0, 120], l = firstLook(), a = project(p, l, lens);
    const b = project(p, zoomed(l, 1.7, a[0] - 195, a[1] - 300), lens);
    expect(b[0]).toBeCloseTo(a[0], 6);
    expect(b[1]).toBeCloseTo(a[1], 6);
  });
  it("straight from above it is the drawing: east right, north up; a turned canvas — turned the same way", () => {
    const l = { ...firstLook(), turn: 0, tilt: Math.PI / 2 };
    const [o, e, n] = [[0, 0, 0], [100, 0, 0], [0, 100, 0]].map((p) => project(p as P3, l, lens));
    expect(e![0]).toBeGreaterThan(o![0]);
    expect(n![1]).toBeLessThan(o![1]);
    // the canvas a quarter clockwise: north on the right
    const q = { ...l, turn: -Math.PI / 2 };
    expect(project([0, 100, 0], q, lens)[0]).toBeGreaterThan(project([0, 0, 0], q, lens)[0]);
  });
  it("the whole house is in the picture from every side", () => {
    for (let a = 0; a < 24; a++) for (const tilt of [TILT_MIN, 0.6, TILT_MAX]) for (const p of h.parts.flatMap((x) => x.pts)) {
      const [x, y] = project(p, { ...firstLook(), turn: a / 4, tilt }, lens);
      expect(x >= 0 && x <= 390 && y >= 0 && y <= 600).toBe(true);
    }
  });
  it("the front downspout is painted after the wall it stands on, the one behind the house — before the walls that hide it", () => {
    const tree = treeOf(h.parts);
    for (const tilt of [0.2, 0.6, 1]) {
      const order = farToNear(tree, toEye({ ...firstLook(), turn: 0, tilt }));
      const wall = (y: number) => order.map((p, i) => (p.kind === "wall" && p.pts.every((q) => q[1] === y) ? i : -1)).filter((i) => i >= 0);
      const line = (id: string) => order.map((p, i) => (p.kind === "ds" && p.id === id ? i : -1)).filter((i) => i >= 0);
      expect(Math.min(...line("front"))).toBeGreaterThan(Math.max(...wall(0)));
      expect(Math.max(...line("behind"))).toBeLessThan(Math.min(...wall(0)));
    }
  });
  it("cutting for the order loses nothing: the faces' plan area is the same", () => {
    const big = houseOf({ runs: [...ring(SHAPES.cut!), ...ring(ft([[8, 8], [44, 8], [44, 32], [8, 32]]), 2, "u")], downspouts: [] });
    const sum = (ps: Part[]) => ps.filter((p) => p.kind === "roof").reduce((s, p) => s + planArea(p.pts), 0);
    expect(sum(farToNear(treeOf(big.parts), [0, 0, 1]))).toBeCloseTo(sum(big.parts), 0);
  });
});
