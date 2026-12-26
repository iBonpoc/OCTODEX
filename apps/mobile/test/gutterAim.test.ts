/**
 * unit:gutterAim — the two points of the photo's ruler under a finger, and where the loupe stands (#3557, founder 25.12: «поставьте первую точку…
 * поставьте вторую точку»; «увеличительное стекло сбоку пальца»). Before: a picked photo had two points on it at once, and the finger covered them.
 */
import { describe, expect, it } from "vitest";
import { size } from "@octo/design-tokens";
import { aimAt, loupeAt, STROKE_PX } from "../src/modules/gutters/canvas/aim";
import type { P } from "../src/modules/gutters/geometry";

const A: P = [100, 100], B: P = [300, 140];
describe("one finger, one point", () => {
  it("a touch puts the first; a pull moves it — also a long one after a hold", () => {
    expect(aimAt(null, A, A, false, 1)).toEqual({ a: A, b: null });
    expect(aimAt(null, A, [130, 120], false, 1)).toEqual({ a: [130, 120], b: null });
    expect(aimAt(null, A, B, true, 1)).toEqual({ a: B, b: null });
  });
  it("a stroke in one go is both: its start and its lift", () => {
    expect(aimAt(null, A, B, false, 1)).toEqual({ a: A, b: B });
    expect(aimAt(null, A, [A[0] + STROKE_PX, A[1]], false, 1).b).toBeNull();
  });
  it("the first stands: the next touch is the second; on the first — it is put right", () => {
    expect(aimAt(A, [280, 130], B, false, 1)).toEqual({ a: A, b: B });
    expect(aimAt(A, [105, 95], [160, 100], false, 1)).toEqual({ a: [160, 100], b: null });
  });
  it("a stroke that ends on the first point is the line between; no line is ever shorter than a finger", () => {
    expect(aimAt(A, B, [104, 98], false, 1)).toEqual({ a: A, b: B });
    for (const to of [[110, 100], [100, 121], [90, 90]] as P[]) expect(aimAt(A, to, to, false, 1).b).toBeNull();
  });
  it("the distances are the screen's, at any zoom", () => {
    expect(aimAt(null, [0, 0], [50, 0], false, 0.5)).toEqual({ a: [0, 0], b: [50, 0] }); // 100 px
    expect(aimAt(null, [0, 0], [50, 0], false, 1).b).toBeNull(); // 50 px
  });
});

describe("the loupe is never under the finger and never off the screen", () => {
  const R = 60, GAP = 24, Z = size.hitMin;
  for (const [w, h] of [[390, 844], [844, 390], [820, 1180]] as const)
    it(`${w}×${h}`, () => {
      for (let x = 0; x <= w; x += 13) for (let y = 50; y <= h; y += 13) {
        const [cx, cy] = loupeAt([x, y], { w, h, top: 50 }, Z, GAP, R);
        expect(Math.hypot(cx - x, cy - y)).toBeGreaterThanOrEqual(R + Z / 2);
        expect(cx - R >= 0 && cx + R <= w && cy - R >= 50 && cy + R <= h).toBe(true);
      }
    });
  it("up and to the left; at an edge — the other side", () => {
    const f = { w: 390, h: 844 };
    expect(loupeAt([200, 400], f, Z, GAP, R)).toEqual([94, 294]);
    expect(loupeAt([40, 400], f, Z, GAP, R)).toEqual([146, 294]);
    expect(loupeAt([200, 40], f, Z, GAP, R)).toEqual([94, 146]);
  });
});
