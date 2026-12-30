/**
 * #3443 (founder 02.12, #3429: «эндкапы и даунспоты одинаково на чертеже обозначаются. Нужно как-то их изменить»; DS §19а, spec 77 §4.6;
 * «Одна ДС» №4 — variant А): an end cap is a bar ACROSS the gutter's end, «L/R» beyond it along the gutter. The scene gives each cap the
 * direction out of its end; the letter stands outside the gutter, inside the finger's 44 zone round the end.
 */
import { describe, expect, it } from "vitest";
import { drawing, drawSign, size } from "@octo/design-tokens";
import { HANDLE, HANDLE_END } from "../src/modules/gutters/canvas/signs";
import { buildScene, capZoneHalf, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS } });
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 700 }, fontSize: 13, padX: 4, dsText: (n) => `DS ${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k, _s, d) => `${d}°`, lenWithStory: true };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]!;

describe("End Cap mark: the bar across the end (#3443)", () => {
  const cases: Record<string, Drawing> = {
    across: { runs: [run("a", [0, 0], [200, 0])], downspouts: [] },
    down: { runs: [run("a", [0, 0], [0, 200])], downspouts: [] },
    slanted: { runs: [run("a", [0, 0], [120, 160])], downspouts: [] },
  };
  for (const [name, d] of Object.entries(cases)) {
    it(`${name}: each cap's direction points out of its own end, along the gutter`, () => {
      const s = buildScene(d, opts);
      expect(s.caps).toHaveLength(2);
      const r = s.runs[0]!;
      for (const k of s.caps) {
        expect(Math.hypot(k.dir[0], k.dir[1])).toBeCloseTo(1, 9);
        const inward = k.end ? [r.a[0] - r.b[0], r.a[1] - r.b[1]] : [r.b[0] - r.a[0], r.b[1] - r.a[1]];
        expect(dot(k.dir, inward)).toBeLessThan(0); // out of the end, not into the gutter
        expect(Math.abs(k.dir[0] * inward[1] - k.dir[1] * inward[0])).toBeLessThan(1e-6); // along the gutter
      }
    });
  }

  it("the letter: beyond the bar, along the gutter, inside the unseen zone; the zone at least 44; a picked gutter's — past its handle", () => {
    const near = { ...opts, view: { k: 2, ox: 80, oy: 300 } }, d = { runs: [run("a", [0, 0], [110, 0])], downspouts: [] };
    for (const selected of [null, "a"]) {
      const s = buildScene(d, { ...near, selected });
      for (const c of s.signs.caps) {
        const l = s.labels.find((x) => x.id === c.id)!, k = s.caps.find((x) => x.id === c.id)!, away = (l.x - c.at[0]) * k.dir[0];
        expect(l.text).toBe(k.side);
        expect(l.y).toBeCloseTo(c.at[1], 6);
        expect(away - l.w / 2).toBeGreaterThanOrEqual(selected ? HANDLE_END + HANDLE : drawSign.capW / 2);
        if (!selected) expect(away + l.w / 2).toBeLessThanOrEqual(capZoneHalf(1, size.hitMin));
      }
    }
    for (const scale of [1, drawing.liftScale]) expect(capZoneHalf(scale, size.hitMin)).toBeGreaterThanOrEqual(size.hitMin / 2);
  });

  it("a gutter of no length: a direction all the same (no NaN)", () => {
    const s = buildScene({ runs: [run("a", [30, 30], [30, 30])], downspouts: [] }, opts);
    for (const k of s.caps) expect(Number.isFinite(k.dir[0]) && Number.isFinite(k.dir[1])).toBe(true);
  });
});
