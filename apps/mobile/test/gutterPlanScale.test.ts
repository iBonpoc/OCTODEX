/** Spec 83 §5.1 п.3, §7 С2 (#3557, 83-1б-2 C): the two points of the scale on the sheet — drag, limits, too close, the loupe's place. */
import { describe, expect, it } from "vitest";
import { defaultScalePoints, dragScalePoint, loupeAt, moveScalePoint, pointsTooClose, scaleFrom } from "../src/modules/gutters/canvas/planScale";
import { calibrate, type Pt } from "../src/modules/gutters/canvas/underlay";

const SIZE: Pt = [11, 17];

describe("unit:gutterPlanScale — the points", () => {
  it("start apart on the middle line, on the sheet; not too close", () => {
    const pts = defaultScalePoints(SIZE);
    expect(pts[0][1]).toBe(SIZE[1] / 2);
    expect(pointsTooClose(pts)).toBe(false);
  });
  it("a drag is the finger's travel from where the handle stood (no jump), in paper inches at k px/in", () => {
    const pts = defaultScalePoints(SIZE);
    const moved = dragScalePoint(pts, 1, pts[1], 30, -20, 10, SIZE); // 3 in right, 2 in up
    expect(moved[1][0]).toBeCloseTo(pts[1][0] + 3, 9);
    expect(moved[1][1]).toBeCloseTo(pts[1][1] - 2, 9);
    expect(moved[0]).toEqual(pts[0]);
    expect(dragScalePoint(pts, 0, pts[0], 5, 5, 0, SIZE)).toBe(pts);
  });
  it("held on the sheet; a bad number moves nothing", () => {
    const pts = defaultScalePoints(SIZE);
    expect(moveScalePoint(pts, 0, [-4, 99], SIZE)[0]).toEqual([0, 17]);
    expect(moveScalePoint(pts, 0, [Number.NaN, 1], SIZE)).toBe(pts);
  });
  it("too close = no scale (С2: two points on one spot); the scale kept is the calibration's, the length is the person's", () => {
    const close: [Pt, Pt] = [[3, 3], [3.1, 3]];
    expect(pointsTooClose(close)).toBe(true);
    expect(scaleFrom(close, 240)).toBeNull();
    const pts: [Pt, Pt] = [[1, 5], [5, 5]]; // 4 in of paper
    expect(scaleFrom(pts, 0)).toBeNull();
    const s = scaleFrom(pts, 480)!;
    expect(calibrate(s.a, s.b, s.lengthIn)).toBeCloseTo(120, 9); // 120 house-in per paper-in
  });
});

describe("unit:gutterPlanScale — the loupe", () => {
  const frame = { w: 400, h: 500 };
  it("up and left of the handle, off the edge of its 44 zone by 24 (the finger does not cover it)", () => {
    const c = loupeAt([300, 400], frame, 44, 24, 48);
    expect(c).toEqual([300 - (22 + 24 + 48), 400 - (22 + 24 + 48)]);
  });
  it("at the frame's edge — the other side, and never out of the frame", () => {
    const left = loupeAt([30, 400], frame, 44, 24, 48);
    expect(left[0]).toBe(30 + 94);
    const top = loupeAt([300, 20], frame, 44, 24, 48);
    expect(top[1]).toBe(20 + 94);
    const corner = loupeAt([395, 495], { w: 400, h: 500 }, 44, 24, 48);
    expect(corner[0]).toBeLessThanOrEqual(352);
    expect(corner[1]).toBeLessThanOrEqual(452);
  });
});
