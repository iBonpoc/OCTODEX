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
import { layoutLabels, overlaps, segmentHitsBox, type LabelWant, type PlacedLabel } from "../src/modules/gutters/canvas/labels";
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
    dsLenText: (x, s, n) => { const f = dsLabelFt(x, s, over); return f > 0 ? { full: `D${n} · ${f}′`, feet: `${f}′` } : undefined; },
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
  it("a house at 390: every downspout keeps its fittings, under its length, beside its mark — the edge of the screen takes none of them", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(30)], [0, ft(30)]];
    const box4: Drawing = { runs: c.map((p, i) => run(`w${i}`, p, c[(i + 1) % 4]!, 1)), downspouts: c.map((_, i) => ds(`d${i}`, `w${i}`, 60, { dsStyle: "plain" })) };
    const s = scene(box4, {}, 1, { view: { k: 0.3, ox: 123, oy: 440 }, viewport: { w: 390, h: 844 }, faceOff: 8, cornerText: (_k, _s, a) => `${a}°` });
    const words = s.labels.filter((x) => x.id.startsWith("ds:")).sort((p, q) => (p.id < q.id ? -1 : 1));
    expect(words.map((l) => l.rows)).toEqual([1, 2, 3, 4].map((n) => [`D${n} · 10′`, "AAA"]));
    expect(words.map((l) => l.text)).toEqual([1, 2, 3, 4].map((n) => `D${n} · 10′ · AAA`));
    // past the gutter's length («№ 3 · 40′») the two rows begin where the one word stood before the length: no farther from their mark
    const alone = scene(box4, rulesOfVersion({}, "15"), 1, { view: { k: 0.3, ox: 123, oy: 440 }, viewport: { w: 390, h: 844 }, faceOff: 8, cornerText: (_k, _s, a) => `${a}°` });
    const near = (sc: typeof s, id: string) => { const l = sc.labels.find((x) => x.id === id)!; return Math.abs(l.y - sc.ds.find((x) => `ds:${x.id}` === id)!.at[1]) - l.h / 2; };
    for (const id of ["ds:d0", "ds:d2"]) expect(near(s, id), id).toBeCloseTo(near(alone, id), 5);
    // on the walls that stand up the screen: the mark's radius, the room of a label and the face line — not half of a longer word
    for (const l of [words[1]!, words[3]!]) expect(Math.abs(l.x - s.ds.find((x) => `ds:${x.id}` === l.id)!.at[0]) - l.w / 2, l.text).toBeLessThanOrEqual(20);
  });
  it("the fittings give way one by one: only the word with no room loses them; a fuller word never hides a label", () => {
    const at = (id: string, x: number, y: number): LabelWant => ({ id, a: [x, y], b: [x, y], w: 60, h: 18, priority: 0, forms: [{ w: 60, h: 36 }, { w: 110, h: 18 }] });
    const boxed = (x: number, y: number) => [{ a: [x - 45, y - 30], b: [x + 45, y - 30] }, { a: [x - 45, y + 30], b: [x + 45, y + 30] }, { a: [x - 45, y - 30], b: [x - 45, y + 30] }, { a: [x + 45, y - 30], b: [x + 45, y + 30] }] as { a: [number, number]; b: [number, number] }[];
    const tight = layoutLabels([at("a", 100, 100), at("b", 300, 300)], { w: 400, h: 400 }, 4, false, [], boxed(100, 100));
    expect(tight.map((p) => [p.id, p.form])).toEqual([["a", undefined], ["b", 0]]);
    // a crowd of them, 24 px apart: exactly the labels that stand without the fittings stand with them
    const crowd = Array.from({ length: 60 }, (_, i) => at(`c${String(i).padStart(2, "0")}`, 40 + (i % 6) * 62, 40 + Math.floor(i / 6) * 24));
    const ids = (ls: LabelWant[]) => layoutLabels(ls, { w: 400, h: 320 }, 4).map((p) => p.id).sort();
    const full = layoutLabels(crowd, { w: 400, h: 320 }, 4);
    expect(full.map((p) => p.id).sort()).toEqual(ids(crowd.map(({ forms: _, ...l }) => l)));
    const box = (l: PlacedLabel) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
    for (const [i, p] of full.entries()) for (const q of full.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.id} / ${q.id}`).toBe(false);
  });
  it("nothing the drawing said before the lengths is lost: every word, length and degree has its place still, picked or not", () => {
    let seed = 5149;
    const rnd = (a: number, b: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + Math.floor((seed / 2147483648) * (b - a)); };
    const lost: string[] = [];
    let said = 0, fittings = 0;
    for (let k = 0; k < 50; k++) {
      const runs: DrawnRun[] = [], downspouts: DrawnDownspout[] = [];
      for (let q = 0; q < 1 + (k % 3); q++) {
        const [w, h, x, y] = [rnd(10, 60) * 12, rnd(10, 40) * 12, q * rnd(30, 70) * 12, q * rnd(0, 40) * 12];
        const c: P[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
        c.forEach((p, i) => { runs.push(run(`h${q}${i}`, p, c[(i + 1) % 4]!, 1)); if (rnd(0, 3)) downspouts.push(ds(`d${q}${i}`, `h${q}${i}`, rnd(1, (i % 2 ? h : w) / 12) * 12, { dsStyle: "plain" })); });
      }
      const d: Drawing = { runs, downspouts };
      const metres = (x: DrawnDownspout, s: DrawnRun["attrs"], n: number) => ({ full: `D${n} · 3.048 m`, feet: "3.048 m" }); // wider than «AAA»
      for (const selected of [null, downspouts[0]?.id ?? null]) for (const zoom of [1, 1.5]) for (const turn of [0, 0.6]) for (const wide of [false, true]) {
        const more = { selected, turn, faceOff: 8, cornerText: (_k: unknown, _s: unknown, a: number) => `${a}°` } as Partial<Parameters<typeof buildScene>[1]>;
        const now = new Map(scene(d, {}, zoom, { ...more, ...(wide ? { dsLenText: metres } : {}) }).labels.map((l) => [l.id, l.text]));
        for (const l of scene(d, {}, zoom, { ...more, dsLenText: undefined }).labels) {
          if (!now.has(l.id)) lost.push(`${k} ${selected} ×${zoom} ${turn} ${wide} ${l.id}`);
          if (l.id.startsWith("ds:") && !wide && !turn && !selected && k % 3 === 0) { said++; if (now.get(l.id)?.endsWith(l.text)) fittings++; }
        }
      }
    }
    expect(lost).toEqual([]);
    expect(fittings / said, `the fittings beside the length: ${fittings} of ${said}`).toBeGreaterThan(0.95); // one house: houses drawn over each other have no room, truly
  });
  it("the picked one says it all, though there is no clear place", () => {
    const n = 14;
    const dense: Drawing = { runs: Array.from({ length: n }, (_, i) => run(`r${i}`, [0, i * 36], [ft(30), i * 36], 2)), downspouts: Array.from({ length: n }, (_, i) => ds(`d${i}`, `r${i}`, ft(15), { dsStyle: "plain" })) };
    expect(scene(dense, {}, 1, { selected: "d7" }).labels.find((l) => l.id === "ds:d7")?.text).toBe("D8 · 20′ · AAA");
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
