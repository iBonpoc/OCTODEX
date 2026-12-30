/**
 * #1275 (founder 12.11): the canvas writes a corner as «135°» alone — small, by its sign (#5521: a right one only while it is held) — and a
 * gutter's length stands OUTSIDE from the house; «· эт N» only when the drawing has more than one storey. The cut of a piece is half the turn.
 */
import { describe, expect, it } from "vitest";
import { buildScene } from "../src/modules/gutters/canvas/scene";
import { fitView } from "../src/modules/gutters/canvas/scene";
import { overlaps } from "../src/modules/gutters/canvas/labels";
import { font } from "@octo/design-tokens";
import { cornerCut, cutAngleDeg, findCorners, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, houseSide?: "L" | "R"): DrawnRun => ({ id, a, b, attrs: { ...attrs }, ...(houseSide ? { houseSide } : {}) });
// fontSize — the length labels' size in the app (SvgPainter LABEL_FONT = font.size.caption), not a number of its own
const opts = (view: ReturnType<typeof fitView>) => ({ view, viewport: { w: 390, h: 700 }, fontSize: font.size.caption, padX: 4, dsText: (n: number) => `DS ${n}`, storyText: (n: number) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k: string, _s: boolean, deg: number) => `${deg}°` });
// an L: a runs 0,0 → 300,0; b runs 300,0 → 300,200 (a right-angle turn: the walls make 90°)
const L: Drawing = { runs: [run("a", [0, 0], [300, 0]), run("b", [300, 0], [300, 200])], downspouts: [] };
// a wide margin: the room on both sides of every gutter is free (a label is kept inside the screen — at the very edge the other side wins)
const scene = (d: Drawing = L) => buildScene(d, opts(fitView(d.runs.flatMap((r) => [r.a, r.b]), { w: 390, h: 700 }, 120)));

describe("a corner is written as its degrees alone (#1275)", () => {
  it("a held corner's label has no word, only «90°», and stands on the angle's own side, off its ring", () => {
    const s = buildScene(L, { ...opts(fitView(L.runs.flatMap((r) => [r.a, r.b]), { w: 390, h: 700 }, 120)), pickedCorner: findCorners(L)[0]!.id });
    const k = s.corners[0]!, lab = s.labels.find((l) => l.kind === "corner")!;
    expect(lab.text).toBe("90°");
    const dx = lab.x - k.at[0], dy = lab.y - k.at[1];
    expect(Math.hypot(dx, dy)).toBeGreaterThan(16);
    // into the L: to the left and up (the gutters go left and up from the joint) — or its mirror outside, never over a gutter
    expect(Math.abs(dx)).toBeGreaterThan(8);
    expect(Math.abs(dy)).toBeGreaterThan(8);
  });
  it("the angle is between the walls: 180° − the turn (a right turn: 90°; a 45° turn: 135°)", () => {
    expect(cornerCut(L, findCorners(L)[0]!).angleDeg).toBe(90);
    const V: Drawing = { runs: [run("a", [0, 0], [300, 0]), run("b", [300, 0], [300 + 212, 212])], downspouts: [] }; // turns 45°
    const t = findCorners(V)[0]!;
    expect(cornerCut(V, t).angleDeg).toBe(135);
    expect(buildScene(V, { ...opts({ k: 0.7, ox: 20, oy: 400 }), viewport: { w: 700, h: 700 } }).labels.find((l) => l.kind === "corner")!.text).toBe("135°");
  });
});

describe("the cut of a piece at a corner is half the turn (#1275)", () => {
  it("(180° − the angle between the walls) / 2 — measured from what `cornerCut` says: 45° for a right angle, 22.5° for 135°", () => {
    const turn = (d: Drawing) => findCorners(d)[0]!.turnDeg;
    const V: Drawing = { runs: [run("a", [0, 0], [300, 0]), run("b", [300, 0], [300 + 212, 212])], downspouts: [] };
    for (const d of [L, V]) expect(cutAngleDeg(turn(d))).toBeCloseTo((180 - cornerCut(d, findCorners(d)[0]!).angleDeg) / 2, 9);
    expect(cutAngleDeg(turn(L))).toBe(45);
    expect(cutAngleDeg(turn(V))).toBe(22.5);
  });
});

describe("a gutter's length stands outside from the house (#1275)", () => {
  it("buildScene: the length label is on the side of the face line (away from the house), not on the house's", () => {
    // the face runs 8 px to the side away from the house (the scene's own face offset)
    const s = scene();
    for (const r of s.runs) {
      const lab = s.labels.find((l) => l.id === `len:${r.id}`)!;
      const mid: P = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2];
      const toFace: P = [r.face[0][0] - r.a[0], r.face[0][1] - r.a[1]];
      expect((lab.x - mid[0]) * toFace[0] + (lab.y - mid[1]) * toFace[1]).toBeGreaterThan(0);
    }
  });
});

describe("«· эт N» only with more than one storey (#1275)", () => {
  const two: Drawing = { runs: [run("a", [0, 0], [300, 0]), { ...run("b", [0, 300], [300, 300]), attrs: { ...attrs, story: 2 } }], downspouts: [] };
  const lens = (d: Drawing) => buildScene(d, { ...opts(fitView(d.runs.flatMap((r) => [r.a, r.b]), { w: 390, h: 700 }, 24)), lenWithStory: true }).labels.filter((l) => l.kind === "len").map((l) => l.text);
  it("one storey: the length alone", () => {
    expect(lens(L).every((t) => !t.includes("эт"))).toBe(true);
  });
  it("two storeys: the storey only from the 2nd up — «эт 1» is never written (the founder 24.12, #5149)", () => {
    expect([...lens(two).map((t) => /эт \d/.exec(t)?.[0] ?? "")].sort()).toEqual(["", "эт 2"]);
  });
});

describe("the degrees and the lengths never lie on each other, and the degrees are not lost (#1352 review)", () => {
  /** two runs from a joint at (300, 0): `a` runs from the left, `b` leaves at `turnDeg` (left turn); an interior angle of 180 − turn */
  const wedge = (turnDeg: number, bLen = 220, houseSide?: "L" | "R"): Drawing => {
    const t = (turnDeg * Math.PI) / 180;
    return { runs: [run("a", [0, 0], [300, 0], houseSide), run("b", [300, 0], [300 + bLen * Math.cos(t), bLen * Math.sin(t)], houseSide)], downspouts: [] };
  };
  const view = (d: Drawing) => fitView(d.runs.flatMap((r) => [r.a, r.b]), { w: 390, h: 700 }, 100);
  const sceneOf = (d: Drawing) => buildScene(d, { ...opts(view(d)), lenWithStory: true, pickedCorner: findCorners(d)[0]!.id });
  const apart = (ls: { x: number; y: number; w: number; h: number }[]) => {
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
      const bx = (l: (typeof ls)[0]) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
      if (overlaps(bx(ls[i]!), bx(ls[j]!))) return false;
    }
    return true;
  };

  it.each([30, 60, 90, 135, 150])("a wedge with a %d° interior angle: the degrees are there, the labels are apart", (_i) => {
    const turn = 180 - _i; // the interior angle `_i`
    const s = sceneOf(wedge(turn));
    const corner = s.labels.find((l) => l.kind === "corner");
    expect(corner, `the degrees of ${_i}° are not lost`).toBeDefined();
    expect(corner!.text).toBe(`${_i}°`);
    expect(apart(s.labels)).toBe(true);
  });
  it("a sharp wedge (30°): the degrees' box does not lie over either gutter's line", () => {
    const s = sceneOf(wedge(150));
    const c = s.labels.find((l) => l.kind === "corner")!;
    const bx = { x0: c.x - c.w / 2, y0: c.y - c.h / 2, x1: c.x + c.w / 2, y1: c.y + c.h / 2 };
    const hits = (a: [number, number], b: [number, number]) => {
      const n = 60;
      for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n; if (x > bx.x0 && x < bx.x1 && y > bx.y0 && y < bx.y1) return true; }
      return false;
    };
    for (const r of s.runs) expect(hits(r.a, r.b), `the gutter ${r.id}`).toBe(false);
  });
  it("a very short gutter: the degrees are there, apart from its length", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [300, 0]), run("b", [300, 0], [300, 14])], downspouts: [] };
    const s = sceneOf(d);
    expect(s.labels.find((l) => l.kind === "corner")).toBeDefined();
    expect(apart(s.labels)).toBe(true);
  });
  it.each(["L", "R"] as const)("the house on the %s: the face side and the bisector may meet — still apart, the degrees there", (side) => {
    const s = sceneOf(wedge(90, 220, side));
    expect(s.labels.find((l) => l.kind === "corner")).toBeDefined();
    expect(apart(s.labels)).toBe(true);
  });
  it("the corner's word is small: from `font.size.micro`, not the length labels' size", () => {
    const s = sceneOf(wedge(90));
    const c = s.labels.find((l) => l.kind === "corner")!;
    const len = s.labels.find((l) => l.kind === "len")!;
    expect(c.fs).toBe(font.size.micro);
    expect(c.fs).toBeLessThan(len.fs); expect(c.h).toBeLessThanOrEqual(len.h); // (no plate is lower than a rounded square's 16, #5521)
  });
});
