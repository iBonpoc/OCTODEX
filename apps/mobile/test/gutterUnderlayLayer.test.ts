/**
 * Spec 83 §5.1 п.4 (#3557, 83-1б-2): where the plan lies on the screen — the photo box → screen in ONE matrix.
 * It must agree with the long way (straighten → photoToCanvas → the canvas's own toScreen) at any point, at any view.
 */
import { describe, expect, it } from "vitest";
import { drawing } from "@octo/design-tokens";
import { apply, photoToCanvas, straighten, type Pt } from "../src/modules/gutters/canvas/underlay";
import { boxCorners, matrix4, planBounds, photoToScreen, underlayOpacityOf, UNDERLAY_BOX } from "../src/modules/gutters/canvas/underlayPlace";
import { toScreen } from "../src/modules/gutters/canvas/scene";

const CORNERS: [Pt, Pt, Pt, Pt] = [[0.12, 0.08], [0.86, 0.14], [0.91, 0.92], [0.06, 0.88]];
const near = (p: Pt, q: Pt, tol = 1e-6) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(tol);
/** a point through a 4×4 column-major matrix of z = 0, with the divide a platform does */
const through = (m: number[], p: Pt): Pt => {
  const w = m[3]! * p[0] + m[7]! * p[1] + m[15]!;
  return [(m[0]! * p[0] + m[4]! * p[1] + m[12]!) / w, (m[1]! * p[0] + m[5]! * p[1] + m[13]!) / w];
};

describe("unit:gutterUnderlayLayer — the plan on the screen", () => {
  const s = straighten(boxCorners(CORNERS), "tabloid", false)!;
  const scale = 12.5; // inches of the house per inch of paper
  const at: Pt = [40, -25];
  const view = { k: 0.8, ox: 130, oy: 410 };

  it("one matrix = the long way (straightened → canvas → screen), a few points of the photo", () => {
    const g = photoToScreen(s.h, scale, at, view);
    const m = matrix4(g);
    for (const n of [[0.5, 0.5], [0.2, 0.3], [0.8, 0.7], [0.12, 0.08], [0.91, 0.92]] as Pt[]) {
      const box: Pt = [n[0] * UNDERLAY_BOX, n[1] * UNDERLAY_BOX];
      const c = photoToCanvas(s, scale, box)!;
      const canvas: Pt = [c[0] + at[0], -c[1] + at[1]]; // the sheet's y runs down, the canvas's up
      near(through(m, box), toScreen(view, canvas), 1e-4);
    }
  });
  it("the sheet's corners land on a rectangle (straight walls stay straight): top-left at `at`", () => {
    const m = matrix4(photoToScreen(s.h, scale, at, view));
    const tl = through(m, boxCorners(CORNERS)[0]);
    near(tl, toScreen(view, at), 1e-4);
    const [w] = s.size;
    near(through(m, boxCorners(CORNERS)[1]), toScreen(view, [at[0] + w * scale, at[1]]), 1e-4);
  });
  it("the pad of a turned canvas shifts it as it shifts the drawing's layer", () => {
    const a = through(matrix4(photoToScreen(s.h, scale, at, view)), [500, 500]);
    const b = through(matrix4(photoToScreen(s.h, scale, at, view, 30)), [500, 500]);
    near(b, [a[0] + 30, a[1] + 30], 1e-4);
  });
  it("zoom by 2 about the screen's origin doubles every distance from it", () => {
    const a = through(matrix4(photoToScreen(s.h, scale, at, view)), [300, 700]);
    const b = through(matrix4(photoToScreen(s.h, scale, at, { k: view.k * 2, ox: view.ox * 2, oy: view.oy * 2 })), [300, 700]);
    near(b, [a[0] * 2, a[1] * 2], 1e-3);
    expect(apply(s.h, boxCorners(CORNERS)[2])).not.toBeNull();
  });
  it("how pale: what the person set, else the theme's default", () => {
    expect(underlayOpacityOf({ opacity: 0.3 }, false)).toBe(0.3);
    expect(underlayOpacityOf({ opacity: undefined }, false)).toBe(drawing.underlayOpacity);
    expect(underlayOpacityOf({ opacity: undefined }, true)).toBe(drawing.underlayOpacityDark);
    expect(underlayOpacityOf({ opacity: 7 }, true)).toBe(drawing.underlayOpacityDark);
    expect([false, true].map((dark) => underlayOpacityOf({ shot: true }, dark))).toEqual([drawing.underlayShot, drawing.underlayShotDark]);
    expect(underlayOpacityOf({ shot: true, opacity: 0.3 }, false)).toBe(0.3);
  });
  it("the plan's sheet on the canvas for the view to take in: its corners, hanging down from `at`; none without a scale", () => {
    const u = { corners: CORNERS, paper: "letter" as const, landscape: false, scale: { a: [1, 1] as Pt, b: [7, 1] as Pt, lengthIn: 240 }, at: [10, 20] as Pt };
    const b = planBounds(u);
    expect(b).toHaveLength(4);
    expect(b[0]).toEqual([10, 20]);
    expect(b[1]![0]).toBeCloseTo(10 + 8.5 * 40, 6); // 40 house-in per paper-in
    expect(b[3]![1]).toBeCloseTo(20 - 11 * 40, 6);
    expect(planBounds({ ...u, scale: null })).toEqual([]);
  });
});
