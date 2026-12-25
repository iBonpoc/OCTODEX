import { describe, expect, it } from "vitest";
import { addRun, flipFace, leftCapAt, setStoryChain, sideByShape, sideGuessed, sideUnsaid } from "../src/modules/gutters/canvas/edit";
import { dsLabelFt } from "../src/modules/gutters/canvas/dsLength";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { buildScene } from "../src/modules/gutters/canvas/scene";
import { capSide, houseSides, toMeasurement, type Drawing, type P } from "../src/modules/gutters/geometry";
import { computeGutterParts } from "@octo/estimating-engine";
import { demoHouseOf } from "../src/modules/gutters/three/demoHouses";

// «Где левый End Cap?» (#5149, founder 24.12: «чтобы когда пользователь рисовал чертеж он указывал где левая энд капа а где правая»)
const none: Drawing = { runs: [], downspouts: [] };
const ft = (x: number, y: number): P => [x * 12, y * 12];
const line = (d: Drawing, id: string, a: P, b: P) => addRun(d, id, a, b, { ...DEFAULT_RUN_ATTRS, story: 1 });
const one = line(none, "a", ft(0, 0), ft(40, 0));
const caps = (d: Drawing, id = "a") => { const s = houseSides(d)(d.runs.find((r) => r.id === id)!); return [capSide(0, s), capSide(1, s)]; };
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
const qty = (d: Drawing, side: string) => parts(d).filter((p) => /cap/i.test(p.key) && p.attrs?.side === side).reduce((n, p) => n + Number(p.qty), 0);

describe("the question", () => {
  it("is asked of a straight gutter on its own", () => { expect(sideGuessed(one, "a")).toBe(true); });
  it("is not asked of a line round a corner, nor of a closed one", () => {
    const l = line(one, "b", ft(40, 0), ft(40, 30));
    expect(sideByShape(l, "a") && sideByShape(l, "b")).toBe(true);
    expect(sideGuessed(l, "a") || sideGuessed(l, "b")).toBe(false);
    const box = line(line(l, "c", ft(40, 30), ft(0, 30)), "d", ft(0, 30), ft(0, 0));
    expect(box.runs.some((r) => sideGuessed(box, r.id))).toBe(false);
  });
});

describe("the answer", () => {
  it.each([0, 1] as const)("end %i pressed: L there, R on the other", (end) => {
    const d = leftCapAt(one, "a", end);
    expect(caps(d)).toEqual(end === 0 ? ["L", "R"] : ["R", "L"]);
    expect(sideGuessed(d, "a")).toBe(false);
  });
  it("the same as the guess is written too, and holds when the drawing round it changes the guess", () => {
    const guess = caps(one).indexOf("L") as 0 | 1;
    const d = leftCapAt(one, "a", guess);
    expect(d.runs[0]!.houseSide).toBeTruthy();
    expect(caps(d)).toEqual(caps(one));
    for (const y of [-30, 30]) expect(caps(line(d, "b", ft(0, y), ft(40, y)))).toEqual(caps(one));
  });
  it("«Вернуть»: said by nobody again", () => { expect(sideUnsaid(leftCapAt(one, "a", 1), "a")).toEqual(one); });
  it("a gutter joined to it takes its side", () => {
    for (const end of [0, 1] as const) {
      const d = line(leftCapAt(one, "a", end), "b", ft(40, 0), ft(80, 0.5));
      expect(caps(d, "b")).toEqual(caps(d, "a"));
      expect(caps(d, "a")).toEqual(end === 0 ? ["L", "R"] : ["R", "L"]);
    }
  });
  it("the estimate: only left / right change, one of each stays; swapped with a half round end the numbers follow", () => {
    const l = leftCapAt(one, "a", 0), r = leftCapAt(one, "a", 1);
    expect([qty(l, "L"), qty(l, "R")]).toEqual([1, 1]);
    expect([qty(r, "L"), qty(r, "R")]).toEqual([1, 1]);
    // one end butted to a wall, no cap there: the cap that is left changes its hand with the answer
    const open = (d: Drawing): Drawing => ({ ...d, runs: d.runs.map((x) => ({ ...x, noCap: [false, true] as [boolean, boolean] })) });
    expect([qty(open(l), "L"), qty(open(l), "R")]).toEqual([1, 0]);
    expect([qty(open(r), "L"), qty(open(r), "R")]).toEqual([0, 1]);
    expect([qty(open(flipFace(l, "a")), "L"), qty(open(flipFace(l, "a")), "R")]).toEqual([0, 1]);
    const other = (d: Drawing) => parts(d).filter((p) => !/cap/i.test(p.key));
    expect(other(l)).toEqual(other(r));
  });
});

it("the canvas: pale letters while it is a guess, rings round the asked ends, plain letters after", () => {
  const scene = (d: Drawing, askCap?: string) => buildScene(d, { view: { x: 0, y: 0, s: 0.5 }, viewport: { w: 390, h: 800 }, fontSize: 13, padX: 4, gap: 4, faceOff: 8, fmt: "ftin", dsText: (n: number) => `D${n}`, storyText: (n: number) => `${n}`, askCap } as unknown as Parameters<typeof buildScene>[1]).caps.map((c) => [!!c.guess, c.selected]);
  expect(scene(one)).toEqual([[true, false], [true, false]]);
  expect(scene(one, "a")).toEqual([[true, true], [true, true]]);
  expect(scene(leftCapAt(one, "a", 0))).toEqual([[false, false], [false, false]]);
});

it("the houses to look at have their sides said", () => {
  for (const h of ["h01", "h04", "h10", "h11", "h13"] as const) { const d = demoHouseOf(h); expect(d.runs.some((r) => sideGuessed(d, r.id)), h).toBe(false); }
});

// the founder's photo of 24.12: «D3 · 10′» on «эт 2». The label is counted from the gutter's storey each time, so both ways give 20′; 10′ there is a
// length typed by hand or «Onto lower roof» (one storey less)
describe("a downspout's length follows the storey of its gutter", () => {
  const ds = { ...DEFAULT_DS_ATTRS, id: "d", runId: "a", atIn: 24 };
  const ft = (d: Drawing) => dsLabelFt(d.downspouts[0]!, d.runs[0]!.attrs);
  const first: Drawing = { ...one, downspouts: [ds] };
  it("drawn on the 1st, then «Эт 2»", () => { expect([ft(first), ft(setStoryChain(first, "a", 2))]).toEqual([10, 20]); });
  it("«Эт 2» first, then the gutter and the downspout", () => { expect(ft({ ...addRun(none, "a", [0, 0], [480, 0], { ...DEFAULT_RUN_ATTRS, story: 2 }), downspouts: [ds] })).toBe(20); });
  it("typed by hand it stays; onto the lower roof — a storey less", () => {
    expect(ft(setStoryChain({ ...first, downspouts: [{ ...ds, heightIn: 120 }] }, "a", 2))).toBe(10);
    expect(ft(setStoryChain({ ...first, downspouts: [{ ...ds, bottom: { kind: "lower_roof" } }] }, "a", 2))).toBe(10);
  });
});
