/**
 * #5149 (the audit of the drawing, 23.12): the lower roof a downspout really lands on, the corner of an open line shown and turned, the bends
 * on site said next to «Elbow A 0». Two length windows at once and «Эт» after drawing — e2e 5149-gutters-draw-bugs.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts, dsStoriesDown, fieldBendOf, DEFAULT_GUTTER_RULES } from "@octo/estimating-engine";
import { DEFAULT_DS_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { addDownspout, dsHeightsChanged, flipFace, setDsAttrs, setStoryChain } from "../src/modules/gutters/canvas/edit";
import { dsLengthLine } from "../src/modules/gutters/canvas/dsLength";
import { capSide, findCorners, houseSides, openLineCorners, runEnds, toMeasurement, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, story = 1): DrawnRun => ({ id, a, b, attrs: { ...attrs, story } });
const ft = (n: number) => n * 12;
const LOWER = { bottom: { kind: "lower_roof" as const } };
/** a gutter of storey `story`, a downspout at 5 ft of it, and the gutter of a lower roof 3 ft out from it (none — `low` 0) */
const over = (story: number, low: number): Drawing => ({
  runs: [run("up", [0, 0], [ft(30), 0], story), ...(low ? [run("low", [0, ft(3)], [ft(20), ft(3)], low)] : [])],
  downspouts: [{ ...DEFAULT_DS_ATTRS, dsStyle: "plain", id: "d", runId: "up", atIn: ft(5) }],
});
const height = (d: Drawing) => dsLengthLine(d.downspouts[0]!, Number(d.runs[0]!.attrs.story)).ft;
/** the estimate's downspout, ft */
const bought = (d: Drawing) => Number(computeGutterParts(toMeasurement(d)).parts.find((p) => p.key.startsWith("ds.") && p.use !== "purchase")!.qty);

describe("unit:gutterDrawBugs5149 — onto the lower roof: down to that roof, not always to the 1st storey's", () => {
  it("from the 4th storey onto the 3rd's roof — 10 ft (it was 30)", () => {
    const d = setDsAttrs(over(4, 3), "d", LOWER);
    expect(height(d)).toBe(10);
    expect(bought(d)).toBeLessThan(bought({ ...d, downspouts: [{ ...d.downspouts[0]!, roofStory: undefined }] }));
    expect(height(setDsAttrs(over(4, 2), "d", LOWER))).toBe(20);
  });
  it("a downspout put with that bottom from the start finds its roof too", () => {
    const d = addDownspout({ ...over(4, 3), downspouts: [] }, "n", [ft(5), 0], 36, { ...DEFAULT_DS_ATTRS, ...LOWER });
    expect(d.downspouts[0]!.roofStory).toBe(3);
  });
  it("nothing below it on the drawing — as before, and it can be changed", () => {
    const d = setDsAttrs(over(4, 0), "d", LOWER);
    expect(d.downspouts[0]!.roofStory).toBeUndefined();
    expect(height(d)).toBe(30);
    expect(height(setDsAttrs(d, "d", { roofStory: 2 }))).toBe(20);
  });
  it("a saved drawing with that bottom counts as before; its roof is kept over a save; another bottom forgets it", () => {
    const old: Drawing = { ...over(4, 3), downspouts: [{ ...over(4, 3).downspouts[0]!, ...LOWER }] };
    expect(height(old)).toBe(30);
    expect(height(setDsAttrs(old, "d", { color: "brown" }))).toBe(30);
    const d = setDsAttrs(over(4, 3), "d", LOWER);
    expect(fromElements(toElements(d, "m")).downspouts[0]!.roofStory).toBe(3);
    expect(setDsAttrs(d, "d", { bottom: { kind: "none" } }).downspouts[0]).not.toHaveProperty("roofStory", 3);
  });
  it("a roof not below the downspout's storey is not taken; «Эт» says the height changed", () => {
    expect(dsStoriesDown({ bottom: { kind: "lower_roof" }, roofStory: 3 }, 2)).toBe(1);
    expect(dsStoriesDown({ bottom: { kind: "lower_roof" } }, 1)).toBe(0);
    expect(dsStoriesDown({ bottom: { kind: "none" }, roofStory: 3 }, 4)).toBe(4);
    const d = setDsAttrs(over(3, 2), "d", LOWER);
    expect(dsHeightsChanged(d, setStoryChain(d, "up", 4))).toBe(1);
  });
});

describe("unit:gutterDrawBugs5149 — an open line does not say where the house is: the corner is shown and turned", () => {
  // the valley of two roofs, 13 ft and 16 ft: counted as an outside corner till the person says
  const valley: Drawing = { runs: [run("1", [0, 0], [ft(13), 0]), run("2", [ft(13), 0], [ft(13), ft(16)])], downspouts: [] };
  const caps = (d: Drawing) => { const s = houseSides(d), e = runEnds(d, findCorners(d)); return d.runs.flatMap((r) => ([0, 1] as const).filter((i) => e[r.id]![i].kind === "cap").map((i) => capSide(i, s(r)))); };
  const guards = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.filter((p) => p.attrs.part === "splash_guard").reduce((n, p) => n + Number(p.qty), 0);
  it("says «outside»; turned — «inside», the caps change hands, one splash guard; the house drawn on goes the same way", () => {
    expect(openLineCorners(valley, "1")).toBe("out");
    expect(guards(valley)).toBe(0);
    const d = flipFace(valley, "1");
    expect(openLineCorners(d, "2")).toBe("in");
    expect(caps(d)).toEqual([...caps(valley)].reverse());
    expect(guards(d)).toBe(1);
  });
  it("nothing to ask: one gutter, a closed house, corners of both kinds", () => {
    expect(openLineCorners({ runs: [valley.runs[0]!] }, "1")).toBeNull();
    const box: P[] = [[0, 0], [ft(30), 0], [ft(30), ft(20)], [0, ft(20)]];
    expect(openLineCorners({ runs: box.map((p, i) => run(`${i}`, p, box[(i + 1) % 4]!)) }, "0")).toBeNull();
    expect(openLineCorners({ runs: [...valley.runs, run("3", [ft(13), ft(16)], [ft(30), ft(16)])] }, "1")).toBeNull();
  });
});

describe("unit:gutterDrawBugs5149 — «AAA» and «Elbow A 0»", () => {
  it("the bends the window says are the ones the estimate counts", () => {
    const d = over(1, 0);
    expect(fieldBendOf(d.downspouts[0]!, DEFAULT_GUTTER_RULES).bends).toBe(Number(computeGutterParts(toMeasurement(d)).parts.find((p) => p.key === "labor.bend")!.qty));
  });
});
