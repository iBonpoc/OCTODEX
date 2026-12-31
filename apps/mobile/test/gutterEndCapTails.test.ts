/**
 * #3830 — the end cap window's review tails (design-reviewer + crm-reviewer, 09.12.2026, both agreed):
 * п.1 the end cap's window is an action sheet (no «Сохранить»; partWindow test), п.4 after «Повернуть лицевую сторону» the line's face is
 * lit for a moment (`flippedRuns`, `flashFace`; since #5521 — the house's band on its new side).
 */
import { describe, expect, it } from "vitest";
import { buildScene, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { flipFace } from "../src/modules/gutters/canvas/edit";
import { houseSides } from "../src/modules/gutters/geometry";
import { flippedRuns } from "../src/modules/gutters/draw/endCapAction";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS } });
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 700 }, fontSize: 13, padX: 4, dsText: (n) => `DS ${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8 };

describe("п.4: the flipped line's face is lit for a moment", () => {
  const corner: Drawing = { runs: [run("a", [0, 0], [200, 0]), run("b", [200, 0], [200, 150]), run("c", [500, 500], [700, 500])], downspouts: [] };
  it("flippedRuns: the whole line that turned, not the other lines", () => {
    const next = flipFace(corner, "a");
    const lit = flippedRuns(corner.runs, next.runs, houseSides(corner), houseSides(next));
    expect(lit.sort()).toEqual(["a", "b"]);
    expect(flippedRuns(corner.runs, corner.runs, houseSides(corner), houseSides(corner))).toEqual([]);
  });
  it("the scene marks those runs `flash`, and no others", () => {
    const s = buildScene(corner, { ...opts, flashFace: ["a", "b"] });
    expect(s.runs.filter((r) => r.flash).map((r) => r.id).sort()).toEqual(["a", "b"]);
    expect(buildScene(corner, opts).runs.some((r) => r.flash)).toBe(false);
  });
});
