/**
 * #1989 (spec 33 П41): on the phone the window of the picked gutter covered it — the canvas moves up or down so it stands above the
 * window (canvas/scene.ts revealView). Seen — nothing moves; under the window — the least shift; taller than the stripe — its middle in
 * the middle; the scale is never touched; a turned layer (П39) — the shift goes into its own frame.
 */
import { describe, expect, it } from "vitest";
import { revealView, toScreen, type View } from "../src/modules/gutters/canvas/scene";
import { toOuter } from "../src/modules/gutters/canvas/outerTurn";

const v: View = { k: 2, ox: 100, oy: 400 };
const band = { top: 80, bottom: 400 };
const c = { x: 195, y: 400 };
const m = 22;

describe("revealView (#1989)", () => {
  it("seen in the stripe — the same view, nothing moves", () => {
    expect(revealView(v, [[50, 200], [250, 200]], 0, c, band, m)).toBe(v);
  });
  it("under the window — up by exactly what brings it in, the scale stays", () => {
    const r = revealView(v, [[50, 600], [250, 620]], 0, c, band, m);
    expect(r.k).toBe(v.k);
    expect(r.ox).toBe(v.ox);
    expect(r.oy).toBeCloseTo(v.oy - (620 + m - band.bottom));
  });
  it("above the header — down by exactly what brings it in", () => {
    const r = revealView(v, [[50, 40]], 0, c, band, m);
    expect(r.oy).toBeCloseTo(v.oy + (band.top - (40 - m)));
  });
  it("taller than the stripe — its middle in the middle", () => {
    const r = revealView(v, [[50, 0], [50, 900]], 0, c, band, m);
    expect(r.oy).toBeCloseTo(v.oy + ((band.top + band.bottom) / 2 - 450));
  });
  it("a turned layer: the point comes into the stripe on the SCREEN", () => {
    const th = Math.PI / 6;
    const plan: [number, number] = [120, -150];
    const before = toScreen(v, plan);
    expect(toOuter(th, c.x, c.y, before[0], before[1]).y).toBeGreaterThan(band.bottom);
    const r = revealView(v, [before], th, c, band, m);
    const s = toScreen(r, plan);
    const y = toOuter(th, c.x, c.y, s[0], s[1]).y;
    expect(y + m).toBeCloseTo(band.bottom);
    expect(r.k).toBe(v.k);
  });
  it("nothing picked, a broken stripe or a broken point — the same view", () => {
    expect(revealView(v, [], 0, c, band, m)).toBe(v);
    expect(revealView(v, [[0, 900]], 0, c, { top: 300, bottom: 200 }, m)).toBe(v);
    expect(revealView(v, [[0, Number.NaN]], 0, c, band, m)).toBe(v);
  });
});
