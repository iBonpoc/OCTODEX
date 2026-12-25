/**
 * unit:gutterPlanSide — a picture on the canvas at once, its scale by the first side traced (#3557, founder 25.12). Before: no plan was drawn without
 * a scale set on its own step first (`planBounds` of a plan with `scale: null` — nothing), and a traced gutter's drawn length was its length.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import type { DB } from "../src/data/types";
import { fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { shotSheet, type Corners } from "../src/modules/gutters/canvas/planCorners";
import { drawnSheet, markNoScale, noScale, ontoSheet, planWaits, PROVISIONAL_IN, rescaleHistory, scaleSide, setSide, shownPlan, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import { apply, calibrate, straighten, underlayFromJson, type Pt, type Underlay } from "../src/modules/gutters/canvas/underlay";
import { boxCorners, planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { buildScene } from "../src/modules/gutters/canvas/scene";
import { autoEstimate, estimateAction } from "../src/modules/gutters/estimateLink";
import { runLengthIn, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { measurementList } from "../src/modules/gutters/measurements";
import { computeGutterParts } from "@octo/estimating-engine";
import { matchAttrs } from "../src/modules/gutters/prices";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";

const PLAN = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b";
const ASPECT = 9 / 19.5;
const WAITS = waitingPlan(PLAN, shotSheet(ASPECT)!);
/** a point of the photo (0..1) on the canvas, as the plan is drawn */
const onCanvas = (u: Underlay, p: Pt): P => {
  const s = shownPlan(u);
  const st = straighten(boxCorners(s.corners), s.paper, s.landscape)!;
  const per = calibrate(s.scale!.a, s.scale!.b, s.scale!.lengthIn)!;
  const q = apply(st.h, [p[0] * 1000, p[1] * 1000])!;
  return [q[0] * per, -q[1] * per];
};
const run = (id: string, a: P, b: P, x: Partial<DrawnRun> = {}): DrawnRun => ({ id, a: [Math.round(a[0]), Math.round(a[1])], b: [Math.round(b[0]), Math.round(b[1])], attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, mount: "fascia" } as never, ...x });
// the house of the screenshot: its top wall 0.2 → 0.8 of the width, its right wall down by 0.2 of the height
const TL: Pt = [0.2, 0.2], TR: Pt = [0.8, 0.2], BR: Pt = [0.8, 0.4];
const traced = (u: Underlay): Drawing => markNoScale({ runs: [run("top", onCanvas(u, TL), onCanvas(u, TR)), run("right", onCanvas(u, TR), onCanvas(u, BR))], downspouts: [{ id: "d", runId: "right", atIn: 100, shape: "rect", size: "2x3", material: "aluminum", bottom: { kind: "none" } } as never] });
/** the right wall by the photo's own proportions, when the top one is `top` */
const RIGHT = (top: number) => (top * (0.2 / ASPECT)) / 0.6;
const near = (p: P, q: P, tol: number) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;

describe("a picture with no scale lies on the canvas", () => {
  it("is drawn whole at the provisional scale; a plan kept before with no scale is as it was", () => {
    expect(planWaits(WAITS)).toBe(true);
    const b = planBounds(shownPlan(WAITS));
    expect(Math.max(b[1]![0] - b[0]![0], b[0]![1] - b[3]![1])).toBeCloseTo(PROVISIONAL_IN, 6);
    const old: Underlay = { photoId: PLAN, ...shotSheet(ASPECT)!, scale: null };
    expect(planWaits(old)).toBe(false);
    expect(shownPlan(old)).toBe(old);
    expect(planBounds(old)).toEqual([]);
    const set: Underlay = { ...old, scale: { a: [0, 0], b: [10, 0], lengthIn: 720 } };
    expect(shownPlan(set)).toBe(set);
  });
  it("survives the column (keys of a newer version are kept); a broken `drawn` is no sheet", () => {
    expect(underlayFromJson(JSON.parse(JSON.stringify(WAITS)))).toEqual(WAITS);
    expect(drawnSheet({ ...WAITS, drawn: { corners: 1, paper: "archC" } })).toBeNull();
    expect(planWaits({ ...WAITS, drawn: "x" })).toBe(false);
  });
});

describe("the length of one side", () => {
  it("that side is exactly it, the others follow the picture, the plan grows with them, the downspout keeps its place", () => {
    const d = traced(WAITS);
    const r = setSide(d, WAITS, "top", 720)!;
    const [top, right] = r.drawing.runs as [DrawnRun, DrawnRun];
    expect(runLengthIn(top)).toBe(720);
    expect(Math.abs(runLengthIn(right) - RIGHT(720))).toBeLessThanOrEqual(1);
    expect(noScale(r.drawing)).toBe(false);
    expect(planWaits(r.underlay)).toBe(false);
    expect(r.underlay!.drawn).toBeUndefined();
    expect(scaleSide(r.underlay)).toBe("top");
    expect(near(top.a, onCanvas(r.underlay!, TL), 1.5) && near(top.b, onCanvas(r.underlay!, TR), 1.5) && near(right.b, onCanvas(r.underlay!, BR), 1.5)).toBe(true);
    const was = d.downspouts[0]!.atIn / runLengthIn(d.runs[1]!);
    expect(r.drawing.downspouts[0]!.atIn / runLengthIn(right)).toBeCloseTo(was, 1);
  });
  it("a sixteenth of an inch is kept; entered wrong — entered again on the same side: all are recounted", () => {
    const one = setSide(traced(WAITS), WAITS, "top", 72)!; // 6′ for 60′
    const two = setSide(one.drawing, one.underlay, "top", 727.5)!;
    expect(runLengthIn(two.drawing.runs[0]!)).toBe(727.5);
    expect(Math.abs(runLengthIn(two.drawing.runs[1]!) - RIGHT(727.5))).toBeLessThanOrEqual(8); // (kept in whole inches at 6′: ±½″ of 72)
    expect(near(two.drawing.runs[0]!.b, onCanvas(two.underlay!, TR), 8)).toBe(true);
  });
  it("«Вернуть»: the lines wait again where they were; «Назад» has every step at the one scale", () => {
    const d = traced(WAITS);
    const r = setSide(d, WAITS, "top", 720)!;
    const back = r.back(r.drawing);
    expect(back.runs.every((x) => x.noScale && x.lengthIn === undefined)).toBe(true);
    back.runs.forEach((x, i) => expect(near(x.a, d.runs[i]!.a, 2) && near(x.b, d.runs[i]!.b, 2)).toBe(true));
    const h = rescaleHistory({ past: [{ runs: [], downspouts: [] }, { ...d, runs: d.runs.slice(0, 1), downspouts: [] }], future: [d] }, r.map);
    expect(runLengthIn(h.past[1]!.runs[0]!)).toBe(720);
    expect(h.future[0]).toEqual(r.drawing);
  });
  it("the plan taken off meanwhile: the lines alone take the scale", () => {
    const r = setSide(traced(WAITS), null, "right", 240)!;
    expect(runLengthIn(r.drawing.runs[1]!)).toBe(240);
    expect(r.underlay).toBeNull();
    expect(Math.abs(runLengthIn(r.drawing.runs[0]!) - 240 * (720 / RIGHT(720)))).toBeLessThanOrEqual(1);
  });
  it("no length, no such side, a dot — nothing", () => {
    const d = traced(WAITS);
    expect([setSide(d, WAITS, "top", 0), setSide(d, WAITS, "top", NaN), setSide(d, WAITS, "none", 5), setSide({ ...d, runs: [run("top", [0, 0], [0, 0])] }, WAITS, "top", 5)]).toEqual([null, null, null, null]);
  });
});

describe("«Изменить углы и масштаб» under lines that wait", () => {
  const SHEET = { corners: [[0.1, 0.05], [0.95, 0.1], [0.9, 0.9], [0.05, 0.95]] as Corners, paper: "letter" as const, landscape: false };
  it("the lines stay on the picture, still with no length", () => {
    const u = { ...WAITS, ...SHEET };
    const r = ontoSheet(u)!;
    const d = r.map(traced(WAITS));
    expect(noScale(d)).toBe(true);
    expect(near(d.runs[0]!.a, onCanvas(r.underlay, TL), 1.5) && near(d.runs[1]!.b, onCanvas(r.underlay, BR), 1.5)).toBe(true);
    expect(ontoSheet(r.underlay)).toBeNull();
  });
  it("the two points set: the lengths are known", () => {
    const u: Underlay = { ...WAITS, ...SHEET, scale: { a: [1, 1], b: [7, 1], lengthIn: 600 } };
    const r = ontoSheet(u)!;
    const d = r.map(traced(WAITS));
    expect(noScale(d)).toBe(false);
    expect(near(d.runs[0]!.b, onCanvas(u, TR), 1.5)).toBe(true);
    expect(planWaits(r.underlay) || "drawn" in r.underlay).toBe(false);
  });
  it("nothing changed, or an ordinary plan — nothing", () => {
    expect(ontoSheet(WAITS)).toBeNull();
    expect(ontoSheet({ photoId: PLAN, ...SHEET, scale: { a: [1, 1], b: [7, 1], lengthIn: 600 } })).toBeNull();
  });
});

describe("no length is shown or counted as one", () => {
  const d = traced(WAITS);
  const els = toElements(d, "m1");
  const m = { id: "m1", label: null, status: "draft" as const, propertyId: null, leadId: "l1", underlay: WAITS };
  const db = (elements = els) => ({ moduleData: { gutters: { measurements: [m], elements } }, estimates: [], leads: [{ id: "l1", name: "A" }], properties: [], customers: [] }) as unknown as DB;
  it("kept on the element and read back", () => {
    expect(els[0]!.geom.noScale).toBe(true);
    expect(fromElements(els).runs.every((r) => r.noScale)).toBe(true);
    expect("noScale" in toElements(setSide(d, WAITS, "top", 720)!.drawing, "m1")[0]!.geom).toBe(false);
  });
  it("the canvas says the word on every side", () => {
    const s = buildScene(d, { view: { k: 0.1, ox: 0, oy: 400 }, viewport: { w: 390, h: 800 }, fontSize: 12, padX: 4, gap: 4, noLen: "длина?", dsText: (n: number) => `В${n}`, storyText: (n: number) => `эт ${n}`, runText: (n: number, len: string) => `№ ${n} · ${len}` } as never);
    const lens = s.labels.filter((l) => l.id.startsWith("len:")).map((l) => l.text);
    expect(lens.length).toBeGreaterThan(0);
    expect(lens.every((x) => x.includes("длина?") && !x.includes("′"))).toBe(true);
  });
  it("no estimate, no parts in the order, no feet in the list; with the length — as any drawing", () => {
    expect(estimateAction(db(), m, true)).toEqual({ kind: "none" });
    expect(autoEstimate(db(), m, true)).toBe(false);
    expect(measurementList(db())[0]).toMatchObject({ noLength: true });
    const set = toElements(setSide(d, WAITS, "top", 720)!.drawing, "m1");
    expect(estimateAction(db(set), m, true)).toEqual({ kind: "make" });
    expect(measurementList(db(set))[0]).toMatchObject({ noLength: false });
    const job = { id: "j", estimateId: "e" } as never;
    const est = { id: "e", status: "approved", doc: { options: [{ lines: [{ source: { module: "gutters", measurementId: "m1" } }] }] } };
    const coil = computeGutterParts(toMeasurement(fromElements(set as never))).parts.find((x) => x.key.startsWith("gutter"))!;
    const item = { id: "g", kind: "material", name: "g", unit: "ft", priceCents: 100, costCents: 100, vendorTaxBps: 0, markupBps: 0, attributes: matchAttrs(coil) };
    const at = (elements: unknown) => gutterPurchaseLines(job, { ...db(), estimates: [est], catalog: [item] } as never, { elements });
    expect(at(els)).toEqual([]);
    expect(at(set).length).toBeGreaterThan(0);
  });
});
