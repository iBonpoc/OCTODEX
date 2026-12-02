/**
 * Spec 83 (#3557, 83-1): the underlay's math — the sheet straightened (homography), the paper's proportion, the scale from two points.
 * С1 a sheet shot at an angle straightens; С2 a 40′ dimension calibrated → another wall of the same size reads 40′ (±1″).
 */
import { describe, expect, it } from "vitest";
import { apply, calibrate, homography, invert, nearestPaper, photoToCanvas, straighten, type Pt } from "../src/modules/gutters/canvas/underlay";

const close = (p: Pt, q: Pt, tol = 1e-6) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(tol);

/** a Tabloid sheet (11×17) shot at an angle: a made-up camera — a projective squeeze of the true sheet */
const TRUE: [Pt, Pt, Pt, Pt] = [[0, 0], [11, 0], [11, 17], [0, 17]];
const camera = homography(TRUE, [[120, 80], [860, 140], [910, 1240], [60, 1180]])!;
const shot = TRUE.map((p) => apply(camera, p)) as [Pt, Pt, Pt, Pt];

describe("unit:gutterUnderlay — the homography", () => {
  it("takes each corner to its place and back (the inverse)", () => {
    const h = homography(shot, TRUE)!;
    shot.forEach((p, i) => close(apply(h, p), TRUE[i]!));
    const back = invert(h)!;
    TRUE.forEach((p, i) => close(apply(back, p), shot[i]!, 1e-4));
  });
  it("a point inside goes where the sheet has it (the middle of a wall, not the middle of the photo)", () => {
    const h = homography(shot, TRUE)!;
    close(apply(h, apply(camera, [5.5, 8.5])), [5.5, 8.5]);
    close(apply(h, apply(camera, [2, 13])), [2, 13]);
  });
  it("three corners on one line, or two in one place — no map (null), never a wrong one", () => {
    expect(homography([[0, 0], [5, 0], [10, 0], [0, 10]], TRUE)).toBeNull();
    expect(homography([[0, 0], [0, 0], [10, 10], [0, 10]], TRUE)).toBeNull();
  });
});

describe("unit:gutterUnderlay — the paper's proportion (§3 №6)", () => {
  it("a Tabloid shot nearly straight is found Tabloid, portrait", () => {
    const mild = homography(TRUE, [[100, 100], [650, 104], [652, 951], [98, 949]])!;
    expect(nearestPaper(TRUE.map((p) => apply(mild, p)) as [Pt, Pt, Pt, Pt])).toEqual({ paper: "tabloid", landscape: false });
  });
  it("shot at a steep angle the proportion lies (here: A4 for a Tabloid) — so the paper is only offered, the person picks (§3 №6)", () => {
    expect(nearestPaper(shot).paper).not.toBe("tabloid");
    // the person's pick straightens it right all the same
    const s = straighten(shot, "tabloid", false)!;
    close(apply(s.h, apply(camera, [5.5, 8.5])), [5.5, 8.5]);
  });
  it("a Letter turned on its side is Letter, landscape; an ARCH D is ARCH D", () => {
    expect(nearestPaper([[0, 0], [1100, 0], [1100, 850], [0, 850]])).toEqual({ paper: "letter", landscape: true });
    expect(nearestPaper([[0, 0], [240, 0], [240, 360], [0, 360]])).toEqual({ paper: "archD", landscape: false });
  });
  it("straighten: the corners go to the paper's rectangle in inches of paper", () => {
    const s = straighten(shot, "tabloid", false)!;
    expect(s.size).toEqual([11, 17]);
    close(apply(s.h, shot[2]), [11, 17]);
    const turned = straighten(shot, "tabloid", true)!;
    expect(turned.size).toEqual([17, 11]);
  });
});

describe("unit:gutterUnderlay — the scale (С2)", () => {
  it("a 40′ dimension 2.5″ long on paper → 192 inches of the house per inch; another wall of the same size reads 40′ ±1″", () => {
    const s = straighten(shot, "tabloid", false)!;
    // the plan's dimension line on paper from (1, 2) to (3.5, 2): 2.5″ of paper = 40′ of house (1/16″ = 1′ — a scale of 192)
    const a = apply(s.h, apply(camera, [1, 2]));
    const b = apply(s.h, apply(camera, [3.5, 2]));
    const scale = calibrate(a, b, 480)!;
    expect(scale).toBeCloseTo(192, 6);
    // another wall of the same 40′, upright on paper from (8, 4) to (8, 6.5): through the photo and back — 480″ ±1″
    const p = photoToCanvas(s.h, scale, apply(camera, [8, 4]));
    const q = photoToCanvas(s.h, scale, apply(camera, [8, 6.5]));
    expect(Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - 480)).toBeLessThan(1);
  });
  it("two points in one place, too close, or a length of 0 / not a number — no scale (the window asks again)", () => {
    expect(calibrate([1, 1], [1, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [1.1, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [3, 1], 0)).toBeNull();
    expect(calibrate([1, 1], [3, 1], Number.NaN)).toBeNull();
    expect(calibrate([1, 1], [1.25, 1], 12)).toBe(48);
  });
});
