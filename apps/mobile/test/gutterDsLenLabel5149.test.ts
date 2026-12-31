/**
 * #5149 (the founder 23.12: «даунспоты должны быть туда подписаны длиной»; 24.12: «сделать, чтобы в процессе чертёж не был бы захламлён цифрами,
 * названиями»): «D5 · 20′» beside every downspout's mark on the canvas where there is room (#5521: a small mark, the words off it), its fittings and the right angles only at what is picked; «D5 · 20′» on paper. The
 * feet are the ESTIMATE's (`downspoutOrderIn`): the sum of the labels is what `computeGutterParts` counts; nothing is said where that rule says
 * nothing (an outlet only, a Rain Chain, an estimate sent before 10 ft a storey).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts, type GutterRulesOverride } from "@octo/estimating-engine";
import { dsLabelFt } from "../src/modules/gutters/canvas/dsLength";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { crosses, overlaps, segmentHitsBox } from "../src/modules/gutters/canvas/labels";
import { buildScene, fitView, zoomAt, type Story } from "../src/modules/gutters/canvas/scene";
import { underFinger } from "../src/modules/gutters/canvas/touch";
import { fitTurned, LABELS_LEAVE } from "../src/modules/gutters/canvas/outerTurn";
import { rulesOfVersion } from "../src/modules/gutters/settings";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { tFor } from "../src/i18n/translate";
import { boxToSegment, onSegment } from "./fixtures/gutterCanvasView";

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
    view: zoomAt(v, zoom, vp.w / 2, vp.h / 2), viewport: vp, fontSize: 13, padX: 4, selected: null, dsPad: 12, lenWithStory: true,
    dsText: (n) => `D${n}`, outletText: (n) => `O${n}`, storyText: (n: Story) => `${n}`, runText: (n, len) => `№ ${n} · ${len}`,
    cornerText: (_k, _s, a) => `${a}°`,
    dsLenText: (x, s) => { const f = dsLabelFt(x, s, over); return f > 0 ? `${f}′` : undefined; },
    ...more,
  } as Parameters<typeof buildScene>[1]);
};

const sq: P[] = [[0, 0], [ft(40), 0], [ft(40), ft(30)], [0, ft(30)]];
const box4: Drawing = { runs: sq.map((p, i) => run(`w${i}`, p, sq[(i + 1) % 4]!, 1)), downspouts: sq.map((_, i) => ds(`d${i}`, `w${i}`, 60, { dsStyle: "plain" })) };
const box = (l: { x: number; y: number; w: number; h: number }) => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
/** what is said of the downspouts, beside their marks (the first row — the number and the length) */
const dsSaid = (s: ReturnType<typeof scene>) => Object.fromEntries(s.labels.filter((l) => l.id.startsWith("ds:")).map((l) => [l.id.slice(3), (l.rows ?? [l.text]).find((x) => /^D/.test(x))!])); // (its name stands where it stood before it was picked: the rest is under it or over it, #5521)
/** the ones that say their length */
const dsLens = (s: ReturnType<typeof scene>) => Object.keys(dsSaid(s)).filter((id) => /\d′/.test(dsSaid(s)[id]!));
/** the box of a downspout's mark as it is drawn */
const markBox = (x: ReturnType<typeof scene>["signs"]["ds"][number]) => ({ x0: x.at[0] - x.size / 2, x1: x.at[0] + x.size / 2, y0: x.at[1] - x.size / 2, y1: x.at[1] + x.size / 2 });
/** centred on a plan point, near enough to read everything */
const over = (p: P, k = 3, big = { w: 390, h: 640 }) => ({ k, ox: big.w / 2 - p[0] * k, oy: big.h / 2 + p[1] * k });
const placeOf = (d: Drawing, m: DrawnDownspout): P => { const r = d.runs.find((q) => q.id === m.runId)!, L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]); return [r.a[0] + ((r.b[0] - r.a[0]) * m.atIn) / L, r.a[1] + ((r.b[1] - r.a[1]) * m.atIn) / L]; };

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
    expect(dsLens(scene(house, old))).toEqual([]);
  });
  it("the canvas at 390: every downspout says its number, near by its length too; no word on another", () => {
    expect(dsSaid(scene(house))).toEqual({ d1: "D1", d2: "D2", d3: "D3", d4: "D4", d5: "D5" });
    const all = Object.assign({}, ...house.downspouts.map((m) => dsSaid(scene(house, {}, 1, { view: over(placeOf(house, m), 1.5) })))) as Record<string, string>;
    expect(all).toEqual({ d1: "D1 · 10′", d2: "D2 · 20′", d3: "D3 · 30′", d4: "D4 · 10′", d5: "D5 · 20′" });
    for (const z of [1, 2, 4]) { const s = scene(house, {}, z); for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false); }
  });
  it("the picked one alone says its fittings, in words, beside its mark", () => {
    const fittingText = (f: { what: string; qty: number; of: string }) => `${f.qty} ${f.what} ${f.of}`;
    /** all that is said of a downspout, the name first */
    const allOf = (x: ReturnType<typeof scene>, id: string) => x.labels.filter((l) => l.id === `ds:${id}` || l.id === `fit:${id}`).flatMap((l) => l.rows ?? [l.text]).sort((p, q) => +/^D/.test(q) - +/^D/.test(p));
    const s = scene(box4, {}, 1, { selected: "d1", fittingText });
    const l = s.labels.find((x) => x.id === "ds:d1")!, m = s.signs.ds.find((x) => x.id === "d1")!;
    expect(allOf(s, "d1")).toEqual(["D2", "10′", "3 bend "]);
    expect(s.labels.filter((x) => x.kind === "ds" && (x.rows || x.id.startsWith("fit:"))).map((x) => x.id.split(":")[1])).toEqual(["d1"]);
    expect(overlaps(box(l), markBox(m))).toBe(false);
    // two kinds — one under the other
    const two = { ...box4, downspouts: [ds("d0", "w0", 60, { elbows: [{ style: "A", qty: 2 }, { style: "B", qty: 1 }] as never, offsets: [{ style: "A", lengthIn: 4, qty: 1 }] as never })] };
    expect(allOf(scene(two, {}, 1, { selected: "d0", fittingText }), "d0")).toEqual(["D1", "10′", "2 elbow A", "1 elbow B", "1 offset 4″"]);
    // no length to say (an old estimate): the fittings alone
    const old = scene(box4, rulesOfVersion({}, "15"), 1, { selected: "d1", fittingText });
    expect([dsLens(old), allOf(old, "d1")]).toEqual([[], ["D2", "3 bend "]]);
  });
  it("a right angle nobody holds is not written; its gutter, the corner or its point in the hand — it is", () => {
    const degs = (more: Partial<Parameters<typeof buildScene>[1]>) => scene(box4, {}, 1, more).labels.filter((l) => l.id.startsWith("corner:")).map((l) => l.text);
    expect(degs({})).toEqual([]);
    expect(degs({ selected: "w0" })).toEqual(["90°", "90°"]);
    expect(degs({ selected: "d1" })).toEqual([]);
    const id = scene(box4).corners[0]!.id;
    expect(degs({ pickedCorner: id })).toEqual(["90°"]);
    expect(degs({ lift: { kind: "corner", id: "w0", cornerId: id } as never })).toEqual(["90°"]);
    // the corner itself — its sign, its kind — is there as before
    expect(scene(box4).signs.corners.filter((k) => k.mark)).toHaveLength(4);
  });
  it("an angle that is not 90° is written with nothing in the hand, once there is room to read it (#5521: from 7 px to a foot)", () => {
    const c: P[] = [[0, 0], [ft(40), 0], [ft(52), ft(12)], [ft(52), ft(36)], [0, ft(36)]];
    const s = scene({ runs: c.map((p, i) => run(`w${i}`, p, c[(i + 1) % 5]!, 1)), downspouts: [] }, {}, 1, { viewport: { w: 1280, h: 900 }, view: over([ft(30), ft(18)], 1) });
    expect(s.labels.filter((l) => l.id.startsWith("corner:")).map((l) => l.text)).toEqual(["135°", "135°"]);
  });
  it("two storeys, 24 downspouts at 390: no word on another, and none over a gutter's line", () => {
    const L: P[] = [[0, 0], [ft(60), 0], [ft(60), ft(24)], [ft(36), ft(24)], [ft(36), ft(48)], [0, ft(48)]];
    const up: P[] = L.map(([x, y]) => [x * 0.6 + ft(6), y * 0.6 + ft(6)]);
    const runs = [...L.map((p, i) => run(`a${i}`, p, L[(i + 1) % 6]!, 1)), ...up.map((p, i) => run(`b${i}`, p, up[(i + 1) % 6]!, 2))];
    const d: Drawing = { runs, downspouts: runs.flatMap((r, i) => [ds(`p${i}`, r.id, 36, { dsStyle: "plain" }), ds(`q${i}`, r.id, 110, { dsStyle: "plain" })]) };
    const s = scene(d);
    for (const [i, p] of s.labels.entries()) for (const q of s.labels.slice(i + 1)) expect(overlaps(box(p), box(q)), `${p.text} / ${q.text}`).toBe(false);
    for (const l of s.labels) for (const r of s.runs) expect(segmentHitsBox(r.a, r.b, box(l)), `${l.id} over ${r.id}`).toBe(false);
    // a downspout's length is the first to give way; zoomed in, it is there
    expect(dsLens(scene(d, {}, 4)).length).toBeGreaterThan(0);
    expect(s.labels.filter((l) => l.id.startsWith("len:")).length).toBeGreaterThanOrEqual(6);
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
        const id = l.id.slice(l.id.indexOf(":") + 1), k = l.id.split(":")[0], mark = s.signs.ds.find((x) => x.id === id && k === "ds"), c = s.corners.find((x) => x.id === id);
        const own = k === "len" ? s.runs.filter((r) => r.id === id) : k === "ds" ? s.runs.filter((r) => r.id === dense.downspouts.find((x) => x.id === id)!.runId) : [];
        for (const r of s.runs) expect(segmentHitsBox(r.a, r.b, box(l)), `${l.id} on ${r.id}`).toBe(false);
        for (const m of s.signs.ds) if (!m.hidden) expect(overlaps(box(l), markBox(m)), `${l.id} on ${m.id}`).toBe(false);
        if (c || k === "group" || l.lead) continue; // (one with a leader stands off its own thing: the thin line says whose it is)
        const [a, b] = mark ? [mark.at, mark.at] : [own[0]!.a, own[0]!.b];
        const d = boxToSegment(box(l), a, b);
        expect(d, `${l.id} close`).toBeLessThanOrEqual(mark ? 7 + 9 + 1 : 13 + 7 + 1 + l.h); // (right by it, or a row farther)
        for (const r of s.runs) if (!own.includes(r)) {
          expect(boxToSegment(box(l), r.a, r.b), `${l.id} by ${r.id}`).toBeGreaterThan(d - (mark ? 12 : l.h));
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
        const said = dsLens(s).filter((id) => id !== sel); // (the picked one says its own whatever is hidden)
        const inside = new Set(s.runs.filter((r) => [r.a, r.b].every(([x, y]) => x > 0 && x < vp.w && y > 0 && y < vp.h)).map((r) => r.id)); // (a wall that leaves the screen is not «hidden»: its middle is elsewhere)
        for (const id of said) { const r = dense.downspouts.find((x) => x.id === id)!.runId; if (inside.has(r)) expect(s.labels.some((l) => l.id === `len:${r}`), `zoom ${z}, picked ${sel}: ${id} without ${r}`).toBe(true); }
      }
    });
    it("the whole house at 390, as it opens: every wall says its length — 24′ on both sides inside, 12′ between D6 and D7", () => {
      const s = st(1);
      expect(dense.runs.filter((r) => !s.labels.some((l) => l.id === `len:${r.id}`)).map((r) => r.id)).toEqual([]);
    });
    it("a downspout's word lies on nothing: no word, no mark, no corner's sign, no line; taps on it are the downspout's", () => {
      let n = 0;
      for (const z of zooms) {
        const s = st(z);
        for (const l of s.labels.filter((q) => q.id.startsWith("ds:"))) {
          n++;
          for (const k of s.signs.corners) for (const [x, y] of [...(k.mark ?? []), ...(k.shield?.q ?? [])]) expect(overlaps(box(l), { x0: x, x1: x, y0: y, y1: y }), `${z}: ${l.id} on ${k.id}`).toBe(false);
          const id = l.id.slice(3), far: P = [l.x, l.y], v = zoomAt(fitView(dense.runs.flatMap((r) => [r.a, r.b]), vp, 60), z, vp.w / 2, vp.h / 2);
          expect(underFinger(dense, s, far, far, [(far[0] - v.ox) / v.k, (v.oy - far[1]) / v.k], 1), `${z}: ${id}`).toEqual({ kind: "ds", id });
        }
      }
      expect(n).toBeGreaterThan(20);
    });
    it("two downspouts by one corner: apart — each says its length; too near to tell — one frame, «2 DS», and near again", () => {
      const two: Drawing = { runs: box4.runs, downspouts: [ds("p", "w1", ft(28), { dsStyle: "plain" }), ds("q", "w2", ft(2), { dsStyle: "plain" }), ds("far", "w0", ft(20), { dsStyle: "plain" })] };
      const signText = { guard: "", guardPart: (p: string, l: string) => `guard ${p} / ${l}`, splash: "", old: "", remove: "", drain: "", ext: () => "", group: (n: number) => `${n} DS` }, s = scene(two, {}, 1, { signText }), g = s.signs.groups[0]!;
      expect([s.signs.groups.length, g.of.map((x) => x.id).sort(), s.labels.find((l) => l.id === g.id)?.text]).toEqual([1, ["p", "q"], "2 DS"]);
      expect(Object.keys(dsSaid(s))).toEqual(["far"]);
      const near = scene(two, {}, 1, { signText, view: over([ft(39), ft(29)], 1.6) });
      expect(near.signs.groups).toEqual([]);
      expect(dsLens(near).sort()).toEqual(["p", "q"]);
      // the marks are where the downspouts are — never moved aside
      for (const x of s.signs.ds) expect(x.at).toEqual(s.ds.find((o) => o.id === x.id)!.at);
      // a picked one is out of the frame, with its own words
      expect(dsSaid(scene(two, {}, 1, { signText, selected: "q" })).q).toBe("D2");
    });
    it("what is hidden is said when picked, and when zoomed in", () => {
      const s = st(0.6), hidden = dense.runs.filter((r) => !s.labels.some((l) => l.id === `len:${r.id}`)), dsHidden = dense.downspouts.filter((x) => !dsLens(s).includes(x.id));
      expect(hidden.length + dsHidden.length).toBeGreaterThan(3);
      for (const r of hidden) expect(st(0.6, { selected: r.id }).labels.some((l) => l.id === `len:${r.id}`), r.id).toBe(true);
      for (const x of dsHidden) expect(st(0.6, { selected: x.id }).labels.find((q) => q.id === `ds:${x.id}`)?.text, x.id).toMatch(/(^|· )D\d+/);
      const corner = s.corners.find((k) => k.angleDeg !== 90)!;
      expect(st(0.6, { pickedCorner: corner.id }).labels.some((l) => l.id === `corner:${corner.id}`)).toBe(true);
      // zoomed in on each one: its word is there, whole
      for (const r of dense.runs) expect(st(1, { view: over([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]) }).labels.some((l) => l.id === `len:${r.id}`), r.id).toBe(true);
      for (const m of dense.downspouts) expect(dsLens(st(1, { view: over(placeOf(dense, m)) })), m.id).toContain(m.id);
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
    for (const l of s.labels) for (const r of s.runs) expect(segmentHitsBox(r.a, r.b, box(l)), `${l.id} over ${r.id}`).toBe(false);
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
