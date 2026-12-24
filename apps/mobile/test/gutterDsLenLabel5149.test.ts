/**
 * #5149 (the founder 23.12: «даунспоты должны быть туда подписаны длиной»): «D5 · 20′» beside every downspout — on the canvas and on paper. The
 * feet are the ESTIMATE's (`downspoutOrderIn`): the sum of the labels is what `computeGutterParts` counts; nothing is said where that rule says
 * nothing (an outlet only, a Rain Chain, an estimate sent before 10 ft a storey).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts, type GutterRulesOverride } from "@octo/estimating-engine";
import { dsLabelFt } from "../src/modules/gutters/canvas/dsLength";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { overlaps, segmentHitsBox } from "../src/modules/gutters/canvas/labels";
import { buildScene, fitView, zoomAt, type Story } from "../src/modules/gutters/canvas/scene";
import { rulesOfVersion } from "../src/modules/gutters/settings";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { tFor } from "../src/i18n/translate";

const ft = (n: number) => n * 12;
const run = (id: string, a: P, b: P, story: number): DrawnRun => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story, hanger: "hidden" } as DrawnRun["attrs"] });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
const house: Drawing = {
  runs: [run("a", [0, 0], [ft(36), 0], 1), run("b", [0, ft(26)], [ft(36), ft(26)], 2), run("c", [0, ft(52)], [ft(36), ft(52)], 3)],
  downspouts: [
    ds("d1", "a", 12), ds("d2", "b", 12), ds("d3", "c", 12),
    ds("d4", "b", ft(35), { bottom: { kind: "lower_roof" } as DrawnDownspout["bottom"] }), // onto the lower roof — a storey less
    ds("d5", "c", ft(35), { heightIn: ft(14) }), // typed — whole 10 ft pieces up
    ds("o1", "c", ft(18), { outletOnly: true }),
  ],
};
const runOf = (d: Drawing, x: DrawnDownspout) => d.runs.find((r) => r.id === x.runId)!.attrs;
const vp = { w: 390, h: 640 };
const scene = (d: Drawing, over: GutterRulesOverride = {}, zoom = 1, more: Partial<Parameters<typeof buildScene>[1]> = {}) => {
  const v = fitView(d.runs.flatMap((r) => [r.a, r.b]), vp, 60);
  return buildScene(d, {
    view: zoomAt(v, zoom, vp.w / 2, vp.h / 2), viewport: vp, fontSize: 13, padX: 4, gap: 4, apart: 16, selected: null, dsPad: 12, lenWithStory: true,
    dsText: (n) => `D${n}`, outletText: (n) => `O${n}`, storyText: (n: Story) => `${n}`, runText: (n, len) => `№ ${n} · ${len}`,
    dsLenText: (x, s, n) => { const f = dsLabelFt(x, s, over); return f > 0 ? `D${n} · ${f}′` : ""; },
    ...more,
  } as Parameters<typeof buildScene>[1]);
};

describe("unit:gutterDsLenLabel5149", () => {
  it("10 ft a storey to the ground, a storey less onto the lower roof, a typed length in 10 ft pieces; an outlet — none", () => {
    expect(house.downspouts.map((x) => dsLabelFt(x, runOf(house, x)))).toEqual([10, 20, 30, 10, 20, 0]);
    expect(dsLabelFt(ds("x", "a", 0, { chain: true } as Partial<DrawnDownspout>), { story: 2 })).toBe(0);
    expect(dsLabelFt(ds("x", "a", 0, { install: false } as Partial<DrawnDownspout>), { story: 2 })).toBe(0);
    expect(dsLabelFt(ds("x", "a", 0), { story: 2, install: false })).toBe(0); // its gutter only comes off — it comes off with it
  });
  it("the labels add up to the downspout of the estimate", () => {
    const parts = computeGutterParts(toMeasurement(house, { method: "cut" } as never)).parts.filter((p) => p.key.startsWith("ds.") && p.unit === "ft" && p.kind === "material");
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.reduce((n, p) => n + Number(p.qty), 0)).toBe(house.downspouts.reduce((n, x) => n + dsLabelFt(x, runOf(house, x)), 0));
  });
  it("an estimate sent before 10 ft a storey (version 15): no length, the word as it was", () => {
    const old = rulesOfVersion({}, "15");
    expect(house.downspouts.map((x) => dsLabelFt(x, runOf(house, x), old))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(scene(house, old).labels.filter((l) => l.id.startsWith("ds:")).some((l) => l.text.includes("′"))).toBe(false);
  });
  it("the canvas at 390: every downspout says its length, no word on another", () => {
    const s = scene(house);
    const said = Object.fromEntries(s.labels.filter((l) => l.id.startsWith("ds:")).map((l) => [l.id, l.text.split(" · ").slice(0, 2).join(" · ")]));
    expect(said).toEqual({ "ds:d1": "D1 · 10′", "ds:d2": "D2 · 20′", "ds:d3": "D3 · 30′", "ds:d4": "D4 · 10′", "ds:d5": "D5 · 20′" });
    const box = (l: { x: number; y: number; w: number; h: number }) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
    for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false);
  });
  it("a word made shorter stands beside its mark, not where the long one would (a house at 390)", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(30)], [0, ft(30)]];
    const box4: Drawing = { runs: c.map((p, i) => run(`w${i}`, p, c[(i + 1) % 4]!, 1)), downspouts: c.map((_, i) => ds(`d${i}`, `w${i}`, 60, { dsStyle: "plain" })) };
    const s = scene(box4, {}, 1, { view: { k: 0.3, ox: 123, oy: 440 }, viewport: { w: 390, h: 844 }, faceOff: 8, cornerText: (_k, _s, a) => `${a}°` });
    const side = s.labels.filter((x) => x.id === "ds:d1" || x.id === "ds:d3"); // on the walls that stand up the screen
    expect(side.map((l) => l.text)).toEqual(["D2 · 10′", "D4 · 10′"]);
    // the mark's radius, the room of a label and the face line — not half of a word that is not there
    for (const l of side) expect(Math.abs(l.x - s.ds.find((x) => `ds:${x.id}` === l.id)!.at[0]) - l.w / 2, l.text).toBeLessThanOrEqual(20);
  });
  it("zoomed out: a downspout's length never costs a gutter its own", () => {
    const lens = (d: Drawing) => scene(d, {}, 0.5).labels.filter((l) => l.id.startsWith("len:")).length;
    expect(lens(house)).toBe(lens({ ...house, downspouts: [] }));
  });
  it("a crowded drawing at 390: no downspout's word over a gutter's line (#1185); zoomed in, they are there", () => {
    const n = 14;
    const dense: Drawing = { runs: Array.from({ length: n }, (_, i) => run(`r${i}`, [0, i * 36], [ft(30), i * 36], 2)), downspouts: Array.from({ length: n }, (_, i) => ds(`d${i}`, `r${i}`, ft(15))) };
    const s = scene(dense);
    for (const l of s.labels.filter((x) => x.id.startsWith("ds:"))) for (const r of s.runs)
      expect(segmentHitsBox(r.a, r.b, { x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 }), `${l.text} over ${r.id}`).toBe(false);
    expect(scene(dense, {}, 6).labels.some((l) => l.id.startsWith("ds:") && l.text.startsWith("D"))).toBe(true);
  });
  it("on paper, in the client's words; rules not named — the number alone, no length guessed", () => {
    const words = (rules?: GutterRulesOverride) => blueprint(house, tFor("en"), { rough: false, ...(rules ? { rules } : {}) }).items.flatMap((x) => (x.t === "x" ? [x.s] : []));
    for (const w of ["D1 · 10′", "D2 · 20′", "D3 · 30′", "D4 · 10′", "D5 · 20′"]) expect(words({})).toContain(w);
    expect(words({})).toContain("O1");
    expect(words(rulesOfVersion({}, "15"))).toContain("D5"); // a paper of an estimate of the old rule: the number alone
    expect(words()).toContain("D5");
    expect(words().some((w) => /^D\d ·/.test(w))).toBe(false);
  });
});
