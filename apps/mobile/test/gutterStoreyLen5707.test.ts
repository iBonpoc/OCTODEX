/**
 * unit:gutterStoreyLen5707 — a gutter read off a Google Earth picture is shorter by the height of its storey (the founder 02.01.2027: «правка на высоту… когда я меняю этажность, тогда
 * оно… пересчитывается… Не спрашивать»; «главное, чтобы не в меньшую»), docs/specs/83 §8. И две отметки линейки Google Maps: берётся та, что даёт больше.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import { setLength, setRunAttrs } from "../src/modules/gutters/canvas/edit";
import { fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { anchor, atStorey, markEarth, moreTick, photoPoint, rescale, setRuler, wholeScreen, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import { drawnNow } from "../src/modules/gutters/canvas/readDrawing";
import type { Underlay } from "../src/modules/gutters/canvas/underlay";
import { runLengthIn, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const PLAN = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
const EMPTY: Drawing = { runs: [], downspouts: [] };
const ATTRS = { profile: "k", size: "5", material: "aluminum", color: "white", mount: "fascia", hanger: "hidden" } as unknown as DrawnRun["attrs"];
const M = 39.3701;
/** a screenshot of a phone 390 × 844, `wM` metres of ground across; `crop` — the part of its height that is left */
function shot(wM: number, { earth = true, crop = 1 } = {}): Underlay {
  const w = waitingPlan(PLAN, shotSheet(390 / (844 * crop))!, [], wholeScreen({ width: 390, height: 844 }, { h: crop }));
  const l = photoPoint(w, [0, 0.5])!, r = photoPoint(w, [1, 0.5])!;
  const u = setRuler(w, wM * M, { a: l, b: r })!.underlay;
  return earth ? markEarth(u) : u;
}
/** a wall `ft` long by the ruler, on `story` */
function wall(u: Underlay, ft: number, story: number, id = "w", y = 0.5): [Drawing, Underlay] {
  const a = photoPoint(u, [0.02, y])!, r: DrawnRun = { id, a: a.map(Math.round) as unknown as P, b: [Math.round(a[0] + ft * 12), Math.round(a[1])], attrs: { ...ATTRS, story } as DrawnRun["attrs"] };
  return [anchor({ runs: [r], downspouts: [] }, EMPTY, u), u];
}
const ft = (d: Drawing, i = 0) => runLengthIn(d.runs[i]!) / 12;
const to = (d: Drawing, u: Underlay, story: number) => anchor(setRunAttrs(d, d.runs[0]!.id, { story } as never), d, u);

describe("the height of the storey", () => {
  it("С24: the founder's two houses: nearer to Google's own lengths, never under them, no more than 2.1 % over (red before)", () => {
    // 285′ and 822′ 1″ are whole outlines: measured here by pieces that fit the picture, the sum scaled
    for (const [wM, story, ours, google] of [[32, 1, 285, 275], [151, 4, 822 + 1 / 12, 789]] as const) {
      const [d] = wall(shot(wM), 60, story), got = (ours * ft(d)) / 60;
      expect(got).toBeGreaterThan(google);
      expect(got / google).toBeLessThanOrEqual(1.021);
      expect(got).toBeLessThan(ours);
    }
  });
  it("another storey — С25: another length, there and back: nothing adds up; the line stays on the roof's edge", () => {
    const [d, u] = wall(shot(32), 60, 1), one = ft(d);
    let x = d;
    for (const n of [2, 4, 3, 1, 2, 1]) x = to(x, u, n);
    expect(ft(x)).toBe(one);
    expect(ft(to(d, u, 2))).toBeLessThan(one);
    expect([x.runs[0]!.a, x.runs[0]!.b]).toEqual([d.runs[0]!.a, d.runs[0]!.b]);
    expect(atStorey(x, u)).toBe(x);
  });
  it("walls of two storeys still meet", () => {
    const [d, u] = wall(shot(32), 60, 1), b = d.runs[0]!.b;
    const two = anchor({ ...d, runs: [...d.runs, { id: "v", a: b, b: [b[0], b[1] - 360], attrs: { ...ATTRS, story: 2 } as DrawnRun["attrs"] }] }, d, u);
    expect(two.runs[1]!.a).toEqual(two.runs[0]!.b);
    expect(ft(two, 1)).toBeLessThan(30 * (ft(two, 0) / 60));
  });
  it("a length by hand is not touched; taken off — by the photo and the storey again", () => {
    const [d, u] = wall(shot(32), 60, 1), hand = anchor(setLength(d, "w", 50 * 12), d, u);
    expect([ft(hand), ft(to(hand, u, 3))]).toEqual([50, 50]);
    expect(hand.runs[0]!.byPhoto).toBeUndefined();
  });
  it("only a whole screen of a phone from Google Earth: no mark, a picture cut before us, a photo of a camera — as it was", () => {
    expect(ft(wall(shot(32, { earth: false }), 60, 4)[0])).toBe(60);
    expect(wholeScreen({ width: 3024, height: 4032 }, { h: 1 })).toBeUndefined();
    expect(wholeScreen({ width: 390, height: 500 }, { h: 1 })).toBeUndefined();
    expect(wholeScreen({ width: 1290, height: 2796 }, { h: 0.5 })).toBe(2);
    const plain = waitingPlan(PLAN, shotSheet(390 / 844)!);
    expect(markEarth(plain)).toBe(plain);
  });
  it("cut by our frame the camera is as high as of the whole screen", () => {
    expect(ft(wall(shot(32, { crop: 0.6 }), 60, 2)[0])).toBeCloseTo(ft(wall(shot(32), 60, 2)[0]), 1);
  });
  it("its downspout stays at the same part of the gutter", () => {
    const [d, u] = wall(shot(32), 60, 1), L = runLengthIn(d.runs[0]!);
    const s = { id: "s", runId: "w", atIn: Math.round(L / 2), shape: "rect", size: "2x3", bottom: { kind: "none" } } as unknown as Drawing["downspouts"][number];
    const n = to({ ...d, downspouts: [s] }, u, 4);
    expect(n.downspouts[0]!.atIn / runLengthIn(n.runs[0]!)).toBeCloseTo(0.5, 2);
  });
  it("kept and read back the same; a row an older phone moved to another storey reads right; read off the photo — not «taped»", () => {
    const [d, u] = wall(shot(32), 60, 1), rows = toElements(d, "m");
    expect(rows[0]!.confidence).toBe("drawn");
    expect(ft(drawnNow({ underlay: u }, rows))).toBe(ft(d));
    const old = rows.map((e) => ({ ...e, attrs: { ...(e.attrs as object), story: 3 } })) as typeof rows;
    expect(ft(drawnNow({ underlay: u }, old))).toBe(ft(to(d, u, 3)));
    // a drawing made before: no mark on its picture — its rows are read as they are
    expect(ft(drawnNow({ underlay: shot(32, { earth: false }) }, toElements(wall(shot(32, { earth: false }), 60, 2)[0], "m")))).toBe(60);
    expect(fromElements(rows).runs[0]!.byPhoto).toBe(true);
  });
  it("the ruler corrected: by the new scale and the same storey", () => {
    const [d, u] = wall(shot(32), 60, 2), v = setRuler(u, 64 * M)!.underlay;
    // twice as wide a picture — the camera is twice as high
    const k = ft(rescale(d, u, v)) / 120;
    expect(k).toBeGreaterThan(ft(d) / 60);
    expect(k).toBeLessThan(1);
  });
});

describe("feet and metres on one line (Google Maps): the one that gives more", () => {
  const end: P = [0, 0], per = (l: { a: P; b: P }, inches: number) => inches / Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]);
  // the founder's picture: 50 ft — 146 px, 20 m — 195 px
  const from = { ft: [-146, 0] as P, m: [-195, 0] as P, end, mPerFt: 0.4 };
  it("С26: the feet give more: picked — as they are; metres picked — the scale of the feet, the number stays (red before)", () => {
    const feet = { a: from.ft, b: end }, metres = { a: from.m, b: end };
    expect(moreTick(feet, from, "ft", 600)).toBe(feet);
    const m = moreTick(metres, from, "m", 20 * M);
    expect(per(m, 20 * M)).toBeCloseTo(600 / 146, 3);
    expect(Math.abs(m.a[0] - from.m[0])).toBeLessThan(195 * 0.02); // the end goes aside by a pixel or so: not seen
  });
  it("the metres give more: the feet by them", () => {
    const x = { ...from, ft: [-150, 0] as P, m: [-195, 0] as P };
    expect(per(moreTick({ a: x.ft, b: end }, x, "ft", 600), 600)).toBeCloseTo((20 * M) / 195, 3);
  });
  it("an end put elsewhere by hand, or a number that is not this bar's — not touched", () => {
    const off = { a: [-120, 0] as P, b: end }, metres = { a: from.m, b: end };
    expect(moreTick(off, from, "ft", 600)).toBe(off);
    expect(moreTick({ a: [-210, 3] as P, b: end }, from, "m", 20 * M).a).toEqual([-210, 3]);
    expect(moreTick(metres, { ...from, ft: [-120, 0] as P }, "m", 20 * M)).toBe(metres);
  });
});
