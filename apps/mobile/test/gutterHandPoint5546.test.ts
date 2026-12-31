/** #5546 (founder 30.12.2026, with a picture): «по центру получается прицел, гаттерс… сбоку торчит. Почему он не доходит прям до точки?» — the loupe shows the point where the part
 *  will stand, not the finger; only for a point; how far a magnet holds it off the finger over a photo */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { drawing as dt, size } from "@octo/design-tokens";
import { grabbedEnd, HELD_ORIGINAL, SNAP_PHOTO_DEG, swingEnd, type Swing, type Tol } from "../src/modules/gutters/canvas/edit";
import { lineDeg, loupeBy, pointInHand, wordBy } from "../src/modules/gutters/draw/pointInHand";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const run = (id: string, a: P, b: P) => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" } }) as DrawnRun;
// the founder's picture: a gutter of 18′ 9″ is about 245 px long
const D: Drawing = { runs: [run("a", [0, 0], [225, 0])], downspouts: [{ id: "d", runId: "a", atIn: 100 } as Drawing["downspouts"][number]] }, K = 245 / 225;
const tol: Tol = { in: size.hitMin / 4 / K, deg: SNAP_PHOTO_DEG, ray: size.hitMin / 8 / K };

describe("the point in the hand", () => {
  it("a free end taken 15 px off: the point is the end's own, after the magnet — the finger is elsewhere", () => {
    const from: P = [225 + 15 / K, 4], finger: P = [from[0] - 60, from[1] - 80];
    const sw = swingEnd(D, "a", 1, grabbedEnd(D, "a", 1, from, finger), HELD_ORIGINAL, tol)!, at = pointInHand(sw.drawing, D, { kind: "end", id: "a", end: 1 }, null)!;
    expect(at).toEqual(sw.drawing.runs[0]!.b);
    expect(Math.hypot(at[0] - finger[0], at[1] - finger[1]) * K).toBeGreaterThan(14);
    expect(Math.hypot(at[0] - (finger[0] - 15 / K), at[1] - (finger[1] - 4)) * K).toBeLessThan(1);
  });
  it("a new gutter — its end; a whole gutter, a downspout, nothing in the hand — none", () => {
    expect(pointInHand(D, D, null, { b: [7, 8] })).toEqual([7, 8]);
    for (const l of [{ kind: "run", id: "a" }, { kind: "ds", id: "d" }, null] as const) expect(pointInHand(D, D, l, null)).toBeNull();
  });
  it("a corner and a joint — where they stand now", () => {
    const was: Drawing = { runs: [run("a", [0, 0], [100, 0]), run("b", [100, 0], [100, 80])], downspouts: [] }, now: Drawing = { runs: [run("a", [0, 0], [110, 5]), run("b", [110, 5], [100, 80])], downspouts: [] };
    expect(pointInHand(now, was, { kind: "joint", id: "b", at: [100, 0] }, null)).toEqual([110, 5]);
    expect(pointInHand(now, was, { kind: "joint", id: "a", at: [100, 0] }, null)).toEqual([110, 5]);
  });
});

describe("over a photo a magnet lets go sooner (px across, a gutter of 245 px)", () => {
  /** the finger goes across the gutter, a quarter px at a time: where the end leaves its direction, and where it is caught by it again */
  const way = (t: Tol) => {
    let held: number | null = HELD_ORIGINAL, off = 0, on = 0;
    for (let y = 0; y < 40 && !off; y += 0.25) { const s: Swing = swingEnd(D, "a", 1, [225, y / K], held, t)!; if (!s.snapped) off = y; held = s.step; }
    for (let y = 40; y > 0 && !on; y -= 0.25) { const s: Swing = swingEnd(D, "a", 1, [225, y / K], held, t)!; if (s.snapped) on = y; held = s.step; }
    return [off, on];
  };
  it("was 16 off and 11 back on; now 8 and 5", () => {
    const [off0, on0] = way({ in: size.hitMin / 4 / K, deg: SNAP_PHOTO_DEG }), [off, on] = way(tol);
    expect(off0).toBeGreaterThan(15.5); expect(on0).toBeGreaterThan(10);
    expect(off).toBeLessThanOrEqual(8.75); expect(on).toBeLessThanOrEqual(5.75);
  });
});

describe("where the loupe and the word stand", () => {
  const free = { l: 8, t: 66, r: 382, b: 700 }, R = dt.loupe / 2, off = size.hitMin / 2 + dt.loupeGap, compass = { l: 270, t: 60, r: 378, b: 160 };
  it("over the point, past the finger; anywhere: whole, off the header and the compass, not on the finger", () => {
    expect(loupeBy([200, 400], [210, 410], R, off, free, compass)).toEqual([200, 400 - off - R]);
    for (let x = 10; x <= 380; x += 10) for (let y = 70; y <= 690; y += 10) for (const [dx, dy] of [[0, 0], [15, 10], [-15, 18]] as const) {
      const [cx, cy] = loupeBy([x, y], [x + dx, y + dy], R, off, free, compass);
      expect(cx - R >= free.l && cx + R <= free.r && cy - R >= free.t && cy + R <= free.b, `${x},${y}`).toBe(true);
      expect(Math.hypot(cx - x - dx, cy - y - dy), `${x},${y}`).toBeGreaterThan(R + 12);
      expect(cx + R > compass.l && cx - R < compass.r && cy + R > compass.t && cy - R < compass.b, `${x},${y}`).toBe(false);
    }
  });
  it("the word of the angle is never on the length of the gutter (it was: «0°» on «№ 1 · ≈ 18′ 9″»)", () => {
    const len = { l: 64, t: 240, r: 166, b: 256 }, word = { w: 60, h: 24 };
    for (const at of [[236, 266], [150, 266], [120, 266]] as const) {
      const [x, y] = wordBy([-8, 298], at, word, 16, free, [len, { l: at[0] - 22, t: at[1] - 22, r: at[0] + 22, b: at[1] + 22 }]);
      expect(x + 30 > len.l && x - 30 < len.r && y + 12 > len.t && y - 12 < len.b).toBe(false);
      expect(Math.hypot(x - at[0], y - at[1])).toBeLessThan(120);
    }
  });
  it("the angle of a new line: to the gutter it starts from; alone — to the sheet", () => {
    expect(lineDeg(D, [225, 0], [225, 90])).toBe(90);
    expect(lineDeg(D, [225, 0], [300, 0])).toBe(180);
    expect(lineDeg({ runs: [], downspouts: [] }, [0, 0], [-50, 0])).toBe(0);
    expect(lineDeg({ runs: [], downspouts: [] }, [0, 0], [0, -50])).toBe(90);
  });
});
