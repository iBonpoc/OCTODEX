import { describe, expect, it } from "vitest";
import { drawing as DT, themes } from "@octo/design-tokens";
import { computeGutterParts } from "@octo/estimating-engine";
import { toMeasurement, type Drawing, type P } from "../src/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { dsWork, fittingsOf, guardFeet, guardShare, runWork } from "../src/modules/gutters/canvas/partKind";
import { guardTicks } from "../src/modules/gutters/canvas/dsMark";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";

/** #5149 (the founder 24.12: «С цветами, да, мне нравится»): what each part of a drawing is, and that the colours change nothing but the look. */
const run = (id: string, a: P, b: P, more: object = {}) => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS, story: 1, ...more } });
const ds = (id: string, runId: string, atIn: number, more: object = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, dsStyle: "corrugated" as const, ...more });
/** an older drawing: two storeys, a typed length, a guard on a part, a replacement, one only to remove, an outlet alone, not closed */
const old = (): Drawing => ({
  runs: [
    { ...run("w0", [0, 0], [480, 0], { guardsIn: 240, guardType: "screen" }), lengthIn: 487 },
    run("w1", [480, 0], [480, 360], { tearOff: true }),
    run("w2", [480, 360], [0, 360], { install: false }),
    run("u0", [60, 60], [420, 60], { story: 2 }),
  ] as Drawing["runs"],
  downspouts: [ds("d1", "w0", 24), ds("d2", "u0", 340), ds("d3", "w1", 200, { outletOnly: true })] as Drawing["downspouts"],
});
const opts = (d: Drawing) => ({
  view: fitView(d.runs.flatMap((r) => [r.a, r.b]), { w: 390, h: 700 }, 24), viewport: { w: 390, h: 700 }, fontSize: 13, padX: 4, gap: 4, selected: null, faceOff: 8, dsPad: 12, brief: true, lenWithStory: true,
  dsText: (n: number) => `D${n}`, outletText: (n: number) => `O${n}`, dsLenText: () => "20′", storyText: (n: number) => `эт ${n}`, cornerText: (_k: string, _s: boolean, a: number) => `${a}°`,
});

describe("the parts of the drawing", () => {
  it("goes up, replaces the old one, only comes off; a downspout of a gutter that comes off comes off with it", () => {
    const d = old();
    expect(d.runs.map(runWork)).toEqual(["new", "replace", "remove", "new"]);
    expect(dsWork(d.downspouts[0]!, d.runs[0])).toBe("new");
    expect(dsWork(d.downspouts[0]!, d.runs[2])).toBe("remove");
  });
  it("a guard covers the inches the drawing holds; its ticks go as far, none on a gutter that only comes off", () => {
    const d = old();
    expect(guardShare(d.runs[0]!)).toBeCloseTo(240 / 487);
    expect(guardFeet(d.runs)).toBe(20);
    expect(guardShare({ ...d.runs[2]!, attrs: { ...d.runs[2]!.attrs, guardsIn: 100 } })).toBe(0);
    const n = (share?: number) => guardTicks([0, 0], [30 * DT.guardTickStep, 0], share).split("M").length - 1;
    expect([n(), n(0.5), n(0)]).toEqual([30, 15, 0]);
  });
  it("the elbows are the estimate's count; an outlet alone, a chain and an old pipe — none", () => {
    const x = ds("d", "w0", 40);
    expect(fittingsOf(x as never)).toEqual({ elbows: 3, offsets: 0 });
    for (const more of [{ outletOnly: true }, { chain: {} }, { install: false }]) expect(fittingsOf({ ...x, ...more } as never)).toEqual({ elbows: 0, offsets: 0 });
  });
});

describe("only the look changes: a saved drawing and its estimate stay to the inch and the cent", () => {
  it("drawing it changes neither the drawing, nor what is saved, nor the estimate's parts", () => {
    const freeze = <T,>(o: T): T => { if (o && typeof o === "object") { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
    const d = freeze(old()), saved = JSON.stringify(toElements(d, "m")), parts = JSON.stringify(computeGutterParts(toMeasurement(d), {}).parts);
    const s = buildScene(d, opts(d));
    expect(s.runs).toHaveLength(4);
    expect(JSON.stringify(toElements(d, "m"))).toBe(saved);
    expect(JSON.stringify(computeGutterParts(toMeasurement(d), {}).parts)).toBe(parts);
    expect(JSON.stringify(computeGutterParts(toMeasurement(fromElements(toElements(d, "m"))), {}).parts)).toBe(parts);
  });
  it("the estimate of the older drawing: the very numbers it had before the colours", () => {
    const by = Object.fromEntries(computeGutterParts(toMeasurement(old()), {}).parts.map((p) => [p.key, p.qty]));
    expect(by).toMatchInlineSnapshot(`
      {
        "anchor.masonry": "6",
        "coil.k.5.aluminum.027.white": "102",
        "ds.rect.2x3.corrugated.aluminum.white": "30",
        "ds_strap_made.aluminum.rect.2x3": "6",
        "dsstick.rect.2x3.corrugated.aluminum.white": "3",
        "elbow.A.rect.2x3.corrugated.aluminum.white": "6",
        "endcap.L.k.5.aluminum.027.white": "2",
        "endcap.R.k.5.aluminum.027.white": "2",
        "guard.screen.k.5": "20",
        "guardpiece.screen.k.5": "4",
        "gutter.k.5.aluminum.027.white": "100.5833333333333333333333333333333333333",
        "hanger.hidden.aluminum.k.5": "53",
        "labor.corner_cut": "1",
        "labor.downspout.story1": "1",
        "labor.downspout.story2": "1",
        "labor.fabricate": "100.5833333333333333333333333333333333333",
        "labor.guard_install": "20",
        "labor.haul": "1",
        "labor.install.story1": "70.58333333333333333333333333333333333333",
        "labor.install.story2": "30",
        "labor.system_removal.story1": "1",
        "outlet.k.5.aluminum.027.white.rect.2x3": "3",
        "paint.white": "1",
        "rivet.42.aluminum.painted.white": "37",
        "screw.10x15": "6",
        "screw.8x05": "8",
        "sealant": "1",
      }
    `);
  });
  it("a storey is the gutter's colour and the word «эт 2»; a downspout has its own colour, no storey's", () => {
    const d = old(), s = buildScene(d, opts(d));
    expect(s.runs.map((r) => r.story)).toEqual([1, 1, 1, 2]);
    expect(s.ds.find((x) => x.id === "d2")!.story).toBe(2);
    expect(s.labels.find((l) => l.id === "len:u0")!.text).toMatch(/эт 2/);
    for (const c of Object.values(themes)) expect(c.drawing.story).not.toContain(c.drawing.part.ds);
  });
});
