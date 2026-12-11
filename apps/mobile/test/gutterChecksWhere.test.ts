/**
 * #4251: «где» under a hint of the drawing check. A downspout whose gutter is gone (`ds_off_run`) has no number (#4159: it is on no canvas
 * and no paper) — it is told by its kind and size in the words of its window, «Downspout · Smooth Square · 2×3″», not by the bare word.
 */
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const d = {
  runs: [{ id: "r1", a: [0, 0] as [number, number], b: [120, 0] as [number, number], attrs }],
  downspouts: [{ id: "d1", runId: "r1", atIn: 0, shape: "rect", size: "2x3", material: "aluminum", elbows: [] }, { id: "d2", runId: "gone", atIn: 0, shape: "rect", dsStyle: "plain", size: "3x4", material: "aluminum", elbows: [] }],
} as never;

describe("«где» of a downspout on no gutter (#4251)", () => {
  it("names it by its kind and size, as its window does", () => {
    const h = drawingChecks(d).find((x) => x.code === "ds_off_run")!;
    expect(h).toBeTruthy();
    const ru = hintText(tFor("ru"), h, d, "ftin");
    expect(ru.where).toMatch(/^Downspout · .+ · 3×4/);
    expect(ru.where).not.toBe("Downspout");
    expect(hintText(tFor("en"), h, d, "ftin").where).toMatch(/^Downspout · .+ · 3×4/);
  });
});
