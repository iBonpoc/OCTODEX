/**
 * unit:gutterPhotoPrivate — the photo under the drawing is for the owner only (#3557, 25.12): what leaves — the estimate with its drawing's sheet
 * (it is what `/p/` and the estimate's PDF show), the drawing's own PDF, the supplier's order — carries the drawing, never the picture: no file,
 * no id, no place of it, no image at all. A picture has a street and a house on it.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import { computeGutterParts } from "@octo/estimating-engine";
import type { DB, Estimate, EstimateDoc, Job } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { markUndo } from "../src/data/undo";
import { tFor } from "../src/i18n/translate";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { photosOf, putElement, putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { materialRows, missingItems, partName } from "../src/modules/gutters/prices";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";
import { estimateFromDrawing, type EstimateStore } from "../src/modules/gutters/view/estimateInput";
import { measureSpec } from "../src/modules/gutters/view/spec";

const PHOTO = "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", FILE = "https://files.test/secret-roof.jpg";
const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const ph = { p: PHOTO, a: [0, 0], b: [1, 0], k: 1 };
const d = { runs: [{ id: "a", a: [0, 0], b: [480, 0], attrs, byPhoto: true, ph }, { id: "b", a: [480, 0], b: [480, -372], attrs, byPhoto: true, ph }], downspouts: [] } as unknown as Drawing;
const M = { id: "m1", label: null, status: "draft", propertyId: null, leadId: "l1", underlay: { photoId: PHOTO, ...shotSheet(0.5)!, scale: { a: [1, 1], b: [9, 1], lengthIn: 480 }, opacity: 0.6 } } as unknown as MeasurementRow;
const els = toElements(d, "m1");
const seed = makeSeed();
const base = {
  ...seed,
  catalog: missingItems("co", materialRows(undefined), [], (p) => partName(tFor("en"), p)),
  files: [...(seed.files ?? []), { id: PHOTO, kind: "photo", measurementId: "m1", uri: FILE, at: "2026-12-25T10:00:00Z" }],
  company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
  leads: [...seed.leads, { ...seed.leads[0]!, id: "l1" }],
} as unknown as DB;
const db0 = withGutterData(base, (g) => els.reduce((x, e) => putElement(e)(x), putMeasurement(M)(g)));
const clean = (what: string, s: string) => {
  expect(s.length, what).toBeGreaterThan(50);
  for (const bad of [PHOTO, FILE, "secret-roof", "underlay", "photoId", "<img", "<image", "data:image"]) expect(s.includes(bad), `${what}: ${bad}`).toBe(false);
};

describe("the photo stays with the owner", () => {
  const store = {
    db: db0, companyName: "Acme", role: "director" as const,
    moduleOp: (_m: string, c: { apply: (x: DB) => DB }) => ((store.db = c.apply(store.db)), markUndo(() => true)),
    leadEstimateTarget: () => ({ customerId: "c-new", propertyId: "p-new", undo: markUndo(() => true) }),
    saveEstimate: (e: { id: string; doc: EstimateDoc }) => {
      store.db = { ...store.db, estimates: [...store.db.estimates.filter((y) => y.id !== e.id), { totalCents: 0, status: "draft", ...e } as unknown as Estimate] };
      return markUndo(() => true);
    },
  };
  const r = estimateFromDrawing(store as unknown as EstimateStore, M, els);
  const est = store.db.estimates.find((e) => r.ok && e.id === r.estimateId)!;
  it("the estimate: its lines, its sheet, its appendix — all that /p/ and the PDF are made of; only lines, forms and words are on the sheet", () => {
    const page = est.doc!.pages!.find((x) => x.id === "gutters:m1")!;
    expect(page.items.length).toBeGreaterThan(5);
    expect([...new Set(page.items.map((i) => i.t))].filter((t) => /im|photo|pic/.test(t))).toEqual([]);
    clean("estimate", JSON.stringify(est));
  });
  it("the drawing's PDF, the client's and the crew's", () => {
    for (const kind of ["client", "crew"] as const)
      clean(kind, drawingPdfHtml({ kind, drawing: d, spec: measureSpec(d, computeGutterParts(toMeasurement(d)).parts), t: tFor("en"), opts: { lang: "en" }, company: { name: "Co", licenses: [], contacts: [] }, who: "W", address: "A", rough: true, date: "12/25/2026" }));
  });
  it("the supplier's order", () => {
    const lines = gutterPurchaseLines({ id: "j", estimateId: est.id } as Job, store.db, store.db.moduleData!.gutters);
    expect(lines.length).toBeGreaterThan(0);
    clean("order", JSON.stringify(lines));
  });
  it("it is not one of the measurement's photos", () => {
    expect(photosOf(store.db, "m1").some((f) => f.id === PHOTO)).toBe(false);
  });
});
