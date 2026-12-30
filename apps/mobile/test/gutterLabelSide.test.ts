/**
 * #4248 (design-review #4246): a gutter's length stands OUTSIDE from the house (DS §3.4) even by the edge of the canvas, and a downspout's
 * fittings word («AAA») stands by its mark across the gutter, outside first — not past the gutter's end. The fit makes the room: it counts
 * each length and word where it wants to stand (`fitLabels` with `want`), not where it stands now (inside, when there was no room outside).
 */
import { describe, expect, it } from "vitest";
import { drawing as DT, font } from "@octo/design-tokens";
import { buildScene, type Scene } from "../src/modules/gutters/canvas/scene";
import { fitTurned } from "../src/modules/gutters/canvas/outerTurn";
import { fitLabels } from "../src/modules/gutters/canvas/fitLabels";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...attrs } });
// the L of e2e 4161: a long gutter across, a short one down from its right end; a downspout near the short one's free end
const L = { runs: [run("a", [0, 0], [600, 0]), run("b", [600, 0], [600, -360])], downspouts: [{ id: "d1", runId: "b", atIn: 300, shape: "rect", size: "2x3", material: "aluminum", elbows: [{ style: "A", qty: 3 }] }] } as unknown as Drawing;
const margin = { t: 72, r: 32, b: 112, l: 32 };
const base = { fontSize: font.size.caption, padX: 4, dsText: (n: number) => `D${n}`, storyText: (n: number) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k: string, _s: boolean, deg: number) => `${deg}°` };
const pts = L.runs.flatMap((r) => [r.a, r.b]);

/** the fit as the canvas does it: the plain fit, its scene, the labels where they want to stand (or where they stand, the old way) */
const fitted = (vp: { w: number; h: number }, th: number, want: boolean): Scene => {
  const v0 = fitTurned(pts, vp, margin, th);
  const s0 = buildScene(L, { ...base, view: v0, viewport: vp, turn: th });
  const ls = fitLabels(s0, L, v0, want ? { th, gap: 4, dsPad: base.dsPad } : undefined);
  const v = fitTurned(pts, vp, margin, th, ls);
  return buildScene(L, { ...base, view: v, viewport: vp, turn: th });
};
/** the label's side of its run: + toward the face line, − toward the house */
const sideOf = (s: Scene, runId: string, x: number, y: number) => {
  const r = s.runs.find((q) => q.id === runId)!;
  const fx = r.face[0][0] - r.a[0], fy = r.face[0][1] - r.a[1];
  return Math.sign((x - r.a[0]) * fx + (y - r.a[1]) * fy);
};

describe("a length stands outside from the house by the edge too (#4248)", () => {
  for (const vp of [{ w: 390, h: 700 }, { w: 820, h: 900 }])
    for (const deg of [0, -90, 180, 90]) {
      const th = (deg * Math.PI) / 180;
      it(`${vp.w}, turned ${deg}°: every length on the side of its face line, the word across its gutter outside`, () => {
        const s = fitted(vp, th, true);
        const lens = s.labels.filter((l) => l.kind === "len");
        expect(lens).toHaveLength(2);
        for (const l of lens) expect(sideOf(s, l.id.slice(4), l.x, l.y)).toBe(1);
        const w = s.labels.find((l) => l.id === "ds:d1")!;
        expect(w).toBeTruthy();
        expect(sideOf(s, "b", w.x, w.y)).toBe(1);
        // across the gutter: on the perpendicular through the mark, not slid along it past the end
        const r = s.runs.find((q) => q.id === "b")!, m = s.ds[0]!.at;
        const ux = r.b[0] - r.a[0], uy = r.b[1] - r.a[1], ul = Math.hypot(ux, uy);
        expect(Math.abs(((w.x - m[0]) * ux + (w.y - m[1]) * uy) / ul)).toBeLessThan(1);
      });
    }
  it("the old fit (labels where they stood) left no room outside: at 390 north the short gutter's length went to the house side", () => {
    const s = fitted({ w: 390, h: 700 }, 0, false);
    const l = s.labels.find((q) => q.id === "len:b")!;
    expect(sideOf(s, "b", l.x, l.y)).toBe(-1);
  });
});
