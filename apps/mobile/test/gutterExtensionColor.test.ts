/**
 * #4164 (founder 10.12: «переходники… должны быть такого же цвета, как и даунспот»): an extension at the foot of a painted downspout is
 * the downspout's colour in the parts, the estimate and the supplier's order — elbows and offsets already were (the engine's dsAttrs),
 * the extension came out colourless: the drawing never gave the engine the bottom's colour. A mill downspout's extension and a splash
 * block (concrete) stay without one.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout } from "../src/modules/gutters/geometry";

const run = { id: "r1", a: [0, 0] as [number, number], b: [480, 0] as [number, number], attrs: { ...DEFAULT_RUN_ATTRS } };
const ds = (extra: Partial<DrawnDownspout>): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 24, color: "brown", bottom: { kind: "extension" }, ...extra }) as DrawnDownspout;
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
const ext = (d: Drawing) => parts(d).find((p) => p.attrs.part === "extension");

describe("unit:gutterExtensionColor — the extension is the downspout's colour (#4164)", () => {
  it("a painted downspout: its extension carries its colour (as its elbows and offsets do — the engine's dsAttrs)", () => {
    const d = { runs: [run], downspouts: [ds({})] } as unknown as Drawing;
    expect(ext(d)?.attrs.color).toBe("brown");
    expect(ext(d)?.key).toMatch(/\.brown$/);
  });
  it("a mill downspout: no colour on the extension", () => {
    const d = { runs: [run], downspouts: [ds({ color: undefined, finish: "mill" })] } as unknown as Drawing;
    expect(ext(d)).toBeTruthy();
    expect(ext(d)?.attrs.color).toBeUndefined();
  });
  it("a splash block is concrete: no colour", () => {
    const d = { runs: [run], downspouts: [ds({ bottom: { kind: "splash_block" } })] } as unknown as Drawing;
    const sb = parts(d).find((p) => p.attrs.part === "splash_block");
    expect(sb).toBeTruthy();
    expect(sb?.attrs.color).toBeUndefined();
  });
});
