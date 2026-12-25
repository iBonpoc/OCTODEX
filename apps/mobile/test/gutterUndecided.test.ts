/** #5314: what the client has not chosen — the mark lives in the drawing, an open value is never priced, ordered or merged as a chosen one */
import { computeGutterParts } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { addDownspout } from "@/modules/gutters/canvas/edit";
import { changeDs, changeRun } from "@/modules/gutters/canvas/attrs";
import { newDefaultsFromJson, runFor, dsFor } from "@/modules/gutters/canvas/toolDefaults";
import { dsOpen, openForCount, openOf, runOpen } from "@/modules/gutters/canvas/undecided";
import { ALL_LATER, answersToDefaults, askedOf, chooseOpen, laterRest, missing, type MaterialAnswers } from "@/modules/gutters/draw/materialAnswers";
import { materialText } from "@/modules/gutters/openText";
import { linesFromParts } from "@/modules/gutters/estimate";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { choicesFor } from "@/modules/gutters/settings";
import { makeSeed } from "@/data/seed";
import gutters from "@/modules/gutters/module";
import { MODULE_DEMO_KEY, moduleDef, registerModule } from "@/modules/registry";

vi.stubGlobal("localStorage", { getItem: (k: string) => (k === MODULE_DEMO_KEY ? "on" : null), setItem: () => undefined, removeItem: () => undefined });
if (!moduleDef("gutters")) registerModule(gutters);
const catalog = makeSeed().catalog;
const ch = choicesFor({});
const CHOSEN: MaterialAnswers = { run: { profile: "k", size: "5", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "@run" } };
const drawing = (a: MaterialAnswers): Drawing => {
  const nd = answersToDefaults(ch, a);
  const d: Drawing = { runs: [{ id: "r1", a: [0, 0], b: [480, 0], attrs: runFor(ch, 1, nd) }], downspouts: [] };
  return addDownspout(d, "d1", [100, 0], 20, dsFor(ch, nd), ch);
};
const lines = (d: Drawing) => linesFromParts(computeGutterParts(toMeasurement(openForCount(d))).parts, catalog, (p) => p.key, () => "id");

describe("#5314 undecided", () => {
  it("all later: marks on both, and an older build's reader of «для новых» keeps the word", () => {
    const nd = answersToDefaults(ch, ALL_LATER);
    expect(runOpen(nd.run!)).toEqual(["profile", "size", "color"]);
    expect(dsOpen(newDefaultsFromJson(JSON.parse(JSON.stringify(nd)))!.ds!)).toEqual(["kind", "size", "color"]);
  });
  it("С6. all chosen: no mark, no change of the count", () => {
    const d = drawing(CHOSEN);
    expect(openOf(d)).toEqual({ run: [], ds: [] });
    expect(openForCount(d)).toBe(d);
  });
  it("С2. colour later: every priced line keeps its price and none says white", () => {
    const was = lines(drawing(CHOSEN)), now = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "@later" } }));
    const sum = (ls: typeof was) => ls.map((l) => l.unitPriceCents).sort();
    expect(sum(now)).toEqual(sum(was));
    expect(now.some((l) => l.source!.key.includes("color=white"))).toBe(false);
  });
  it("profile later: one gutter line with no price, no fittings of a working profile; the downspout and the labor stay priced", () => {
    const ls = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } }));
    const open = ls.filter((l) => l.source!.open);
    expect(open.map((l) => [l.quantity, l.unitPriceCents, l.source!.noPrice, l.source!.open])).toEqual([["40", 0, true, ["profile"]]]);
    expect(ls.some((l) => l.source!.key.includes("part=end_cap") || l.source!.key.includes("part=hanger"))).toBe(false);
    expect(ls.some((l) => l.group === "labor" && l.unitPriceCents > 0)).toBe(true);
  });
  it("С4. chosen for the whole drawing: open ones take it, one set by hand stays; the downspout follows its gutter's colour", () => {
    const d0 = drawing(ALL_LATER);
    const hand = { ...d0.runs[0]!, id: "r2", a: [0, 200] as [number, number], b: [480, 200] as [number, number], attrs: drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "black" } }).runs[0]!.attrs };
    const d = chooseOpen({ ...d0, runs: [...d0.runs, hand] }, { run: { profile: "half_round", size: "6", color: "brown" }, ds: { kind: "roundPlain", size: "4" } }, ch);
    expect(openOf(d)).toEqual({ run: [], ds: [] });
    expect(d.runs.map((r) => [r.attrs.profile, r.attrs.size, r.attrs.color])).toEqual([["half_round", "6", "brown"], ["k", "5", "black"]]);
    expect([d.downspouts[0]!.shape, d.downspouts[0]!.size, d.downspouts[0]!.color]).toEqual(["round", "4", "brown"]);
  });
  it("picking the working value itself closes the mark", () => {
    const d = chooseOpen(drawing(ALL_LATER), { run: { color: "white" }, ds: {} }, ch);
    expect(openOf(d)).toEqual({ run: ["profile", "size"], ds: ["kind", "size"] });
  });
  it("profile later: nothing that counts by it — no screws, sealant, cut corners", () => {
    const keys = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } })).map((l) => l.source!.key).join("|");
    expect(keys).not.toMatch(/part=(sealant|screw|outlet)|work=(corner_cut|outlet_cut)/);
  });
  it("«Решить всё позже» fills only what is empty; the material is never asked, whatever the company offers; its copper has no colour to ask", () => {
    const some: MaterialAnswers = { run: { profile: "box" }, ds: {} };
    const all = laterRest(some, askedOf(ch));
    expect([all.run.profile, all.run.size, all.ds.kind]).toEqual(["box", "@later", "@later"]);
    expect(ch.offer.materials.length).toBeGreaterThan(1);
    expect(askedOf(ch)).toEqual({ run: ["profile", "size", "color"], ds: ["kind", "size", "color"] });
    const cu = choicesFor({ run: { material: "copper" }, ds: { material: "copper" } });
    expect(askedOf(cu)).toEqual({ run: ["profile", "size"], ds: ["kind", "size"] });
    expect(answersToDefaults(cu, ALL_LATER).run!.material).toBe("copper");
    expect(missing(some, askedOf(ch))[0]).toBe("run.size");
  });
  it("С8. the material is said, not asked: one name, or the gutter's and the downspout's apart", () => {
    const t = (k: string, p?: Record<string, string | number>) => (k === "mod.gutters.open.material" ? String(p!.what) : k.split(".").pop()!);
    expect(materialText(t, ch)).toBe("aluminum");
    expect(materialText(t, choicesFor({ run: { material: "copper" } }))).toBe("gutter copper, downspout aluminum");
  });
  it("KNOWN GAP (before #5314): a downspout's own colour and size answered in the window are replaced when it is put", () => {
    const d = drawing({ run: { profile: "k", size: "6", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "brown" } });
    expect([d.downspouts[0]!.color, d.downspouts[0]!.size]).toEqual(["white", "3x4"]);
  });
});

/** spec 89 §4: an older build does not read the mark — what it would do with a working value that no price list has (its code = ours with no mark) */
describe("#5314 an older build", () => {
  const old = (run: object, ds: object = {}) => {
    const attrs = { ...runFor(ch, 1), ...run } as ReturnType<typeof runFor>;
    const d = addDownspout({ runs: [{ id: "r1", a: [0, 0], b: [480, 0], attrs }], downspouts: [] }, "d1", [100, 0], 20, { ...dsFor(ch), ...ds }, ch);
    return { attrs, ls: linesFromParts(computeGutterParts(toMeasurement(d)).parts, catalog, (p) => p.key, () => "id") };
  };
  it("a size or a profile no list has: no price on the material, so the estimate is stopped by «нет цены»; the labor stays", () => {
    for (const { ls } of [old({ size: "TBD" }, { size: "TBD" }), old({ profile: "tbd" })]) {
      const gutter = ls.find((l) => l.source!.key.includes("part=gutter"))!;
      expect([gutter.unitPriceCents, gutter.source!.noPrice]).toEqual([0, true]);
      expect(ls.some((l) => l.group === "labor" && l.unitPriceCents > 0)).toBe(true);
    }
  });
  it("a colour no list has keeps the price: «TBD» is only a word on the line", () => {
    const gutter = old({ color: "TBD" }).ls.find((l) => l.source!.key.includes("part=gutter"))!;
    expect(gutter.unitPriceCents).toBeGreaterThan(0);
    expect(gutter.source!.key).toContain("color=TBD");
  });
  it("its limit: any edit of that part in the older build puts the company's size there", () => {
    expect(changeRun(old({ size: "TBD" }).attrs, { color: "brown" }, ch).size).toBe("5");
    expect(changeDs({ ...dsFor(ch), size: "TBD" }, { color: "brown" }, ch).size).toBe("2x3");
  });
});
