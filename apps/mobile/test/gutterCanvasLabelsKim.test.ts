/**
 * #1185 (founder's «David Kim» sample, build 1152, docs/specs/img/founder-kim/ 2–3): zoomed out, the small elements' words
 * lay on each other and on the lines. A word stands off every line and sign; the ones that cannot are hidden (#5521).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { overlaps, segmentHitsBox } from "../src/modules/gutters/canvas/labels";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import { kim } from "./fixtures/kimSheet";

const boxOf = (l: { x: number; y: number; w: number; h: number }) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });

describe("a segment and a box", () => {
  const q = { x0: 10, y0: 10, x1: 20, y1: 20 };
  it("crosses, touches inside, misses", () => {
    expect(segmentHitsBox([0, 15], [30, 15], q)).toBe(true);
    expect(segmentHitsBox([15, 0], [15, 30], q)).toBe(true);
    expect(segmentHitsBox([12, 12], [14, 14], q)).toBe(true);
    expect(segmentHitsBox([0, 0], [30, 5], q)).toBe(false);
    expect(segmentHitsBox([0, 25], [30, 25], q)).toBe(false);
    expect(segmentHitsBox([25, 0], [25, 30], q)).toBe(false);
    expect(segmentHitsBox([0, 0], [9, 9], q)).toBe(false);
  });
});

describe("the founder's sample zoomed out", () => {
  const pts = kim.runs.flatMap((r) => [r.a, r.b]);
  for (const vp of [{ w: 390, h: 700 }, { w: 390, h: 420 }, { w: 820, h: 900 }]) {
    it(`${vp.w}×${vp.h}: labels clear of each other and of every gutter's line`, () => {
      const view = fitView(pts, vp, 40);
      const sc = buildScene(kim, { view, viewport: vp, fontSize: 14, padX: 4, lenWithStory: true, dsPad: 7, dsText: (n) => `D${n}`, storyText: (n) => `эт ${n}`, cornerText: (_k, _s, a) => `наруж. ${a}°` });
      expect(sc.labels.length).toBeGreaterThan(3);
      for (let i = 0; i < sc.labels.length; i++) for (let j = i + 1; j < sc.labels.length; j++) expect(overlaps(boxOf(sc.labels[i]!), boxOf(sc.labels[j]!)), `${sc.labels[i]!.text} / ${sc.labels[j]!.text}`).toBe(false);
      for (const l of sc.labels) for (const r of sc.runs) expect(segmentHitsBox(r.a, r.b, boxOf(l)), `«${l.text}» on ${r.id}`).toBe(false);
    });
  }
});

describe("the picked downspout's word stays", () => {
  // 14 close parallel gutters, a downspout on the middle one: zoomed out there is no clear place for its word
  const a = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
  const runs = Array.from({ length: 14 }, (_, i) => ({ id: `r${i}`, a: [0, i * 30] as [number, number], b: [600, i * 30] as [number, number], attrs: a }));
  const ds = { id: "d1", runId: "r7", atIn: 300, shape: "rect", size: "2x3", material: "aluminum", elbows: [{ style: "A", qty: 1 }, { style: "B", qty: 1 }] };
  const d = { runs, downspouts: [ds] } as never;
  const vp = { w: 390, h: 420 };
  const view = fitView(runs.flatMap((r) => [r.a, r.b]), vp, 20);
  const o = { view, viewport: vp, fontSize: 14, padX: 4, lenWithStory: false, dsPad: 7, dsText: (n: number) => `D${n}`, storyText: (n: number) => `эт ${n}` };
  it("the picked downspout keeps its word; an unpicked one never lies over a line", () => {
    const picked = buildScene(d, { ...o, selected: "d1" } as never);
    expect(picked.labels.some((l) => l.id === "ds:d1"), "picked").toBe(true);
    const idle = buildScene(d, { ...o, selected: null } as never);
    for (const l of idle.labels) for (const r of idle.runs) expect(segmentHitsBox(r.a, r.b, boxOf(l)), l.id).toBe(false);
  });
});
