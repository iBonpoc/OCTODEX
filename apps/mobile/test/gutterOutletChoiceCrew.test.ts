/**
 * #535 (crm-review): the crew cuts the outlet the estimate orders — the crew's list and PDF say the CHOSEN outlet: an outlet only «Outlet
 * 2⅜″ · Gutter № 1» (not the pipe's 2×3), a downspout's row «Outlet 2⅜″»; none chosen — as before.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { tFor } from "../src/i18n/translate";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...attrs } });
const ds = (id: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, shape: "rect", size: "2x3", id, runId: "r", atIn, ...extra }) as DrawnDownspout;
const round = { shape: "round" as const, size: "2-3/8" };
const pdf = (d: Drawing) => drawingPdfHtml({ kind: "crew", drawing: d, spec: measureSpec(d, []), t: tFor("en"), opts: { lang: "en" }, company: { name: "Test Gutters LLC", licenses: [], contacts: [] }, who: "Kevin Brooks", rough: true, date: "12/11/2026" });

describe("#535: the crew sees the chosen outlet", () => {
  it("an outlet only: its line has the chosen size, not the pipe's", () => {
    const d: Drawing = { runs: [run("r", [0, 0], [360, 0])], downspouts: [ds("o", 200, { outletOnly: true, outlet: round })] };
    expect(measureSpec(d, []).outlets[0]).toMatchObject({ size: "2-3/8" });
    expect(pdf(d)).toContain("2⅜″");
  });
  it("a downspout with its own outlet: a row of its own with «Outlet 2⅜″»; the pipe's own — no such words", () => {
    const d: Drawing = { runs: [run("r", [0, 0], [360, 0])], downspouts: [ds("a", 20, { outlet: round }), ds("b", 300)] };
    const s = measureSpec(d, []);
    expect(s.ds.map((x) => x.outlet ?? "")).toEqual(["2-3/8", ""]);
    expect(pdf(d)).toContain("Outlet 2⅜″");
    const plain: Drawing = { runs: [run("r", [0, 0], [360, 0])], downspouts: [ds("b", 300)] };
    expect(pdf(plain)).not.toContain("Outlet 2");
  });
  it("a rectangular outlet asked of a round pipe — the pipe's (as the engine counts)", () => {
    const d: Drawing = { runs: [run("r", [0, 0], [360, 0])], downspouts: [ds("a", 20, { shape: "round", size: "3", outlet: { shape: "rect", size: "2x3" } })] };
    expect(measureSpec(d, []).ds[0]).not.toHaveProperty("outlet");
  });
});
