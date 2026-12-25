/**
 * #5149 п.6 (audit 23.12): a new length in a closed house keeps its corners square. Was: one joined corner moved — 90° became 63° and 117°,
 * and the wall next to it was drawn longer than its own label.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { setLength } from "../src/modules/gutters/canvas/edit";
import { lengthGap, squareLength } from "../src/modules/gutters/canvas/squareLength";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { drawnLengthIn, runLengthIn, toMeasurement, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const ft = (n: number) => n * 12;
const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, lengthIn?: number, story = 1): DrawnRun => ({ id, a, b, ...(lengthIn === undefined ? {} : { lengthIn }), attrs: { ...attrs, story } });
const ring = (c: P[], taped: Record<string, number> = {}): Drawing => ({ runs: c.map((p, i) => run(`w${i}`, p, c[(i + 1) % c.length]!, taped[`w${i}`])), downspouts: [] });
const box = (taped: Record<string, number> = {}) => ring([[0, 0], [ft(34), 0], [ft(34), ft(22)], [0, ft(22)]], taped);
const lens = (d: Drawing) => d.runs.map((r) => Math.round(runLengthIn(r)));
const drawn = (d: Drawing) => d.runs.map((r) => Math.round(drawnLengthIn(r)));
/** every wall meets the next one, square */
const square = (d: Drawing) => d.runs.every((r, i) => {
  const o = d.runs[(i + 1) % d.runs.length]!;
  const u = [r.b[0] - r.a[0], r.b[1] - r.a[1]], v = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
  return Math.hypot(r.b[0] - o.a[0], r.b[1] - o.a[1]) < 0.01 && Math.abs(u[0]! * v[0]! + u[1]! * v[1]!) / (Math.hypot(...u) * Math.hypot(...v)) < 0.01;
});

describe("unit:gutterSquareLength — a closed house keeps its corners", () => {
  it("С1: 34′ × 22′, one wall measured 45′ → 45′ × 22′: the wall opposite with it, the others as they were", () => {
    for (const i of [0, 2]) {
      const d = setLength(box(), `w${i}`, ft(45));
      expect(square(d)).toBe(true);
      expect(lens(d)).toEqual([ft(45), ft(22), ft(45), ft(22)]);
      expect(drawn(d)).toEqual(lens(d));
      expect(lengthGap(d, `w${i}`)).toBeNull();
    }
  });
  it("made shorter, and the other way round — the same", () => {
    expect(lens(setLength(box(), "w1", ft(10)))).toEqual([ft(34), ft(10), ft(34), ft(10)]);
    const back: Drawing = { ...box(), runs: box().runs.map((r) => ({ ...r, a: r.b, b: r.a })) };
    const d = setLength(back, "w0", ft(45));
    expect(lens(d)).toEqual([ft(45), ft(22), ft(45), ft(22)]);
    expect(drawn(d)).toEqual(lens(d));
  });
  it("turned by 30° (the house on a plan is seldom straight)", () => {
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const t = (p: P): P => [Math.round(p[0] * c - p[1] * s), Math.round(p[0] * s + p[1] * c)];
    const d = setLength(ring([[0, 0], [ft(34), 0], [ft(34), ft(22)], [0, ft(22)]].map((p) => t(p as P))), "w0", ft(45));
    expect(square(d)).toBe(true);
    [ft(45), ft(22), ft(45), ft(22)].forEach((n, i) => expect(Math.abs(drawn(d)[i]! - n)).toBeLessThanOrEqual(1));
  });
  it("an L-shaped house: only the wall opposite changes, the step keeps its size; all square", () => {
    const L = ring([[0, 0], [ft(40), 0], [ft(40), ft(20)], [ft(20), ft(20)], [ft(20), ft(32)], [0, ft(32)]]);
    const d = setLength(L, "w0", ft(46));
    expect(square(d)).toBe(true);
    expect(drawn(d)).toEqual([46, 20, 26, 12, 20, 32].map(ft));
  });
  it("a wall of two pieces joined straight is one wall", () => {
    const d = setLength(ring([[0, 0], [ft(20), 0], [ft(34), 0], [ft(34), ft(22)], [0, ft(22)]]), "w0", ft(25));
    expect(drawn(d)).toEqual([25, 14, 22, 39, 22].map(ft));
  });
  it("a downspout is not left in the air: on both changed walls it scales with the wall, on the others it stays", () => {
    const d0: Drawing = { ...box(), downspouts: [["a", "w0", ft(17)], ["b", "w2", ft(34)], ["c", "w1", 36]].map(([id, runId, atIn]) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn }) as never) };
    expect(setLength(d0, "w0", ft(45)).downspouts.map((s) => s.atIn)).toEqual([ft(22.5), ft(45), 36]);
  });
  it("another storey over it is not moved", () => {
    const two: Drawing = { runs: [...box().runs, ...box().runs.map((r) => ({ ...r, id: `u${r.id}`, attrs: { ...r.attrs, story: 2 } }))], downspouts: [] };
    const d = setLength(two, "w0", ft(45));
    expect(d.runs.slice(4)).toEqual(two.runs.slice(4));
  });
});

describe("unit:gutterSquareLength — «Не сходится»: a measured wall is not changed in silence", () => {
  it("С2: opposite is measured 34′, this one typed 36′ 3″: the number is kept, the drawing stays square, the gap is 2′ 3″", () => {
    const d0 = box({ w2: ft(34) });
    const d = setLength(d0, "w0", ft(36) + 3);
    expect(square(d)).toBe(true);
    expect(drawn(d)).toEqual(drawn(d0));
    expect(lens(d)).toEqual([ft(36) + 3, ft(22), ft(34), ft(22)]);
    expect(lengthGap(d, "w0")).toMatchObject({ gapIn: 27, other: { id: "w2" } });
    expect(lengthGap(d, "w2")).toMatchObject({ gapIn: 27, other: { id: "w0" } });
    expect(lengthGap(d, "w1")).toBeNull();
    // the choice «change the other too»: closed, square, both numbers the new one
    const both = squareLength(d, "w0", ft(36) + 3, true)!;
    expect(square(both)).toBe(true);
    expect(lens(both)).toEqual([ft(36) + 3, ft(22), ft(36) + 3, ft(22)]);
    expect(drawn(both)).toEqual(lens(both));
    expect(lengthGap(both, "w0")).toBeNull();
  });
  it("an L where one of the two walls opposite is measured: the other one takes it, no question", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(20)], [ft(20), ft(20)], [ft(20), ft(32)], [0, ft(32)]];
    const d = setLength(ring(c, { w2: ft(20) }), "w0", ft(46));
    expect(square(d)).toBe(true);
    expect(drawn(d)).toEqual([46, 20, 20, 12, 26, 32].map(ft));
    expect(lengthGap(d, "w0")).toBeNull();
  });
  it("a wall that would go to nothing: the number is kept, the drawing is not broken", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(20)], [ft(20), ft(20)], [ft(20), ft(32)], [0, ft(32)]];
    const d0 = ring(c);
    const d = setLength(d0, "w0", ft(15));
    expect(drawn(d)).toEqual(drawn(d0));
    expect(lengthGap(d, "w0")!.gapIn).toBe(ft(25));
  });
  it("an L: the first wall opposite is too short for it, the other is not and nobody measured it — it takes the change, no question", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(30)], [ft(30), ft(30)], [ft(30), ft(20)], [0, ft(20)]];
    const d = setLength(ring(c), "w0", ft(18));
    expect(square(d)).toBe(true);
    expect(drawn(d)).toEqual([18, 30, 10, 10, 8, 20].map(ft));
    expect(lengthGap(d, "w0")).toBeNull();
  });
  it("sixteenths of the tape are not a gap", () => {
    expect(lengthGap(setLength(box(), "w0", 500.1875), "w0")).toBeNull();
  });
});

describe("unit:gutterSquareLength — the others as before", () => {
  it("С3: an open line: what hangs on its end moves whole; a slanted closed one: the joined ends only", () => {
    const open: Drawing = { runs: box().runs.slice(0, 3), downspouts: [] };
    const d = setLength(open, "w0", ft(45));
    expect(drawn(d)).toEqual([ft(45), ft(22), ft(34)]);
    expect(lengthGap(d, "w0")).toBeNull();
    const slanted = ring([[0, 0], [ft(30), 0], [ft(20), ft(20)]]);
    const s = setLength(slanted, "w0", ft(35));
    expect(s.runs.map((r) => [r.a, r.b])).toEqual([[[0, 0], [ft(35), 0]], [[ft(35), 0], [ft(20), ft(20)]], [[ft(20), ft(20)], [0, 0]]]);
    expect(lengthGap(s, "w0")).toBeNull();
  });
  it("С4: a saved drawing is not changed by being opened: only `setLength` moves walls; an estimate counts the typed numbers", () => {
    const d = box({ w0: ft(36), w2: ft(34) });
    const was = JSON.stringify(d);
    const parts = computeGutterParts(toMeasurement(d));
    lengthGap(d, "w0");
    expect(JSON.stringify(d)).toBe(was);
    expect(computeGutterParts(toMeasurement(d))).toEqual(parts);
  });
});
