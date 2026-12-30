/** #818: a picked gutter's joint is its handle too (the arc of an angle is gone, #5521: an unmarked right angle is 90°, another is said in degrees). */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import type { Drawing } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const L: Drawing = { runs: [{ id: "A", a: [0, 0], b: [600, 0], attrs }, { id: "B", a: [600, 0], b: [600, 400], attrs }], downspouts: [] };
const vp = { w: 390, h: 600 };
const opts = (d: Drawing, selected: string | null = null) => ({ view: fitView(d.runs.flatMap((r) => [r.a, r.b]), vp, 40), viewport: vp, fontSize: 14, padX: 4, dsPad: 7, dsText: (n: number) => `D${n}`, storyText: (n: number) => `эт ${n}`, selected });

describe("the ring on a picked gutter's joint (the handle)", () => {
  it("only when one of its two gutters is picked", () => {
    expect(buildScene(L, opts(L, null)).corners[0]!.handle).toBe(false);
    expect(buildScene(L, opts(L, "A")).corners[0]!.handle).toBe(true);
    expect(buildScene(L, opts(L, "B")).corners[0]!.handle).toBe(true);
    expect(buildScene(L, opts(L, "nothing")).corners[0]!.handle).toBe(false);
  });
});
