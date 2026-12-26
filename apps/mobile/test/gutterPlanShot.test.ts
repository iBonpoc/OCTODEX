/**
 * «Обвести по фото» (#3557): a straight picture of any proportion is never stretched to a paper's. The scale is set on ONE wall;
 * a wall of the OTHER direction must come out with its true length (±0.5 %) — red before: the default corners took the nearest paper's proportion.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("expo-image-manipulator", () => ({}));
vi.mock("../src/data/localFiles", () => ({}));
vi.mock("../src/data/photoPath", () => ({}));
import { fitLongSide } from "../src/data/photoShrink";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { apply, calibrate, PAPERS, straighten, underlayFits, underlayFromJson, type Pt } from "../src/modules/gutters/canvas/underlay";
import { cropPx, isWhole, WHOLE, type CropRect } from "../src/ui/cropRule";
import { boxCorners, photoToScreen, planArea, planBounds, UNDERLAY_BOX } from "../src/modules/gutters/canvas/underlayPlace";

const near = (got: number, want: number) => expect(Math.abs(got / want - 1)).toBeLessThan(0.005);
/** the canvas's own path: how the picture lies, then a wall of `w`×`h` px of the picture measured after the scale is set on the 60 ft one */
function lengths(aspect: number, H = 1950) {
  const W = H * aspect;
  const u = shotSheet(aspect)!;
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

describe("unit:gutterPlanShot — a point of the photo is as wide as it is tall on the screen (founder 26.12: «вместо кружочка овальчик»)", () => {
  const CUTS: [string, CropRect][] = [["whole", WHOLE], ["cut to a strip", { x: 0.1, y: 0.37, w: 0.83, h: 0.21 }], ["cut on every side", { x: 0.123, y: 0.071, w: 0.611, h: 0.802 }]];
  /** one px of the photo on the screen, across against down, by the very matrix the canvas draws with; `sheet` — how the photo lies */
  const squeeze = (w: number, h: number, sheet: { corners: [Pt, Pt, Pt, Pt]; paper: keyof typeof PAPERS; landscape: boolean }) => {
    const m = photoToScreen(straighten(boxCorners(sheet.corners), sheet.paper, sheet.landscape)!.h, 12, [30, 40], { k: 0.4, ox: 7, oy: 9 });
    const at = (dx: number, dy: number) => apply(m, [0.4 * UNDERLAY_BOX + (dx / w) * UNDERLAY_BOX, 0.7 * UNDERLAY_BOX + (dy / h) * UNDERLAY_BOX])!;
    const o = at(0, 0), x = at(100, 0), y = at(0, 100);
    expect(Math.abs(x[1] - o[1]) + Math.abs(y[0] - o[0])).toBeLessThan(1e-6); // not turned, not slanted
    return (x[0] - o[0]) / (y[1] - o[1]);
  };
  // 3024 × 4032 turned by its EXIF: every reader of the app gives it upright, the pixels lie 4032 × 3024 (e2e 3565 reads a real one)
  for (const [w, h] of [[1179, 2556], [1290, 2796], [4032, 3024], [3024, 4032]] as const) for (const [name, r] of CUTS) it(`${w} × ${h}, ${name}`, () => {
    const cut = isWhole(r) ? { width: w, height: h } : cropPx(r, w, h);
    const kept = fitLongSide(cut.width, cut.height) ?? cut; // whole pixels: up to half a px of the short side
    const sheet = shotSheet(kept.width / kept.height)!;
    expect(Math.abs(squeeze(kept.width, kept.height, sheet) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(squeeze(cut.width, cut.height, sheet) - 1)).toBeLessThan(0.002); // of the picture itself
  });
  it("a Tabloid for a phone's screenshot, as before, squeezed it — the measure sees it", () => {
    expect(squeeze(1290, 2796, { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], paper: "tabloid", landscape: false })).toBeGreaterThan(1.3);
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
    }
    expect(shotSheet(9 / 19.5)!.landscape).toBe(false);
    expect(shotSheet(19.5 / 9)!.landscape).toBe(true);
    expect(shotSheet(0)).toBeNull();
    expect(shotSheet(Number.NaN)).toBeNull();
  });
});

describe("unit:gutterPlanShot — the whole picture is the plan", () => {
  it("a ruler stands anywhere on it, outside the rectangle too; it is kept and read back", () => {
    const u = { photoId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", ...shotSheet(9 / 19.5)! };
    const size: Pt = [18, 24];
    const r = planArea(u, size);
    near(r.w / r.h, 9 / 19.5);
    expect(r.y).toBeLessThan(0);
    const kept = { ...u, scale: { a: [3, r.y] as Pt, b: [15, r.y] as Pt, lengthIn: 240 } };
    expect(underlayFromJson(JSON.parse(JSON.stringify(kept)))!.scale).toEqual(kept.scale);
    // the canvas opens on the whole picture: its top is above the sheet's
    const b = planBounds({ ...kept, at: [10, 20] });
    expect(b[0]![1]).toBeGreaterThan(20);
    near((b[1]![0] - b[0]![0]) / (b[0]![1] - b[3]![1]), 9 / 19.5);
  });
  it("a sheet straightened before (#4734) — the sheet, as it was", () => {
    expect(planArea({ corners: [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]], paper: "archC" }, [18, 24])).toEqual({ x: 0, y: 0, w: 18, h: 24 });
  });
});
