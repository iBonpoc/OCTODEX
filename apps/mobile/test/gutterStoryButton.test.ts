import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addDownspout, addRun, dsHeightsChanged, restoreStories, pushHistory, setStoryChain, storyChain, storyCircled, undo, type History } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { manyStories, nextStoryOf } from "../src/modules/gutters/canvas/scene";
import type { Drawing } from "../src/modules/gutters/geometry";

const empty: Drawing = { runs: [], downspouts: [] };
const line = (d: Drawing, id: string, a: [number, number], b: [number, number], story = 1) => addRun(d, id, a, b, { ...DEFAULT_RUN_ATTRS, story });
/** r1–r2 an L (a corner at 480,0), r3 apart (a gutter over another, not joined) */
const draw = () => line(line(line(empty, "r1", [0, 0], [480, 0]), "r2", [480, 0], [480, 240]), "r3", [0, 600], [480, 600]);

// #4156 (founder 10.12; it replaces #1608): «Эт» changes the storey of what is picked; nothing picked — of the next lines
describe("the story button (#4156)", () => {
  it("goes 1 → 2 → 3 → 4 → 1", () => {
    expect([1, 2, 3, 4].map((s) => nextStoryOf(s as 1 | 2 | 3 | 4))).toEqual([2, 3, 4, 1]);
  });
  it("С1. a picked gutter takes its chain through the corners (a corner across storeys is no corner); a gutter apart stays", () => {
    const d = draw();
    expect(storyChain(d, "r1").sort()).toEqual(["r1", "r2"]);
    expect(storyChain(d, "r3")).toEqual(["r3"]);
    const n = setStoryChain(d, "r2", 3);
    expect(n.runs.map((r) => r.attrs.story)).toEqual([3, 3, 1]);
    expect(setStoryChain(d, "r3", 2).runs.map((r) => r.attrs.story)).toEqual([1, 1, 2]);
  });
  it("a gutter of another storey at the same point is not of the chain", () => {
    const d = line(draw(), "r4", [480, 0], [900, 0], 2);
    expect(storyChain(d, "r1").sort()).toEqual(["r1", "r2"]);
  });
  it("nothing changes — the same drawing (no empty «Назад» step); an unknown id — the same", () => {
    const d = draw();
    expect(setStoryChain(d, "r1", 1)).toBe(d);
    expect(setStoryChain(d, "nope", 2)).toBe(d);
  });
  it("С2. downspouts: with no storey of their own they follow; one whose own storey is now its gutter's loses the key", () => {
    let d = addDownspout(draw(), "d1", [240, 0], 36, DEFAULT_DS_ATTRS);
    d = addDownspout(d, "d2", [480, 120], 36, { ...DEFAULT_DS_ATTRS, story: 3 });
    d = addDownspout(d, "d3", [100, 0], 36, { ...DEFAULT_DS_ATTRS, story: 4 });
    const n = setStoryChain(d, "r1", 3);
    const st = (id: string) => n.downspouts.find((s) => s.id === id)!.story;
    expect([st("d1"), st("d2"), st("d3")]).toEqual([undefined, undefined, 4]);
    // the heights «по этажу» that changed: d1 (1 → 3); d2 was on 3 and stays; d3 has its own 4
    expect(dsHeightsChanged(d, n)).toBe(1);
    // a downspout with its own height does not count
    const own = addDownspout(draw(), "d4", [240, 0], 36, { ...DEFAULT_DS_ATTRS, heightIn: 200 });
    expect(dsHeightsChanged(own, setStoryChain(own, "r1", 2))).toBe(0);
  });
  it("С3. a series of presses is one step of «Назад»: the press before is taken off and the new one stands on the drawing before the series", () => {
    const d0 = draw();
    let h: History = { past: [], future: [] };
    let d = d0;
    for (const s of [2, 3, 4, 1] as const) {
      const before = d0;
      if (h.past.length) h = { ...h, past: h.past.slice(0, -1) };
      h = pushHistory(h, before);
      d = setStoryChain(d, "r1", s);
    }
    expect(h.past).toHaveLength(1);
    expect(undo(h, d)!.d).toBe(d0);
  });
  it("С3. a full circle 1 → 2 → 3 → 4 → 1 leaves no step in «Назад» (#4175 code-review №3): the series came back to where it began", () => {
    const d0 = draw();
    let d = d0;
    for (const s of [2, 3, 4] as const) {
      d = setStoryChain(d, "r1", s);
      expect(storyCircled(d0, d)).toBe(false);
    }
    d = setStoryChain(d, "r1", 1);
    expect(d).not.toBe(d0);
    expect(storyCircled(d0, d)).toBe(true);
    // a downspout with its own storey lost its key on the way (2 = its gutter's): the circle is a real change, the step stays
    const w0 = addDownspout(draw(), "d1", [240, 0], 36, { ...DEFAULT_DS_ATTRS, story: 2 });
    let w = w0;
    for (const s of [2, 3, 4, 1] as const) w = setStoryChain(w, "r1", s);
    expect(storyCircled(w0, w)).toBe(false);
    // the screen takes the series' step off the history and ends the series, the toast has no «Вернуть»
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
    expect(src).toMatch(/if \(storyCircled\(before, after\)\) \{[^}]*past: h\.past\.slice\(0, -1\)/);
  });
  it("С3. «Вернуть» takes the storeys of the series back and keeps a gutter drawn after it", () => {
    const d0 = addDownspout(draw(), "d1", [240, 0], 36, { ...DEFAULT_DS_ATTRS, story: 2 });
    const after = setStoryChain(d0, "r1", 2); // d1's own 2 now equals its gutter's: the key goes
    const now = line(after, "r9", [0, 900], [480, 900], 2);
    const back = restoreStories(now, d0, after);
    expect(back.runs.map((r) => [r.id, r.attrs.story])).toEqual([["r1", 1], ["r2", 1], ["r3", 1], ["r9", 2]]);
    expect(back.downspouts.find((s) => s.id === "d1")!.story).toBe(2);
    expect(restoreStories(now, d0, d0)).toBe(now);
  });
  it("the screen: «Эт» writes the picked thing, a series is one step and one toast that grows, the button shows the picked storey", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
    expect(src).toMatch(/testID="draw-story"[^\n]*onPress=\{nextStory\}/);
    expect(src).toMatch(/testID="draw-story"[^\n]*storyShown\.n/);
    expect(src).toContain("setStoryChain(d, run.id, n)");
    expect(src).toContain("dsStoryPatch(runStory(ds!.runId), n)");
    expect(src).toContain("past: h.past.slice(0, -1)");
    expect(src).toContain("{ grow: s0!.toast }");
  });
});

describe("manyStories — «эт N» only with more than one storey (#1275 the canvas, #1666 the summary of the picked thing)", () => {
  const run = (story?: unknown) => ({ attrs: { story } });
  it("none or one storey — false (no word: it tells nothing)", () => {
    expect(manyStories([])).toBe(false);
    expect(manyStories([run(1), run(undefined), run(1)])).toBe(false);
    expect(manyStories([run(3), run(3)])).toBe(false);
  });
  it("two storeys — true; a broken storey counts as 1, 5+ as 4", () => {
    expect(manyStories([run(1), run(2)])).toBe(true);
    expect(manyStories([run("x"), run(1)])).toBe(false);
    expect(manyStories([run(4), run(7)])).toBe(false);
  });
});
