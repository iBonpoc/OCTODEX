/**
 * #4228 (after #4227): the splash guard under an outlet only is seen by the crew — the outlet's line of the measurement's list and the
 * crew's PDF say «Splash guard on Gutter № M» (the crew's language) exactly when the estimate counts one (`splashGuardOn` of
 * `toMeasurement`: the switch on, a gutter below put up with a size, the outlet put up). Off, nothing below — the line is as before.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts } from "@octo/estimating-engine";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
/** Gutter № 1 on the 2nd storey with Outlet № 1, over Gutter № 2 (1st storey, 6″) */
const drawing = (outlet: Partial<DrawnDownspout> = {}, lower: Partial<DrawnRun["attrs"]> = {}): Drawing => ({
  runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 120], [480, 120], { size: "6", ...lower })],
  downspouts: [ds("p1", "up", 0), ds("o1", "up", 240, { outletOnly: true, ...outlet }), ds("p2", "low", 0)],
});
const pdf = (d: Drawing, lang: "en" | "es" | "ru" = "en") =>
  drawingPdfHtml({ kind: "crew", drawing: d, spec: measureSpec(d, []), t: tFor(lang), opts: { lang }, company: { name: "Test Gutters LLC", licenses: [], contacts: [] }, who: "Kevin Brooks", rough: true, date: "12/11/2026" });
const estimated = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.some((p) => p.attrs.part === "splash_guard");

describe("unit:gutterOutletSplashCrew — the crew sees the outlet's splash guard (#4228)", () => {
  it("the switch on: the list's outlet says the gutter below, the crew's PDF «Splash guard on Gutter № 2» — and the estimate has it", () => {
    const d = drawing({ splashGuard: true });
    expect(measureSpec(d, []).outlets).toEqual([expect.objectContaining({ n: 1, run: 1, splashOn: 2 })]);
    expect(pdf(d)).toContain("Splash guard on Gutter № 2");
    expect(pdf(d, "es")).toContain("Splash guard en Gutter № 2");
    expect(estimated(d)).toBe(true);
  });
  it("off, or nothing countable below (only off, no size, moved away) — the line is as before, and the estimate has none either", () => {
    const away: Drawing = { ...drawing({ splashGuard: true }), runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [600, 120], [900, 120], { size: "6" })] };
    for (const d of [drawing(), drawing({ splashGuard: true }, { install: false }), drawing({ splashGuard: true }, { size: "" }), away]) {
      expect(measureSpec(d, []).outlets[0]).not.toHaveProperty("splashOn");
      expect(pdf(d)).not.toContain("Splash guard on Gutter");
      expect(estimated(d)).toBe(false);
    }
  });
});
