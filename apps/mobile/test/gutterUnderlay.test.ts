/**
 * Spec 83 (#3557, 83-1): the underlay's math — the sheet straightened (homography), the paper's proportion, the scale from two points.
 * С1 a sheet shot at an angle straightens; С2 a 40′ dimension calibrated → another wall of the same size reads 40′ (±1″);
 * С7 the person turns the sheet (portrait ↔ landscape), not the guess; С8 corners crossed or mirrored — no sheet, no wrong number.
 */
import { describe, expect, it } from "vitest";
import { apply as apply0, calibrate, homography, invert, nearestPaper, photoToCanvas, quadTurn, straighten, weightAt, type H, type Pt } from "../src/modules/gutters/canvas/underlay";

const close = (p: Pt, q: Pt, tol = 1e-6) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(tol);
/** a point known to be on the sheet's side */
const apply = (h: H, p: Pt): Pt => apply0(h, p)!;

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
    expect(nearestPaper(TRUE.map((p) => apply(mild, p)) as [Pt, Pt, Pt, Pt])).toMatchObject({ paper: "tabloid", landscape: false });
  });
  it("shot at a steep angle the proportion lies (here: A4 for a Tabloid) — so the paper is only offered, the person picks (§3 №6)", () => {
    expect(nearestPaper(shot)!.paper).not.toBe("tabloid");
    // the person's pick straightens it right all the same
    const s = straighten(shot, "tabloid", false)!;
    close(apply(s.h, apply(camera, [5.5, 8.5])), [5.5, 8.5]);
  });
  it("a Letter turned on its side is Letter, landscape; an ARCH D is ARCH D", () => {
    expect(nearestPaper([[0, 0], [1100, 0], [1100, 850], [0, 850]])).toMatchObject({ paper: "letter", landscape: true });
    expect(nearestPaper([[0, 0], [240, 0], [240, 360], [0, 360]])).toMatchObject({ paper: "archD", landscape: false });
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
    const p = photoToCanvas(s, scale, apply(camera, [8, 4]))!;
    const q = photoToCanvas(s, scale, apply(camera, [8, 6.5]))!;
    expect(Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - 480)).toBeLessThan(1);
  });
  it("two points in one place, too close, or a length of 0 / not a number — no scale (the window asks again)", () => {
    expect(calibrate([1, 1], [1, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [1.1, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [3, 1], 0)).toBeNull();
    expect(calibrate([1, 1], [3, 1], Number.NaN)).toBeNull();
    expect(calibrate([1, 1], [1.25, 1], 12)).toBe(48);
    expect(calibrate([1, Number.NaN], [3, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [Number.POSITIVE_INFINITY, 1], 480)).toBeNull();
    expect(calibrate([1, 1], [3, 1], Number.POSITIVE_INFINITY)).toBeNull();
  });
  it("A4 / A3 / A1 share one proportion: whichever is picked, the calibrated canvas is the same (the size is the calibration's; ±1″ as С2)", () => {
    const sheet: [Pt, Pt, Pt, Pt] = [[0, 0], [827, 0], [827, 1169], [0, 1169]];
    const off = nearestPaper(sheet);
    expect(off!.paper).toBe("a4");
    expect(off!.alike.sort()).toEqual(["a1", "a3"]);
    const wall = (paper: "a4" | "a1") => {
      const s = straighten(sheet, paper, false)!;
      const k = calibrate(apply(s.h, [100, 100]), apply(s.h, [400, 100]), 480)!;
      const p = photoToCanvas(s, k, [200, 600])!, q = photoToCanvas(s, k, [200, 900])!;
      return Math.hypot(p[0] - q[0], p[1] - q[1]);
    };
    expect(Math.abs(wall("a4") - wall("a1"))).toBeLessThan(1); // С2: ±1″
    expect(nearestPaper([[0, 0], [180, 0], [180, 240], [0, 240]])!.alike).toEqual(["archE"]);
    expect(nearestPaper([[0, 0], [110, 0], [110, 170], [0, 170]])!.alike).toEqual([]);
  });
  it("a scale not a number above 0 — no canvas point", () => {
    const s = straighten(shot, "tabloid", false)!;
    expect(photoToCanvas(s, 0, shot[0])).toBeNull();
    expect(photoToCanvas(s, Number.NaN, shot[0])).toBeNull();
  });
});

describe("unit:gutterUnderlay — С7: the person turns the sheet, the guess does not decide", () => {
  it("a portrait Letter shot so steep it looks landscape: offered landscape; «Книжный» straightens it right all the same", () => {
    const TRUE_L: [Pt, Pt, Pt, Pt] = [[0, 0], [8.5, 0], [8.5, 11], [0, 11]];
    // a steep camera squeezes the long side: 8.5 wide → ~700 px, 11 tall → ~430 px
    const steep = homography(TRUE_L, [[100, 300], [800, 300], [760, 730], [140, 730]])!;
    const looks = TRUE_L.map((p) => apply(steep, p)) as [Pt, Pt, Pt, Pt];
    expect(nearestPaper(looks)!.landscape).toBe(true);
    const s = straighten(looks, "letter", false)!;
    expect(s.size).toEqual([8.5, 11]);
    close(apply(s.h, apply(steep, [4.25, 5.5])), [4.25, 5.5]);
    close(apply(s.h, apply(steep, [1, 10])), [1, 10]);
    // the guess (landscape) would have stretched it: the same point lands elsewhere
    const g = straighten(looks, "letter", true)!;
    expect(Math.hypot(...(apply(g.h, apply(steep, [1, 10])).map((v, i) => v - [1, 10][i]!) as Pt))).toBeGreaterThan(1);
  });
});

describe("unit:gutterUnderlay — С8: corners out of order — no sheet", () => {
  const ok: [Pt, Pt, Pt, Pt] = [[100, 100], [700, 120], [720, 900], [90, 880]];
  it("the corners in order go round one way (y down: clockwise on screen)", () => {
    expect(quadTurn(ok)).toBe(1);
    expect(straighten(ok, "letter", false)).not.toBeNull();
  });
  it("crossed into a «figure eight» (two corners swapped) — null", () => {
    const eight: [Pt, Pt, Pt, Pt] = [ok[0], ok[1], ok[3], ok[2]];
    expect(quadTurn(eight)).toBe(0);
    expect(straighten(eight, "letter", false)).toBeNull();
  });
  it("one corner pushed inside (not convex) — null", () => {
    expect(quadTurn([ok[0], ok[1], [400, 400], ok[3]])).toBe(0);
    expect(straighten([ok[0], ok[1], [400, 400], ok[3]], "letter", false)).toBeNull();
  });
  it("mirrored (the corners the other way round) — null: the sheet would come out turned over", () => {
    const mirror: [Pt, Pt, Pt, Pt] = [ok[0], ok[3], ok[2], ok[1]];
    expect(quadTurn(mirror)).toBe(-1);
    expect(straighten(mirror, "letter", false)).toBeNull();
  });
  it("a corner not a number — null", () => {
    expect(quadTurn([ok[0], ok[1], [Number.NaN, 5], ok[3]])).toBe(0);
  });
});

describe("unit:gutterUnderlay — the camera's horizon", () => {
  it("a point on the horizon — apply gives null, not Infinity", () => {
    const h = straighten(shot, "tabloid", false)!.h;
    // a point where the weight is 0: on the line g·x + h·y + 1 = 0
    const x = 0, y = -h[8] / h[7];
    expect(Math.abs(weightAt(h, [x, y]))).toBeLessThan(1e-9);
    expect(apply0(h, [x, y])).toBeNull();
  });
  it("a point beyond the horizon (the other side from the sheet) — not on the canvas", () => {
    const s = straighten(shot, "tabloid", false)!;
    const y = -s.h[8] / s.h[7];
    const beyond: Pt = [0, y + Math.sign(y - shot[0][1]) * 50];
    expect(Math.sign(weightAt(s.h, beyond))).not.toBe(s.front);
    expect(photoToCanvas(s, 192, beyond)).toBeNull();
    expect(photoToCanvas(s, 192, shot[0])).not.toBeNull();
  });
  it("invert refuses a map whose inverse cannot end in 1, and a singular one", () => {
    expect(invert([1, 0, 0, 0, 1, 0, 0, 0, 0])).toBeNull();
    // det = −1 (not singular), but the inverse's last element is 0 — refused by the m[8] guard, not by det (re-review #3637)
    expect(invert([1, 0, 0, 0, 0, 1, 0, 1, 0])).toBeNull();
  });
});

describe("#3796: the finger's error and the units of the corners", () => {
  /** a Tabloid shot on a 4000 px photo (a phone's), at an angle */
  const cam = homography(TRUE, [[480, 320], [3440, 560], [3640, 4960], [240, 4720]])!;
  const big = TRUE.map((p) => apply(cam, p)) as [Pt, Pt, Pt, Pt];
  /** the worst error of a 40′ wall (calibrated on another 40′ of the plan) over every corner put `r` px off in 8 directions (8⁴ shots) */
  const worst = (r: number) => {
    let w = 0;
    for (let t = 0; t < 4096; t++) {
      const c = big.map((p, i) => {
        const ang = ((t >> (i * 3)) & 7) * (Math.PI / 4);
        return [p[0] + r * Math.cos(ang), p[1] + r * Math.sin(ang)];
      }) as [Pt, Pt, Pt, Pt];
      const s = straighten(c, "tabloid", false)!;
      // the calibration and the wall are the TRUE photo points (the plan's own lines); only the sheet's corners are off
      const k = calibrate(apply(s.h, apply(cam, [1, 2])), apply(s.h, apply(cam, [3.5, 2])), 480)!;
      const p = photoToCanvas(s, k, apply(cam, [8, 4]))!, q = photoToCanvas(s, k, apply(cam, [8, 6.5]))!;
      w = Math.max(w, Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - 480));
    }
    return w;
  };
  it("corners up to 2 px off on a 4000 px photo: a 40′ wall reads 40′ ±1″ (С2) in every direction of the slip", () => {
    expect(worst(2)).toBeLessThan(1);
  });
  it("3 px off: up to 1½″ — the corners must be put to 2 px (the screen of 83-1б: a loupe under the finger), recorded, not hidden", () => {
    const w3 = worst(3);
    expect(w3).toBeGreaterThan(1);
    expect(w3).toBeLessThan(1.5);
  });
  it("the same sheet in 0..1 and in photo pixels: the same answer (the check is by angle, not by pixels)", () => {
    const unit = big.map((p) => [p[0] / 5000, p[1] / 5000]) as [Pt, Pt, Pt, Pt];
    expect(quadTurn(unit)).toBe(quadTurn(big));
    expect(quadTurn(unit)).not.toBe(0);
    expect(nearestPaper(unit)!.paper).toBe(nearestPaper(big)!.paper);
    // three corners nearly on a line — refused in both units (before: the absolute 1e-9 let it pass in pixels and in 0..1 alike)
    const flat: [Pt, Pt, Pt, Pt] = [[0, 0], [2000, -2], [4000, 0], [2000, 3000]]; // convex, but the turn at the 2nd corner is 0.1°
    expect(quadTurn(flat)).toBe(0);
    expect(quadTurn(flat.map((p) => [p[0] / 4000, p[1] / 4000]) as [Pt, Pt, Pt, Pt])).toBe(0);
  });
  it("corners that are not a sheet offer no paper — not Letter by default", () => {
    expect(nearestPaper([[0, 0], [0, 0], [10, 10], [0, 10]])).toBeNull();
    expect(nearestPaper([[0, 0], [5, 0], [10, 0], [0, 10]])).toBeNull();
    expect(nearestPaper([[0, 0], [10, 10], [10, 0], [0, 10]])).toBeNull(); // a «figure eight»
  });
});
