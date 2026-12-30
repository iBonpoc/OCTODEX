/**
 * #5521 (the founder 28.12: «значки сильно большие… всё спутывается, получается пятно»; the mock-up approved whole): the signs of the drawing are small, tell a part by
 * its shape, and NOTHING lies on anything — no word on a word, a sign or a line — at any of four scales. The drawing's data, the parts and the money are not touched.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { drawingPrint as DP, drawSign as S } from "@octo/design-tokens";
import { overlaps, segmentHitsBox, type Box } from "../src/modules/gutters/canvas/labels";
import { toScreen, type Scene, type View } from "../src/modules/gutters/canvas/scene";
import { boxOf as signBox } from "../src/modules/gutters/canvas/signShapes";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { blueprint, sheetPage } from "../src/modules/gutters/view/blueprint";
import { pagesProblem, type DocPrim } from "../src/features/docPages";
import { tFor } from "../src/i18n/translate";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { SIGNS_HOUSE } from "./fixtures/gutterSignsHouse";
import { boxOf, fitOf, sceneOf } from "./fixtures/gutterCanvasView";

const PHONE = { w: 390, h: 844 }, DESK = { w: 1280, h: 900 };
/** px to a foot: the whole house, a wing, a wall, a corner */
const SCALES = [6, 12, 20, 34];
/** the views that walk over the whole house at a scale, screen by screen */
const walk = (d: Drawing, z: number, s = PHONE): View[] => {
  const k = z / 12, xs = d.runs.flatMap((r) => [r.a[0], r.b[0]]), ys = d.runs.flatMap((r) => [r.a[1], r.b[1]]), out: View[] = [], [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let x = x0; x <= x1; x += s.w / k) for (let y = y0; y <= y1; y += (s.h - 250) / k) out.push({ k, ox: 40 - x * k, oy: s.h - 190 + y * k });
  return out;
};
const pad = (b: Box, g: number): Box => ({ x0: b.x0 - g, y0: b.y0 - g, x1: b.x1 + g, y1: b.y1 + g });
/** every pair that lies on one another: a word on a word, on a sign, on a gutter; a sign on another part's sign */
function clashes(s: Scene): string[] {
  const out: string[] = [], words = s.labels.map((l) => ({ id: l.id, b: boxOf(l) })), g = s.signs;
  const marks = [
    ...g.ds.filter((x) => !x.hidden).map((x) => ({ id: x.id, b: { x0: x.at[0] - x.size / 2, y0: x.at[1] - x.size / 2, x1: x.at[0] + x.size / 2, y1: x.at[1] + x.size / 2 } })),
    ...g.corners.flatMap((c) => [...(c.mark ? [{ id: c.id, b: signBox(c.mark) }] : []), ...(c.shield ? [{ id: `splash:${c.id}`, b: signBox(c.shield.q) }] : [])]),
    ...g.caps.map((c) => ({ id: c.id, b: signBox(c.bar) })), ...g.handles.map((h) => ({ id: `handle:${h.runId}:${h.end}`, b: { x0: h.at[0] - 8, y0: h.at[1] - 8, x1: h.at[0] + 8, y1: h.at[1] + 8 } })),
  ];
  words.forEach((p, i) => {
    for (const q of words.slice(i + 1)) if (overlaps(p.b, q.b)) out.push(`${p.id} × ${q.id}`);
    for (const m of marks) if (overlaps(p.b, m.b)) out.push(`${p.id} × ${m.id}`);
    for (const r of g.runs) if (segmentHitsBox([r.a[0], r.a[1]], [r.b[0], r.b[1]], pad(p.b, -1))) out.push(`${p.id} × ${r.id}`);
  });
  const ds = marks.slice(0, g.ds.filter((x) => !x.hidden).length);
  for (const m of ds) for (const q of marks.slice(ds.length)) if (overlaps(m.b, q.b)) out.push(`${m.id} × ${q.id}`);
  return out;
}

describe("nothing lies on anything (#5521)", () => {
  it.each(SCALES)("the house of the mock-up, %d px to a foot: 0", (z) => {
    for (const s of [PHONE, DESK]) for (const v of walk(SIGNS_HOUSE, z, s)) expect(clashes(sceneOf(SIGNS_HOUSE, v, s)), `${s.w} ${v.ox} ${v.oy}`).toEqual([]);
  });
  it.each(SCALES)("15 houses, %d px to a foot: 0", (z) => {
    for (const h of DEMO_HOUSES) { const d = demoHouseOf(h); for (const v of walk(d, z)) expect(clashes(sceneOf(d, v, PHONE)), `${h} ${v.ox} ${v.oy}`).toEqual([]); }
  });
  it("a turned screen: the same", () => {
    for (const deg of [30, 90, 200]) for (const z of SCALES) for (const v of walk(SIGNS_HOUSE, z)) {
      const th = (deg * Math.PI) / 180, s = sceneOf(SIGNS_HOUSE, v, PHONE, { turn: th }), c = Math.cos(th), n = Math.sin(th), cx = PHONE.w / 2, cy = PHONE.h / 2;
      const out = s.labels.map((l) => ({ ...l, x: cx + c * (l.x - cx) - n * (l.y - cy), y: cy + n * (l.x - cx) + c * (l.y - cy) })); // (the words' centres come in the layer's frame, the signs — in the screen's)
      expect(clashes({ ...s, labels: out }), `${deg}° ${z}`).toEqual([]);
    }
  });
});

describe("the signs", () => {
  const at = (z: number, x: number, y: number, more = {}) => sceneOf(SIGNS_HOUSE, { k: z / 12, ox: 195 - x * z, oy: 420 + y * z }, PHONE, more);
  it("a downspout is small and says what it is by the zoom: 7 px far, 14 near, never larger than its wall", () => {
    expect(at(4, 30, 15).signs.ds.every((x) => x.size <= S.ds[0] && x.size >= S.dsMin)).toBe(true);
    expect(at(34, 26, 0).signs.ds.find((x) => x.id === "d2")!.size).toBe(S.ds[1]);
    for (const z of SCALES) for (const x of at(z, 26, 0).signs.ds) expect(x.size).toBeLessThanOrEqual(Math.max(S.dsMin, x.run.L));
  });
  it("two downspouts nearer than a finger tells apart — one frame, «2 DS»; near — each its own", () => {
    const far = at(6, 36, 18), g = far.signs.groups.find((x) => x.of.length > 1)!;
    expect(g.of.map((x) => x.id).sort()).toEqual(["d4", "d5"]);
    expect(far.labels.find((l) => l.id === g.id)?.text).toBe("2 DS");
    expect(at(20, 31, 27).labels.filter((l) => /^ds:d[45]$/.test(l.id)).map((l) => l.text).sort()).toEqual(["D4 · 10′", "D5 · 10′"]);
  });
  it("the guard is a mesh on the face's side, the old gutter a thin line with crosses beside the new one, the inside corner has its shield", () => {
    const s = at(14, 60, 8), f = s.signs.runs.find((r) => r.id === "g1")!, o = s.signs.runs.find((r) => r.id === "g2")!;
    for (const [p] of f.mesh!.ties) expect((p![0] - f.a[0]) * f.n[0] + (p![1] - f.a[1]) * f.n[1]).toBeGreaterThanOrEqual(-0.01);
    expect(o.gone!.crosses.length).toBeGreaterThan(3);
    const [p] = o.gone!.line; expect((p![0] - o.a[0]) * o.n[0] + (p![1] - o.a[1]) * o.n[1]).toBeGreaterThan(4);
    expect(at(14, 26, 0).signs.corners.filter((c) => c.shield).map((c) => c.src.kind)).toEqual(expect.arrayContaining(["in"]));
    for (const c of s.signs.corners) expect(!!c.shield && c.src.kind === "out").toBe(false);
  });
  it("the house's band lies on the house's side: the other side of a gutter is its face", () => {
    const s = at(8, 36, 18);
    for (const r of s.signs.runs) { const m = r.band.reduce((q, p) => [q[0] + p[0] / 4, q[1] + p[1] / 4], [0, 0]), c = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]; expect((m[0]! - c[0]!) * r.n[0] + (m[1]! - c[1]!) * r.n[1], r.id).toBeLessThan(0); }
  });
  it("a gutter without a downspout is told only when the drawing has some already, and never one that hangs on a corner of another", () => {
    expect(at(6, 36, 18).signs.warns.map((w) => w.id)).toEqual(["g2"]);
    expect(sceneOf({ ...SIGNS_HOUSE, downspouts: [] }, { k: 0.5, ox: 20, oy: 400 }, PHONE).signs.warns).toEqual([]);
  });
  it("a word keeps its place while it is clean: a few px of a finger do not make it jump", () => {
    const v = { k: 1, ox: 40, oy: 600 }, a = sceneOf(SIGNS_HOUSE, v, DESK), b = sceneOf(SIGNS_HOUSE, { ...v, ox: 43, oy: 598 }, DESK, { kept: a.kept });
    for (const l of b.labels) { const was = a.labels.find((x) => x.id === l.id); if (was && was.text === l.text) expect(Math.hypot(l.x - was.x - 3, l.y - was.y + 2), l.id).toBeLessThan(1); }
  });
});

describe("on paper: the same signs in black", () => {
  type L = Extract<DocPrim, { t: "l" }>;
  const lines = (d: Drawing, sw: number) => blueprint(d, tFor("en"), { rough: false, rules: {} }).items.filter((p): p is L => p.t === "l" && p.sw === sw);
  const one = (attrs: object, more: object = {}): Drawing => ({ runs: [{ ...SIGNS_HOUSE.runs[0]!, attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, ...attrs }, ...more } as never], downspouts: [] });
  it("slant strokes on the house's side; a guard and the old gutter add theirs; what only comes off has no thick line", () => {
    const plain = lines(one({}), DP.signW).length;
    expect(plain).toBeGreaterThan(10);
    expect(lines(one({ guardsIn: 26 * 12 }), DP.signW).length).toBeGreaterThan(plain + 20);
    expect(lines(one({ tearOff: true }), DP.signW).length).toBe(plain + 1);
    expect(lines(one({ install: false }), DP.runW)).toHaveLength(0);
    expect(lines(one({ tearOff: true }), DP.runW)).toHaveLength(1);
  });
  it("a page of the largest house takes no more than the server does", () => {
    const wide: Drawing = { runs: Array.from({ length: 60 }, (_, i) => ({ ...SIGNS_HOUSE.runs[0]!, id: `r${i}`, a: [0, i * 300], b: [2400, i * 300], attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, guardsIn: 2400, tearOff: true } } as never)), downspouts: [] };
    for (const d of [SIGNS_HOUSE, wide]) expect(pagesProblem([sheetPage("gutters:x", "x", blueprint(d, tFor("en"), { rough: false, rules: {} }))])).toBeNull();
  });
});

describe("only the picture: the drawing, the parts and the money are as they were", () => {
  it("the scene and the paper write nothing into the drawing", () => {
    for (const d0 of [SIGNS_HOUSE, ...DEMO_HOUSES.map(demoHouseOf)]) {
      const d = structuredClone(d0) as Drawing, was = JSON.stringify(d), parts = JSON.stringify(computeGutterParts(toMeasurement(d, { method: "cut" } as never)).parts);
      for (const s of [PHONE, DESK]) sceneOf(d, fitOf(d, s), s, { selected: d.runs[0]!.id });
      blueprint(d, tFor("en"), { rough: false });
      expect(JSON.stringify(d)).toBe(was);
      expect(JSON.stringify(computeGutterParts(toMeasurement(d, { method: "cut" } as never)).parts)).toBe(parts);
    }
  });
  it("the marks stand where the downspouts are: the picture moves nothing", () => {
    for (const z of SCALES) { const v = { k: z / 12, ox: 100, oy: 500 }, s = sceneOf(SIGNS_HOUSE, v, PHONE); for (const x of s.signs.ds) { const r = SIGNS_HOUSE.runs.find((q) => q.id === x.run.id)!, t = SIGNS_HOUSE.downspouts.find((q) => q.id === x.id)!.atIn / Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), p = toScreen(v, [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t]); expect(x.at[0]).toBeCloseTo(p[0], 6); expect(x.at[1]).toBeCloseTo(p[1], 6); } }
  });
});
