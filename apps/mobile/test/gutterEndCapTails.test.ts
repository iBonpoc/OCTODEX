/**
 * #3830 — the end cap window's review tails (design-reviewer + crm-reviewer, 09.12.2026, both agreed):
 * п.1 the end cap's window is an action sheet (no «Сохранить»; partWindow test), п.4 after «Сменить сторону лица» the line's face is
 * lit for a moment (`flippedRuns`, `flashFace`), п.7 the face's dashes stop short of the cap's bar — no «Г» (`trimFace`).
 */
import { describe, expect, it } from "vitest";
import { drawing } from "@octo/design-tokens";
import { buildScene, FACE_CAP_GAP, trimFace, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { flipFace, setCapOff } from "../src/modules/gutters/canvas/edit";
import { houseSides } from "../src/modules/gutters/geometry";
import { flippedRuns } from "../src/modules/gutters/draw/endCapAction";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS } });
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 700 }, fontSize: 13, padX: 4, gap: 4, dsText: (n) => `DS ${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8 };
const len = (f: [[number, number], [number, number]]) => Math.hypot(f[1][0] - f[0][0], f[1][1] - f[0][1]);

describe("п.7: the face stops short of an end cap's bar", () => {
  it("the gap is the bar's thickness and the label gap (tokens, no number of its own)", () => {
    expect(FACE_CAP_GAP).toBe(drawing.endCapW + drawing.labelGap);
  });
  it("trimmed at the capped ends only, along the line", () => {
    const f: [[number, number], [number, number]] = [[0, 8], [100, 8]];
    expect(trimFace(f, true, true, 7)).toEqual([[7, 8], [93, 8]]);
    expect(trimFace(f, true, false, 7)).toEqual([[7, 8], [100, 8]]);
    expect(trimFace(f, false, false, 7)).toBe(f);
  });
  it("a short line is never turned round: at most half its length each way", () => {
    const f: [[number, number], [number, number]] = [[0, 0], [6, 0]];
    const t = trimFace(f, true, true, 7);
    expect(t[0][0]).toBeLessThanOrEqual(t[1][0]);
  });
  it("the scene: a lone gutter (two caps) has its face shorter than the gutter by the gap at both ends; a joint end is not trimmed", () => {
    const lone: Drawing = { runs: [run("a", [0, 0], [200, 0])], downspouts: [] };
    const s = buildScene(lone, opts);
    expect(s.caps).toHaveLength(2);
    expect(len(s.runs[0]!.face)).toBeCloseTo(200 - 2 * FACE_CAP_GAP, 6);
    // an end without a cap (the crew butts it to a wall): the face runs to that end
    const open = buildScene(setCapOff(lone, "a", 1, true), opts);
    expect(len(open.runs[0]!.face)).toBeCloseTo(200 - FACE_CAP_GAP, 6);
  });
});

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
