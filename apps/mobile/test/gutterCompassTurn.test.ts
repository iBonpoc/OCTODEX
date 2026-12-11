/**
 * #4161 (founder 10.12: «кнопка, которая выравнивает север, юг, запад, восток… я на неё нажимал, и оно постоянно чертеж крутило по
 * кругу»; leader's decisions 11.12 by the design- and crm-review — spec 33-gutters-windows «Компас крутит чертёж»):
 * С1: each press — the next right angle counter-clockwise; four presses — north up again; a view turned by fingers between two sides goes
 *     on to the next one that way (not back, not +90° past it).
 * С2: the side on top — N → E → S → W.
 * С3: after the turn the whole drawing is inside the free part of the canvas (about the canvas's centre it left the screen).
 */
import { describe, expect, it } from "vitest";
import { nextQuarter, normAngle, sideUp } from "../src/modules/gutters/canvas/viewRotate";
import { fitTurned, toOuter } from "../src/modules/gutters/canvas/outerTurn";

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
