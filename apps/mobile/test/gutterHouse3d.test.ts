import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { chainOf, houseSides, runLengthIn, toMeasurement, type Drawing, type P } from "../src/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { DEMO_HOUSES, demoHouseOf, type DemoHouse } from "./fixtures/gutterHouses";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { dsLabelFt } from "../src/modules/gutters/canvas/dsLength";
import { fromStored, toStored } from "../src/modules/gutters/canvas/undecided";
import { fittingsOf, guardFeet, runWork } from "../src/modules/gutters/canvas/partKind";
import { gutterFeet } from "../src/modules/gutters/draw/summary";
import { hipRoof, roofOver, type P3 } from "../src/modules/gutters/three/roof";
import { FASCIA_IN, OVERHANG_IN, wallsUnder } from "../src/modules/gutters/three/overhang";
import { houseOf, ROOF_RISE, STORY_IN, type Part } from "../src/modules/gutters/three/house";
import { crosses, plateAt, type Seg } from "../src/modules/gutters/three/plate";
import { drawing, themes } from "@octo/design-tokens";
import { behindOf, bestLook, byStorey, centred, contrast, faceColor, mix, paleInk, seenAt, farToNear, firstLook, lensFor, pickAt, project, sameLook, TILT_MAX, TILT_MIN, toEye, treeOf, turned, zoomed, ZOOM_MAX } from "../src/modules/gutters/three/view3";

/** The house in volume (#5149): the roof, gables where there is no gutter, the walls, the downspouts, the turn under the finger and what covers what. */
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
/** gutters along the points, not closed */
const line = (ps: P[], story = 1, pre = "w") => ps.slice(1).map((b, i) => run(`${pre}${i}`, ps[i]!, b, story));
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
  it("its ridge, hips and valleys are drawn once each: every edge two slopes share, no other", () => {
    const L = (s: readonly (readonly [P3, P3])[]) => s.reduce((n, [p, q]) => n + Math.hypot(p[0] - q[0], p[1] - q[1]), 0);
    const { folds } = roofOver(SHAPES.box!, 120, ROOF_RISE);
    // four hips of a 15′ square's diagonal and the 10′ ridge
    expect(folds).toHaveLength(5);
    expect(L(folds) / 12).toBeCloseTo(4 * 15 * Math.SQRT2 + 10, 6);
    // a gable roof: the ridge alone
    expect(L(roofOver(SHAPES.box!, 120, ROOF_RISE, [1, 3]).folds) / 12).toBeCloseTo(40, 6);
    for (const [name, ps] of Object.entries(SHAPES)) {
      const r = roofOver(ps, 120, ROOF_RISE);
      // the slopes' own edges: each inside one belongs to two of them, the eave — to one; level cuts inside one slope fall out
      const all = r.slopes.reduce((n, f) => n + f.reduce((m, p, i) => { const q = f[(i + 1) % f.length]!; return Math.abs(p[2] - q[2]) > 1e-3 ? m + Math.hypot(p[0] - q[0], p[1] - q[1]) : m; }, 0), 0);
      expect(L(r.folds.filter(([p, q]) => Math.abs(p[2] - q[2]) > 1e-3)), name).toBeCloseTo(all / 2, 0);
    }
    // T, 60 × 24 with a 20 × 20 leg: the ridge 36′ and the leg's 20′ + 2′ up to it at its own height
    const level = roofOver(SHAPES.T!, 120, ROOF_RISE).folds.filter(([p, q]) => Math.abs(p[2] - q[2]) < 1e-3);
    expect(L(level) / 12).toBeCloseTo(36 + 20, 3);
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
    expect(g[0]!.pts).toEqual([[-5, -5, STORY_IN], [677, -5, STORY_IN]]);
    expect(g[8]!.pts.every((p) => p[2] === 2 * STORY_IN)).toBe(true);
    expect(h).toMatchObject({ open: false, roof: true });
  });
  it("#5314: nothing chosen yet (profile, size, colour; a downspout's kind) — the same house: every gutter and pipe in its place, as long as drawn", () => {
    const open: Drawing = {
      runs: two.runs.map((r) => ({ ...r, attrs: { ...r.attrs, tbd: "profile size color" } })),
      downspouts: two.downspouts.map((x) => ({ ...x, tbd: "kind size color" })) as never,
    };
    // on the phone the working values stay under the mark: the picture is the same to the inch
    expect(houseOf(open)).toEqual(houseOf(two));
    // as the base keeps it (the word «TBD» for the size and the colour), and read back
    const stored: Drawing = { runs: open.runs.map((r) => ({ ...r, attrs: toStored(r.attrs) })), downspouts: open.downspouts.map((x) => toStored(x)) as never };
    const back: Drawing = { runs: stored.runs.map((r) => ({ ...r, attrs: fromStored(r.attrs, "run") })), downspouts: stored.downspouts.map((x) => fromStored(x, "ds")) as never };
    for (const d of [stored, back]) {
      const h = houseOf(d), was = houseOf(two);
      expect(h.parts.map((x) => [x.kind, "of" in x ? x.of : ""])).toEqual(was.parts.map((x) => [x.kind, "of" in x ? x.of : ""]));
      expect(h.parts.every((x) => x.pts.flat().every(Number.isFinite))).toBe(true);
      // a gutter of no chosen size hangs as a 5″ one: its length along the wall is the drawing's
      expect(d.runs.map(runLengthIn)).toEqual(two.runs.map(runLengthIn));
      expect(of(h, "gutter").map((x) => x.pts.map((q) => q[2]))).toEqual(of(was, "gutter").map((x) => x.pts.map((q) => q[2])));
      expect(d.downspouts.map((x) => dsLabelFt(x, d.runs.find((r) => r.id === x.runId)!.attrs))).toEqual(two.downspouts.map((x) => dsLabelFt(x, two.runs.find((r) => r.id === x.runId)!.attrs)));
    }
  });
  it("the lines meet at every corner: each gutter's end is the start of the next one, square, slanted and inside", () => {
    for (const ps of Object.values(SHAPES)) for (const o of [ps, [...ps].reverse()]) {
      const g = of(houseOf({ runs: ring(o), downspouts: [] }), "gutter");
      g.forEach((x, i) => { const y = g[(i + 1) % g.length]!; for (const k of [0, 1, 2]) expect(x.pts[1]![k]).toBeCloseTo(y.pts[0]![k]!, 6); });
    }
  });
  it("С4: a downspout stands where the person put it and goes to the ground, or onto the lower roof; an outlet alone has no pipe", () => {
    const none = { ...two, downspouts: two.downspouts.map((x) => ({ ...x, elbows: [], offsets: [] })) }; // (the elbows' own test is below)
    const d = of(houseOf(none), "ds") as (Part & { id: string })[];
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
  it("С3: an open line that is no house (one gutter, an L, a Z): its walls and gutters, no roof made up", () => {
    for (const ps of [[[0, 0], [40, 0]], [[0, 0], [40, 0], [40, 28]], [[0, 0], [20, 0], [20, 20], [40, 20]], [[0, 2], [0, 0], [40, 0], [40, 2]]]) {
      const h = houseOf({ runs: line(ft(ps)), downspouts: [] }), n = ps.length - 1;
      expect([of(h, "wall").length, of(h, "gutter").length, of(h, "roof").length, h.open, h.roof], JSON.stringify(ps)).toEqual([n, n, 0, true, false]);
    }
  });
  it("nothing drawn, a branched line, a gutter of no length: no throw", () => {
    expect(houseOf({ runs: [], downspouts: [] }).parts).toEqual([]);
    expect(houseOf({ runs: [run("a", [0, 0], [100, 0]), run("b", [0, 0], [0, 100]), run("c", [0, 0], [-100, 0]), run("z", [5, 5], [5, 5])], downspouts: [] }).roof).toBe(false);
  });
});

/** #5399: the side of a gutter is the plan's own (`houseSides`), turned by hand too: on a closed line as on an open one */
describe("a closed line with its side turned by hand", () => {
  const box = ft([[0, 0], [40, 0], [40, 30], [0, 30]]), court = ft([[10, 8], [30, 8], [30, 22], [10, 22]]);
  const by = (rs: ReturnType<typeof ring>, side: "L" | "R") => rs.map((r) => ({ ...r, houseSide: side }));
  /** each gutter hangs from its wall on the side where the plan has no house */
  const hangsOut = (d: Drawing) => {
    const h = houseOf(d), side = houseSides(d);
    for (const r of d.runs) {
      const g = h.parts.find((p) => p.kind === "gutter" && p.id === r.id)!, L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
      const mid = [(g.pts[0]![0] + g.pts[1]![0]) / 2, (g.pts[0]![1] + g.pts[1]![1]) / 2] as const;
      const left = ((r.b[0] - r.a[0]) * (mid[1] - r.a[1]) - (r.b[1] - r.a[1]) * (mid[0] - r.a[0])) / L;
      expect(side(r) === "L" ? -left : left, r.id).toBeGreaterThan(1);
    }
    return h;
  };
  it("a yard 20 × 14 inside a house 40 × 30: its gutters hang into the yard; the roof between them is not known — none, only walls", () => {
    const h = hangsOut({ runs: [...ring(box), ...by(ring(court, 1, "c"), "R")], downspouts: [ds("d", "c0", 100)] as never });
    expect([h.roof, h.open]).toEqual([false, true]);
    expect(of(h, "roof")).toEqual([]);
    expect(of(h, "wall")).toHaveLength(8);
    // the pipe goes down with its gutter, in the yard
    const [x, y] = of(h, "ds")[0]!.pts[0]!;
    expect(x > 120 && x < 360 && y > 96 && y < 264).toBe(true);
  });
  it("one ring with every side turned out: no roof inside it; one side turned — no roof either", () => {
    for (const runs of [by(ring(box), "R"), ring(box).map((r, i) => (i === 1 ? { ...r, houseSide: "R" as const } : r))]) {
      const h = hangsOut({ runs, downspouts: [] });
      expect([h.roof, h.open]).toEqual([false, true]);
    }
  });
  it("a side set by hand to where the house is: the roof as without it, either way round", () => {
    for (const [ps, s] of [[box, "L"], [[...box].reverse(), "R"]] as const) expect(hangsOut({ runs: by(ring([...ps]), s), downspouts: [] }).roof).toBe(true);
  });
  it("a 2nd storey over the 1st with its side turned by hand is no yard: the lower house keeps its roof, the upper one has none", () => {
    const h = hangsOut({ runs: [...ring(box), ...by(ring(court, 2, "u"), "R")], downspouts: [] });
    expect([h.roof, h.open]).toEqual([true, true]);
    for (const r of of(h, "roof")) for (const q of r.pts) expect(q[2]).toBeLessThan(2 * STORY_IN);
  });
  it("another house beside it keeps its roof", () => {
    const far = box.map(([x, y]) => [x + 1200, y] as P);
    const h = hangsOut({ runs: [...by(ring(box), "R"), ...ring(far, 1, "f")], downspouts: [] });
    expect([h.roof, h.open]).toEqual([true, true]);
    for (const r of of(h, "roof")) for (const q of r.pts) expect(q[0]).toBeGreaterThan(1100);
  });
});

/** #5399: the word of the picked part stood on its own line */
describe("the word of what is picked (plate.ts)", () => {
  const size = { w: 390, h: 500 };
  it("a line of any slope: beside it, on the outer side, clear of it by no less than asked", () => {
    for (let a = 0; a < 180; a += 7) {
      const u = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)] as const, own: Seg = [[195 - u[0] * 60, 250 - u[1] * 60], [195 + u[0] * 60, 250 + u[1] * 60]];
      const out = [-u[1], u[0]] as const, q = plateAt({ own, w: 90, h: 21, clear: 8, out, lines: [], size });
      expect(crosses(own, { ...q, w: q.w + 11, h: q.h + 11 }), `${a}`).toBe(false);
      expect((q.x - 195) * out[0] + (q.y - 250) * out[1], `${a}`).toBeGreaterThan(0);
    }
  });
  it("lines beside it: the word steps over them; no place at all — inside the picture still", () => {
    const own: Seg = [[100, 200], [300, 200]], near: Seg = [[0, 180], [390, 180]], q = plateAt({ own, w: 90, h: 21, clear: 8, out: [0, -1], lines: [near], size });
    expect([crosses(own, q), crosses(near, q)]).toEqual([false, false]);
    const t = plateAt({ own: [[2, 2], [30, 2]], w: 90, h: 21, clear: 8, out: [0, -1], lines: [], size: { w: 92, h: 24 } });
    expect(t.x - 45 >= 0 && t.x + 45 <= 92 && t.y - 10.5 >= 0 && t.y + 10.5 <= 24).toBe(true);
  });
  it("15 houses on the phone: on no gutter or downspout it tells of", () => {
    const w = 390, h = 560;
    let all = 0, apart = 0, clean = 0;
    for (const id of DEMO_HOUSES) {
      const d = demoHouseOf(id), ho = houseOf(d), lens = lensFor(ho.parts, w, h, 16), l = centred(ho.parts, bestLook(ho.parts, 0), lens, 16);
      const order = farToNear(treeOf(ho.parts), toEye(l)), seen = seenAt(order, l, lens), px = (p: P3) => project(p, l, lens), c0 = project(lens.mid, l, lens);
      for (const p of order) {
        if ((p.kind !== "gutter" && p.kind !== "ds") || !seen(p)) continue;
        const own = p.pts.map(px) as unknown as Seg, segs = (edge: boolean) => order.flatMap((q): Seg[] => (q.pts.length !== 2 || (q.kind === "edge") !== edge || ("id" in q && q.id === p.id) || (edge && !seen(q)) ? [] : [[px(q.pts[0]!), px(q.pts[1]!)]]));
        const lines = segs(false), edges = segs(true);
        const q = plateAt({ own, w: 96, h: 21, clear: 8, out: [(own[0][0] + own[1][0]) / 2 - c0[0], (own[0][1] + own[1][1]) / 2 - c0[1]], lines, edges, size: { w, h } });
        expect(crosses(own, q), `${id} ${p.id}`).toBe(false);
        all++;
        if (!lines.some((x) => crosses(x, q))) { apart++; if (!edges.some((x) => crosses(x, q))) clean++; }
      }
    }
    // (a crowded house has a wall or two with no free place near: h14)
    expect([all, apart >= 229, clean >= 195]).toEqual([241, true, true]);
  });
});

/** #5399: a dash at the back of the house read as a line on its roof; the words of a storey went pale with their line */
describe("the colours of the volume", () => {
  it.each(["dark", "light"] as const)("%s: behind the house — never brighter than before it, 3 : 1 to every face; a word on the ground — 4.5 : 1", (n) => {
    const c = themes[n], faces = [c.bg, ...(["wall", "upper", "roof"] as const).flatMap((k) => [0, 0.5, 1].map((s) => faceColor(n, k, c.bg, c.ink, s)))];
    for (const v of [...c.drawing.story, ...Object.values(c.drawing.part)]) {
      const pale = paleInk(n, v, c.bg, c.ink);
      for (const f of faces) expect(contrast(pale, f), `${v} ${f}`).toBeGreaterThanOrEqual(3);
      expect(contrast(pale, c.bg), v).toBeLessThanOrEqual(contrast(v, c.bg));
      if (n === "dark") expect(contrast(pale, c.bg), v).toBeLessThan(contrast(v, c.bg) * 0.95);
    }
    for (const v of [...c.drawing.story, c.drawing.part.remove]) expect(contrast(v, c.bg), v).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(mix(c.bg, c.ink, 1).toUpperCase()).toBe(c.ink.toUpperCase());
  });
});

describe("a gutter not on every side", () => {
  const eave = (id: string, y: number, x0 = 0, x1 = 40, story = 1) => run(id, [x0 * 12, y * 12], [x1 * 12, y * 12], story);
  const front = (h: { parts: Part[] }) => h.parts.filter((p) => p.kind === "wall" && !p.run && p.pts.some((q) => q[2] > STORY_IN + 1 && q[2] % STORY_IN > 1));
  const top = (h: { parts: Part[] }) => Math.max(...of(h, "roof").flatMap((p) => p.pts.map((q) => q[2])));
  const roofArea = (h: { parts: Part[] }) => of(h, "roof").reduce((s, p) => s + planArea(p.pts), 0) / 144;
  const house = (...runs: Drawing["runs"]) => houseOf({ runs, downspouts: [] });
  /** a house has no hole: each edge of the roof that is not shared by two slopes has its board, and a wall stands under it, in from it by the overhang (#5536) */
  const whole = (h: { parts: Part[] }) => {
    const key = (p: P3) => p.map((v) => Math.round(v)).join();
    const walls = of(h, "wall").map((w) => w.pts);
    const roofs = of(h, "roof").map((r) => r.pts), boards = of(h, "eave").map((b) => b.pts);
    const used = new Map<string, number>();
    const sides = roofs.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]!] as const)).filter(([p, q]) => key(p) !== key(q));
    for (const [p, q] of sides) { const k = [key(p), key(q)].sort().join("|"); used.set(k, (used.get(k) ?? 0) + 1); }
    for (const [p, q] of sides) {
      if (used.get([key(p), key(q)].sort().join("|")) !== 1) continue;
      for (const t of [0.1, 0.5, 0.9]) {
        const m = p.map((v, i) => v + (q[i]! - v) * t) as P3;
        const board = boards.some((b) => {
          const [a, c] = [b[3]!, b[2]!], L2 = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2 || 1, s = ((m[0] - a[0]) * (c[0] - a[0]) + (m[1] - a[1]) * (c[1] - a[1])) / L2;
          return s > -0.01 && s < 1.01 && Math.hypot(...a.map((v, i) => v + (c[i]! - v) * s - m[i]!)) < 0.1;
        });
        expect(board, `the board of ${p} – ${q}`).toBe(true);
        // a wall along it, the overhang in, up to the board
        const under = walls.some((w) => {
          const [a, b] = [w[0]!, w[1]!], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
          const s = (m[0] - a[0]) * ux + (m[1] - a[1]) * uy, off = Math.abs((m[0] - a[0]) * uy - (m[1] - a[1]) * ux);
          return Math.abs(off - OVERHANG_IN) < 0.1 && s > -OVERHANG_IN * 2 && s < L + OVERHANG_IN * 2 && Math.max(...w.map((x) => x[2])) >= m[2] - FASCIA_IN - 0.1;
        });
        expect(under, `${p} – ${q}`).toBe(true);
      }
    }
  };

  it("С3: two across from each other: two slopes, the ridge in the middle along them, two gables without a gutter, no «open»", () => {
    for (const runs of [[eave("s", 0), eave("n", 28)], [run("s", [480, 0], [0, 0]), eave("n", 28)]]) {
      const h = house(...runs);
      expect([of(h, "roof").length, front(h).length, h.open, h.roof]).toEqual([2, 2, false, true]);
      expect(roofArea(h)).toBeCloseTo(40 * 28, 3);
      const ridge = of(h, "roof").flatMap((p) => p.pts).filter((q) => q[2] > STORY_IN + 1);
      expect(ridge.every((q) => Math.abs(q[1] - 168) < 1e-6 && Math.abs(q[2] - (STORY_IN + 168 * ROOF_RISE)) < 1e-6)).toBe(true);
      expect(new Set(ridge.map((q) => Math.round(q[0])))).toEqual(new Set([0, 480]));
      // a gable: the wall's rectangle and its triangle, one flat face
      for (const f of front(h)) expect([f.pts.length, new Set(f.pts.map((q) => Math.round(q[0]))).size]).toEqual([5, 1]);
      expect(of(h, "gutter").map((g) => g.pts.map((q) => q[1]))).toEqual([[-5, -5], [341, 341]]);
      whole(h);
    }
  });
  it("turned any way, drawn either way round, other shapes too", () => {
    for (let a = 0; a < 12; a++) {
      const t = (p: P): P => [Math.round(p[0] * Math.cos(a / 2) - p[1] * Math.sin(a / 2)), Math.round(p[0] * Math.sin(a / 2) + p[1] * Math.cos(a / 2))];
      const h = house(...[eave("s", 0), eave("n", 28)].map((r) => ({ ...r, a: t(r.a), b: t(r.b) })));
      expect([of(h, "roof").length, front(h).length, h.open]).toEqual([2, 2, false]);
      expect(Math.abs(roofArea(h) - 40 * 28)).toBeLessThan(10);
      whole(h);
    }
  });
  it("the tape is a foot off, a side is shorter or moved: one straight house, the wall goes on past the gutter", () => {
    for (const [n, box] of [[run("n", [0, 336], [480, 348]), 40 * 28.5], [eave("n", 28, 4, 34), 40 * 28], [eave("n", 28, 6, 46), 46 * 28]] as const) {
      const h = house(eave("s", 0), n);
      expect([of(h, "roof").length, front(h).length, h.open]).toEqual([2, 2, false]);
      expect(Math.abs(roofArea(h) - box)).toBeLessThan(box * 0.02);
      whole(h);
    }
  });
  it("a side of several gutters: touching, a chimney between them, a wide gap over which the other side runs", () => {
    for (const s of [[eave("s1", 0, 0, 20), eave("s2", 0, 20, 40)], [eave("s1", 0, 0, 18), eave("s2", 0.5, 22, 40)], [eave("s1", 0, 0, 14), eave("s2", 0, 26, 40)]]) {
      const h = house(...s, eave("n", 28));
      expect([of(h, "roof").length, front(h).length, h.open], s.map((r) => r.a + "–" + r.b).join(" ")).toEqual([2, 2, false]);
      whole(h);
    }
  });
  it("two houses — two roofs: in one row, one behind the other; a far canopy has none", () => {
    const row = house(eave("a", 0), eave("b", 28), eave("c", 0, 56, 90), eave("d", 28, 56, 90));
    expect([of(row, "roof").length, front(row).length, row.open]).toEqual([4, 4, false]);
    // the yard between them is as wide as the houses are
    const behind = house(eave("a", 0), eave("b", 28), eave("c", 56), eave("d", 84));
    expect([of(behind, "roof").length, behind.open]).toEqual([4, false]);
    expect(of(behind, "roof").flatMap((p) => p.pts).every((q) => q[1] <= 336 || q[1] >= 672)).toBe(true);
    expect(of(behind, "gutter").map((g) => g.pts[0]![1])).toEqual([-5, 341, 667, 1013]);
    const far = house(eave("a", 0), eave("b", 28), eave("c", 100, 0, 30));
    expect([of(far, "roof").length, far.open]).toEqual([2, true]);
    expect(house(eave("a", 0), eave("c", 90)).roof).toBe(false);
  });
  it("no telling which two make the house — no roof; a side turned by hand away from the other — no roof", () => {
    expect(house(eave("a", 0), eave("b", 30), eave("c", 60)).roof).toBe(false);
    // «a» to the left of a→b is north: the house is there
    expect(house({ ...eave("a", 0), houseSide: "L" as const }, eave("b", 28)).roof).toBe(true);
    expect(house({ ...eave("a", 0), houseSide: "R" as const }, eave("b", 28)).roof).toBe(false);
  });
  it("two storeys apart over a narrow house: too steep, no roof; a line inside — not a plain gable house", () => {
    expect(house(eave("a", 0), eave("b", 28, 0, 40, 2)).roof).toBe(true);
    expect(house(eave("a", 0), eave("b", 28, 0, 40, 3)).roof).toBe(false);
    expect(house(eave("a", 0), eave("b", 28), run("x", [240, 100], [240, 250])).roof).toBe(false);
  });
  it("round three sides, joined or not: a slope to each, the fourth a gable", () => {
    const joined = line(ft([[44, 0], [0, 0], [0, 28], [44, 28]]));
    const loose = [eave("s", 0, 0, 44), eave("n", 28, 0, 44), run("w", [0, 6], [0, 330])];
    for (const runs of [joined, loose, line(ft([[36, 0], [0, 0], [0, 28], [44, 28]]))]) {
      const h = house(...runs);
      expect([of(h, "roof").length, front(h).length, h.open]).toEqual([3, 1, false]);
      expect(roofArea(h)).toBeCloseTo(44 * 28, 3);
      expect(front(h)[0]!.pts.every((q) => Math.abs(q[0] - (528 - OVERHANG_IN)) < 1e-6)).toBe(true);
      whole(h);
    }
    // short legs: the slopes do not meet, the open side is cut flat
    const porch = house(...line(ft([[0, 8], [0, 0], [30, 0], [30, 8]])));
    expect(roofArea(porch)).toBeCloseTo(240, 3);
    expect(top(porch)).toBeCloseTo(STORY_IN + 96 * ROOF_RISE, 3);
    whole(porch);
  });
  it("four gutters round it, corners not joined — a slope to every side; «Только снять» is a slope too: an old gutter hangs there", () => {
    const loose = house(eave("s", 0), eave("n", 28), run("w", [0, 6], [0, 330]), run("e", [480, 330], [480, 6]));
    expect([of(loose, "roof").length, front(loose).length, loose.open]).toEqual([4, 0, false]);
    const off = house(...ring(ft([[0, 0], [40, 0], [40, 28], [0, 28]])).map((r, i) => (i % 2 ? { ...r, attrs: { ...r.attrs, install: false as const } } : r)));
    expect([of(off, "roof").length, front(off).length, off.parts.filter((p) => "off" in p).length]).toEqual([4, 0, 2]);
  });
  it("a gable storey over any lower roof: each its own; a downspout ends on the lower slope, hip or gable", () => {
    const up = [eave("us", 6, 6, 34, 2), eave("un", 22, 6, 34, 2)];
    const pipe = [ds("d", "us", 60, { bottom: { kind: "lower_roof" } })] as never;
    for (const low of [ring(ft([[0, 0], [40, 0], [40, 28], [0, 28]])), [eave("s", 0), eave("n", 28)]]) {
      const h = houseOf({ runs: [...low, ...up], downspouts: pipe });
      expect(h.open).toBe(false);
      expect(top(h)).toBeCloseTo(2 * STORY_IN + 96 * ROOF_RISE, 3);
      expect(of(h, "ds")[0]!.pts[1]![2]).toBeCloseTo(STORY_IN + 67 * ROOF_RISE, 3);
    }
  });
  it("a gable wall under the finger has no gutter to tell of", () => {
    const h = house(eave("s", 0), eave("n", 28)), l = { ...firstLook(), turn: -Math.PI / 2, tilt: 0.2 }, lens = lensFor(h.parts, 390, 600, 24);
    const order = farToNear(treeOf(h.parts), toEye(l));
    const at = project([480, 168, 60], l, lens);
    expect(toEye(l)[0]).toBeGreaterThan(0.9);
    expect(pickAt(order, l, lens, at[0], at[1], 22)).toBeNull();
  });
});

describe("the fifteen houses", () => {
  const roofs: Record<DemoHouse, boolean> = { h01: true, h02: true, h03: true, h04: true, h05: true, h06: true, h07: true, h08: true, h09: true, h10: true, h11: false, h12: true, h13: true, h14: true, h15: true };
  for (const id of DEMO_HOUSES)
    it(`${id}: its roof is made up nowhere; stored and read back — the same`, () => {
      const d = demoHouseOf(id), h = houseOf(d);
      expect([h.roof, h.open]).toEqual([roofs[id], !roofs[id]]);
      // stored and read back — the same house
      expect(houseOf(fromElements(toElements(d, "m"))).parts).toHaveLength(h.parts.length);
      // a downspout for every started 40′ of a line that goes up, each on its gutter
      const seen = new Set<string>();
      for (const r of d.runs) {
        if (seen.has(r.id)) continue;
        const ids = chainOf(d, r.id);
        ids.forEach((x) => seen.add(x));
        const up = d.runs.filter((x) => ids.has(x.id) && x.attrs.install !== false);
        const ft40 = Math.ceil(up.reduce((s, x) => s + runLengthIn(x), 0) / 480);
        // (h13 is the founder's own drawing, as he left it: one short on №1)
        // h14: a pipe more than needed on the front, and an old one on the gutter that only comes off
        if (id === "h14") expect(d.downspouts.filter((x) => ids.has(x.runId)).length).toBeGreaterThanOrEqual(ft40);
        else if (id !== "h13") expect(d.downspouts.filter((x) => ids.has(x.runId)).length).toBe(ft40);
      }
      for (const x of d.downspouts) expect(x.atIn).toBeLessThan(runLengthIn(d.runs.find((r) => r.id === x.runId)!));
    });
});

describe("С1: every downspout of the plan is in the volume (the founder 24.12: «Не видно даунспоты на 3д»)", () => {
  /** what of a downspout is on the screen: bright (before the walls, or past a wall alone) and pale (through a house), px */
  const seen = (h: { parts: Part[] }, l: ReturnType<typeof firstLook>) => {
    const lens = lensFor(h.parts, 390, 600, 24), order = farToNear(treeOf(h.parts), toEye(l));
    const long = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
    const all = new Map<string, number>(), pale = new Map<string, number>();
    for (const p of order) if (p.kind === "ds") all.set(p.id, (all.get(p.id) ?? 0) + long(project(p.pts[0]!, l, lens), project(p.pts[1]!, l, lens)));
    for (const b of behindOf(order, l, lens, 8)) if (b.kind === "ds" && !b.thin) pale.set(b.id, (pale.get(b.id) ?? 0) + long(b.a, b.b));
    return { all, pale };
  };
  for (const id of DEMO_HOUSES)
    it(`${id}: from every side, low and high, as many as on the plan — before the house or pale through it`, () => {
      const d = demoHouseOf(id), h = houseOf(d);
      for (const tilt of [TILT_MIN, firstLook().tilt, 1.1]) for (let a = 0; a < 12; a++) {
        const { all, pale } = seen(h, { ...firstLook(), turn: (a * Math.PI) / 6, tilt });
        expect([...all.keys()].sort()).toEqual(d.downspouts.map((x) => x.id).sort());
        for (const [k, v] of all) { expect(v, `${k} turn ${a} tilt ${tilt}`).toBeGreaterThan(tilt > firstLook().tilt ? drawing.runW : 10); /* from nearly above a pipe is short by itself: at least as long as it is wide */ if (!h.roof) expect(pale.get(k) ?? 0).toBe(0); }
      }
    });
  it("three walls alone: each pipe bright from both sides, a tap takes it through the wall", () => {
    const h = houseOf({ runs: [run("a", [0, 0], [480, 0])], downspouts: [ds("d", "a", 240)] as never });
    for (const turn of [0, Math.PI]) {
      const l = { ...firstLook(), turn, tilt: 0.3 }, lens = lensFor(h.parts, 390, 600, 24), order = farToNear(treeOf(h.parts), toEye(l));
      expect(seen(h, l).pale.size).toBe(0);
      const p = of(h, "ds")[0]!.pts, [x, y] = project([p[0]![0], p[0]![1], 60], l, lens);
      expect(pickAt(order, l, lens, x, y, 22)).toEqual({ kind: "ds", id: "d" });
    }
  });
  it("it opens from where most of them are before the house; no better — the bottom of the drawing in front", () => {
    const back = houseOf({ runs: ring(SHAPES.box!), downspouts: [ds("d", "w2", 100), ds("e", "w2", 300)] as never });
    const front = houseOf({ runs: ring(SHAPES.box!), downspouts: [ds("d", "w0", 100), ds("e", "w0", 300)] as never });
    expect(sameLook(bestLook(front.parts, 0.2), firstLook(0.2))).toBe(true);
    expect(seen(back, firstLook()).pale.size).toBe(2);
    expect([...seen(back, bestLook(back.parts)).pale.values()].reduce((a, b) => a + b, 0)).toBeLessThan(10);
  });
});

describe("С2: a look only: the drawing, the measurement and the estimate stay as they are (#5149)", () => {
  const frozen = <T,>(x: T): T => { if (x && typeof x === "object") { Object.values(x).forEach(frozen); Object.freeze(x); } return x; };
  for (const id of DEMO_HOUSES)
    it(`${id}: turned, zoomed and tapped — the same drawing, the same stored elements, the same parts of the estimate`, () => {
      const d = frozen(demoHouseOf(id)); // a write into it would throw
      const said = () => JSON.stringify([d, toElements(d, "m"), computeGutterParts(toMeasurement(d)).parts]);
      const was = said(), h = houseOf(d), l = zoomed(turned(bestLook(h.parts), 90, 40), 1.6), lens = lensFor(h.parts, 390, 600, 24), order = farToNear(treeOf(h.parts), toEye(l));
      behindOf(order, l, lens, 8);
      pickAt(order, l, lens, 195, 300, 22);
      expect(said()).toBe(was);
    });
  it("behind the house an outlet alone is pale too, and a tap says it", () => {
    const h = houseOf({ runs: ring(SHAPES.box!), downspouts: [ds("o", "w2", 240, { outletOnly: true })] as never });
    const l = { ...firstLook(), turn: 0, tilt: TILT_MIN }, lens = lensFor(h.parts, 390, 600, 24);
    expect(behindOf(farToNear(treeOf(h.parts), toEye(l)), l, lens, 8).some((b) => b.kind === "outlet" && b.id === "o")).toBe(true);
    const back = { ...l, turn: Math.PI }, [x, y] = project(of(h, "outlet")[0]!.pts[1]!, back, lens);
    expect(pickAt(farToNear(treeOf(h.parts), toEye(back)), back, lens, x, y, 22)).toEqual({ kind: "ds", id: "o" });
  });
});

describe("h14 — everything in one drawing (the founder 24.12: «с эркерами… не со всех сторон были гаттерсы… с демонтажом, с частичным. И с частичными фильтрами»)", () => {
  const d = demoHouseOf("h14"), h = houseOf(d);
  it("our own check finds nothing in it", () => expect(drawingChecks(d)).toEqual([]));
  it("every gutter is of a house and hangs on its roof's edge, that much out over its wall", () => {
    const walls = of(h, "wall").flatMap((w) => (w.kind === "wall" && w.run ? [w] : []));
    expect(walls.length).toBe(d.runs.length);
    expect(walls.some((w) => w.thin)).toBe(false);
    for (const g of h.parts) {
      if (g.kind !== "gutter") continue;
      const w = walls.find((x) => x.run === g.id)!;
      const [a, b] = [w.pts[0]!, w.pts[1]!], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const p of g.pts) { expect(Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L).toBeLessThanOrEqual(OVERHANG_IN + 6.01); expect(p[2]).toBe(w.pts[2]![2] + FASCIA_IN); }
    }
  });
  it("what it is for: a wall past the gutter's end, guards on a half, one side replaced, one only taken down, a pipe from the 2nd to the ground and one onto the low roof", () => {
    const bare = of(h, "eave").filter((w) => w.kind === "eave" && !w.run && w.pts[2]![2] === 240 && w.pts[3]![2] === 240);
    expect(bare.some((w) => Math.abs(Math.hypot(w.pts[1]![0] - w.pts[0]![0], w.pts[1]![1] - w.pts[0]![1]) - 192) < 1)).toBe(true);
    const share = guardFeet(d.runs) / gutterFeet(d);
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.6);
    expect(["new", "replace", "remove"].map((k) => d.runs.filter((r) => runWork(r) === k).length)).toEqual([d.runs.length - 2, 1, 1]);
    const up = h.parts.flatMap((p) => (p.kind === "ds" && p.story === 2 ? [p] : [])), low = (id: string) => Math.min(...h.parts.filter((p) => (p.kind === "ds" && p.id === id) || (p.kind === "elbow" && p.of === id)).flatMap((p) => p.pts.map((q) => q[2])));
    const ends = [...new Set(up.map((p) => p.id))].map(low);
    expect(ends.filter((z) => z < 24)).toHaveLength(2);
    expect(ends.filter((z) => z >= 120)).toHaveLength(1);
  });
});

describe("two sides on two storeys, a wing (the founder's drawing 24.12)", () => {
  it("h13: one house of №1 and №3, №2 — a low wing at it; nothing left as a wall alone", () => {
    const h = houseOf(demoHouseOf("h13"));
    expect([h.roof, h.open]).toEqual([true, false]);
    expect(of(h, "roof")).toHaveLength(4);
    expect(h.parts.some((p) => p.kind === "wall" && p.thin)).toBe(false);
    // the long slope is on the lower side; both eaves at their gutters
    const [low, high] = of(h, "roof").map((p) => p.pts);
    expect([low![0]![2], high![0]![2]]).toEqual([STORY_IN, 2 * STORY_IN]);
    expect(planArea(low!)).toBeGreaterThan(planArea(high!) * 2);
    expect(low![2]![2]).toBeGreaterThan(2 * STORY_IN);
  });
  const pair = (s1: "L" | "R" | undefined, s2: "L" | "R" | undefined, story = 2) =>
    houseOf({ runs: [{ ...run("a", [0, 0], [576, 0]), ...(s1 ? { houseSide: s1 } : {}) }, { ...run("b", [560, 252], [-10, 252], story), ...(s2 ? { houseSide: s2 } : {}) }], downspouts: [] });
  it("the person's own side of each: facing away from each other — one house, on one storey and on two; to each other or one way — two walls", () => {
    for (const story of [1, 2]) {
      expect(pair("L", "L", story).roof, `away, ${story}`).toBe(true);
      expect(pair("R", "R", story).roof, `to each other, ${story}`).toBe(false);
      expect(pair("L", "R", story).roof, `one way, ${story}`).toBe(false);
      expect(pair("R", "L", story).roof, `the other way, ${story}`).toBe(false);
    }
  });
});

describe("its colours", () => {
  const lum = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  for (const name of ["dark", "light"] as const)
    it(`${name}: a gutter 3 : 1 to every wall and roof, a wall's line 3 : 1 to the ground and the wall, a wall is not the ground`, () => {
      const c = themes[name];
      for (const kind of ["wall", "upper", "roof"] as const) for (let s = 0; s <= 1.0001; s += 0.05) {
        const f = faceColor(name, kind, c.bg, c.ink, s);
        for (const st of [...c.drawing.story, ...Object.values(c.drawing.part)]) expect(ratio(st, f), `${st} on ${f}`).toBeGreaterThanOrEqual(3);
        expect(ratio(c.mut, f)).toBeGreaterThanOrEqual(3);
        expect(ratio(f, c.bg), f).toBeGreaterThanOrEqual(1.1);
      }
      for (const a of [0, 1]) for (const b of [0, 1]) expect(faceColor(name, "wall", c.bg, c.ink, a)).not.toBe(faceColor(name, "roof", c.bg, c.ink, b));
      // on the same side of the light the 2nd storey has a tone of its own
      for (let s = 0; s <= 1.0001; s += 0.25) expect(faceColor(name, "upper", c.bg, c.ink, s)).not.toBe(faceColor(name, "wall", c.bg, c.ink, s));
      expect(ratio(c.mut, c.bg)).toBeGreaterThanOrEqual(3);
    });
});

describe("looking at it", () => {
  it("«Исходный вид» is there only when something moved", () => {
    expect(sameLook(firstLook(0.3), firstLook(0.3))).toBe(true);
    for (const l of [turned(firstLook(), 5, 0), turned(firstLook(), 0, 5), zoomed(firstLook(), 1.1), { ...firstLook(), dx: 3 }]) expect(sameLook(l, firstLook())).toBe(false);
  });
  it("С5: a tap: the pipe, the gutter, the wall — its gutter; what a wall hides is not taken; the roof and the ground — nothing", () => {
    const l = { ...firstLook(), turn: 0, tilt: 0.3 };
    const order = farToNear(treeOf(h.parts), toEye(l));
    const tap = (p: P3) => { const [x, y] = project(p, l, lens); return pickAt(order, l, lens, x, y, 22); };
    expect(tap([240, -5, 60])).toEqual({ kind: "ds", id: "front" });
    expect(tap([400, -5, STORY_IN])).toEqual({ kind: "gutter", id: "w0" });
    expect(tap([100, 0, 20])).toEqual({ kind: "gutter", id: "w0" });
    // the pipe behind the house: the front wall or the roof is over it
    expect(tap([240, 365, 60])).not.toEqual({ kind: "ds", id: "behind" });
    expect(tap([240, 180, 120 + 180 * ROOF_RISE])).toBeNull();
    expect(pickAt(order, l, lens, 2, 2, 22)).toBeNull();
  });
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
  it.each([...DEMO_HOUSES])("%s: turning never changes its size, nothing leaves the picture; it opens in the middle", (id) => {
    const h = houseOf(demoHouseOf(id)), W = 390, H = 560, pad = 16, l3 = lensFor(h.parts, W, H, pad), home = centred(h.parts, bestLook(h.parts), l3, pad);
    const at = (l: typeof home) => { const p = h.parts.flatMap((x) => x.pts.map((v) => project(v, l, l3))); return { x: [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0]))], y: [Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))] } as const; };
    const first = at(home);
    expect(Math.abs((first.y[0]! + first.y[1]!) / 2 - H / 2)).toBeLessThan(1);
    // (aside it steps no farther than the margin)
    expect(Math.abs((first.x[0]! + first.x[1]!) / 2 - W / 2)).toBeLessThan(W / 4);
    let wide = 0;
    for (let a = 0; a < 36; a++) {
      const { x } = at({ ...home, turn: home.turn + (a * Math.PI) / 18 });
      wide = Math.max(wide, x[1]! - x[0]!);
      expect(x[0], `${a}`).toBeGreaterThanOrEqual(-1);
      expect(x[1], `${a}`).toBeLessThanOrEqual(W + 1);
    }
    // from its widest side it takes most of what the margins leave
    expect(wide).toBeGreaterThan((W - 2 * pad) * 0.8);
  });
  it("h04: the 2nd storey reads as a storey: its walls apart from the 1st, a line round the house between them", () => {
    const h = houseOf(demoHouseOf("h04")), walls = byStorey(h.parts).filter((p) => p.kind === "wall");
    const upper = walls.filter((p) => p.kind === "wall" && p.upper);
    expect(upper.length).toBeGreaterThan(0);
    for (const w of upper) for (const q of w.pts) expect(q[2]).toBeGreaterThanOrEqual(STORY_IN - 0.01);
    for (const w of walls) if (w.kind === "wall" && !w.upper) for (const q of w.pts) expect(q[2]).toBeLessThanOrEqual(STORY_IN + 0.01);
    expect(of(h, "edge").some((e) => e.pts.every((q) => q[2] === STORY_IN))).toBe(true);
    // one storey — no such line, no other tone
    const one = houseOf(demoHouseOf("h08"));
    expect(byStorey(one.parts).some((p) => p.kind === "wall" && p.upper)).toBe(false);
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

/** #5536, the founder 30.12: «крыша относительно стены выступает на 12 инчей, тогда переходники будет нормально видно» */
describe("the roof goes out over the wall", () => {
  const off = (p: readonly number[], a: readonly number[], b: readonly number[]) => ((b[0]! - a[0]!) * (p[1]! - a[1]!) - (b[1]! - a[1]!) * (p[0]! - a[0]!)) / Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  const wallOf = (h: { parts: Part[] }, id: string) => h.parts.find((p) => p.kind === "wall" && p.run === id)!.pts;
  const elbows = (h: { parts: Part[] }) => of(h, "elbow").length;

  it("every shape, both ways round: the wall a foot in from its gutter's line, its corners closed, the house as it was drawn", () => {
    for (const [name, ps] of Object.entries(SHAPES)) for (const o of [ps, [...ps].reverse()]) {
      const rs = ring(o), h = houseOf({ runs: rs, downspouts: [] }), inside = area(o) > 0 ? rs.map((r) => wallOf(h, r.id)) : [];
      const turn = Math.sign(o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]!; return s + p[0] * q[1] - p[1] * q[0]; }, 0));
      rs.forEach((r, i) => {
        const w = inside[i]!, next = inside[(i + 1) % rs.length]!;
        for (const p of [w[0]!, w[1]!]) expect(off(p, r.a, r.b) * turn, `${name} ${r.id}`).toBeCloseTo(OVERHANG_IN, 6);
        for (const k of [0, 1]) expect(w[1]![k]).toBeCloseTo(next[0]![k]!, 6);
        expect([w[0]![2], w[2]![2]]).toEqual([0, STORY_IN - FASCIA_IN]);
      });
      // the roof still covers the outline of the gutters
      expect(of(h, "roof").reduce((s, f) => s + planArea(f.pts), 0)).toBeCloseTo(area(o), -1);
      expect(of(h, "eave")).toHaveLength(rs.length);
    }
  });
  it("a side shorter than two overhangs has less of it: no wall turns round, crosses another or is gone", () => {
    for (const d of [6, 12, 18, 23, 30]) for (const ps of [
      [[0, 0], [400, 0], [400, 300], [200, 300], [200, 300 + d], [0, 300 + d]], // a step
      [[0, 0], [150, 0], [150, -d], [150 + d * 2, -d], [150 + d * 2, 0], [400, 0], [400, 300], [0, 300]], // a chimney
      [[0, 0], [400, 0], [400, d], [0, d]], // narrow all along
    ] as P[][]) for (const o of [ps, [...ps].reverse()]) {
      const rs = ring(o), h = houseOf({ runs: rs, downspouts: [] }), ws = rs.map((r) => wallOf(h, r.id));
      rs.forEach((r, i) => {
        const [a, b] = [ws[i]![0]!, ws[i]![1]!], L = runLengthIn(r);
        expect(((b[0] - a[0]) * (r.b[0] - r.a[0]) + (b[1] - a[1]) * (r.b[1] - r.a[1])) / L, `${d} ${r.id}`).toBeGreaterThanOrEqual(L / 2 - 0.01);
      });
      expect(area(ws.map((w): P => [w[0]![0], w[0]![1]]))).toBeGreaterThan(0);
    }
    // the far sides of the step's house keep the whole overhang
    expect(wallsUnder([{ a: [0, 0], b: [400, 0], out: [0, -1] }])[0]).toEqual({ a: [0, 12], b: [400, 12], w: OVERHANG_IN });
  });
  it("a gable: its wall stands in too, up to the slopes; two storeys: each house by itself", () => {
    const h = houseOf({ runs: [run("s", [0, 0], [480, 0]), run("n", [0, 336], [480, 336])], downspouts: [] });
    const xs = new Set(of(h, "wall").filter((w) => w.kind === "wall" && !w.run).flatMap((w) => w.pts.map((p) => Math.round(p[0]))));
    expect(xs).toEqual(new Set([12, 468]));
    expect(new Set(of(h, "roof").flatMap((w) => w.pts.map((p) => Math.round(p[0]))))).toEqual(new Set([0, 480]));
    const two = houseOf({ runs: [...ring(SHAPES.box!), ...ring(ft([[8, 8], [32, 8], [32, 22], [8, 22]]), 2, "u")], downspouts: [] });
    expect(wallOf(two, "u0").slice(0, 2)).toEqual([[108, 108, 0], [372, 108, 0]]);
    expect(wallOf(two, "u0")[2]![2]).toBe(2 * STORY_IN - FASCIA_IN);
  });
  it("a line that is no house: its wall stands in, under a strip of the roof; still no roof made up", () => {
    const h = houseOf({ runs: [run("a", [0, 0], [480, 0])], downspouts: [] }), top = STORY_IN + OVERHANG_IN * ROOF_RISE, w = wallOf(h, "a");
    expect(w.map((p) => Math.abs(p[1]))).toEqual([12, 12, 12, 12]);
    expect([w[2]![2], of(h, "eave").length, h.roof]).toEqual([top, 2, false]);
    expect(of(h, "gutter")[0]!.pts.every((p) => p[2] === STORY_IN && Math.sign(p[1]) !== Math.sign(w[0]![1]))).toBe(true);
  });
  it("a downspout: out of the gutter, under the roof's edge, in by an elbow, down the wall by the other; as many elbows as counted", () => {
    for (const story of [1, 2]) for (const n of [0, 1, 2, 3, 4]) {
      const d = { ...ds("d", "w0", 240), elbows: n ? [{ style: "A", qty: n }] : [], offsets: [] } as never, runs = ring(SHAPES.box!, story);
      const h = houseOf({ runs, downspouts: [d] }), pipe = of(h, "ds").map((p) => p.pts), counted = fittingsOf(d, runs[0]!).elbows;
      expect(counted).toBe(n);
      expect(elbows(h), `${n} elbows`).toBe([0, 2, 4, 6, 7][n]); // two pieces each; one past the two at the top — a short jog
      const long = pipe.reduce((m, p) => (p[0]![2] - p[1]![2] > m[0]![2] - m[1]![2] ? p : m));
      // on the wall — or, with no elbow at the top, straight down from the gutter
      expect(long[0]![1]).toBe(counted > 1 ? OVERHANG_IN - 2 : -5);
      expect(long[1]![1]).toBe(long[0]![1]);
      if (counted < 3) continue;
      const slant = of(h, "elbow").map((p) => p.pts).find((p) => p[0]![1] !== p[1]![1])!;
      expect(slant.every((p) => p[2] < story * STORY_IN - FASCIA_IN)).toBe(true); // under the board, seen
      expect(slant[0]![2]).toBeGreaterThan(slant[1]![2]);
    }
  });
  it("a pipe close to a corner stays on its wall", () => {
    for (const at of [0, 3, 477, 480]) {
      const h = houseOf({ runs: ring(SHAPES.box!), downspouts: [ds("d", "w0", at, { elbows: [{ style: "A", qty: 3 }] })] as never }), w = wallOf(h, "w0");
      const xs = of(h, "ds").flatMap((p) => (p.pts[0]![1] === p.pts[1]![1] ? [p.pts[0]![0]] : []));
      expect(xs.length).toBeGreaterThan(0);
      for (const x of xs) expect(x > w[0]![0] && x < w[1]![0], `${at}: ${x}`).toBe(true);
    }
  });
  it("the fifteen houses: every number is a number, the gutters are where they were drawn", () => {
    for (const id of DEMO_HOUSES) {
      const h = houseOf(demoHouseOf(id));
      expect(h.parts.every((p) => p.pts.flat().every(Number.isFinite)), id).toBe(true);
      for (const w of h.parts) if (w.kind === "wall" && w.run) {
        const r = demoHouseOf(id).runs.find((x) => x.id === w.run)!, [a, b] = [w.pts[0]!, w.pts[1]!];
        expect((b[0] - a[0]) * (r.b[0] - r.a[0]) + (b[1] - a[1]) * (r.b[1] - r.a[1]), `${id} ${r.id}`).toBeGreaterThan(0);
      }
    }
  });
});
