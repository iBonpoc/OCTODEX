/**
 * #4333 (founder 13.12, #4308 п.1; #4327; #4346): the drawing PDF — no scale bar, a part of the house is «Участок N», and the client's
 * document ends with the specification (coil, gutter, corners and caps, downspouts, hangers, screws in their colour), in the client's
 * language, no prices. The crew's document keeps its parts list and gets no second one.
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
import { toMeasurement, type DrawnRun, type Drawing, type P } from "../src/modules/gutters/geometry";
import { toRulesOverride } from "../src/modules/gutters/settings";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";
import { pdfSpecRows } from "../src/modules/gutters/view/pdfSpec";
import { measureSpec } from "../src/modules/gutters/view/spec";
import type { DocPrim } from "../src/features/docPages";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const r = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs });
const d: Drawing = { runs: [r("a", [0, 0], [400, 0]), r("b", [400, 0], [400, 180])], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d1", runId: "a", atIn: 6 }] };
const parts = computeGutterParts(toMeasurement(d), toRulesOverride({})).parts;
const spec = measureSpec(d, parts);
const company = { name: "Test Gutters LLC", licenses: [], contacts: [] };
const texts = (items: DocPrim[]) => items.filter((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x").map((p) => p.s);
const pdf = (kind: "client" | "crew", lang: "en" | "ru" | "es" = "en") =>
  drawingPdfHtml({ kind, drawing: d, spec, t: tFor(lang), opts: {} as never, company: company as never, who: "Sarah", rough: false, date: "12/15/2026" });

describe("unit:gutterPdfSpec — the drawing PDF ends with the specification (#4333)", () => {
  it("every group, in order: coil (its gutter, metal, colour — no blank width, #4460) → gutter → corners and caps → downspouts → hangers (spacing) → screws (colour)", () => {
    const rows = pdfSpecRows(tFor("en"), spec);
    expect([...new Set(rows.map((x) => x.group))]).toEqual(["coil", "gutter", "corners", "ds", "hangers", "screws"]);
    const coil = rows.find((x) => x.group === "coil")!;
    expect([coil.title, ...coil.props].slice(0, 2)).toEqual(["Coil", "5″"]); // #4460: the gutter it is for, no blank width (the supplier picks it)
    expect(coil.props).toEqual(expect.arrayContaining(["Aluminum", "White", "gauge not set"])); // no gauge drawn — said so
    expect(coil.qty).toBe("");
    expect(rows.find((x) => x.group === "gutter")!.title).toBe("Gutter");
    const corners = rows.filter((x) => x.group === "corners");
    expect(corners.map((x) => x.qty)).toEqual(["1 ea", "1 ea", "1 ea"]); // L and R caps, one corner
    expect(new Set(corners.map((x) => [x.title, ...x.props].join(" · "))).size).toBe(3); // the caps say their side — no two rows alike
    expect(rows.find((x) => x.group === "ds")!.qty).toMatch(/^1 ea · \d/);
    expect(rows.find((x) => x.group === "hangers")!.props.join(" ")).toMatch(/every \d/);
    expect(rows.find((x) => x.group === "screws")!.props).toEqual(["White"]); // the client: the screw and its colour only
  });
  it("the client's document: the specification at the end, in the client's language, no prices", () => {
    const en = pdf("client");
    expect(en.indexOf("Specification")).toBeGreaterThan(en.indexOf("Gutters"));
    expect(en).toContain("<b>Coil</b>");
    expect(en).not.toContain("11 7/8″"); // #4460: no blank width
    expect(en).not.toMatch(/\$\d/);
    const es = pdf("client", "es");
    expect(es).toContain("Especificación");
    expect(es).toContain("Esquinas y tapas");
  });
  it("the crew's document keeps its parts list, no second specification", () => {
    expect(pdf("crew", "ru")).not.toContain("Спецификация");
  });
  it("no scale bar; a part far away is «Участок N» (#4327), not «Контур»", () => {
    const far: Drawing = { ...d, runs: [...d.runs, r("c", [5000, 3000], [5060, 3000])] };
    const tx = texts(blueprint(far, tFor("ru"), { company: "X", rough: false }).items);
    expect(tx.some((x) => /^Участок 1/.test(x))).toBe(true);
    expect(tx.some((x) => /Контур|Масштаб/.test(x))).toBe(false);
  });
});
