/**
 * #535 (founder 20.12; spec 33-gutters-parts П18.16 С1–С4): the outlet on choice in the app — the field's values, what it writes, the
 * size in words, the starting prices of the founder's list (round outlets $1.89, Fascia end caps 5″ $3.78 / 6″ $4.83), and a drawing
 * without the choice counted as before.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { outletKey, outletOptions, outletPatch } from "../src/modules/gutters/draw/outletPick";
import { sizeText } from "../src/modules/gutters/sizeText";
import { founderCostCents } from "../src/modules/gutters/founderPrices";
import { matchAttrs } from "../src/modules/gutters/prices";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { MODULE_CHOICES as ch, newDsAttrs } from "../src/modules/gutters/settings";
import { dsFor, likeElement } from "../src/modules/gutters/canvas/toolDefaults";

const drawing = (outlet?: { shape: "rect" | "round"; size: string }, run = {}): Drawing => ({
  runs: [{ id: "r1", a: [0, 0], b: [360, 0], attrs: { ...DEFAULT_RUN_ATTRS, ...run } }],
  downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 20, shape: "rect", size: "2x3", ...(outlet ? { outlet } : {}) }],
});
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;

describe("#535: the outlet field", () => {
  it("С3: a rectangular pipe — its own and the round 2⅜″ / 2¾″; a round pipe — round only, its own size first", () => {
    expect(outletOptions({ shape: "rect", size: "2x3" })).toEqual(["", "round:2-3/8", "round:2-3/4"]);
    expect(outletOptions({ shape: "round", size: "3" })).toEqual(["", "round:2-3/8", "round:2-3/4"]);
    expect(outletOptions({ shape: "round", size: "3" }).some((k) => k.startsWith("rect"))).toBe(false);
  });
  it("writes the choice; the pipe's own — nothing; a rectangular outlet of a round pipe — nothing", () => {
    expect(outletPatch({ shape: "rect" }, "round:2-3/8")).toEqual({ outlet: { shape: "round", size: "2-3/8" } });
    expect(outletPatch({ shape: "rect" }, "")).toEqual({ outlet: undefined });
    expect(outletPatch({ shape: "round" }, "rect:2x3")).toEqual({ outlet: undefined });
    expect(outletKey({ shape: "round", size: "2-3/4" })).toBe("round:2-3/4");
    expect(outletKey(undefined)).toBe("");
  });
  it("the size in words: 2⅜″, 2¾″ (the rest as before)", () => {
    expect(sizeText("2-3/8")).toBe("2⅜″");
    expect(sizeText("2-3/4")).toBe("2¾″");
    expect(sizeText("2x3")).toBe("2×3");
    expect(sizeText("3")).toBe("3″");
  });
});

describe("#535: the parts and the starting prices", () => {
  it("С1: a drawing without the choice — the outlet is the pipe's, the same keys as before", () => {
    const p = parts(drawing());
    expect(p.filter((x) => x.attrs.part === "outlet").map((x) => [x.attrs.shape, x.attrs.size])).toEqual([["rect", "2x3"]]);
  });
  it("С2: a round 2⅜″ outlet under a 2×3 pipe — its part finds the founder's $1.89", () => {
    const o = parts(drawing({ shape: "round", size: "2-3/8" })).find((x) => x.attrs.part === "outlet")!;
    expect([o.attrs.shape, o.attrs.size]).toEqual(["round", "2-3/8"]);
    expect(founderCostCents(matchAttrs(o), "ea")).toBe(189);
    const o2 = parts(drawing({ shape: "round", size: "2-3/4" })).find((x) => x.attrs.part === "outlet")!;
    expect(founderCostCents(matchAttrs(o2), "ea")).toBe(189);
  });
  it("С4: a Fascia gutter's end caps — 5″ $3.78, 6″ $4.83; the K ones keep $1.14 / $2.75", () => {
    const cap = (profile: string, size: string) => parts(drawing(undefined, { profile, size })).find((x) => x.attrs.part === "end_cap")!;
    expect(founderCostCents(matchAttrs(cap("fascia", "5")), "ea")).toBe(378);
    expect(founderCostCents(matchAttrs(cap("fascia", "6")), "ea")).toBe(483);
    expect(founderCostCents(matchAttrs(cap("k", "5")), "ea")).toBe(114);
    expect(founderCostCents(matchAttrs(cap("k", "6")), "ea")).toBe(275);
  });
});

describe("#535: the outlet is each downspout's own (code-review)", () => {
  it("«Новые — так же» on a downspout with a round outlet — the next ones keep the pipe's own (no field in «Для новых»)", () => {
    const a = { ...newDsAttrs(ch), color: "brown", outlet: { shape: "round" as const, size: "2-3/8" } } as ReturnType<typeof dsFor>;
    const next = dsFor(ch, likeElement(ch, {}, { kind: "ds", attrs: a }));
    expect(next.outlet).toBeUndefined();
    expect(next.color).toBe("brown"); // what it looks like still goes on
  });
  it("a «D» end outlet ignores the choice — its screen follows the pipe", () => {
    const d: Drawing = { runs: [{ id: "r1", a: [0, 0], b: [360, 0], attrs: { ...DEFAULT_RUN_ATTRS, profile: "half_round", size: "6" } }], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 0, shape: "round", size: "3", endOutlet: "start", outletScreen: true, outlet: { shape: "round", size: "2-3/8" } }] };
    const p = parts(d);
    expect(p.find((x) => x.attrs.part === "outlet_screen")?.attrs.size).toBe("3");
  });
});

