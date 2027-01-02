/**
 * #5521 (the founder 28.12: «значки сильно большие… всё спутывается, получается пятно»; the mock-up approved whole): the signs of the drawing are small, tell a part by
 * its shape, and NOTHING lies on anything — no word on a word, a sign or a line — at any of four scales. The drawing's data, the parts and the money are not touched.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { drawingPrint as DP, drawSign as S, size as sizes, themes } from "@octo/design-tokens";
import { drawingChecks, waterChains } from "../src/modules/gutters/canvas/checks";
import { strokeStart } from "../src/modules/gutters/canvas/edit";
import { crosses, overlaps, segmentHitsBox, work, type Box } from "../src/modules/gutters/canvas/labels";
import { dsOfLabel, underFinger } from "../src/modules/gutters/canvas/touch";
import { fitView, toPlan, toScreen, zoomLimits, type Scene, type View } from "../src/modules/gutters/canvas/scene";
import { boxOf as signBox, hatch, signLine } from "../src/modules/gutters/canvas/signShapes";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { blueprint, sheetPage, sheetWork } from "../src/modules/gutters/view/blueprint";
import { pagesProblem, type DocPrim } from "../src/features/docPages";
import { tFor } from "../src/i18n/translate";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { SIGNS_HOUSE } from "./fixtures/gutterSignsHouse";
import { boxOf, fitOf, sceneOf } from "./fixtures/gutterCanvasView";

const PHONE = { w: 390, h: 844 }, DESK = { w: 1280, h: 900 };
/** px to a foot: the whole house, a wing, a wall, a corner */
const SCALES = [6, 12, 20, 34];
/** the views that walk over the whole house at a scale, screen by screen */
const walk = (d: Drawing, z: number, s = PHONE): View[] => {
  const k = z / 12, xs = d.runs.flatMap((r) => [r.a[0], r.b[0]]), ys = d.runs.flatMap((r) => [r.a[1], r.b[1]]), out: View[] = [], [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let x = x0; x <= x1; x += s.w / k) for (let y = y0; y <= y1; y += (s.h - 250) / k) out.push({ k, ox: 40 - x * k, oy: s.h - 190 + y * k });
  return out;
};
const pad = (b: Box, g: number): Box => ({ x0: b.x0 - g, y0: b.y0 - g, x1: b.x1 + g, y1: b.y1 + g });
/** every pair that lies on one another: a word on a word, on a sign, on a gutter; a sign on another part's sign */
function clashes(s: Scene): string[] {
  const out: string[] = [], words = s.labels.map((l) => ({ id: l.id, b: boxOf(l) })), g = s.signs;
  const marks = [
    ...g.ds.filter((x) => !x.hidden).map((x) => ({ id: x.id, b: { x0: x.at[0] - x.size / 2, y0: x.at[1] - x.size / 2, x1: x.at[0] + x.size / 2, y1: x.at[1] + x.size / 2 } })),
    ...g.corners.flatMap((c) => [...(c.mark ? [{ id: c.id, b: signBox(c.mark) }] : []), ...(c.shield ? [{ id: `splash:${c.id}`, b: signBox(c.shield.q) }] : [])]),
    ...g.caps.map((c) => ({ id: c.id, b: signBox(c.bar) })), ...g.handles.map((h) => ({ id: `handle:${h.runId}:${h.end}`, b: { x0: h.at[0] - 8, y0: h.at[1] - 8, x1: h.at[0] + 8, y1: h.at[1] + 8 } })),
  ];
  words.forEach((p, i) => {
    for (const q of words.slice(i + 1)) if (overlaps(p.b, q.b)) out.push(`${p.id} × ${q.id}`);
    for (const m of marks) if (overlaps(p.b, m.b)) out.push(`${p.id} × ${m.id}`);
    for (const r of g.runs) if (segmentHitsBox([r.a[0], r.a[1]], [r.b[0], r.b[1]], pad(p.b, -1))) out.push(`${p.id} × ${r.id}`);
  });
  const ds = marks.slice(0, g.ds.filter((x) => !x.hidden).length);
  for (const m of ds) for (const q of marks.slice(ds.length)) if (overlaps(m.b, q.b)) out.push(`${m.id} × ${q.id}`);
  return out;
}

describe("nothing lies on anything (#5521)", () => {
  it.each(SCALES)("the house of the mock-up, %d px to a foot: 0", (z) => {
    for (const s of [PHONE, DESK]) for (const v of walk(SIGNS_HOUSE, z, s)) expect(clashes(sceneOf(SIGNS_HOUSE, v, s)), `${s.w} ${v.ox} ${v.oy}`).toEqual([]);
  });
  it.each(SCALES)("15 houses, %d px to a foot: 0", (z) => {
    for (const h of DEMO_HOUSES) { const d = demoHouseOf(h); for (const v of walk(d, z)) expect(clashes(sceneOf(d, v, PHONE)), `${h} ${v.ox} ${v.oy}`).toEqual([]); }
  });
  it.each(SCALES)("with each part picked, %d px to a foot: its word lies on nothing either, though it stands at the screen's edge", (z) => {
    for (const id of [...SIGNS_HOUSE.runs, ...SIGNS_HOUSE.downspouts].map((x) => x.id)) for (const v of walk(SIGNS_HOUSE, z)) expect(clashes(sceneOf(SIGNS_HOUSE, v, PHONE, { selected: id })), `${id} ${v.ox} ${v.oy}`).toEqual([]);
  });
  it("the whole house as each screen opens it: every downspout has its word or its group's, every gutter its length (D1 on its 3′ was silent on the phone)", () => {
    for (const s of [PHONE, { w: 375, h: 667 }, { w: 820, h: 1180 }, DESK]) for (const more of [1, 0.85, 0.7]) {
      const v0 = fitOf(SIGNS_HOUSE, s), v: View = { k: v0.k * more, ox: s.w / 2 - (s.w / 2 - v0.ox) * more, oy: s.h / 2 - (s.h / 2 - v0.oy) * more }, sc = sceneOf(SIGNS_HOUSE, v, s), said = new Set(sc.labels.map((l) => l.id));
      expect(sc.signs.ds.filter((x) => !said.has(x.group ?? `${x.src.outlet ? "out" : "ds"}:${x.id}`)).map((x) => x.id), `${s.w} × ${more}`).toEqual([]);
      if (more === 1) expect(SIGNS_HOUSE.runs.filter((r) => !said.has(`len:${r.id}`)).map((r) => r.id), `${s.w} × ${more}: every length`).toEqual([]);
      expect(clashes(sc), `${s.w} × ${more}`).toEqual([]);
    }
  });
  it.each([4, 5, ...SCALES])("%d px to a foot: every downspout has its word or its group's, every inside corner with a splash guard — its shield", (z) => {
    // the whole house on one very large screen: nothing is out of sight
    const s = sceneOf(SIGNS_HOUSE, { k: z / 12, ox: 10 * z, oy: 48 * z }, { w: 90 * z, h: 60 * z }, { clear: { t: 0, r: 0, b: 0, l: 0 } }), said = new Set(s.labels.map((l) => l.id));
    for (const x of s.signs.ds) expect(said.has(x.group ?? `${x.src.outlet ? "out" : "ds"}:${x.id}`), x.id).toBe(true);
    const guarded = s.signs.corners.filter((c) => c.src.splash);
    expect(guarded.length).toBeGreaterThan(1);
    for (const c of guarded) expect(!!c.shield, c.id).toBe(true);
  });
  it("a turned screen: the same", () => {
    for (const deg of [30, 90, 200]) for (const z of SCALES) for (const v of walk(SIGNS_HOUSE, z)) {
      const th = (deg * Math.PI) / 180, s = sceneOf(SIGNS_HOUSE, v, PHONE, { turn: th }), c = Math.cos(th), n = Math.sin(th), cx = PHONE.w / 2, cy = PHONE.h / 2;
      const out = s.labels.map((l) => ({ ...l, x: cx + c * (l.x - cx) - n * (l.y - cy), y: cy + n * (l.x - cx) + c * (l.y - cy) })); // (the words' centres come in the layer's frame, the signs — in the screen's)
      expect(clashes({ ...s, labels: out }), `${deg}° ${z}`).toEqual([]);
    }
  });
});

describe("the signs", () => {
  const at = (z: number, x: number, y: number, more = {}) => sceneOf(SIGNS_HOUSE, { k: z / 12, ox: 195 - x * z, oy: 420 + y * z }, PHONE, more);
  it("a downspout is small and says what it is by the zoom: 7 px far, 14 near, never larger than its wall", () => {
    expect(at(4, 30, 15).signs.ds.every((x) => x.size <= S.ds[0] && x.size >= S.dsMin)).toBe(true);
    expect(at(34, 26, 0).signs.ds.find((x) => x.id === "d2")!.size).toBe(S.ds[1]);
    for (const z of SCALES) for (const x of at(z, 26, 0).signs.ds) expect(x.size).toBeLessThanOrEqual(Math.max(S.dsMin, x.run.L));
  });
  it("two downspouts nearer than a finger tells apart — one frame, «2 DS»; near — each its own", () => {
    const far = at(6, 36, 18), g = far.signs.groups.find((x) => x.of.length > 1)!;
    expect(g.of.map((x) => x.id).sort()).toEqual(["d4", "d5"]);
    expect(far.labels.find((l) => l.id === g.id)?.text).toBe("2 DS");
    expect(at(20, 31, 27).labels.filter((l) => /^ds:d[45]$/.test(l.id)).map((l) => l.text).sort()).toEqual(["D4 · 10′", "D5 · 10′"]);
  });
  it("the guard is a mesh on the face's side, the old gutter a thin line with crosses beside the new one, the inside corner has its shield", () => {
    const s = at(14, 60, 8), f = s.signs.runs.find((r) => r.id === "g1")!, o = s.signs.runs.find((r) => r.id === "g2")!;
    for (const [p] of f.mesh!.ties) expect((p![0] - f.a[0]) * f.n[0] + (p![1] - f.a[1]) * f.n[1]).toBeGreaterThanOrEqual(-0.01);
    expect(o.gone!.crosses.length).toBeGreaterThan(3);
    const [p] = o.gone!.line; expect((p![0] - o.a[0]) * o.n[0] + (p![1] - o.a[1]) * o.n[1]).toBeGreaterThan(4);
    expect(at(14, 26, 0).signs.corners.filter((c) => c.shield).map((c) => c.src.kind)).toEqual(expect.arrayContaining(["in"]));
    for (const c of s.signs.corners) expect(!!c.shield && c.src.kind === "out").toBe(false);
  });
  it("the house's side lies on the house's side: the other side of a gutter is its face", () => {
    const s = at(8, 36, 18);
    for (const r of s.signs.runs) { const m = r.band.reduce((q, p) => [q[0] + p[0] / 4, q[1] + p[1] / 4], [0, 0]), c = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]; expect((m[0]! - c[0]!) * r.n[0] + (m[1]! - c[1]!) * r.n[1], r.id).toBeLessThan(0); }
  });
  it("#5537: strokes to the house by every gutter — on its side only, off the corners, the downspouts and the triangle, whichever way it was drawn", () => {
    for (const z of SCALES) for (const d of [SIGNS_HOUSE, demoHouseOf(DEMO_HOUSES[0]!)]) {
      const s = sceneOf(d, { k: z / 12, ox: 20 * z, oy: 50 * z }, { w: 110 * z, h: 70 * z }).signs, all = s.runs.flatMap((r) => r.hatch.map((q) => ({ r, q, b: signBox(q) })));
      for (const r of s.runs) {
        expect(r.hatch.length, `${z} ${r.id}`).toBeGreaterThan(0);
        for (const q of r.hatch) for (const p of q) { const h = (p[0] - r.a[0]) * r.n[0] + (p[1] - r.a[1]) * r.n[1], t = (p[0] - r.a[0]) * r.u[0] + (p[1] - r.a[1]) * r.u[1]; expect(h).toBeLessThanOrEqual(-r.w / 2); expect(h).toBeGreaterThan(-20); expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThanOrEqual(r.L); }
      }
      const marks = [...s.ds.filter((x) => !x.hidden).map((x) => ({ x0: x.at[0] - x.size / 2, y0: x.at[1] - x.size / 2, x1: x.at[0] + x.size / 2, y1: x.at[1] + x.size / 2 })), ...s.groups.map((g) => g.box)];
      for (const h of all) for (const m of marks) expect(overlaps(h.b, m), `${z} ${h.r.id} × a downspout`).toBe(false);
      for (const h of all) for (const o of all) if (o.r !== h.r) expect(crosses(h.q[0]!, h.q[1]!, o.q[0]!, o.q[1]!), `${z} ${h.r.id} × ${o.r.id}: they meet in the corner and do not cross`).toBe(false);
      for (const w of s.warns) for (const h of all) if (h.r.id === w.id) expect(overlaps(h.b, { x0: w.at[0] - S.warn, y0: w.at[1] - S.warn, x1: w.at[0] + S.warn, y1: w.at[1] + S.warn })).toBe(false);
    }
    const q = { from: 3, w: 8, step: 8, slant: 6 }, there = hatch(signLine([0, 0], [100, 0], [0, -1]), q, [4, 4], []), back = hatch(signLine([100, 0], [0, 0], [0, -1]), q, [4, 4], []), key = (l: typeof there) => l.map((x) => x.flat().map((v) => v.toFixed(3)).join()).sort();
    expect(key(there)).toEqual(key(back));
  });
  it("#5537: no stroke is made past the screen: a gutter of a mile costs what is seen of it", () => {
    const l = signLine([-50000, 0], [50000, 0], [0, -1]), q = { from: 3, w: 8, step: 8, slant: 6 }, seen = hatch(l, q, [4, 4], [], [50000, 50400]);
    expect(seen.length).toBeGreaterThan(45); expect(seen.length).toBeLessThan(60);
    expect(hatch(l, q, [4, 4], [], [0, 0])).toEqual([]);
  });
  it("#5537: over any roof the stroke or its edge stands out by 3 : 1 — the two of them, and one of them from any grey", () => {
    const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), ratio = (p: number[], q: number[]) => { const [x, y] = [lum(p), lum(q)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
    const ink = hex(themes.dark.ink), dark = hex(themes.dark.bg);
    for (let g = 0; g <= 255; g += 5) { const under = [g, g, g], edge = dark.map((v) => v * S.hatchDark + g * (1 - S.hatchDark)); expect(Math.max(ratio(ink, under), ratio(edge, under)), `grey ${g}`).toBeGreaterThanOrEqual(3); expect(ratio(ink, edge), `the stroke on its edge, grey ${g}`).toBeGreaterThanOrEqual(3); }
  });
  it("a gutter without a downspout is told only when the drawing has some already, and never one that hangs on a corner of another", () => {
    expect(at(6, 36, 18).signs.warns.map((w) => w.id)).toEqual(["g2"]);
    expect(sceneOf({ ...SIGNS_HOUSE, downspouts: [] }, { k: 0.5, ox: 20, oy: 400 }, PHONE).signs.warns).toEqual([]);
  });
  it("a word keeps its place while it is clean: a few px of a finger do not make it jump", () => {
    const v = { k: 1, ox: 40, oy: 600 }, a = sceneOf(SIGNS_HOUSE, v, DESK), b = sceneOf(SIGNS_HOUSE, { ...v, ox: 43, oy: 598 }, DESK, { kept: a.kept });
    for (const l of b.labels) { const was = a.labels.find((x) => x.id === l.id); if (was && was.text === l.text) expect(Math.hypot(l.x - was.x - 3, l.y - was.y + 2), l.id).toBeLessThan(1); }
  });
});

describe("the finger (review of PR A)", () => {
  const view = (z: number): View => ({ k: z / 12, ox: 20 * z, oy: 50 * z }), vp = (z: number) => ({ w: 110 * z, h: 70 * z }), scene = (z: number, more = {}) => sceneOf(SIGNS_HOUSE, view(z), vp(z), { clear: { t: 0, r: 0, b: 0, l: 0 }, ...more });
  it("a new gutter drawn from any point of a handle starts at that very end: the corner stays joined", () => {
    let n = 0;
    for (const z of SCALES) for (const r of SIGNS_HOUSE.runs) for (const h of scene(z, { selected: r.id }).signs.handles) for (const dx of [-11, 0, 11]) for (const dy of [-11, 0, 11]) {
      const at: [number, number] = [h.at[0] + dx, h.at[1] + dy], p = toPlan(view(z), at), tol = 22 / view(z).k, hit = underFinger(SIGNS_HOUSE, scene(z, { selected: r.id }), at, at, p, tol);
      expect(strokeStart(SIGNS_HOUSE, hit, p, tol), `${z} ${h.id} ${dx},${dy}`).toEqual(h.end ? r.b : r.a);
      n++;
    }
    expect(n).toBeGreaterThan(200);
  });
  it("the word of a downspout is the downspout all over, before the end of its gutter (D9)", () => {
    for (const z of SCALES) { const s = scene(z); for (const l of s.labels) { const id = dsOfLabel(l.id); if (!id) continue; for (const kx of [-0.45, 0, 0.45]) for (const ky of [-0.4, 0, 0.4]) {
      const at: [number, number] = [l.x + kx * l.w, l.y + ky * l.h], got = underFinger(SIGNS_HOUSE, s, at, at, toPlan(view(z), at), 22 / view(z).k);
      expect(got?.kind, `${z} ${l.id} ${kx},${ky}: ${JSON.stringify(got)}`).toBe("ds");
    } } }
  });
  it("«O1» is a word as «D1»: a press on it opens the outlet's window", () => {
    expect([dsOfLabel("ds:d1"), dsOfLabel("out:o1"), dsOfLabel("len:a"), dsOfLabel("group:d1"), dsOfLabel(undefined)]).toEqual(["d1", "o1", undefined, undefined, undefined]);
  });
  it("the triangle is the check «no downspout», chain by chain", () => {
    for (const d0 of [SIGNS_HOUSE, ...DEMO_HOUSES.map(demoHouseOf)]) for (let i = 0; i < d0.runs.length; i++) {
      // a chain left without its downspouts, one after another
      const chain = waterChains(d0.runs).find((c) => c.some((r) => r.id === d0.runs[i]!.id)); if (!chain) continue;
      const d = { ...d0, downspouts: d0.downspouts.filter((x) => !chain.some((r) => r.id === x.runId)) };
      if (!d.downspouts.length) continue;
      const said = drawingChecks(d, 50).filter((h) => h.code === "no_ds"), warns = sceneOf(d, fitOf(d, DESK), DESK).signs.warns;
      expect(warns.length).toBe(said.length);
      for (const h of said) expect(warns.filter((w) => h.runIds.includes(w.id))).toHaveLength(1);
    }
    const g2 = SIGNS_HOUSE.runs.find((r) => r.id === "g2")!, left = { ...SIGNS_HOUSE, runs: SIGNS_HOUSE.runs.map((r) => (r === g2 ? { ...r, attrs: { ...r.attrs, checkOk: ["no_ds:g2"] } } : r)) };
    expect(sceneOf(left, fitOf(left, DESK), DESK).signs.warns).toEqual([]);
  });
});

describe("#1681 the work does not grow with the scale (a count, not a clock)", () => {
  it("the places tried and the strokes made at the farthest and the nearest scale: about as at the fitted one", () => {
    const d: Drawing = { ...SIGNS_HOUSE, runs: SIGNS_HOUSE.runs.map((r) => ({ ...r, attrs: { ...r.attrs, guardsIn: 1e4, tearOff: true } })) }, pts = d.runs.flatMap((r) => [r.a, r.b]), lim = zoomLimits(pts, PHONE, 32, sizes.hitMin), fit = fitView(pts, PHONE, 32);
    const count = (v: View, selected: string | null) => { work.tries = 0; const s = sceneOf(d, v, PHONE, { selected }); return { tries: work.tries, strokes: s.signs.runs.reduce((n, r) => n + (r.mesh?.ties.length ?? 0) + (r.gone?.crosses.length ?? 0), 0) }; };
    for (const sel of [null, "f2", "d3"]) {
      const was = count(fit, sel); // (663: the fitted house while its lengths took the downspouts' places and each word was looked for again; fewer now, the farthest as before)
      expect(was.strokes).toBeGreaterThan(100);
      for (const v of [{ k: lim.kMin, ox: 195, oy: 422 }, { k: lim.kMax, ox: 195 - 37 * 12 * lim.kMax, oy: 422 - 3 * 12 * lim.kMax }]) { const n = count(v, sel); expect(n.tries, `${sel} ${v.k}`).toBeLessThan(5 * Math.max(was.tries, 663)); expect(n.strokes, `${sel} ${v.k}`).toBeLessThan(3 * was.strokes); }
    }
  });
});

describe("on paper: the same signs in black", () => {
  /** the dimensions of a sheet: each its line (its ends are two slant ticks), the extension lines at the ticks, its length */
  const dims = (items: readonly DocPrim[]) => {
    const ls = items.filter((p): p is L => p.t === "l"), mid = (l: L) => [(l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2] as [number, number], ticks = ls.filter((l) => l.sw === DP.thinW * 1.5 && Math.abs(Math.hypot(l.x2 - l.x1, l.y2 - l.y1) - 2 * Math.SQRT2 * DP.tick) < 0.4).map(mid);
    const at = (x: number, y: number, r: number) => ticks.some((q) => Math.hypot(q[0] - x, q[1] - y) < r);
    return ls.filter((l) => l.sw === DP.thinW && l.ink === "ink" && at(l.x1, l.y1, 0.3) && at(l.x2, l.y2, 0.3)).map((main) => ({ main, ext: ls.filter((l) => l.ink === "mut" && [[main.x1, main.y1], [main.x2, main.y2]].some(([x, y]) => Math.abs(Math.hypot(l.x2 - x!, l.y2 - y!) - DP.extGap) < 0.3)) }));
  };
  it("the dimension lines of two gutters never cross, no length lies on another's line — the crew cuts by them", () => {
    const { items } = blueprint(SIGNS_HOUSE, tFor("en"), { rough: false, rules: {} }), all = dims(items), out: string[] = [];
    expect(all.length).toBeGreaterThan(10);
    const lens = items.flatMap((p, i) => { const q = items[i - 1]; return p.t === "x" && p.fs === DP.font && /′/.test(p.s) && q?.t === "r" ? [{ s: p.s, b: { x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h } }] : []; });
    expect(lens.length).toBe(all.length);
    const pt = (l: L) => [[l.x1, l.y1], [l.x2, l.y2]] as [[number, number], [number, number]], short = (l: L): [[number, number], [number, number]] => { const [a, b] = pt(l), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; return [[a[0] + u[0]!, a[1] + u[1]!], [b[0] - u[0]!, b[1] - u[1]!]]; };
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => { for (const a of [p.main, ...p.ext]) for (const b of [q.main, ...q.ext]) if (crosses(...short(a), ...short(b)) && (a === p.main || b === q.main)) out.push(`${pt(a)} × ${pt(b)}`); }));
    for (const l of lens) expect(all.filter((q) => segmentHitsBox(...pt(q.main), l.b)).length, l.s).toBeLessThanOrEqual(1);
    expect(out).toEqual([]);
  });
  it("a storey up is a double line, a word tells what a stroke cannot, a downspout is black", () => {
    const { items } = blueprint(SIGNS_HOUSE, tFor("en"), { rough: false, rules: {} }), said = items.flatMap((p) => (p.t === "x" ? [p.s] : []));
    expect(items.filter((p) => p.t === "l" && p.sw === DP.runW).length).toBe(SIGNS_HOUSE.runs.filter((r) => r.attrs.story === 1).length);
    for (const w of ["22′ · st 1 · guard", "14′ · st 1 · remove old", "D3 · 10′ · drain", "D2 · 10′ · ext 4′", "#2"]) expect(said).toContain(w);
    expect(blueprint(SIGNS_HOUSE, tFor("ru"), { rough: false, rules: {} }).items.some((p) => p.t === "x" && p.s === "№2")).toBe(true);
  });
  it.each([DP.sheetW, DP.pageW])("a sheet of %d: every downspout says its length", (w) => {
    const said = blueprint(SIGNS_HOUSE, tFor("en"), { rough: false, rules: {} }, w).items.flatMap((p) => (p.t === "x" && /^D\d+/.test(p.s) ? [p.s] : []));
    expect(said).toHaveLength(9);
    for (const s of said) expect(s).toMatch(/^D\d+ · \d+′/);
  });
  it.each([DP.sheetW, DP.pageW])("52 gutters with everything on them, a sheet of %d: the page is not lost — its strokes stand rarer", (w) => {
    const four = (x: number, y: number, k: number) => [[[x, y], [x + 480, y]], [[x + 480, y], [x + 480, y + 240]], [[x + 480, y + 240], [x, y + 240]], [[x, y + 240], [x, y]]].map(([a, b], i) => ({ ...SIGNS_HOUSE.runs[0]!, id: `r${k}-${i}`, a, b, attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, story: 1 + (k % 2), guardsIn: 480, tearOff: true } }) as never);
    const runs = Array.from({ length: 13 }, (_, k) => four((k % 4) * 620, Math.floor(k / 4) * 380, k)).flat() as Drawing["runs"], d: Drawing = { runs, downspouts: runs.map((r, i) => ({ ...SIGNS_HOUSE.downspouts[0]!, id: `d${i}`, runId: r.id, atIn: 60 })) };
    const page = sheetPage("gutters:x", "x", blueprint(d, tFor("en"), { rough: false, rules: {} }, w));
    expect(pagesProblem([page])).toBeNull();
    expect(page.items.filter((p) => p.t === "l" && p.sw === DP.signW).length).toBeGreaterThan(300);
  });
  it.each([DP.sheetW, DP.pageW])("40 long gutters with everything on them, a sheet of %d: its words are laid out once, however rare the strokes come out (red before: a whole sheet for every try)", (w) => {
    const runs = Array.from({ length: 40 }, (_, i) => ({ ...SIGNS_HOUSE.runs[0]!, id: `r${i}`, a: [0, i * 120], b: [2400, i * 120], attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, guardsIn: 2400, tearOff: i % 3 === 0 } }) as never) as Drawing["runs"];
    const d: Drawing = { runs, downspouts: runs.map((r, i) => ({ ...SIGNS_HOUSE.downspouts[0]!, id: `d${i}`, runId: r.id, atIn: 1200 })) }, was = sheetWork.layouts;
    blueprint(d, tFor("en"), { rough: false, rules: {} }, w);
    expect(sheetWork.layouts - was).toBe(1);
  });
  it.each([DP.sheetW, DP.pageW])("a short gutter's frame on a sheet of %d lies on no gutter's strokes and on no number (red before)", (w) => {
    for (const d of [SIGNS_HOUSE, demoHouseOf("h14")]) {
      const { items } = blueprint(d, tFor("en"), { rough: false, rules: {} }, w), heads = items.flatMap((p) => (p.t === "x" && /^#\d+$/.test(p.s) ? [p] : []));
      expect(heads.length).toBeGreaterThan(0);
      for (const h of heads) {
        // its frame: the two level lines the head stands between
        const level = items.flatMap((p) => (p.t === "l" && p.sw === DP.thinW && p.y1 === p.y2 && Math.min(p.x1, p.x2) < h.x && Math.max(p.x1, p.x2) > h.x && Math.abs(p.x1 - p.x2) > 100 && Math.abs(Math.min(p.x1, p.x2) - h.x + DP.extGap * 2) < 0.2 ? [p] : [])).map((p) => p.y1).sort((a, b) => a - b);
        const y0 = level.filter((y) => y < h.y).pop()!, y1 = level.find((y) => y > h.y)!, x0 = h.x - DP.extGap * 2, side = items.find((p) => p.t === "l" && p.sw === DP.thinW && p.y1 === y0 && p.y2 === y0 && Math.abs(Math.min(p.x1, p.x2) - x0) < 0.2) as { x1: number; x2: number }, x1 = Math.max(side.x1, side.x2);
        const inFrame = (x: number, y: number) => x > x0 + 1 && x < x1 - 1 && y > y0 + 1 && y < y1 - 1;
        expect(items.filter((p) => (p.t === "c" && inFrame(p.cx, p.cy)) || (p.t === "l" && p.sw === DP.signW && (inFrame(p.x1, p.y1) || inFrame(p.x2, p.y2)))), `${h.s} ${w}`).toEqual([]);
      }
    }
  });
  type L = Extract<DocPrim, { t: "l" }>;
  const lines = (d: Drawing, sw: number) => blueprint(d, tFor("en"), { rough: false, rules: {} }).items.filter((p): p is L => p.t === "l" && p.sw === sw);
  const one = (attrs: object, more: object = {}): Drawing => ({ runs: [{ ...SIGNS_HOUSE.runs[0]!, attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, ...attrs }, ...more } as never], downspouts: [] });
  it("slant strokes on the house's side; a guard and the old gutter add theirs; what only comes off has no thick line", () => {
    const plain = lines(one({}), DP.signW).length;
    expect(plain).toBeGreaterThan(10);
    expect(lines(one({ guardsIn: 26 * 12 }), DP.signW).length).toBeGreaterThan(plain + 20);
    expect(lines(one({ tearOff: true }), DP.signW).length).toBe(plain + 1);
    expect(lines(one({ install: false }), DP.runW)).toHaveLength(0);
    expect(lines(one({ tearOff: true }), DP.runW)).toHaveLength(1);
  });
  it("a page of the largest house takes no more than the server does", () => {
    const wide: Drawing = { runs: Array.from({ length: 60 }, (_, i) => ({ ...SIGNS_HOUSE.runs[0]!, id: `r${i}`, a: [0, i * 300], b: [2400, i * 300], attrs: { ...SIGNS_HOUSE.runs[0]!.attrs, guardsIn: 2400, tearOff: true } } as never)), downspouts: [] };
    for (const d of [SIGNS_HOUSE, wide]) expect(pagesProblem([sheetPage("gutters:x", "x", blueprint(d, tFor("en"), { rough: false, rules: {} }))])).toBeNull();
  });
});

describe("a big drawing under a finger", () => {
  it("52 gutters, one downspout dragged: a word stays where it stood — a frame tries few places (red before: 13 000)", () => {
    const runs = Array.from({ length: 52 }, (_, i) => { const x = (i % 8) * 300, y = Math.floor(i / 8) * 160; return { ...SIGNS_HOUSE.runs[0]!, id: `r${i}`, a: [x, y], b: i % 2 ? [x, y + 140] : [x + 240, y] } as never; }) as Drawing["runs"];
    const d: Drawing = { runs, downspouts: runs.map((r, i) => ({ ...SIGNS_HOUSE.downspouts[0]!, id: `d${i}`, runId: r.id, atIn: 60 })) }, v = fitOf(d, PHONE);
    let s = sceneOf(d, v, PHONE, { selected: "d5" });
    const lift = { kind: "ds", id: "d5" } as never, was = work.tries;
    for (let i = 1; i <= 10; i++) s = sceneOf({ ...d, downspouts: d.downspouts.map((x) => (x.id === "d5" ? { ...x, atIn: 60 + i } : x)) }, v, PHONE, { selected: "d5", lift, kept: s.kept });
    expect((work.tries - was) / 10).toBeLessThan(9000);
    // …put down: every word that has a place is found again
    const down = sceneOf(d, v, PHONE, { selected: "d5", kept: s.kept }), fresh = sceneOf(d, v, PHONE, { selected: "d5" });
    expect(down.labels.length).toBeGreaterThanOrEqual(fresh.labels.length - 1);
  });
});

describe("only the picture: the drawing, the parts and the money are as they were", () => {
  it("the scene and the paper write nothing into the drawing", () => {
    for (const d0 of [SIGNS_HOUSE, ...DEMO_HOUSES.map(demoHouseOf)]) {
      const d = structuredClone(d0) as Drawing, was = JSON.stringify(d), parts = JSON.stringify(computeGutterParts(toMeasurement(d, { method: "cut" } as never)).parts);
      for (const s of [PHONE, DESK]) sceneOf(d, fitOf(d, s), s, { selected: d.runs[0]!.id });
      blueprint(d, tFor("en"), { rough: false });
      expect(JSON.stringify(d)).toBe(was);
      expect(JSON.stringify(computeGutterParts(toMeasurement(d, { method: "cut" } as never)).parts)).toBe(parts);
    }
  });
  it("the marks stand where the downspouts are: the picture moves nothing", () => {
    for (const z of SCALES) { const v = { k: z / 12, ox: 100, oy: 500 }, s = sceneOf(SIGNS_HOUSE, v, PHONE); for (const x of s.signs.ds) { const r = SIGNS_HOUSE.runs.find((q) => q.id === x.run.id)!, t = SIGNS_HOUSE.downspouts.find((q) => q.id === x.id)!.atIn / Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), p = toScreen(v, [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t]); expect(x.at[0]).toBeCloseTo(p[0], 6); expect(x.at[1]).toBeCloseTo(p[1], 6); } }
  });
  it("an inside and an outside corner have one sign — the same bracket, on the canvas and on paper (#5550, red before: a filled angle inside)", () => {
    const run = (id: string, a: [number, number], b: [number, number]) => ({ id, a, b, attrs: { story: 1 } });
    // an L of a house: one corner in, five out
    const at: [number, number][] = [[0, 0], [480, 0], [480, 240], [240, 240], [240, 480], [0, 480]];
    const d = { runs: at.map((p, i) => run(`w${i}`, p, at[(i + 1) % 6]!)), downspouts: [] } as unknown as Drawing;
    const legs = (m: readonly (readonly [number, number])[]) => [Math.hypot(m[0]![0] - m[1]![0], m[0]![1] - m[1]![1]), Math.hypot(m[2]![0] - m[1]![0], m[2]![1] - m[1]![1])];
    for (const z of SCALES) {
      const { corners, runs } = sceneOf(d, { k: z / 12, ox: 60, oy: 700 }, { w: 2000, h: 2000 }).signs;
      expect(corners.map((c) => c.src.kind).sort()).toEqual(["in", "out", "out", "out", "out", "out"]);
      const looks = corners.map((c) => [...legs(c.mark!), Math.hypot(c.mark![1]![0] - c.at[0], c.mark![1]![1] - c.at[1])].map((x) => x.toFixed(3)).join());
      expect(new Set(looks).size).toBe(1);
      expect(Number(looks[0]!.split(",")[2])).toBeGreaterThan(2); // round the corner, not in it
      // the strokes to the house do not cross it
      for (const { mark: [p, q, r] } of corners as unknown as { mark: [[number, number], [number, number], [number, number]] }[]) for (const h of runs.flatMap((x) => x.hatch)) for (const [u, v] of [[p, q], [q, r]] as const) expect(crosses(h[0]!, h[1]!, u, v)).toBe(false);
    }
  });
});
