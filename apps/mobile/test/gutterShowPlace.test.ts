/**
 * #4162: a press on a hint of «Проверка чертежа» brings its place into the free part of the canvas (spec 79 С4: «нажатие на строку
 * выделяет эти концы» — the place has to be seen).
 */
import { describe, expect, it } from "vitest";
import { showPlace, toScreen, type View } from "../src/modules/gutters/canvas/scene";

const vp = { w: 390, h: 800 };
const m = { t: 100, r: 0, b: 150, l: 0 };
const inFree = (v: View, p: [number, number]) => { const [x, y] = toScreen(v, p); return x >= m.l - 1e-6 && x <= vp.w - m.r + 1e-6 && y >= m.t - 1e-6 && y <= vp.h - m.b + 1e-6; };

describe("unit:gutterShowPlace — the hint's place on screen (#4162)", () => {
  it("С4: a place off the screen — centred at the person's scale", () => {
    const v: View = { k: 2, ox: 0, oy: 400 };
    const place: [number, number][] = [[600, 0], [660, 0]];
    const n = showPlace(v, place, vp, m);
    expect(n.k).toBe(2);
    for (const p of place) expect(inFree(n, p)).toBe(true);
  });
  it("С4: a place already seen — the view as it is (nothing jumps)", () => {
    const v: View = { k: 2, ox: 0, oy: 400 };
    expect(showPlace(v, [[50, 0], [100, 0]], vp, m)).toBe(v);
  });
  it("С4: a place under the covered bottom (the toolbar) is not «seen» — it is brought up", () => {
    const v: View = { k: 2, ox: 0, oy: 400 };
    const place: [number, number][] = [[50, -150], [100, -150]];
    const n = showPlace(v, place, vp, m);
    for (const p of place) expect(inFree(n, p)).toBe(true);
  });
  it("С4: a place bigger than the free space at this scale — fitted whole", () => {
    const v: View = { k: 10, ox: 0, oy: 400 };
    const place: [number, number][] = [[0, 0], [300, 0]];
    const n = showPlace(v, place, vp, m);
    expect(n.k).toBeLessThan(10);
    for (const p of place) expect(inFree(n, p)).toBe(true);
  });
});
