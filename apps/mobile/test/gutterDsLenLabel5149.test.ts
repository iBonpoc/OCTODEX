/**
 * #5149 (the founder 23.12: «даунспоты должны быть туда подписаны длиной»; 24.12: «сделать, чтобы в процессе чертёж не был бы захламлён цифрами,
 * названиями»): «D5 · 20′» inside every downspout's mark on the canvas where there is room, its fittings and the right angles only at what is picked; «D5 · 20′» on paper. The
 * feet are the ESTIMATE's (`downspoutOrderIn`): the sum of the labels is what `computeGutterParts` counts; nothing is said where that rule says
 * nothing (an outlet only, a Rain Chain, an estimate sent before 10 ft a storey).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts, type GutterRulesOverride } from "@octo/estimating-engine";
import { dsLabelFt } from "../src/modules/gutters/canvas/dsLength";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { boxToSegment, crosses, onSegment, overlaps, segmentHitsBox } from "../src/modules/gutters/canvas/labels";
import { buildScene, fitView, pillAt, zoomAt, type Story } from "../src/modules/gutters/canvas/scene";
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
/** what is written inside the marks */
const dsSaid = (s: ReturnType<typeof scene>) => Object.fromEntries(s.ds.filter((x) => x.pill).map((x) => [x.id, x.pill!.text]));
const words = (s: ReturnType<typeof scene>) => Object.fromEntries(s.labels.filter((l) => l.id.startsWith("ds:")).map((l) => [l.id.slice(3), l.text]));
/** the box of a mark (12 — `dsPad`), wide when its length is in it */
const markBox = (x: ReturnType<typeof scene>["ds"][number], r = 12) => ({ x0: x.at[0] - r - (x.pill?.more[0] ?? 0), x1: x.at[0] + r + (x.pill?.more[1] ?? 0), y0: x.at[1] - r, y1: x.at[1] + r });
/** what the length adds to the mark: the parts to its left and right */
const added = (x: ReturnType<typeof scene>["ds"][number]) => { const b = markBox(x); return [{ ...b, x1: x.at[0] - 12 }, { ...b, x0: x.at[0] + 12 }].filter((q) => q.x1 - q.x0 > 0.5); };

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
    expect(dsSaid(s)).toEqual({ d1: "D1 · 10′", d2: "D2 · 20′", d3: "D3 · 30′", d4: "D4 · 10′", d5: "D5 · 20′" });
    expect(words(s)).toEqual({}); // no figure of a downspout by itself beside a line
    for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false);
  });
  it("the picked one alone says its fittings, in words, beside its mark", () => {
    const fittingText = (f: { what: string; qty: number; of: string }) => `${f.qty} ${f.what} ${f.of}`;
    const s = scene(box4, {}, 1, { selected: "d1", fittingText });
    expect(dsSaid(s)).toEqual({ d0: "D1 · 10′", d1: "D2 · 10′", d2: "D3 · 10′", d3: "D4 · 10′" });
    expect(words(s)).toEqual({ d1: "3 elbow A" });
    const l = s.labels.find((x) => x.id === "ds:d1")!, m = s.ds.find((x) => x.id === "d1")!;
    expect(overlaps(box(l), markBox(m, 11))).toBe(false);
    // two kinds — one under the other
    const two = { ...box4, downspouts: [ds("d0", "w0", 60, { elbows: [{ style: "A", qty: 2 }, { style: "B", qty: 1 }] as never, offsets: [{ style: "A", lengthIn: 4, qty: 1 }] as never })] };
    expect(scene(two, {}, 1, { selected: "d0", fittingText }).labels.find((x) => x.id === "ds:d0")!.rows).toEqual(["2 elbow A", "1 elbow B", "1 offset 4″"]);
    // no length to say (an old estimate): the fittings alone
    const old = scene(box4, rulesOfVersion({}, "15"), 1, { selected: "d1", fittingText });
    expect([dsSaid(old), words(old)]).toEqual([{}, { d1: "3 elbow A" }]);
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
    expect(words(s)).toEqual({ d0: "AAA", d1: "AAA", d2: "AAA", d3: "AAA" });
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
    for (const x of s.ds) for (const q of added(x)) for (const r of s.runs) if (r.id !== d.downspouts.find((o) => o.id === x.id)!.runId) expect(segmentHitsBox(r.a, r.b, q), `${x.id} over ${r.id}`).toBe(false);
    // a downspout's length is the first to give way; zoomed in, it is there
    expect(Object.keys(dsSaid(scene(d, {}, 4))).length).toBeGreaterThan(0);
    const lens = (x: typeof s) => x.labels.filter((l) => l.id.startsWith("len:")).length;
    expect(lens(s)).toBeGreaterThanOrEqual(lens(was));
  });
  describe("a word stands by its own thing or is not shown (the founder 24.12)", () => {
    // the house of the shots: two storeys one inside the other, a diagonal, 14 downspouts
    const ring = (id: string, pts: number[][], story: number) => pts.map(([x, y], i) => run(`${id}${i}`, [ft(x!), ft(y!)], pts[(i + 1) % pts.length]!.map(ft) as P, story));
    const at = (id: string, r: string, f: number, x: Partial<DrawnDownspout> = {}) => ds(id, r, ft(f), { dsStyle: "plain", ...x });
    const dense: Drawing = {
      runs: [...ring("a", [[0, 0], [56, 0], [56, 26], [64, 34], [64, 52], [30, 52], [30, 40], [0, 40]], 1), ...ring("b", [[8, 8], [44, 8], [44, 32], [8, 32]], 2)],
      downspouts: [at("d0", "a0", 3), at("d1", "a0", 53), at("d2", "a1", 22), at("d3", "a3", 3), at("d4", "a4", 3), at("d5", "a4", 31), at("d6", "a6", 4), at("d7", "a7", 4), at("d8", "b0", 3), at("d9", "b0", 33), at("d10", "b1", 12), at("d11", "b2", 4), at("d12", "b2", 30), at("d13", "b3", 12)],
    };
    const st = (zoom: number, more: Partial<Parameters<typeof buildScene>[1]> = {}) => scene(dense, {}, zoom, { storyText: (n: Story) => `эт ${n}`, ...more });
    const zooms = [0.4, 0.6, 1, 1.5, 2.5, 4];
    it.each(zooms)("zoom %f: nearer to its own line than to any other gutter, no other gutter between them, on no line and no mark", (z) => {
      const s = st(z);
      expect(s.labels.length).toBeGreaterThan(0);
      for (const l of s.labels) {
        const id = l.id.slice(l.id.indexOf(":") + 1), k = l.id.split(":")[0], mark = s.ds.find((x) => x.id === id), c = s.corners.find((x) => x.id === id);
        const own = k === "len" ? s.runs.filter((r) => r.id === id) : k === "ds" ? s.runs.filter((r) => r.id === dense.downspouts.find((x) => x.id === id)!.runId) : [];
        // (the last place of a wall's length — on its own line, as a road's name; never on another's)
        for (const r of s.runs) expect(segmentHitsBox(r.a, r.b, box(l)) && !(own.includes(r) && /^\d+′$/.test(l.text)), `${l.id} on ${r.id}`).toBe(false);
        for (const m of s.ds) expect(overlaps(box(l), markBox(m)), `${l.id} on ${m.id}`).toBe(false);
        if (c) continue;
        const [a, b] = mark ? [mark.at, mark.at] : [own[0]!.a, own[0]!.b];
        const d = boxToSegment(box(l), a, b);
        expect(d, `${l.id} close`).toBeLessThanOrEqual(mark ? 12 * Math.SQRT2 + 8 : 8 + 4 + 1 + l.h); // (right by it, or a row farther)
        for (const r of s.runs) if (!own.includes(r)) {
          expect(boxToSegment(box(l), r.a, r.b), `${l.id} by ${r.id}`).toBeGreaterThan(d - (mark ? 12 : 0));
          expect(crosses([l.x, l.y], onSegment([l.x, l.y], a, b), r.a, r.b), `${l.id} behind ${r.id}`).toBe(false);
        }
      }
    });
    it("«эт 1» is never written, «эт 2» is", () => {
      const said = zooms.flatMap((z) => st(z).labels.map((l) => l.text));
      expect(said.filter((x) => /эт 1/.test(x))).toEqual([]);
      expect(said.some((x) => /эт 2/.test(x))).toBe(true);
    });
    it("a wall's length before a downspout's, a downspout's before the degrees", () => {
      const lens = (s: ReturnType<typeof st>) => s.labels.filter((l) => l.id.startsWith("len:")).length;
      for (const z of zooms) {
        expect(lens(st(z)), `zoom ${z}`).toBe(lens(st(z, { dsLenText: undefined, cornerText: undefined })));
        expect(Object.keys(dsSaid(st(z))).length).toBeGreaterThanOrEqual(Object.keys(dsSaid(st(z, { cornerText: undefined }))).length);
      }
    });
    it("С6: a downspout's length never stays by a wall whose own length is hidden (the designer's review of #5234)", () => {
      for (const z of [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, ...zooms]) for (const sel of [null, "d13", "d6", "a5"]) {
        const s = st(z, { selected: sel });
        // an old picture said it beside the mark («ds:»), now it is in it
        const said = [...Object.keys(dsSaid(s)), ...s.labels.filter((l) => l.id.startsWith("ds:") && /\d′/.test(l.text)).map((l) => l.id.slice(3))];
        for (const id of said) { const r = dense.downspouts.find((x) => x.id === id)!.runId; expect(s.labels.some((l) => l.id === `len:${r}`), `zoom ${z}, picked ${sel}: ${id} without ${r}`).toBe(true); }
      }
    });
    it("the whole house at 390, as it opens: every wall says its length — 24′ on both sides inside, 12′ between D6 and D7", () => {
      const s = st(1);
      expect(dense.runs.filter((r) => !s.labels.some((l) => l.id === `len:${r.id}`)).map((r) => r.id)).toEqual([]);
    });
    it("the length inside a mark lies on nothing: no word, no other mark, no corner, no line but its own gutter's; taps on it are the downspout's", () => {
      let n = 0;
      for (const z of zooms) {
        const s = st(z);
        for (const x of s.ds.filter((q) => q.pill)) {
          n++;
          for (const q of added(x)) {
            for (const l of s.labels) expect(overlaps(q, box(l)), `${z}: ${x.id} on ${l.id}`).toBe(false);
            for (const m of s.ds) if (m !== x) expect(overlaps(q, markBox(m)), `${z}: ${x.id} on ${m.id}`).toBe(false);
            for (const k of s.corners) expect(overlaps(q, { x0: k.at[0] - 8, x1: k.at[0] + 8, y0: k.at[1] - 8, y1: k.at[1] + 8 }), `${z}: ${x.id} on ${k.id}`).toBe(false);
            for (const r of s.runs) if (r.id !== dense.downspouts.find((o) => o.id === x.id)!.runId) for (const [a, b] of [[r.a, r.b], r.face]) expect(segmentHitsBox(a!, b!, q), `${z}: ${x.id} on ${r.id}`).toBe(false);
          }
          const far = x.pill!.more[1] > x.pill!.more[0] ? x.at[0] + 11 + x.pill!.more[1] : x.at[0] - 11 - x.pill!.more[0];
          expect(pillAt(s.ds, far, x.at[1], 12)).toBe(x.id);
        }
      }
      expect(n).toBeGreaterThan(20);
    });
    it("two downspouts by one corner stand along their own gutters, off its diamond and off each other: both say their lengths", () => {
      const two: Drawing = { runs: box4.runs, downspouts: [ds("p", "w1", ft(28), { dsStyle: "plain" }), ds("q", "w2", ft(2), { dsStyle: "plain" }), ds("far", "w0", ft(20), { dsStyle: "plain" })] };
      const s = scene(two), c = s.corners.find((k) => Math.hypot(k.at[0] - s.ds[0]!.at[0], k.at[1] - s.ds[0]!.at[1]) < 40)!;
      expect(Object.keys(dsSaid(s)).sort()).toEqual(["far", "p", "q"]);
      for (const m of s.ds) expect(overlaps(markBox(m), { x0: c.at[0] - 8, x1: c.at[0] + 8, y0: c.at[1] - 8, y1: c.at[1] + 8 }), m.id).toBe(false);
      expect(overlaps(markBox(s.ds[0]!), markBox(s.ds[1]!))).toBe(false);
      // in the hand it is where the finger is
      expect(scene(two, {}, 1, { lift: { kind: "ds", id: "q" } as never }).ds[1]!.at).toEqual(scene(two, {}, 1, { brief: false }).ds[1]!.at);
      expect(dsSaid(scene(two, {}, 1, { selected: "q" })).q).toBe("D2 · 10′");
      expect(Object.keys(dsSaid(scene(two, {}, 1, { viewport: { w: 1280, h: 900 }, view: fitView(two.runs.flatMap((r) => [r.a, r.b]), { w: 1280, h: 900 }, 60) }))).sort()).toEqual(["far", "p", "q"]);
    });
    it("what is hidden is said when picked, and when zoomed in", () => {
      const s = st(0.6), hidden = dense.runs.filter((r) => !s.labels.some((l) => l.id === `len:${r.id}`)), dsHidden = dense.downspouts.filter((x) => !s.ds.find((q) => q.id === x.id)!.pill);
      expect(hidden.length + dsHidden.length).toBeGreaterThan(3);
      for (const r of hidden) expect(st(0.6, { selected: r.id }).labels.some((l) => l.id === `len:${r.id}`), r.id).toBe(true);
      for (const x of dsHidden) expect(st(0.6, { selected: x.id }).ds.find((q) => q.id === x.id)!.pill?.text.endsWith(` · ${dsLabelFt(x, runOf(dense, x))}′`), x.id).toBe(true);
      const corner = s.corners.find((k) => k.angleDeg !== 90)!;
      expect(st(0.6, { pickedCorner: corner.id }).labels.some((l) => l.id === `corner:${corner.id}`)).toBe(true);
      // zoomed in on each one: its word is there, whole
      const big = { w: 390, h: 640 }, near = (p: P) => ({ k: 3, ox: big.w / 2 - p[0] * 3, oy: big.h / 2 + p[1] * 3 });
      for (const r of dense.runs) expect(st(1, { view: near([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]) }).labels.some((l) => l.id === `len:${r.id}`), r.id).toBe(true);
      for (const m of dense.downspouts) { const r = dense.runs.find((q) => q.id === m.runId)!, L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]); expect(st(1, { view: near([r.a[0] + ((r.b[0] - r.a[0]) * m.atIn) / L, r.a[1] + ((r.b[1] - r.a[1]) * m.atIn) / L]) }).ds.find((q) => q.id === m.id)!.pill, m.id).toBeTruthy(); }
    });
    it("no word under what lies over the canvas (the header, the plate): it stands on the part that is seen, or waits", () => {
      const clear = { t: 120, r: 0, b: 200, l: 0 };
      for (const z of zooms) for (const l of st(z, { clear }).labels) { expect(l.y - l.h / 2).toBeGreaterThanOrEqual(120); expect(l.y + l.h / 2).toBeLessThanOrEqual(vp.h - 200); }
      expect(st(1.5, { clear }).labels.length).toBeGreaterThan(3);
    });
    it("a wall's length keeps off its ends while there is room by its middle", () => {
      const s = st(1), r = s.runs.find((x) => x.id === "b2")!, l = s.labels.find((x) => x.id === "len:b2")!;
      expect(Math.abs(l.x - (r.a[0] + r.b[0]) / 2)).toBeLessThan(Math.abs(r.b[0] - r.a[0]) * 0.25);
    });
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
    for (const x of s.ds) for (const q of added(x)) for (const r of s.runs) if (r.id !== `r${x.id.slice(1)}`) expect(segmentHitsBox(r.a, r.b, q), `${x.id} over ${r.id}`).toBe(false);
    expect(Object.values(dsSaid(scene(dense, {}, 6))).some((x) => / · 20′$/.test(x))).toBe(true);
  });
  it("on paper, in the client's words; rules not named — the number alone, no length guessed", () => {
    const said = (rules?: GutterRulesOverride) => blueprint(house, tFor("en"), { rough: false, ...(rules ? { rules } : {}) }).items.flatMap((x) => (x.t === "x" ? [x.s] : []));
    for (const w of ["D1 · 10′", "D2 · 20′", "D3 · 30′", "D4 · 10′", "D5 · 20′"]) expect(said({})).toContain(w);
    expect(said({})).toContain("O1");
    expect(said(rulesOfVersion({}, "15"))).toContain("D5"); // a paper of an estimate of the old rule: the number alone
    expect(said()).toContain("D5");
    expect(said().some((w) => /^D\d ·/.test(w))).toBe(false);
  });
});
