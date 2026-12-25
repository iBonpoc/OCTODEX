/**
 * «Чертёж по фото» — a screenshot (#3557): a straight picture of any proportion is never stretched to a paper's. The scale is set on ONE wall;
 * a wall of the OTHER direction must come out with its true length (±0.5 %) — red before: the default corners took the nearest paper's proportion.
 */
import { describe, expect, it } from "vitest";
import { defaultCorners, guessKind, isShot, offered, shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { defaultScalePoints, moveScalePoint } from "../src/modules/gutters/canvas/planScale";
import { apply, calibrate, PAPERS, straighten, underlayFits, underlayFromJson, type Pt } from "../src/modules/gutters/canvas/underlay";
import { boxCorners, planArea, planBounds, UNDERLAY_BOX } from "../src/modules/gutters/canvas/underlayPlace";

const near = (got: number, want: number) => expect(Math.abs(got / want - 1)).toBeLessThan(0.005);
/** the screen's own path: what the step offers for the picture, then a wall of `w`×`h` px of the picture measured after the scale is set on the 60 ft one */
function lengths(aspect: number, H = 1950) {
  const W = H * aspect;
  const u = guessKind(aspect) === "shot" ? shotSheet(aspect)! : { corners: defaultCorners(), ...offered(defaultCorners(), aspect)! };
  const s = straighten(boxCorners(u.corners), u.paper, u.landscape)!;
  const at = (x: number, y: number) => apply(s.h, [(x / W) * UNDERLAY_BOX, (y / H) * UNDERLAY_BOX])!;
  const d = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const w60 = 0.8 * W, x0 = 0.1 * W, y0 = 0.05 * H, ft = w60 / 60; // the house from near the picture's top: outside the 3:4 rectangle of a tall one
  const k = calibrate(at(x0, y0), at(x0 + w60, y0), 720)!;
  const down = Math.min(80, (0.9 * H) / ft);
  return { across: d(at(x0, y0), at(x0 + w60, y0)) * k / 12, down: (d(at(x0, y0), at(x0, y0 + down * ft)) * k) / 12, want: down };
}

describe("unit:gutterPlanShot — walls of two directions after one scale", () => {
  for (const [name, aspect] of [["a square", 1], ["a phone's screenshot 9:19.5", 9 / 19.5], ["a wide crop 19.5:9", 19.5 / 9], ["16:9", 16 / 9], ["the camera's 3:4", 3 / 4]] as const)
    it(`${name}: both are true`, () => {
      const r = lengths(aspect);
      near(r.across, 60);
      near(r.down, r.want);
    });
});

describe("unit:gutterPlanShot — the format is the one every phone and the server know", () => {
  it("corners 0..1, a paper of the list, read back as set; the rectangle is the largest of 3:4 and 4:3", () => {
    for (const aspect of [1, 9 / 19.5, 19.5 / 9, 0.75, 4 / 3, 0.2, 5]) {
      const s = shotSheet(aspect)!;
      expect(Object.keys(PAPERS)).toContain(s.paper);
      for (const p of s.corners) for (const n of p) expect(n >= 0 && n <= 1).toBe(true);
      const u = { photoId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", ...s, scale: null };
      expect(underlayFromJson(u)).toEqual(u);
      expect(underlayFits(u)).toBe(true);
      expect(isShot(JSON.parse(JSON.stringify(s)), aspect)).toBe(true);
    }
    expect(shotSheet(9 / 19.5)!.landscape).toBe(false);
    expect(shotSheet(19.5 / 9)!.landscape).toBe(true);
    expect(shotSheet(0)).toBeNull();
    expect(shotSheet(Number.NaN)).toBeNull();
  });
  it("offered: the camera's 3:4 either way (±1 %) — a sheet, any other — a screenshot; a sheet's plan is not taken for a screenshot", () => {
    for (const a of [0.75, 4 / 3, 0.756]) expect(guessKind(a)).toBe("sheet");
    for (const a of [1, 9 / 19.5, 16 / 9, 0.77]) expect(guessKind(a)).toBe("shot");
    expect(isShot({ corners: defaultCorners(), paper: "archC", landscape: false }, 1)).toBe(false);
  });
});

describe("unit:gutterPlanShot — the whole picture is the plan", () => {
  it("the points of the scale stand anywhere on it, outside the rectangle too; a point there is kept and read back", () => {
    const u = { photoId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", ...shotSheet(9 / 19.5)! };
    const size: Pt = [18, 24];
    const r = planArea(u, size);
    near(r.w / r.h, 9 / 19.5);
    expect(r.y).toBeLessThan(0);
    const top = moveScalePoint(defaultScalePoints(size), 0, [3, -99], [r.w, r.h], [r.x, r.y]);
    expect(top[0]).toEqual([3, r.y]);
    const kept = { ...u, scale: { a: top[0], b: top[1], lengthIn: 240 } };
    expect(underlayFromJson(JSON.parse(JSON.stringify(kept)))!.scale).toEqual(kept.scale);
    // the canvas opens on the whole picture: its top is above the sheet's
    const b = planBounds({ ...kept, at: [10, 20] });
    expect(b[0]![1]).toBeGreaterThan(20);
    near((b[1]![0] - b[0]![0]) / (b[0]![1] - b[3]![1]), 9 / 19.5);
  });
  it("a sheet's plan — the sheet, as before", () => {
    expect(planArea({ corners: defaultCorners(), paper: "archC" }, [18, 24])).toEqual({ x: 0, y: 0, w: 18, h: 24 });
  });
});
