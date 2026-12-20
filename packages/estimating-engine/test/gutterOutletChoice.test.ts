import { describe, it, expect } from "vitest";
import { computeGutterParts, type MeasuredRun, type MeasuredDownspout, type MeasurementInput, type PartQty } from "../src/gutterParts.js";

/**
 * #535 (founder 20.12: «эти аутлеты нужно делать на выбор… круглый даунспот — круглые; квадратный — или квадратные, или круглые»;
 * spec 33-gutters-parts П18.16 С1–С3): the outlet's own shape and size. Unset — the pipe's: the same keys, attributes and quantities as
 * before (an old measurement never changes its estimate).
 */
const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "5", material: "alu_032", color: "white", story: 1, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "2x3", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], wall: "wood", ...o,
});
const calc = (i: Partial<MeasurementInput> & Pick<MeasurementInput, "runs">) => computeGutterParts({ corners: [], downspouts: [], ...i }).parts;
const strip = (parts: PartQty[]) => parts.map((p) => ({ key: p.key, qty: p.qty.toString(), attrs: p.attrs }));
const outlets = (parts: PartQty[]) => parts.filter((p) => p.attrs.part === "outlet");

describe("#535: the outlet on choice", () => {
  it("С1: an old measurement (no `outlet`) — every part, key, attribute and quantity as before", () => {
    const base = { runs: [run({ id: "r", lengthIn: 360 })], downspouts: [ds({ id: "d", runId: "r", atIn: 30, outletScreen: true } as never)] };
    const before = strip(calc(base));
    const withUnset = strip(calc({ ...base, downspouts: [{ ...base.downspouts[0]!, outlet: undefined }] }));
    expect(withUnset).toEqual(before);
    expect(outlets(calc(base)).map((p) => p.key)).toEqual(["outlet.k.5.alu_032.white.rect.2x3"]);
  });
  it("С2: a 2×3 pipe with a round 2⅜″ outlet — the outlet and its screen are round 2-3/8; the pipe stays 2×3", () => {
    const parts = calc({ runs: [run({ id: "r", lengthIn: 360 })], downspouts: [ds({ id: "d", runId: "r", outletScreen: true, outlet: { shape: "round", size: "2-3/8" } })] });
    const o = outlets(parts);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ key: "outlet.k.5.alu_032.white.round.2-3/8", attrs: { part: "outlet", shape: "round", size: "2-3/8", gutterSize: "5" } });
    expect(o[0]!.qty.toString()).toBe("1");
    expect(parts.find((p) => p.attrs.part === "outlet_screen")).toMatchObject({ key: "outletscreen.round.2-3/8" });
    expect(parts.some((p) => p.attrs.part === "ds" && p.attrs.shape === "rect" && p.attrs.size === "2x3") || parts.some((p) => /^ds\./.test(p.key) && /rect\.2x3/.test(p.key))).toBe(true);
  });
  it("С3: a round pipe never takes a rectangular outlet (ignored — the pipe's own)", () => {
    const parts = calc({ runs: [run({ id: "r", lengthIn: 360 })], downspouts: [ds({ id: "d", runId: "r", shape: "round", size: "3", elbows: [], outlet: { shape: "rect", size: "2x3" } })] });
    expect(outlets(parts).map((p) => [p.attrs.shape, p.attrs.size])).toEqual([["round", "3"]]);
  });
  it("an outlet only (#4160) takes the chosen outlet too", () => {
    const parts = calc({ runs: [run({ id: "r", lengthIn: 360 })], downspouts: [ds({ id: "d", runId: "r", outletOnly: true, outlet: { shape: "round", size: "2-3/4" } })] });
    expect(outlets(parts).map((p) => p.key)).toEqual(["outlet.k.5.alu_032.white.round.2-3/4"]);
  });
});
