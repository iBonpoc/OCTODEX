/**
 * #5149 (the founder 23.12: «даунспоты должны быть туда подписаны длиной»; 24.12: «сделать, чтобы в процессе чертёж не был бы захламлён цифрами,
 * названиями»): «20′» beside every downspout on the canvas, its fittings and the right angles only at what is picked; «D5 · 20′» on paper. The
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
import { fitTurned, LABELS_LEAVE } from "../src/modules/gutters/canvas/outerTurn";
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
    brief: true, faceOff: 8, cornerText: (_k, _s, a) => `${a}°`,
    dsLenText: (x, s) => { const f = dsLabelFt(x, s, over); return f > 0 ? `${f}′` : undefined; },
    ...more,
  } as Parameters<typeof buildScene>[1]);
};

const sq: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(30)], [0, ft(30)]];
const box4: Drawing = { runs: sq.map((p, i) => run(`w${i}`, p, sq[(i + 1) % 4]!, 1)), downspouts: sq.map((_, i) => ds(`d${i}`, `w${i}`, 60, { dsStyle: "plain" })) };
const box = (l: { x: number; y: number; w: number; h: number }) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
const dsSaid = (s: ReturnType<typeof scene>) => Object.fromEntries(s.labels.filter((l) => l.id.startsWith("ds:")).map((l) => [l.id.slice(3), l.text]));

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
  it("an estimate sent before 10 ft a storey (version 15): no length said", () => {
    const old = rulesOfVersion({}, "15");
    expect(house.downspouts.map((x) => dsLabelFt(x, runOf(house, x), old))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(dsSaid(scene(house, old))).toEqual({});
  });
  it("the canvas at 390: every downspout says its length alone, no word on another", () => {
    const s = scene(house);
    expect(dsSaid(s)).toEqual({ d1: "10′", d2: "20′", d3: "30′", d4: "10′", d5: "20′" });
    for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false);
  });
  it("the picked one alone says its fittings, under its length, beside its mark", () => {
    const s = scene(box4, {}, 1, { selected: "d1" });
    expect(dsSaid(s)).toEqual({ d0: "10′", d1: "10′ · AAA", d2: "10′", d3: "10′" });
    const l = s.labels.find((x) => x.id === "ds:d1")!, m = s.ds.find((x) => x.id === "d1")!;
    expect(l.rows).toEqual(["10′", "AAA"]);
    expect(Math.abs(l.x - m.at[0]) - l.w / 2).toBeLessThanOrEqual(20);
    // no length to say (an old estimate): the fittings alone
    expect(dsSaid(scene(box4, rulesOfVersion({}, "15"), 1, { selected: "d1" }))).toEqual({ d1: "AAA" });
  });
  it("a right angle nobody holds is not written, nor its arc; its gutter, the corner or its point in the hand — it is", () => {
    const degs = (more: Partial<Parameters<typeof buildScene>[1]>) => { const s = scene(box4, {}, 1, more); return [s.labels.filter((l) => l.id.startsWith("corner:")).map((l) => l.text), s.corners.filter((k) => k.arc).length]; };
    expect(degs({})).toEqual([[], 0]);
    expect(degs({ selected: "w0" })).toEqual([["90°", "90°"], 2]);
    expect(degs({ selected: "d1" })).toEqual([[], 0]);
    const id = scene(box4).corners[0]!.id;
    expect(degs({ pickedCorner: id })).toEqual([["90°"], 1]);
    expect(degs({ lift: { kind: "corner", id: "w0", cornerId: id } as never })).toEqual([["90°"], 1]);
    // the corner itself — its mark, its kind — is there as before
    expect(scene(box4).corners).toHaveLength(4);
  });
  it("an angle that is not 90° is always written", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(52), ft(12)], [ft(52), ft(36)], [0, ft(36)]];
    const s = scene({ runs: c.map((p, i) => run(`w${i}`, p, c[(i + 1) % 5]!, 1)), downspouts: [] });
    expect(s.labels.filter((l) => l.id.startsWith("corner:")).map((l) => l.text)).toEqual(["135°", "135°"]);
    expect(s.corners.filter((k) => k.arc)).toHaveLength(2);
  });
  it("only what is shown: without `brief` every word is as it was", () => {
    const s = scene(box4, {}, 1, { brief: false });
    expect(dsSaid(s)).toEqual({ d0: "AAA", d1: "AAA", d2: "AAA", d3: "AAA" });
    expect(s.labels.filter((l) => l.text === "90°")).toHaveLength(4);
  });
  it("two storeys, 24 downspouts at 390: less words than before, none on another, and none over a gutter's line", () => {
    const L: P[] = [[0, 0], [ft(60), 0], [ft(60), ft(24)], [ft(36), ft(24)], [ft(36), ft(48)], [0, ft(48)]];
    const up: P[] = L.map(([x, y]) => [x * 0.6 + ft(6), y * 0.6 + ft(6)]);
    const runs = [...L.map((p, i) => run(`a${i}`, p, L[(i + 1) % 6]!, 1)), ...up.map((p, i) => run(`b${i}`, p, up[(i + 1) % 6]!, 2))];
    const d: Drawing = { runs, downspouts: runs.flatMap((r, i) => [ds(`p${i}`, r.id, 36, { dsStyle: "plain" }), ds(`q${i}`, r.id, 110, { dsStyle: "plain" })]) };
    const s = scene(d), was = scene(d, {}, 1, { brief: false });
    expect(s.labels.length).toBeLessThan(was.labels.length);
    for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false);
    for (const l of s.labels.filter((x) => x.id.startsWith("ds:"))) for (const r of s.runs) expect(segmentHitsBox(r.a, r.b, box(l)), `${l.id} over ${r.id}`).toBe(false);
    // a length is never nearer to another downspout than to its own: «20′» of the 2nd storey beside a mark of the 1st read as that one's
    const away = (l: (typeof s.labels)[number], q: readonly [number, number]) => Math.hypot(Math.max(0, Math.abs(l.x - q[0]) - l.w / 2), Math.max(0, Math.abs(l.y - q[1]) - l.h / 2));
    const said = s.labels.filter((x) => x.id.startsWith("ds:"));
    expect(said.length).toBeGreaterThan(5);
    for (const l of said) { const own = s.ds.find((x) => `ds:${x.id}` === l.id)!; for (const q of s.ds) if (q !== own) expect(away(l, q.at), `${l.id} by ${q.id}`).toBeGreaterThan(away(l, own.at)); }
    const lens = (x: typeof s) => x.labels.filter((l) => l.id.startsWith("len:")).length;
    expect(lens(s)).toBeGreaterThanOrEqual(lens(was));
  });
  it("many long words on both sides: the fit leaves the drawing at least 0.6 of its own size (it was a sixth)", () => {
    const pts: P[] = [[0, 0], [600, 0], [600, 600], [0, 600]], m = { t: 80, r: 24, b: 220, l: 24 };
    const wide = [{ at: [0, 300] as P, off: [-80, 0] as [number, number], w: 150, h: 19 }, { at: [600, 300] as P, off: [80, 0] as [number, number], w: 150, h: 19 }];
    const alone = fitTurned(pts, vp, m, 0).k;
    expect(fitTurned(pts, vp, m, 0, wide).k).toBeCloseTo(alone * LABELS_LEAVE, 9);
    // words that take less — as before: everything inside the free part
    const short = wide.map((l) => ({ ...l, off: [Math.sign(l.off[0]!) * 30, 0] as [number, number], w: 50 }));
    expect(600 * fitTurned(pts, vp, m, 0, short).k + 110).toBeCloseTo(vp.w - 48, 5);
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
    expect(scene(dense, {}, 6).labels.some((l) => l.id.startsWith("ds:") && l.text === "20′")).toBe(true);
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
