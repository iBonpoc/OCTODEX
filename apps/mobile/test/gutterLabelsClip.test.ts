/** #1681: the part of a gutter on the screen — its word stands by what is seen (canvas/signLabels.ts). */
import { describe, expect, it } from "vitest";
import { clipSegment } from "../src/modules/gutters/canvas/labels";

describe("clipSegment: the part of a segment inside a box", () => {
  const box = { x0: 0, y0: 0, x1: 100, y1: 50 };
  it("inside — the same; across — its ends on the edges; past — none", () => {
    expect(clipSegment([10, 10], [90, 40], box)).toEqual([[10, 10], [90, 40]]);
    expect(clipSegment([-100, 25], [200, 25], box)).toEqual([[0, 25], [100, 25]]);
    expect(clipSegment([50, -100], [50, 100], box)).toEqual([[50, 0], [50, 50]]);
    expect(clipSegment([-10, -10], [-1, 60], box)).toBeNull();
    expect(clipSegment([0, 80], [100, 80], box)).toBeNull();
  });
  it("a point inside and outside; a segment that touches a corner only", () => {
    expect(clipSegment([5, 5], [5, 5], box)).toEqual([[5, 5], [5, 5]]);
    expect(clipSegment([500, 5], [500, 5], box)).toBeNull();
    expect(clipSegment([-50, 50], [0, 100], { x0: 0, y0: 0, x1: 100, y1: 100 })).toEqual([[0, 100], [0, 100]]);
  });
  it("a broken point (NaN, Infinity) — none, as before: it never gave a cell", () => {
    expect(clipSegment([NaN, 0], [10, 10], box)).toBeNull();
    expect(clipSegment([0, 0], [Infinity, 10], box)).toBeNull();
  });
});
