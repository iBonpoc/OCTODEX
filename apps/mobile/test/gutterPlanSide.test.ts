/**
 * unit:gutterPlanSide — a picture on the canvas at once, its scale by the ruler: the first line drawn over it (#3557, founder 25.12). Before: no
 * plan was drawn without a scale set on its own step first (`planBounds` of a plan with `scale: null` — nothing), and another length of the scale
 * left every traced gutter where it was.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import { markUndo } from "../src/data/undo";
import { commitAuto } from "../src/modules/gutters/canvas/autoDs";
import { drawSnap, moveEnd, setLength, SNAP_PHOTO_DEG, swingEnd } from "../src/modules/gutters/canvas/edit";
import { fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { anchor, follow, mapHistory, nearLine, photoPoint, planPer, planWaits, PROVISIONAL_IN, putScale, rescale, rulerOf, rulerUnit, setRuler, settle, shownPlan, tooClose, unitTick, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import { drawingOf, drawnNow, rowsNow } from "../src/modules/gutters/canvas/readDrawing";
import { buildScene } from "../src/modules/gutters/canvas/scene";
import { underlayFits, underlayFromJson, type Pt, type Underlay } from "../src/modules/gutters/canvas/underlay";
import { planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { duplicateMeasurement, elementFromRow, elementToDb, latestFor } from "../src/modules/gutters/data";
import { linesNowOf } from "../src/modules/gutters/estimateLink";
import { runLengthIn, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const PLAN = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
const EMPTY: Drawing = { runs: [], downspouts: [] };
/** a square picture: the same number of inches both ways */
const WAITS = waitingPlan(PLAN, shotSheet(1)!);
/** a point of the picture (0..1 of its side) on the canvas, as the plan is drawn */
const at = (u: Underlay, p: Pt): P => { const b = planBounds(shownPlan(u)); return [b[0]![0] + p[0] * (b[1]![0] - b[0]![0]), b[0]![1] - p[1] * (b[0]![1] - b[3]![1])]; };
const whole = (p: P): P => [Math.round(p[0]), Math.round(p[1])];
const ATTRS = { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, mount: "fascia", hanger: "hidden" } as DrawnRun["attrs"];
const run = (id: string, a: P, b: P, x: Partial<DrawnRun> = {}): DrawnRun => ({ id, a: whole(a), b: whole(b), attrs: ATTRS, ...x });
/** the ruler drawn along the picture from 0.1 to 0.3 of its width, `len` inches long */
const ruled = (len: number, u: Underlay = WAITS) => setRuler(u, len, { a: at(u, [0.1, 0.9]), b: at(u, [0.3, 0.9]) })!.underlay;
/** the ruler pressed: another length */
const again = (u: Underlay, len: number) => setRuler(u, len)!.underlay;
const add = (d: Drawing, u: Underlay, ...rs: [string, Pt, Pt][]) => rs.reduce((x, [id, p, q]) => anchor({ ...x, runs: [...x.runs, run(id, at(u, p), at(u, q))] }, x, u, true, [at(u, p), at(u, q)]), d);
// the house on the picture: the top wall 0.2 → 0.8, the right one down to 0.5, the bottom one back, the left one up — closed
const TOP: [string, Pt, Pt] = ["top", [0.2, 0.2], [0.8, 0.2]], RIGHT: [string, Pt, Pt] = ["right", [0.8, 0.2], [0.8, 0.5]], BOT: [string, Pt, Pt] = ["bot", [0.8, 0.5], [0.2, 0.5]], LEFT: [string, Pt, Pt] = ["left", [0.2, 0.5], [0.2, 0.2]];
const ds = (runId: string, atIn: number, x: object = {}) => ({ id: `d-${runId}`, runId, atIn, shape: "rect", size: "2x3", material: "aluminum", bottom: { kind: "none" }, ...x }) as Drawing["downspouts"][number];
const len = (d: Drawing, id: string) => runLengthIn(d.runs.find((r) => r.id === id)!);
const ends = (d: Drawing) => d.runs.map((r) => [r.id, r.a, r.b]);
const joined = (d: Drawing, a: string, b: string) => { const p = d.runs.find((r) => r.id === a)!, q = d.runs.find((r) => r.id === b)!; return p.b[0] === q.a[0] && p.b[1] === q.a[1]; };

describe("the picture and its ruler", () => {
  it("keeps the unit the ruler was entered in («9 м» on a map's bar): a key of the same JSON — read back, kept by the next correction", () => {
    const u = setRuler(WAITS, 354.33, { a: at(WAITS, [0.1, 0.9]), b: at(WAITS, [0.3, 0.9]) }, "m")!.underlay;
    expect([rulerUnit(WAITS), rulerUnit(u), rulerUnit(underlayFromJson(JSON.parse(JSON.stringify(u))))]).toEqual([null, "m", "m"]);
    expect(rulerUnit(again(u, 400))).toBe("m");
    expect(rulerUnit(setRuler(u, 400, undefined, "ftin")!.underlay)).toBe("ftin");
    expect(rulerUnit({ ...u, rulerUnit: "parsec" })).toBeNull();
  });

  it("lies whole at a provisional scale till the ruler is drawn; a plan kept before is as it was: no ruler", () => {
    expect([planWaits(WAITS), rulerOf(WAITS)]).toEqual([true, null]);
    const b = planBounds(shownPlan(WAITS));
    expect(b[1]![0] - b[0]![0]).toBeCloseTo(PROVISIONAL_IN, 6);
    const old: Underlay = { photoId: PLAN, ...shotSheet(1)!, scale: null };
    expect([planWaits(old), shownPlan(old), planBounds(old).length]).toEqual([false, old, 0]);
    const set: Underlay = { ...old, scale: { a: [0, 0], b: [10, 0], lengthIn: 720 } };
    expect([shownPlan(set), rulerOf(set), setRuler(set, 100)]).toEqual([set, null, null]);
  });
  it("a 20 ft ruler: a wall three times longer is 60 ft at once", () => {
    const u = ruled(240);
    const d = add(EMPTY, u, TOP);
    expect(Math.abs(len(d, "top") - 720)).toBeLessThanOrEqual(1);
    expect(d.runs[0]!.byPhoto).toBe(true);
    const r = rulerOf(u)!;
    expect(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1])).toBeCloseTo(240, 6);
    expect([nearLine(at(u, [0.2, 0.9]), r.a, r.b) < 1, nearLine(at(u, [0.5, 0.9]), r.a, r.b) > 100]).toEqual([true, true]);
  });
  it("it is the plan's scale and nothing else: never an element, a part or a line; kept and read back; a dot or no length — no ruler", () => {
    const u = ruled(240);
    const d = add(EMPTY, u, TOP);
    expect(toElements(d, "m").map((e) => e.id)).toEqual(["top"]);
    expect(underlayFromJson(JSON.parse(JSON.stringify(u)))).toEqual(u);
    expect(u.scale!.lengthIn).toBe(240);
    for (const n of [0, -5, Number.NaN]) expect(setRuler(WAITS, n, { a: [0, 0], b: [100, 0] })).toBeNull();
    expect(setRuler(WAITS, 240, { a: [5, 5], b: [5, 5] })).toBeNull();
    expect(setRuler(WAITS, 240)).toBeNull();
  });
});

describe("the ruler corrected", () => {
  it("whatever was entered before the last length, the result is the last one's alone: lines, plan, downspouts, «Назад»", () => {
    const u = ruled(240);
    const d = { ...add(EMPTY, u, TOP, RIGHT, BOT, LEFT), downspouts: [ds("right", 100)] };
    const hist = { past: [add(EMPTY, u, TOP)], future: [] };
    const go = (...lens: number[]) => lens.reduce((x, n) => { const next = again(x.u, n); const f = (q: Drawing) => rescale(q, x.u, next); return { u: next, d: f(x.d), h: mapHistory(x.h, f) }; }, { u, d, h: hist as Parameters<typeof mapHistory>[0] });
    const once = go(480);
    expect(Math.abs(len(once.d, "top") - 1440)).toBeLessThanOrEqual(1);
    expect(Math.abs(once.d.downspouts[0]!.atIn - 200)).toBeLessThanOrEqual(2);
    const many = go(24, 9999, 37.5, 240, 481, 3, 480);
    expect(many.u).toEqual(once.u);
    expect(ends(many.d)).toEqual(ends(once.d));
    expect(many.d.downspouts).toEqual(once.d.downspouts);
    expect(ends(many.h.past[0]!)).toEqual(ends(once.h.past[0]!));
    // and back where it began
    expect(ends(go(24, 240).d)).toEqual(ends(d));
  });
  it("its end moved in the window, the length with it — and «Вернуть»: ends, length and every wall exactly as they were", () => {
    const u = ruled(240);
    const d = add(EMPTY, u, TOP, RIGHT, BOT);
    const r = rulerOf(u)!;
    // the end twice as far, the same 20 ft: everything is half
    const v = setRuler(u, 240, { a: r.a, b: [r.b[0] * 2 - r.a[0], r.b[1]] })!.underlay;
    const half = rescale(d, u, v);
    expect(Math.abs(len(half, "top") - len(d, "top") / 2)).toBeLessThanOrEqual(1);
    const back = putScale(v, u.scale!)!.underlay;
    expect(back.scale).toEqual(u.scale);
    expect(ends(rescale(half, v, back))).toEqual(ends(d));
  });
  it("ten times too small, then right: the corners still meet", () => {
    const u = ruled(24);
    const d = rescale(add(EMPTY, u, TOP, RIGHT, BOT, LEFT), u, again(u, 240));
    for (const [a, b] of [["top", "right"], ["right", "bot"], ["bot", "left"], ["left", "top"]] as const) expect(joined(d, a, b), `${a}-${b}`).toBe(true);
    // the finger's own point, not the whole inch of the wrong scale: 60 ft within an inch, not within five
    expect(Math.abs(len(d, "top") - 720)).toBeLessThanOrEqual(1);
  });
  it("moved by hand: it is remembered where it was put, and does not jump back", () => {
    const u = ruled(240);
    const d0 = add(EMPTY, u, TOP);
    const p = at(u, [0.6, 0.3]);
    const d = anchor(moveEnd(d0, "top", 1, p, 1), d0, u, true, [p]);
    const v = again(u, 480);
    const r = rescale(d, u, v).runs[0]!;
    const q = at(v, [0.6, 0.3]);
    expect(Math.hypot(r.b[0] - q[0], r.b[1] - q[1])).toBeLessThanOrEqual(2);
    expect(settle(d, u)).toBe(d);
  });
  it("a side an older app changed (it keeps no memory of the photo) goes from where it stands, by the same ratio; «≈» again", () => {
    const u = ruled(240);
    const { ph: _p, byPhoto: _b, ...lost } = add(EMPTY, u, RIGHT).runs[0]!;
    const d: Drawing = { ...add(EMPTY, u, TOP), runs: [...add(EMPTY, u, TOP).runs, lost] };
    const n = rescale(d, u, again(u, 480));
    expect(Math.abs(len(n, "right") - 2 * len(d, "right"))).toBeLessThanOrEqual(2);
    expect([joined(n, "top", "right"), n.runs[1]!.byPhoto]).toEqual([true, true]);
    // measured by hand there: its length stays, its place is the photo's
    const hand = rescale({ ...d, runs: [d.runs[0]!, { ...lost, lengthIn: 400 }] }, u, again(u, 480));
    expect([len(hand, "right"), joined(hand, "top", "right")]).toEqual([400, true]);
  });
  it("a side measured by hand keeps its length, what is joined moves with it, the corners meet", () => {
    const u = ruled(240);
    const d0 = add(EMPTY, u, TOP, RIGHT, BOT);
    const d = anchor(setLength(d0, "right", 400), d0, u);
    expect([len(d, "right"), d.runs[1]!.byPhoto, d.runs[0]!.byPhoto]).toEqual([400, undefined, true]);
    expect(len(d, "top")).toBe(len(d0, "top")); // one side's length changes that side alone
    const n = rescale(d, u, again(u, 480));
    expect(len(n, "right")).toBe(400);
    expect(Math.abs(Math.hypot(n.runs[1]!.a[0] - n.runs[1]!.b[0], n.runs[1]!.a[1] - n.runs[1]!.b[1]) - 400)).toBeLessThanOrEqual(1);
    expect([joined(n, "top", "right"), joined(n, "right", "bot")]).toEqual([true, true]);
    expect(Math.abs(len(n, "bot") - 1440)).toBeLessThanOrEqual(2);
    expect(follow(n, again(u, 480))).toBe(n); // read again — nothing moves
    expect(ends(rescale(n, again(u, 480), u))).toEqual(ends(d));
  });
  it("a closed house where it cannot be met — as any drawing: the length stays, the joined ends move", () => {
    const u = ruled(240);
    const d0 = add(EMPTY, u, TOP, RIGHT, BOT, LEFT);
    const d = anchor(setLength(anchor(setLength(d0, "right", 400), d0, u), "left", 350), d0, u);
    expect(follow(d, u)).toBe(d);
    const v = again(u, 480);
    const n = rescale(d, u, v);
    expect([len(n, "right"), len(n, "left")]).toEqual([400, 350]);
    for (const [a, b] of [["top", "right"], ["right", "bot"], ["bot", "left"], ["left", "top"]] as const) expect(joined(n, a, b), `${a}-${b}`).toBe(true);
  });
});

describe("a picture put under ready lines", () => {
  const lines: Drawing = { runs: [run("11111111-a", [1000, 1000], [1480, 1000]), run("22222222-b", [1480, 1000], [1480, 700], { lengthIn: 301 })], downspouts: [ds("11111111-a", 470)] };
  const w = waitingPlan(PLAN, shotSheet(1)!, lines.runs);
  it("they stay as they are at any length of the ruler; the picture is fitted to them, its middle on theirs", () => {
    const mid = (u: Underlay) => at(u, [0.5, 0.5]);
    for (const p of [mid(w), mid(ruled(240, w)), mid(again(ruled(240, w), 77))]) { expect(p[0]).toBeCloseTo(1240, 3); expect(p[1]).toBeCloseTo(850, 3); }
    const u = ruled(240, w);
    expect(rescale(lines, w, u)).toBe(lines);
    expect(rescale(lines, u, again(u, 480))).toBe(lines);
    expect(setRuler(u, 480)!.k).toBe(1); // the view stays with the lines
    expect(underlayFits(underlayFromJson(w)!)).toBe(true);
    expect(underlayFits(waitingPlan(PLAN, shotSheet(1)!, Array.from({ length: 200 }, (_, i) => run(`${10000000 + i}-x`, [i, 0], [i, 9]))))).toBe(true);
  });
  it("a side traced on from one of them stays joined to it", () => {
    const u = ruled(240, w);
    const d = anchor({ ...lines, runs: [...lines.runs, run("n", [1000, 1000], [1000, 800])] }, lines, u, true);
    expect(d.runs[2]!.byPhoto).toBe(true);
    const n = rescale(d, u, again(u, 480));
    expect(n.runs[2]!.a).toEqual([1000, 1000]);
    expect(n.runs.slice(0, 2)).toEqual(lines.runs);
    expect(follow(n, again(u, 480))).toBe(n);
  });
  it("the ruler's points too close are said, not lost in silence; a map's small bar found by a zoom goes in (review of #5363 №3)", () => {
    const tall = waitingPlan(PLAN, shotSheet(1290 / 2796)!);
    const line = (share: number) => ({ a: photoPoint(tall, [0.2, 0.9])!, b: photoPoint(tall, [0.2 + share, 0.9])! });
    // a tall screenshot 1290 × 2796 kept at 945 × 2048: 2% of its width is a bar of 19 px — read to a pixel by a zoom
    expect([tooClose(tall, line(0.02)), setRuler(tall, 120, line(0.02)) !== null]).toEqual([false, true]);
    // 11 px: a pixel at each end is a fifth of the length — no zoom helps
    expect([tooClose(tall, line(0.012)), setRuler(tall, 120, line(0.012))]).toEqual([true, null]);
    expect(tooClose(tall, null)).toBe(false);
  });
  it("another picture: what was traced on the first is a ready line for it", () => {
    const u = ruled(240);
    const d = add(EMPTY, u, TOP, RIGHT);
    const next = waitingPlan("1b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", shotSheet(4 / 3)!, d.runs);
    const v = setRuler(next, 100, { a: [0, 0], b: [50, 0] })!.underlay;
    expect(rescale(d, u, next)).toBe(d);
    expect(rescale(d, v, again(v, 300))).toBe(d);
  });
});

describe("two phones on one drawing", () => {
  const u = ruled(240), v = again(u, 480);
  const d = add(EMPTY, u, TOP, RIGHT);
  it("a line written before the new length was known reads right, once: never scaled twice", () => {
    const now = rescale(d, u, v);
    const [old, mine] = [toElements(d, "m"), toElements(now, "m")];
    const mixed = drawnNow({ underlay: v }, [mine[0]!, old[1]!]);
    expect(ends(mixed)).toEqual(ends(now));
    expect(follow(mixed, v)).toBe(mixed);
    expect(ends(drawingOf({ measurements: [{ id: "m", underlay: v }] as never, elements: old }, "m"))).toEqual(ends(now));
  });
  it("«Дублировать»: the copy has no photo to follow — it takes the lines as they stand now, the rest of the rows as it is", () => {
    const old = toElements(d, "m").map((e) => ({ ...e, attrs: { ...e.attrs, later: 1 } }));
    const ops: { kind: string; payload: { e?: (typeof old)[number] } }[] = [];
    let db = { moduleData: { gutters: { measurements: [{ id: "m", label: null, status: "draft", propertyId: null, leadId: null, underlay: v }], elements: old } } } as never;
    const store = { get db() { return db; }, moduleOp: (_m: string, c: { kind: string; payload: never; apply: (x: never) => never }) => { db = c.apply(db); ops.push(c); return markUndo(() => true); }, undoTogether: () => markUndo(() => true) };
    let n = 0;
    duplicateMeasurement(store as never, "m", () => `c${++n}`);
    const rows = ops.flatMap((o) => (o.payload.e ? [o.payload.e] : []));
    expect(fromElements(rows).runs.map((r) => [r.a, r.b])).toEqual(rescale(d, u, v).runs.map((r) => [r.a, r.b]));
    expect(rows.every((e) => (e.attrs as { later?: number }).later === 1)).toBe(true);
    // nothing to follow — the rows themselves
    expect(rowsNow({ underlay: undefined }, old)).toBe(old);
  });
  it("both entered a length: the plan has one, both drawings are its", () => {
    const mine = rescale(d, u, again(u, 100));
    expect(ends(rescale(mine, again(u, 100), v))).toEqual(ends(rescale(d, u, v)));
  });
  it("the lines of a due estimate are counted at the length of now", () => {
    const db = (x: Underlay) => ({ moduleData: { gutters: { measurements: [{ id: "m", underlay: x }], elements: els, photos: [] } }, company: undefined }) as never;
    const els = toElements(d, "m");
    expect(linesNowOf(db(v), "m")).not.toEqual(linesNowOf(db(u), "m"));
  });
});

describe("the server's row", () => {
  it("an ordinary gutter for an older app; the memory of the photo beside it", () => {
    const u = ruled(240);
    const d = add(EMPTY, u, TOP);
    const [e] = toElements(d, "m");
    expect(e).toMatchObject({ kind: "run", confidence: "drawn", geom: { a: d.runs[0]!.a, b: d.runs[0]!.b, byPhoto: true, ph: { p: PLAN } } });
    expect(ends(fromElements([elementFromRow({ ...elementToDb(e!, "c"), id: e!.id } as never)!]))).toEqual(ends(d));
    expect(fromElements([{ ...e!, geom: { ...e!.geom, ph: { p: 1 } } }]).runs[0]!.ph).toBeUndefined();
  });
  it("a picture nothing is traced on does not hide a drawing that is ready", () => {
    const m = { status: "draft", accuracy: "rough", leadId: "l1", propertyId: null, label: null, underlay: WAITS };
    const g = { measurements: [{ ...m, id: "new", updatedAt: "2" }, { ...m, id: "ready", underlay: undefined, updatedAt: "1" }], elements: toElements({ runs: [run("x", [0, 0], [480, 0])], downspouts: [] }, "ready") } as never;
    expect(latestFor(g, { leadId: "l1" })!.id).toBe("ready");
    expect(latestFor({ measurements: [{ ...m, id: "new" }], elements: [] } as never, { leadId: "l1" })!.id).toBe("new");
  });
});

describe("over the photo", () => {
  const u = ruled(240);
  it("«≈»: off with a length by hand (the same number too), on again with the finger or the length taken off", () => {
    const d = add(EMPTY, u, TOP);
    const hand = anchor(setLength(d, "top", len(d, "top")), d, u);
    expect([hand.runs[0]!.byPhoto, hand.runs[0]!.lengthIn]).toEqual([undefined, len(d, "top")]);
    expect(setLength(hand, "top", null).runs[0]!.byPhoto).toBe(true);
    const p = at(u, [0.7, 0.2]);
    const sw = swingEnd(hand, "top", 1, p)!.drawing;
    expect(anchor(sw, hand, u, true, [p]).runs[0]!.byPhoto).toBe(true);
    // an ordinary drawing is never the photo's
    expect(anchor({ runs: [run("x", [0, 0], [100, 0])], downspouts: [] }, EMPTY, undefined, true).runs[0]!.byPhoto).toBeUndefined();
  });
  it("the canvas says the number alone, no «≈» (#5707); the ruler's length is a label of its own", () => {
    const o = { view: { k: 0.4, ox: 20, oy: 200 }, viewport: { w: 390, h: 800 }, fontSize: 12, padX: 4, dsText: (n: number) => `В${n}`, storyText: (n: number) => `эт ${n}` };
    const d = add(EMPTY, u, TOP);
    const texts = (x: object) => buildScene(d, { ...o, ...x } as never).labels.map((l) => [l.id, l.text.includes("≈")]);
    expect(texts({})).toEqual([["len:top", false]]);
    expect(texts({ ruler: { a: [0, -100], b: [240, -100], text: "Ruler 20′" } }).sort()).toEqual([["len:top", false], ["ruler", false]]);
  });
  it("a house 5° off keeps its angle; an ordinary drawing snaps as before", () => {
    const p = (deg: number): P => [400 * Math.cos((deg * Math.PI) / 180), 400 * Math.sin((deg * Math.PI) / 180)];
    expect(drawSnap(EMPTY, [0, 0], p(5), 1)).toBe("s:0");
    expect(drawSnap(EMPTY, [0, 0], p(5), 1, undefined, null, SNAP_PHOTO_DEG)).toBeNull();
    expect(drawSnap(EMPTY, [0, 0], p(2), 1, undefined, null, SNAP_PHOTO_DEG)).toBe("s:0");
  });
  it("the view grows with the picture: nothing moves on the screen", () => {
    const r = setRuler(WAITS, 240, { a: at(WAITS, [0.1, 0.9]), b: at(WAITS, [0.3, 0.9]) })!;
    expect(r.k).toBeCloseTo(planPer(r.underlay) / planPer(WAITS), 9);
  });
  it("a step of «Назад» keeps its automatic downspouts, so an edit after it puts them again", () => {
    let n = 0;
    const o = { spacingIn: 420, edgeIn: 6, attrs: { shape: "rect", size: "2x3", material: "aluminum", bottom: { kind: "none" } }, newId: () => `a${++n}` } as never;
    const d = commitAuto(add(EMPTY, u, TOP), EMPTY, false, o);
    const step = rescale(d, u, again(u, 200));
    expect(step.downspouts.length).toBe(d.downspouts.length);
    expect(commitAuto(setLength(step, "top", 1600), step, false, o).downspouts.length).toBeGreaterThan(step.downspouts.length);
  });
});

describe("a map's bar of feet and metres on one line: the left end belongs to the unit (review of #5468)", () => {
  const from = { ft: [100, 50] as [number, number], m: [118, 50] as [number, number] };
  it("goes to the picked unit's tick from either of them", () => {
    expect(unitTick(from.ft, from, "m")).toEqual(from.m);
    expect(unitTick(from.m, from, "ft")).toEqual(from.ft);
    expect(unitTick(from.m, from, "m")).toEqual(from.m);
  });
  it("put right by hand by less than half the way between the ticks: goes with the unit, the correction with it", () => {
    expect(unitTick([105, 52], from, "m")).toEqual([123, 52]);
    expect(unitTick([123, 52], from, "ft")).toEqual([105, 52]);
    expect(unitTick([92, 50], from, "m")).toEqual([110, 50]);
    expect(unitTick([105, 52], from, "ft")).toEqual([105, 52]); // the unit it is of
  });
  it("farther from both — put there by hand: it stays", () => {
    for (const a of [[90, 50], [128, 50], [109, 60]] as [number, number][]) for (const u of ["ft", "m"] as const) expect(unitTick(a, from, u)).toEqual(a);
  });
});
