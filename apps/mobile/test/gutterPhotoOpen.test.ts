/**
 * unit:gutterPhotoOpen — «Не выбрано» (#5314) on a drawing traced over a photo (#3557): the ruler corrected on another phone, the rows of the gutters not
 * written anew yet. What waited for a choice is counted at the length of NOW — in «Обновить смету» and in the supplier's order; a signed line stays as signed.
 */
import { computeGutterParts } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { markUndo } from "../src/data/undo";
import { newDoc } from "../src/features/estimateDoc";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { anchor, setRuler, shownPlan, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import { drawnNow } from "../src/modules/gutters/canvas/readDrawing";
import { runFor } from "../src/modules/gutters/canvas/toolDefaults";
import { anyOpen } from "../src/modules/gutters/canvas/undecided";
import { planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { answersToDefaults, type MaterialAnswers } from "../src/modules/gutters/draw/materialAnswers";
import { countOfDrawing } from "../src/modules/gutters/drawingCount";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { docWithLines, makeEstimate } from "../src/modules/gutters/estimateLink";
import { runLengthIn, toMeasurement, type Drawing, type P } from "../src/modules/gutters/geometry";
import { openOfEstimate } from "../src/modules/gutters/openChoices";
import { chosenEstimate, gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { tFor } from "../src/i18n/translate";
import { jobMaterialRows } from "../src/features/jobMaterials";
import { choicesFor } from "../src/modules/gutters/settings";

const M = "m-photo", ch = choicesFor({}), seed = makeSeed();
const DS: MaterialAnswers["ds"] = { kind: "rectPlain", size: "2x3", color: "white" };
/** «white», «brown», «@later» — the colour of a 5″ gutter; «white size?» — its size waits */
const attrs = (x: string) => runFor(ch, 1, answersToDefaults(ch, { run: { profile: "k", size: x.endsWith(" size?") ? "@later" : "5", color: x.split(" ")[0]! }, ds: DS }));
const waits = waitingPlan("0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", shotSheet(1)!);
const box = planBounds(shownPlan(waits));
const at = (x: number): P => [box[0]![0] + x * (box[1]![0] - box[0]![0]), box[0]![1]];
/** the ruler over a fifth of the photo: 20 ft; corrected on another phone — 40 ft */
const before = setRuler(waits, 240, { a: at(0.1), b: at(0.3) })!.underlay, after = setRuler(before, 480)!.underlay;
/** walls traced along the photo, one for each colour, as the phone that did not know the new length wrote it */
const drawn = (...colors: string[]): Drawing => {
  const b = planBounds(before), W = b[1]![0] - b[0]![0], x0 = b[0]![0];
  return colors.reduce<Drawing>((d, color, i) => {
    const y = Math.round(b[0]![1] - 100 - i * 200), a: P = [Math.round(x0 + W * 0.2), y], z: P = [Math.round(x0 + W * 0.6), y];
    return anchor({ ...d, runs: [...d.runs, { id: `r${i + 1}`, a, b: z, attrs: attrs(color) }] }, d, before, true, [a, z]);
  }, { runs: [], downspouts: [] });
};
const linesOf = (d: Drawing) => linesFromParts(computeGutterParts(toMeasurement(d)).parts, seed.catalog, (p) => p.key, ((n) => () => `x${++n}`)(0), "r", M);
/** the estimate written while the colour waited, at the ruler of then */
const written = (...colors: string[]): EstimateDoc => { const d = drawn(...(colors.length ? colors : ["@later"])); return docWithLines(undefined, linesOf(d), M, () => newDoc(undefined), seed.catalog, "Gutters", undefined, countOfDrawing(d, undefined)); };
const m: MeasurementRow = { id: M, label: null, status: "ready", propertyId: seed.properties[0]!.id, leadId: null, underlay: after };
const est = (status: Estimate["status"], doc = written()) => ({ ...seed.estimates[0]!, id: "e-photo", status, propertyId: m.propertyId!, leadId: undefined, approval: { addonIds: [] }, doc }) as unknown as Estimate;
const db = (e: Estimate, ...colors: string[]) => ({
  ...seed, estimates: [e],
  company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00Z", settings: {}, rowVersion: 1 } } },
  moduleData: { gutters: { measurements: [m], elements: toElements(drawn(...colors), M), revisions: [] } },
}) as unknown as DB;
const isGutter = (l: { source?: unknown }) => /part=gutter\|/.test(String((l.source as { key?: string } | undefined)?.key));
const feet = (doc: EstimateDoc) => doc.options[0]!.lines.filter(isGutter).reduce((n, l) => n + Number(l.quantity), 0);
const NOW = Math.ceil(runLengthIn(drawnNow(m, toElements(drawn("brown"), M)).runs[0]!) / 12);

describe("what waited for a choice, the ruler corrected on another phone", () => {
  it("the walls are twice as long now, their rows are not", () => {
    expect(runLengthIn(drawn("brown").runs[0]!)).toBeCloseTo(480, -1);
    expect(NOW).toBe(80);
    expect(feet(written())).toBe(40);
  });
  it("the supplier's order takes the gutter chosen since at the length of now", () => {
    const e = est("approved");
    expect(feet(chosenEstimate({ estimateId: e.id }, db(e, "brown"), e).doc!)).toBe(NOW);
  });
  /** «Обновить смету» on the phone with the new length and the old rows */
  const update = (e: Estimate, ...colors: string[]): EstimateDoc => {
    const d = db(e, ...colors), els = toElements(drawn(...colors), M);
    let saved: EstimateDoc | undefined;
    const undo = markUndo(() => undefined);
    const store = { db: d, moduleOp: () => undo, saveEstimate: (x: { doc: EstimateDoc }) => ((saved = x.doc), undo) } as unknown as Parameters<typeof makeEstimate>[0];
    expect(makeEstimate(store, { m, elements: els, parts: computeGutterParts(toMeasurement(drawnNow(m, els))).parts, catalog: seed.catalog, name: (p) => p.key, fallbackTitle: "T" }).ok).toBe(true);
    return saved!;
  };
  it("«Обновить смету» counts the line at the length of now", () => expect(feet(update(est("draft"), "brown"))).toBe(NOW));
  it("two walls that waited, one of them an extra of the client's choice: each line has its own wall's feet of now", () => {
    const was = written("@later", "white size?"), o = was.options[0]!;
    const doc = { ...was, options: [{ ...o, lines: o.lines.map((l) => (isGutter(l) && /color=TBD/.test(String((l.source as { key?: string }).key)) ? { ...l, optional: true, selected: false } : l)) }] } as EstimateDoc;
    const now = update(est("draft", doc), "white", "white").options[0]!.lines.filter(isGutter);
    expect(now.map((l) => [!!l.optional, Number(l.quantity)]).sort()).toEqual([[false, NOW], [true, NOW]]);
  });
  it("still not chosen — the estimate says so; chosen — nothing waits", () => {
    const e = est("draft");
    expect(anyOpen(openOfEstimate(db(e, "@later"), e)!.open)).toBe(true);
    expect(openOfEstimate(db(e, "brown"), e)).toBeNull();
  });
});

/**
 * Signed from a photo, then the ruler corrected (#5379): the order is the signed lines and what the drawing changed since. The signed drawing is read at the
 * length it was signed at, the drawing of now — at the ruler of now: the difference is the correction, once. The measure of every case — the same job drawn at
 * the right length from the start.
 */
describe("signed from a photo, then the ruler corrected: the order is that of the length of now", () => {
  const long = (d: Drawing) => drawnNow(m, toElements(d, M));
  const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
  const catalog = missingItems("co", [drawn("white"), drawn("brown"), long(drawn("white"))].flatMap(parts).filter((p) => p.kind !== "labor" && p.use !== "purchase").filter((p, i, a) => a.findIndex((q) => matchKey(q) === matchKey(p)) === i).map((p) => ({ key: matchKey(p), part: p })), [], (p) => partName(tFor("en"), p), ((n) => () => `i${++n}`)(0)).map((c) => ({ ...c, priceCents: 100 }));
  const gutterItem = catalog.find((c) => c.attributes?.part === "gutter")!, hanger = catalog.find((c) => c.attributes?.part === "hanger")!;
  /** `was` — signed with; `rows` — the drawing now */
  const world = (was: Drawing, rows: Drawing, kept: MeasurementRow["underlay"] = after): DB => {
    const lines = linesFromParts(parts(was), catalog, (p) => p.key, ((n) => () => `y${++n}`)(0), "rev-1", M, "t", undefined);
    const doc = docWithLines(undefined, lines, M, () => newDoc(undefined), catalog, "Gutters", undefined, countOfDrawing(was, undefined));
    const e = { ...est("approved", doc), approval: { optionId: doc.options[0]!.id, addonIds: [] } } as unknown as Estimate;
    return {
      ...db(e), catalog, changeOrders: [], purchaseOrders: [], jobMaterials: [], jobs: [{ ...seed.jobs[0]!, id: "j-photo", estimateId: e.id }],
      moduleData: { gutters: { measurements: [{ ...m, underlay: kept }], elements: toElements(rows, M), revisions: [{ id: "rev-1", measurementId: M, elements: toElements(was, M), parts: parts(was) }] } },
    } as unknown as DB;
  };
  const need = (d0: DB, item: { id: string }) => {
    const job = d0.jobs[0]!, d = { ...d0, estimates: d0.estimates.map((e) => chosenEstimate(job, d0, e)) };
    return jobMaterialRows(d, job.id, gutterPurchaseLines(job, d, d.moduleData!.gutters)).filter((r) => r.item.id === item.id).map((r) => Number(r.need ?? 0)).reduce((a, b) => a + b, 0);
  };
  const right = (color: string) => { const d = long(drawn(color)); return world(d, d); };
  it("a gutter that is twice as long now takes twice the feet: the check itself tells the two apart", () => {
    const asSigned = world(drawn("white"), drawn("white"), before);
    expect(need(right("white"), gutterItem)).toBeGreaterThan(1.8 * need(asSigned, gutterItem));
    expect(need(right("white"), hanger)).toBeGreaterThan(1.8 * need(asSigned, hanger));
  });
  it("the colour waited at the signing and is chosen after the correction", () => {
    const d = world(drawn("@later"), drawn("brown"));
    expect([need(d, gutterItem), need(d, hanger)]).toEqual([need(right("brown"), gutterItem), need(right("brown"), hanger)]);
  });
  it("nothing waited", () => {
    const d = world(drawn("white"), drawn("white"));
    expect([need(d, gutterItem), need(d, hanger)]).toEqual([need(right("white"), gutterItem), need(right("white"), hanger)]);
  });
  it("«Создать смету» on the phone with the new length and the old rows: the revision keeps the drawing that was counted — nothing is new after the signature", () => {
    const els = toElements(drawn("white"), M);
    let kept: Drawing | undefined;
    const undo = markUndo(() => undefined);
    const store = { db: db(est("draft"), "white"), saveEstimate: () => undo, moduleOp: (_: string, o: { payload?: { r?: { elements: typeof els } } }) => { if (o.payload?.r) kept = drawnNow(null, o.payload.r.elements); return undo; } } as unknown as Parameters<typeof makeEstimate>[0];
    expect(makeEstimate(store, { m, elements: els, parts: parts(long(drawn("white"))), catalog: seed.catalog, name: (p) => p.key, fallbackTitle: "T" }).ok).toBe(true);
    expect(Math.ceil(runLengthIn(kept!.runs[0]!) / 12)).toBe(NOW);
  });
});
