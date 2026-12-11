/**
 * #4161 (founder 10.12: «кнопка, которая выравнивает север, юг, запад, восток… я на неё нажимал, и оно постоянно чертеж крутило по
 * кругу»; leader's decisions 11.12 by the design- and crm-review — spec 33-gutters-windows «Компас крутит чертёж»):
 * С1: each press — the next right angle counter-clockwise; four presses — north up again; a view turned by fingers between two sides goes
 *     on to the next one that way (not back, not +90° past it).
 * С2: the side on top — N → E → S → W.
 * С3: after the turn the whole drawing is inside the free part of the canvas (about the canvas's centre it left the screen).
 */
import { describe, expect, it } from "vitest";
import { nextQuarter, northTurn, normAngle, sideUp } from "../src/modules/gutters/canvas/viewRotate";
import { fitTurned, hitsBox, toOuter } from "../src/modules/gutters/canvas/outerTurn";

const Q = Math.PI / 2;
const deg = (r: number) => Math.round((normAngle(r) * 180) / Math.PI) || 0; // −0 after a full round is 0

describe("#4161: the compass turns the drawing round", () => {
  it("С1: the next side counter-clockwise; four presses — north again; between sides — on to the next", () => {
    let r = 0;
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      r = nextQuarter(r);
      seen.push(deg(r));
    }
    expect(seen).toEqual([-90, 180, 90, 0]);
    // a view turned by fingers: 50° clockwise → on counter-clockwise to 0°; −30° → −90°; exactly on a side → the next one
    expect(deg(nextQuarter((50 * Math.PI) / 180))).toBe(0);
    expect(deg(nextQuarter((-30 * Math.PI) / 180))).toBe(-90);
    expect(deg(nextQuarter(-Q))).toBe(180);
    // float noise on a side is the side itself
    expect(deg(nextQuarter(-Q + 1e-9))).toBe(180);
  });

  it("С2: the side on top — north, east, south, west", () => {
    const sides = [0, nextQuarter(0), nextQuarter(nextQuarter(0)), nextQuarter(nextQuarter(nextQuarter(0)))].map(sideUp);
    expect(sides).toEqual(["n", "e", "s", "w"]);
    expect(sideUp(2 * Math.PI)).toBe("n");
  });

  it("С3: the whole drawing inside the free part of the canvas after a turn", () => {
    // an L of gutters (plan inches, y up), a phone canvas with the header, the toolbar and the chips over it
    const pts: [number, number][] = [[0, 0], [600, 0], [600, -300]];
    const vp = { w: 390, h: 700 };
    const m = { t: 80, r: 32, b: 160, l: 32 };
    for (const th of [-Q, Math.PI, Q, 0]) {
      const v = fitTurned(pts, vp, m, th);
      for (const [x, y] of pts) {
        const inner = { x: v.ox + x * v.k, y: v.oy - y * v.k };
        const s = toOuter(th, vp.w / 2, vp.h / 2, inner.x, inner.y);
        expect(s.x).toBeGreaterThanOrEqual(m.l - 0.01);
        expect(s.x).toBeLessThanOrEqual(vp.w - m.r + 0.01);
        expect(s.y).toBeGreaterThanOrEqual(m.t - 0.01);
        expect(s.y).toBeLessThanOrEqual(vp.h - m.b + 0.01);
      }
    }
  });
});

// #4210: a long press on the compass — north up at once, the short way (Maps: its compass is north in one tap)
describe("#4210: a long press on the compass — north up, the short way", () => {
  const D = Math.PI / 180;
  it("from any side or angle: north (0°), turning never more than 180°", () => {
    for (const a of [-Q, Math.PI, Q, 50 * D, -30 * D, 179 * D, -179 * D, 3 * Math.PI, -5 * Q]) {
      const to = northTurn(a);
      expect(deg(to)).toBe(0);
      expect(Math.abs(to - a)).toBeLessThanOrEqual(Math.PI + 1e-9);
      expect(sideUp(to)).toBe("n");
    }
  });
  it("the needle goes the short way: east on top (−90°) back clockwise by 90°, not on round by 270°", () => {
    expect(northTurn(-Q)).toBeCloseTo(0);
    expect(northTurn(-3 * Q)).toBeCloseTo(-2 * Math.PI); // after three presses: on to the full turn, 90° more
    expect(northTurn(5 * Q)).toBeCloseTo(2 * Math.PI);
  });
  it("north already up: nothing to turn", () => {
    expect(northTurn(0)).toBe(0);
    expect(northTurn(2 * Math.PI)).toBeCloseTo(2 * Math.PI);
  });
});

// #4243: the labels counted where each stands, not the widest on every side (north up on 390 came out half the opening's fit)
describe("#4243: a turned view's fit counts each label where it stands", () => {
  const pts: [number, number][] = [[0, 0], [600, 0], [600, -300]];
  const vp = { w: 390, h: 700 };
  const m = { t: 80, r: 32, b: 160, l: 32 };
  // a length over the long gutter (above its middle), one beside the short one (to its right), a downspout's word under its far end
  const labels = [
    { at: [300, 0] as const, off: [0, -18] as const, w: 110, h: 20 },
    { at: [600, -150] as const, off: [62, 0] as const, w: 100, h: 20 },
    { at: [0, 0] as const, off: [0, 24] as const, w: 36, h: 20 },
  ];
  const screenOf = (v: { k: number; ox: number; oy: number }, th: number, x: number, y: number) => toOuter(th, vp.w / 2, vp.h / 2, v.ox + v.k * x, v.oy - v.k * y);
  it("north up: no smaller than it must be — tight to the free width, far larger than the old room (the widest label on every side)", () => {
    const v = fitTurned(pts, vp, m, 0, labels);
    const lw = Math.max(...labels.map((l) => l.w)), lh = Math.max(...labels.map((l) => l.h));
    const old = fitTurned(pts, vp, { t: m.t + 2 * lh, r: m.r + lw, b: m.b + 2 * lh, l: m.l + lw }, 0);
    expect(v.k).toBeGreaterThan(old.k * 1.5);
    // the lines and the boxes take the free width exactly (a hair larger would not fit)
    const xs = [...pts.map((p) => p[0] * v.k), ...labels.flatMap((l) => [l.at[0] * v.k + l.off[0] - l.w / 2, l.at[0] * v.k + l.off[0] + l.w / 2])];
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(vp.w - m.l - m.r, 3);
  });
  it("every side: the lines and every label box inside the free part of the canvas", () => {
    for (const th of [0, -Q, Math.PI, Q]) {
      const v = fitTurned(pts, vp, m, th, labels);
      for (const [x, y] of pts) {
        const s = screenOf(v, th, x, y);
        expect(s.x).toBeGreaterThanOrEqual(m.l - 0.5); expect(s.x).toBeLessThanOrEqual(vp.w - m.r + 0.5);
        expect(s.y).toBeGreaterThanOrEqual(m.t - 0.5); expect(s.y).toBeLessThanOrEqual(vp.h - m.b + 0.5);
      }
      for (const l of labels) {
        const a = screenOf(v, th, l.at[0], l.at[1]);
        // the offset turns with the layer; the box stays level
        const o = toOuter(th, 0, 0, l.off[0], l.off[1]);
        const cx = a.x + o.x, cy = a.y + o.y;
        expect(cx - l.w / 2).toBeGreaterThanOrEqual(m.l - 0.5); expect(cx + l.w / 2).toBeLessThanOrEqual(vp.w - m.r + 0.5);
        expect(cy - l.h / 2).toBeGreaterThanOrEqual(m.t - 0.5); expect(cy + l.h / 2).toBeLessThanOrEqual(vp.h - m.b + 0.5);
      }
    }
  });
  it("no labels: the points' own fit, as before", () => {
    expect(fitTurned(pts, vp, m, Q, [])).toEqual(fitTurned(pts, vp, m, Q));
  });
});

// #4244: the compass's corner — the fit is done again below it only when a line or a label comes into it
describe("#4244: hitsBox — anything of the drawing in the compass's corner", () => {
  const vp = { w: 448, h: 900 };
  const v = { k: 1, ox: 100, oy: 300 }; // unturned: screen = (100 + x, 300 − y)
  const corner = { x0: 348, y0: 0, x1: 448, y1: 144 };
  it("a point inside; one outside; a label's box reaching in by its offset", () => {
    expect(hitsBox([[300, 200]], [], v, 0, vp, corner)).toBe(true); // (400, 100)
    expect(hitsBox([[0, 0], [200, 0]], [], v, 0, vp, corner)).toBe(false); // (100..300, 300)
    expect(hitsBox([[200, 160]], [{ at: [200, 160], off: [40, 0], w: 30, h: 20 }], v, 0, vp, corner)).toBe(true); // the point at (300, 140), its label 325..355
    expect(hitsBox([[200, 160]], [{ at: [200, 160], off: [0, 30], w: 30, h: 20 }], v, 0, vp, corner)).toBe(false);
  });
  it("turned: a point brought into the corner by the layer's turn", () => {
    // turned by π about the centre (224, 450): (100 + x, 300 − y) → (348 − x, 600 + y)
    expect(hitsBox([[-50, -500]], [], v, Math.PI, vp, corner)).toBe(true); // (398, 100)
    expect(hitsBox([[-50, -500]], [], v, 0, vp, corner)).toBe(false); // unturned (50, 800)
  });
});

