/** #5314: what the client has not chosen — the mark lives in the drawing, an open value is never priced, ordered or merged as a chosen one */
import { computeGutterParts } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { addDownspout } from "@/modules/gutters/canvas/edit";
import { newDefaultsFromJson, runFor, dsFor } from "@/modules/gutters/canvas/toolDefaults";
import { dsOpen, openForCount, openOf, runOpen } from "@/modules/gutters/canvas/undecided";
import { ALL_LATER, answersToDefaults, askedOf, chooseOpen, laterRest, missing, type MaterialAnswers } from "@/modules/gutters/draw/materialAnswers";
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
const CHOSEN: MaterialAnswers = { run: { profile: "k", material: "aluminum", size: "5", color: "white" }, ds: { kind: "rectPlain", material: "@run", size: "2x3", color: "@run" } };
const drawing = (a: MaterialAnswers): Drawing => {
  const nd = answersToDefaults(ch, a);
  const d: Drawing = { runs: [{ id: "r1", a: [0, 0], b: [480, 0], attrs: runFor(ch, 1, nd) }], downspouts: [] };
  return addDownspout(d, "d1", [100, 0], 20, dsFor(ch, nd), ch);
};
const lines = (d: Drawing) => linesFromParts(computeGutterParts(toMeasurement(openForCount(d))).parts, catalog, (p) => p.key, () => "id");

describe("#5314 undecided", () => {
  it("all later: marks on both, and an older build's reader of «для новых» keeps the word", () => {
    const nd = answersToDefaults(ch, ALL_LATER);
    expect(runOpen(nd.run!)).toEqual(["profile", "material", "size", "color"]);
    expect(dsOpen(newDefaultsFromJson(JSON.parse(JSON.stringify(nd)))!.ds!)).toEqual(["kind", "material", "size", "color"]);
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
    const d = chooseOpen({ ...d0, runs: [...d0.runs, hand] }, { run: { profile: "half_round", material: "aluminum", size: "6", color: "brown" }, ds: { kind: "roundPlain", material: "@run", size: "4" } }, ch);
    expect(openOf(d)).toEqual({ run: [], ds: [] });
    expect(d.runs.map((r) => [r.attrs.profile, r.attrs.size, r.attrs.color])).toEqual([["half_round", "6", "brown"], ["k", "5", "black"]]);
    expect([d.downspouts[0]!.shape, d.downspouts[0]!.size, d.downspouts[0]!.color]).toEqual(["round", "4", "brown"]);
  });
  it("picking the working value itself closes the mark", () => {
    const d = chooseOpen(drawing(ALL_LATER), { run: { color: "white" }, ds: {} }, ch);
    expect(openOf(d)).toEqual({ run: ["profile", "material", "size"], ds: ["kind", "material", "size"] });
  });
  it("profile later: nothing that counts by it — no screws, sealant, cut corners", () => {
    const keys = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } })).map((l) => l.source!.key).join("|");
    expect(keys).not.toMatch(/part=(sealant|screw|outlet)|work=(corner_cut|outlet_cut)/);
  });
  it("«Решить всё позже» fills only what is empty; copper has no colour to ask", () => {
    const some: MaterialAnswers = { run: { profile: "box" }, ds: {} };
    const all = laterRest(some, askedOf(ch, some));
    expect([all.run.profile, all.run.size, all.ds.kind]).toEqual(["box", "@later", "@later"]);
    expect(askedOf(ch, { run: { material: "copper" }, ds: { material: "@run" } })).toEqual({ run: ["profile", "material", "size"], ds: ["kind", "material", "size"] });
    expect(missing(some, askedOf(ch, some))[0]).toBe("run.material");
  });
  it("copper chosen later closes the colour too", () => {
    const d = chooseOpen(drawing({ ...ALL_LATER, run: { ...ALL_LATER.run, profile: "k", size: "5" } }), { run: { material: "copper" }, ds: { material: "@run" } }, ch);
    expect(openOf(d)).toEqual({ run: [], ds: ["kind", "size"] });
    expect([d.runs[0]!.attrs.color, d.downspouts[0]!.material]).toEqual([undefined, "copper"]);
  });
  it("KNOWN GAP (before #5314): a downspout's own colour and size answered in the window are replaced when it is put", () => {
    const d = drawing({ run: { profile: "k", size: "6", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "brown" } });
    expect([d.downspouts[0]!.color, d.downspouts[0]!.size]).toEqual(["white", "3x4"]);
  });
});
