/**
 * #4246: the labels of a turned canvas are laid out where the turned screen shows them. The canvas layer is turned by θ about the canvas's
 * centre; the screen shows the screen rectangle of it, and every word is drawn level on the screen. Before, the layout took the layer's own
 * rectangle: at 820 with east on top (θ = −90°) the top of the screen lay outside it, and «№2 · 18′9″» and «90°» hid with room for them.
 */
import { describe, expect, it } from "vitest";
import { font } from "@octo/design-tokens";
import { buildScene, type SceneLabel } from "../src/modules/gutters/canvas/scene";
import { fitTurned, toOuter } from "../src/modules/gutters/canvas/outerTurn";
import { findCorners, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...attrs } });
// the L of e2e 4161 at 820: a long gutter across, a short one down from its right end
const L: Drawing = { runs: [run("a", [0, 0], [600, 0]), run("b", [600, 0], [600, -170])], downspouts: [] };
const margin = { t: 72, r: 16, b: 112, l: 16 };

const sceneAt = (vp: { w: number; h: number }, th: number, turn = th) => {
  const view = fitTurned(L.runs.flatMap((r) => [r.a, r.b]), vp, margin, th);
  return buildScene(L, { view, viewport: vp, turn, pickedCorner: findCorners(L)[0]!.id, fontSize: font.size.caption, padX: 4, dsText: (n) => `DS ${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k, _s, deg) => `${deg}°` });
};
/** a label's box on the screen: its centre turned with the layer, its size level (the painter turns the words back) */
const onScreen = (l: SceneLabel, vp: { w: number; h: number }, th: number) => {
  const c = toOuter(th, vp.w / 2, vp.h / 2, l.x, l.y);
  return { x0: c.x - l.w / 2, y0: c.y - l.h / 2, x1: c.x + l.w / 2, y1: c.y + l.h / 2 };
};
const hit = (p: ReturnType<typeof onScreen>, q: ReturnType<typeof onScreen>) => p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;

describe("a turned canvas lays its labels out on the screen it shows (#4246)", () => {
  for (const vp of [{ w: 390, h: 700 }, { w: 820, h: 1000 }, { w: 1280, h: 700 }])
    for (const deg of [0, -90, 180, 90, -30]) {
      const th = (deg * Math.PI) / 180;
      it(`${vp.w}×${vp.h}, turned ${deg}°: both lengths and the angle are written, inside the screen, none on another`, () => {
        const s = sceneAt(vp, th);
        expect(s.labels.map((l) => l.kind).filter((k) => k !== "cap").sort()).toEqual(["corner", "len", "len"]);
        const boxes = s.labels.map((l) => onScreen(l, vp, th));
        for (const b of boxes) {
          expect(b.x0).toBeGreaterThanOrEqual(-0.01);
          expect(b.y0).toBeGreaterThanOrEqual(-0.01);
          expect(b.x1).toBeLessThanOrEqual(vp.w + 0.01);
          expect(b.y1).toBeLessThanOrEqual(vp.h + 0.01);
        }
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(hit(boxes[i]!, boxes[j]!)).toBe(false);
      });
    }
  it("not turned: the layout is the same as without the option (θ = 0 changes nothing)", () => {
    const vp = { w: 820, h: 1000 };
    const view = fitTurned(L.runs.flatMap((r) => [r.a, r.b]), vp, margin, 0);
    const o = { view, viewport: vp, fontSize: font.size.caption, padX: 4, dsText: (n: number) => `DS ${n}`, storyText: (n: number) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k: string, _s: boolean, deg: number) => `${deg}°` };
    expect(buildScene(L, { ...o, turn: 0 }).labels).toEqual(buildScene(L, o).labels);
  });
});
