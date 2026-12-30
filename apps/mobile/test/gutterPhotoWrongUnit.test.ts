/**
 * unit:gutterPhotoWrongUnit — #5515 (founder 26.12: 10 ft entered for a map's 10 m, «снимок этот приблизился… прыгала… Фут я меньше 3 рисовать не могу»).
 * - a pinch on a photo with a short first gutter: the view goes by the fingers, nothing is pulled onto a limit; the photo is seen whole again;
 * - the shortest line is 1 ft at any scale and along any direction; back at the start — none; past twice the slop the end is where the finger is;
 * - a bar of feet and metres tells whose number may be entered; a number of neither says nothing.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { size as sizes } from "@octo/design-tokens";
import { DRAW_SLOP_PX, drawSnap, endByKey, finishStroke, MIN_RUN_IN, startAt, strokeEnd } from "../src/modules/gutters/canvas/edit";
import { idleState, pinchFrame, pinchLimit } from "../src/modules/gutters/canvas/gestureState";
import { onTicks, unitDoubt } from "../src/modules/gutters/canvas/scaleBar";
import { fitView, zoomLimits } from "../src/modules/gutters/canvas/scene";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const vp = { w: 390, h: 844 };
const photo: P[] = [[0, 0], [960, 0], [960, -2080], [0, -2080]]; // 80 ft wide: 10 ft at a bar an eighth of its width
const wall: P[] = [[100, -100], [161, -100]];
const attrs = { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" } as DrawnRun["attrs"];

describe("the pinch never jumps", () => {
  const k = fitView(photo, vp, 32).k;
  it("the photo is a part of what lies there: it can be made smaller with a short gutter on it", () => {
    const lim = zoomLimits([...wall, ...photo], vp, 32, sizes.hitMin);
    expect(lim.kMin).toBeCloseTo(k / 4, 9);
  });
  it("one short gutter on an empty sheet: the sheet's 40 ft are still seen", () => {
    expect(zoomLimits(wall, vp, 32, sizes.hitMin).kMin).toBeCloseTo(fitView([], vp, 32).k / 4, 9);
  });
  it("a view past a limit is its own limit: the first frame does not pull it", () => {
    const [kMin, kMax] = [k * 5, 44];
    for (const change of [1.0001, 0.99, 1.02]) {
      const st = idleState();
      pinchFrame(st, { scaleChange: change, numberOfPointers: 2, focalX: 100, focalY: 100 }, pinchLimit(kMin, kMax, k));
      expect(Math.abs(st.S - 1)).toBeLessThan(0.03);
    }
    expect(pinchLimit(kMin, kMax, kMax * 2)).toEqual({ lo: expect.any(Number), hi: 1 });
    expect(pinchLimit(1, 44, 2)).toEqual({ lo: 0.5, hi: 22 });
    expect(pinchLimit(1, 44, 0)).toBeUndefined();
  });
});

describe("the shortest line is 1 ft at any scale", () => {
  const empty: Drawing = { runs: [], downspouts: [] };
  /** the length of the gutter a finger's way of `way` px at `deg` leaves at the scale `k`; 0 — none */
  const drawn = (k: number, way: number, deg = 0) => {
    const a: P = [100, 50], r = (deg * Math.PI) / 180, px = 1 / k;
    const p: P = [a[0] + way * px * Math.cos(r), a[1] + way * px * Math.sin(r)];
    const d = finishStroke({ kind: "line", a }, empty, strokeEnd(a, p, px), 22 * px, false, { id: "n", attrs }, drawSnap(empty, a, p, 22 * px));
    return d.runs[0] ? Math.hypot(d.runs[0].b[0] - a[0], d.runs[0].b[1] - a[1]) : 0;
  };
  it("the shortest stroke that draws gives a foot, whichever way it goes", () => {
    for (const k of [0.05, 0.127, 0.277, 0.417, 0.7, 0.99]) for (let deg = 0; deg < 360; deg += 7.5) {
      const len = drawn(k, DRAW_SLOP_PX, deg);
      expect(len, `k ${k}, ${deg}°`).toBeGreaterThanOrEqual(MIN_RUN_IN);
      expect(len, `k ${k}, ${deg}°`).toBeLessThan(MIN_RUN_IN + 2);
    }
  });
  it("every foot between is there: it grows with the finger and meets it at twice the slop", () => {
    for (const k of [0.127, 0.417]) {
      let was = 0;
      for (let way = DRAW_SLOP_PX; way <= DRAW_SLOP_PX * 3; way++) { const len = drawn(k, way); expect(len).toBeGreaterThanOrEqual(was); was = len; }
      for (const way of [DRAW_SLOP_PX * 2, 60, 200]) expect(drawn(k, way)).toBeCloseTo(Math.round(way / k), 6);
    }
  });
  it("brought near — the finger's own place, a foot too; back at the start — no line", () => {
    expect(strokeEnd([0, 0], [13, 5], 0.5)).toEqual([13, 5]);
    expect(drawn(2, 24)).toBe(12);
    expect(drawn(0.3, 4)).toBe(0);
  });
  it("a foot aslant is not lost to the whole inches", () => {
    const b = endByKey([0, 0], [8.4853, 8.4853], "s:45");
    expect(Math.hypot(...b)).toBeGreaterThanOrEqual(12);
    expect(endByKey([0, 0], [12, 0], "s:0")).toEqual([12, 0]);
  });
});

describe("a short line beside other gutters (review of #5515)", () => {
  const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs });
  /** the gutter a finger leaves that touched at `from` and went `way` px at `deg`, on the drawing `d`, frame by frame as the canvas does; null — none */
  const go = (d: Drawing, k: number, from: P, way: number, deg: number): DrawnRun | null => {
    const px = 1 / k, tol = 22 * px, a = startAt(d, from, tol), r = (deg * Math.PI) / 180;
    let key: string | null = null, end: P = a;
    for (let w = Math.min(way, DRAW_SLOP_PX); ; w = Math.min(way, w + 1)) {
      end = strokeEnd(a, [from[0] + w * px * Math.cos(r), from[1] + w * px * Math.sin(r)], px, from);
      key = drawSnap(d, a, end, tol, undefined, key);
      if (w >= way) break;
    }
    const next = finishStroke({ kind: "line", a, from }, d, end, tol, false, { id: "N", attrs }, key);
    return next.runs.find((x) => x.id === "N") ?? null;
  };
  const long = (r: DrawnRun | null) => (r ? Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) : 0);

  it("from the end of a gutter of 1 ft, to the side: 1 ft at once, every length after it", () => {
    for (const k of [0.127, 0.277, 0.417, 0.7]) {
      const d: Drawing = { runs: [run("G", [0, 0], [12, 0])], downspouts: [] };
      for (const deg of [90, -90, 60, -45]) {
        let was = 0;
        for (let way = DRAW_SLOP_PX; way <= 40; way++) {
          const len = long(go(d, k, [12, 0], way, deg));
          expect(len, `k ${k}, ${deg}°, ${way} px`).toBeGreaterThanOrEqual(Math.max(MIN_RUN_IN, was - 1.5));
          if (way === DRAW_SLOP_PX) expect(len, `k ${k}, ${deg}°`).toBeLessThan(MIN_RUN_IN + 2);
          was = len;
        }
      }
    }
    // near enough to be seen — the finger's own place
    expect(long(go({ runs: [run("G", [0, 0], [12, 0])], downspouts: [] }, 1, [12, 0], 14, 90))).toBe(14);
  });
  it("another's end a finger's width away does not hold it either; brought to it — joined", () => {
    const k = 0.277, d: Drawing = { runs: [run("F", [0, 48], [-300, 48])], downspouts: [] };
    expect(long(go({ ...d, runs: [...d.runs, run("G", [0, 0], [-300, 0])] }, k, [0, 0], DRAW_SLOP_PX, -90))).toBe(12);
    const up = Array.from({ length: 13 }, (_, i) => go({ ...d, runs: [...d.runs, run("G", [0, 0], [-300, 0])] }, k, [0, 0], DRAW_SLOP_PX + i, 90));
    expect(up.some((r) => r?.b[0] === 0 && r.b[1] === 48)).toBe(true);
  });
  it("the fourth side closes the house on the first gutter's far end, a long side and a short one", () => {
    for (const [w, h] of [[480, 360], [480, 48]] as const) {
      const d: Drawing = { runs: [run("A", [0, 0], [w, 0]), run("B", [w, 0], [w, h]), run("C", [w, h], [0, h])], downspouts: [] };
      const way = Math.max(h * 0.277 - 8, 16); // let go short of it, or (a side shorter than the slop) a little past it
      expect(go(d, 0.277, [0, h], way, -90)?.b, `${w}×${h}`).toEqual([0, 0]);
    }
  });
  it("touched beside the end: the line starts from the end, the way is the finger's", () => {
    const k = 0.3, d: Drawing = { runs: [run("G", [0, 0], [-400, 0])], downspouts: [] };
    for (const from of [[60, 0], [-20, 50], [0, -65], [40, 40]] as P[]) for (const deg of [90, -90, 40]) {
      const r = go(d, k, from, DRAW_SLOP_PX, deg);
      expect(r?.a, `${from}`).toEqual([0, 0]);
      expect(long(r), `${from}, ${deg}°`).toBeLessThan(MIN_RUN_IN + 2);
    }
    // and it is under the finger from twice the slop on
    expect(strokeEnd([0, 0], [60, 80], 1 / k, [60, 0])).toEqual([60, 80]);
  });
});

describe("whose number is it: a bar of feet and metres", () => {
  it("10 may be feet beside 2 m or metres beside 50 ft: asked by the number to look for", () => {
    expect(unitDoubt(0.2, 10, "ft")).toEqual({ n: 10, mine: 50 });
    expect(unitDoubt(0.2, 10, "m")).toEqual({ n: 10, mine: 2 });
    expect(unitDoubt(0.5, 10, "ft")).toEqual({ n: 10, mine: 20 });
    expect(unitDoubt(0.25, 5, "ft")).toEqual({ n: 5, mine: 20 });
    expect(unitDoubt(0.4, 20, "ft")).toEqual({ n: 20, mine: 50 });
  });
  it("the picked unit's own number, a number of neither, a number no map has: not a word", () => {
    for (const [r, n, u] of [[0.2, 50, "ft"], [0.25, 20, "ft"], [0.25, 5, "m"], [0.5, 20, "ft"], [0.4, 50, "ft"], [0.4, 20, "m"], [0.2, 9, "ft"], [0.25, 10, "ft"], [0.2, 0, "ft"], [0.2, 1, "m"]] as const) expect(unitDoubt(r, n, u), `${n} ${u} of ${r}`).toBeNull();
  });
  it("the points still on the ticks — asked; taken off them — not", () => {
    const [a, b] = [[0, 0], [200, 0]] as const;
    expect(onTicks({ a: [6, 3], b: [200, -4] }, a, b)).toBe(true);
    expect(onTicks({ a, b: [170, 0] }, a, b)).toBe(false);
    expect(onTicks({ a: [0, 30], b }, a, b)).toBe(false);
  });
});
