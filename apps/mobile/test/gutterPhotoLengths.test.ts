/**
 * unit:gutterPhotoLengths — lengths read off a photo never leave as exact (#3557, crm-review 25.12). Before: the sheet of the estimate, `/p/`, the
 * PDF and the supplier's order wrote them as measured ones; a wrong ruler (1′ for 10′) was taken with no word.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import { computeGutterParts } from "@octo/estimating-engine";
import type { DB, Estimate } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { sceneOf } from "./fixtures/gutterCanvasView";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { oddWidth, photoPoint, PHOTO_MAX_W_IN, PHOTO_MIN_W_IN, setRuler, shownPlan, tracedOver, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import type { DocPrim } from "../src/features/docPages";
import { planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { dropWalls } from "../src/modules/gutters/draw/otherPhoto";
import { setLength } from "../src/modules/gutters/canvas/edit";
import { toMeasurement, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { linesFromParts } from "../src/modules/gutters/estimate";
import gutters from "../src/modules/gutters/module";
import { matchKey, materialRows, missingItems, partName } from "../src/modules/gutters/prices";
import { purchaseLinesOf } from "../src/modules/gutters/purchase";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { newDoc } from "../src/features/estimateDoc";
import { estimateNotes, registerModule, softNotes } from "../src/modules/registry";

registerModule(gutters);
void matchKey;
const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const r = (id: string, a: P, b: P, o: Partial<DrawnRun> = {}): DrawnRun => ({ id, a, b, attrs, ...o });
/** two walls: one off the photo, one measured */
const d: Drawing = { runs: [r("a", [0, 0], [480, 0], { byPhoto: true }), r("b", [480, 0], [480, -372], { lengthIn: 372 })], downspouts: [] };
const exact: Drawing = { ...d, runs: d.runs.map(({ byPhoto: _b, ...x }) => x) };
const said = (items: DocPrim[]) => items.filter((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x").map((p) => p.s);
const NOTE = { en: "Lengths measured from a photo, approximate", es: "Largos medidos en una foto, aproximados", ru: "Длины сняты по фото, приблизительно" } as const;

describe("a document writes «≈» and says why, in its own language", () => {
  it("the drawing's sheet (the estimate, /p/, the PDF)", () => {
    for (const lang of ["en", "es", "ru"] as const) {
      const s = said(blueprint(d, tFor(lang), { company: "Co", address: "A", date: "12/25/2026", rough: true }).items);
      expect([s.filter((x) => x === "≈\u00a040′").length, s.filter((x) => x === "31′").length, s.filter((x) => x === NOTE[lang]).length]).toEqual([1, 1, 1]);
    }
    const none = said(blueprint(exact, tFor("en"), { company: "Co", date: "12/25/2026", rough: true } as never).items);
    expect(none.some((x) => x.includes("≈") || x === NOTE.en)).toBe(false);
  });
  it("the note stands inside the sheet", () => {
    const s = blueprint(d, tFor("en"), { company: "Co", address: "A", date: "12/25/2026", rough: true });
    const n = s.items.find((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x" && p.s === NOTE.en)!;
    expect(n.y).toBeLessThan(s.h - 12);
  });
  it("the PDF's table, the client's and the crew's", () => {
    for (const kind of ["client", "crew"] as const) {
      const spec = measureSpec(d, computeGutterParts(toMeasurement(d)).parts);
      const h = drawingPdfHtml({ kind, drawing: d, spec, t: tFor("en"), opts: { lang: "en" }, company: { name: "Co", licenses: [], contacts: [] }, who: "W", address: "A", rough: true, date: "12/25/2026" });
      const table = h.slice(h.indexOf("<h2>", h.indexOf("</svg>")));
      expect(table).toContain("≈\u00a040′");
      expect(table).not.toContain("≈\u00a031′");
      expect(table).toContain(`<p>${NOTE.en}</p>`);
    }
  });
  it("the supplier's order, in English", () => {
    const m = toMeasurement(d), parts = computeGutterParts(m).parts;
    const catalog = missingItems("co", materialRows(undefined), [], (p) => partName(tFor("en"), p));
    const notes = (ids: string[]) => purchaseLinesOf(parts, m, catalog, 0, new Set(ids)).map((l) => l.note ?? "").join(" | ");
    expect(notes(["a"])).toContain("runs ≈\u00a040′ · 31′");
    expect(notes(["a"]).split(NOTE.en)).toHaveLength(2);
    expect(notes([])).not.toMatch(/≈|photo/);
  });
});

describe("sending an estimate", () => {
  const seed = makeSeed();
  const lines = linesFromParts(computeGutterParts(toMeasurement(d)).parts, [], (p) => p.key, ((n) => () => `x${++n}`)(0), "r1", "m1", "2026-12-25T10:00:00Z");
  const est = (status: Estimate["status"]) => ({ id: "e1", customerId: "c1", title: "T", totalCents: 0, status, doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines }] } }) as unknown as Estimate;
  const db = (status: Estimate["status"], byPhoto: boolean) => ({
    ...seed, estimates: [est(status)],
    company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: [{ id: "m1", label: null, status: "ready", propertyId: null, leadId: "l1" }], elements: [{ id: "a", measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [480, 0], ...(byPhoto ? { byPhoto: true } : {}) }, attrs, confidence: "drawn" }] } },
  }) as unknown as DB;
  const soft = (status: Estimate["status"], byPhoto = true) => { const x = db(status, byPhoto); return softNotes(x, x.estimates[0]!); };
  it("a draft says it, with the way to the drawing; it never holds the send", () => {
    expect(soft("draft").map((n) => [n.id, n.action?.href])).toEqual([["by-photo", "/module/gutters/draw?m=m1"]]);
    const x = db("draft", true);
    expect(estimateNotes(x, x.estimates[0]!).some((n) => n.id === "by-photo")).toBe(false);
  });
  it("measured, sent or signed — nothing", () => {
    expect([soft("draft", false), soft("sent"), soft("approved")]).toEqual([[], [], []]);
  });
});

describe("«Применить» with the number as it is", () => {
  it("the length is measured: «≈» goes, nothing moves", () => {
    const x = setLength(d, "a", 480);
    expect(x.runs[0]).toEqual({ ...exact.runs[0], lengthIn: 480 });
  });
});

describe("a ruler that is not believable", () => {
  const u = waitingPlan("0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", shotSheet(1)!);
  const b = planBounds(shownPlan(u));
  const W = b[1]![0] - b[0]![0];
  /** a line a tenth of the photo long */
  const line = { a: [b[0]![0], b[0]![1]] as P, b: [b[0]![0] + W / 10, b[0]![1]] as P };
  it("the whole photo narrower than 20 ft or wider than 3000 ft; at the borders — taken", () => {
    expect([PHOTO_MIN_W_IN, PHOTO_MAX_W_IN]).toEqual([240, 36000]);
    expect(oddWidth(u, 12, line)).toBeCloseTo(120, 0);
    expect(oddWidth(u, 24.1, line)).toBeNull();
    expect(oddWidth(u, 720, line)).toBeNull();
    expect(oddWidth(u, 3599, line)).toBeNull();
    expect(oddWidth(u, 3700, line)).toBeCloseTo(37000, -1);
    expect(oddWidth(setRuler(u, 720, line)!.underlay, 12)).toBeCloseTo(120, 0); // corrected later: the same question
  });
});

describe("a line whose ends and length are known already (a map's scale bar found on the picture)", () => {
  it("its ends on the PHOTO become the ruler: everything on it is in that scale", () => {
    const u = waitingPlan("0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", shotSheet(1110 / 1989)!);
    const at = (x: number, y: number) => [x / 1110, y / 1989] as P;
    const nineM = 900 / 2.54; // «9 м»
    const { underlay } = setRuler(u, nineM, { a: photoPoint(u, at(52, 1938))!, b: photoPoint(u, at(629, 1938))! })!;
    const [p, q] = [photoPoint(underlay, at(665, 1300))!, photoPoint(underlay, at(705, 1583))!]; // a car across the bar's direction
    expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeCloseTo((Math.hypot(40, 283) / 577) * nineM, 0);
    expect(photoPoint(null, [0, 0])).toBeNull();
  });
});

describe("«Другое фото» over walls", () => {
  const ph = (p: string) => ({ ph: { p, a: [0, 0] as P, b: [1, 0] as P, k: 1 } });
  const all: Drawing = {
    runs: [r("own", [0, 900], [100, 900]), r("w1", [0, 0], [480, 0], ph("old")), r("w2", [480, 0], [480, -372], ph("old"))],
    downspouts: [{ id: "s", runId: "w1", atIn: 5 }, { id: "t", runId: "own", atIn: 5 }] as unknown as Drawing["downspouts"],
  };
  it("only the walls of that photo go, with their downspouts; back — all as it was, what was drawn since stays", () => {
    const ids = tracedOver(all, { photoId: "old" } as never);
    expect(ids).toEqual(["w1", "w2"]);
    const { left, back } = dropWalls(all, new Set(ids));
    expect([left.runs.map((x) => x.id), left.downspouts.map((x) => x.id)]).toEqual([["own"], ["t"]]);
    const now = back({ ...left, runs: [...left.runs, r("new", [0, 500], [90, 500])] });
    expect(now.runs.map((x) => x.id).sort()).toEqual(["new", "own", "w1", "w2"]);
    expect(now.downspouts.map((x) => x.id).sort()).toEqual(["s", "t"]);
    expect(now.runs.find((x) => x.id === "w1")).toEqual(all.runs[1]);
  });
});

describe("the ruler's word", () => {
  const VP = { w: 390, h: 844 }, view = { k: 1, ox: 0, oy: 600 }, ruler = { a: [100, 200] as P, b: [300, 200] as P, text: "10 м" };
  const walls = (ys: number[]): Drawing => ({ runs: ys.map((y, i) => ({ id: `w${i}`, a: [0, y], b: [390, y], attrs: DEFAULT_RUN_ATTRS })), downspouts: [] });
  it("goes past the walls beside it, never onto one; with no such place it is not drawn", () => {
    const at = (d: Drawing) => { const s = sceneOf(d, view, VP, { ruler }), p = s.labels.find((l) => l.id === "ruler"); return p && { p, clear: s.runs.every((r) => Math.abs(r.a[1] - p.y) >= p.h / 2) }; };
    expect(at(walls([178, 189, 211, 222]))?.clear).toBe(true);
    expect(at(walls(Array.from({ length: 60 }, (_, i) => i * 10)))).toBeUndefined();
  });
});
