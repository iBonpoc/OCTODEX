/**
 * unit:gutterAim — the red line between the two points of the photo's ruler, and where the loupe stands beside a finger (#3557, founder 25.12: «увеличительное стекло
 * сбоку пальца»). The points are put by the aim that stands still (#5523, вопрос 50): e2e 55236.
 */
import { describe, expect, it } from "vitest";
import { drawing, size } from "@octo/design-tokens";
import { aimLine, loupeAt } from "../src/modules/gutters/canvas/aim";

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

describe("the red line between two aims (founder 26.12.2026)", () => {
  const nums = (d: string | null) => d!.match(/-?[\d.]+/g)!.map(Number);
  it("runs from ring to ring: the measured points stay open", () => {
    expect(nums(aimLine([100, 50], [300, 50]))).toEqual([100 + drawing.sight / 2, 50, 300 - drawing.sight / 2, 50]);
    const [x0, y0, x1, y1] = nums(aimLine([0, 0], [-60, 80])) as [number, number, number, number];
    expect(Math.hypot(x0, y0)).toBeCloseTo(drawing.sight / 2, 6);
    expect(Math.hypot(x1 + 60, y1 - 80)).toBeCloseTo(drawing.sight / 2, 6);
  });
  it("the rings meet, or both points in one place: no line", () => {
    expect(aimLine([0, 0], [drawing.sight, 0])).toBeNull();
    expect(aimLine([5, 5], [5, 5])).toBeNull();
  });
  it("a dot at one end, the sight at the other: each keeps its own place open", () => {
    expect(nums(aimLine([0, 0], [100, 0], drawing.sightDot, drawing.sight / 2))).toEqual([drawing.sightDot, 0, 100 - drawing.sight / 2, 0]);
  });
});
