/**
 * #5149 (the founder 23.12: «В смете считай 10 фит даунспота на этаж»): the review, the crew's sheet, the client's drawing, the plate, the window,
 * the supplier's order and the estimate say ONE number to order — the engine's. It was 46 (review, crew), 50 (order) and 80 ft (estimate).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { newDoc, optionTotals } from "../src/features/estimateDoc";
import { dsLengthLine } from "../src/modules/gutters/canvas/dsLength";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { summaryOf } from "../src/modules/gutters/draw/summary";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchAttrs } from "../src/modules/gutters/prices";
import { purchaseLinesOf } from "../src/modules/gutters/purchase";
import { readRules, toRulesOverride } from "../src/modules/gutters/settings";
import { houseCards } from "../src/modules/gutters/view/houseRows";
import { clientRules } from "../src/modules/gutters/docAppendix";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";
import { pdfSpecRows } from "../src/modules/gutters/view/pdfSpec";
import { dsTotals, measureSpec } from "../src/modules/gutters/view/spec";
import { tFor } from "../src/i18n/translate";

const t = tFor("ru");
const tn = ((base: string, n: number) => `${base} ${n}`) as never;
const feet = (s: string) => Number(/([\d.]+)′/.exec(s)![1]);
/** a closed house W × H ft of one storey, a downspout on every wall */
const house = (W: number, H: number, story: number, ds: Record<string, unknown> = {}) => {
  const c = [[0, 0], [W * 12, 0], [W * 12, H * 12], [0, H * 12]];
  return fromElements([
    ...c.map((a, i) => ({ id: `r${i}`, measurementId: "m", kind: "run", geom: { a, b: c[(i + 1) % 4] }, attrs: { story } })),
    ...c.map((_, i) => ({ id: `d${i}`, measurementId: "m", kind: "downspout", geom: { runId: `r${i}`, atIn: 24 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" }, ...ds } })),
  ] as never);
};
const numbers = (d: ReturnType<typeof house>) => {
  const over = toRulesOverride(undefined);
  const m = toMeasurement(d, { method: readRules(undefined).corner });
  const parts = computeGutterParts(m, over).parts;
  const pipe = parts.find((p) => p.key.startsWith("ds."))! as PartQty;
  const item = { id: "ds", kind: "material", name: "ds", unit: "ft", priceCents: 850, costCents: 850, vendorTaxBps: 0, markupBps: 0, attributes: matchAttrs(pipe) } as unknown as CatalogItem;
  const lines = linesFromParts(parts, [item], (p) => p.key, () => "l", "r", "m") as ModuleLine[];
  const spec = measureSpec(d, parts, { rules: over, m });
  const sum = summaryOf(d, parts, null)!;
  const g = dsTotals(spec.ds);
  return {
    estimate: Number(lines.find((l) => l.source!.key.includes("part=downspout"))!.quantity),
    order: Number(purchaseLinesOf(parts, m, [item]).find((l) => l.catalogItemId === "ds")!.qty),
    plate: sum.kind === "total" ? sum.pipeFt : 0,
    review: feet(houseCards(t, tn, spec, "ftin").find((c) => c.key === "ds-0")!.figure!),
    crew: g[0]!.orderIn / 12,
    client: feet(pdfSpecRows(t, spec, "ftin").find((r) => r.group === "ds")!.qty),
    window: d.downspouts.reduce((n, s) => n + dsLengthLine(s, Number(d.runs.find((r) => r.id === s.runId)!.attrs.story), over).orderFt, 0),
    real: g[0]!.lengthIn / 12,
    cents: optionTotals(newDoc(), { id: "o", name: "o", lines: lines.filter((l) => l.source!.key.includes("part=downspout")) as never }).groupSubtotals.material,
  };
};
const all = (ft: number) => ({ estimate: ft, order: ft, plate: ft, review: ft, crew: ft, client: ft, window: ft });

describe("unit:gutterDs10ftOneNumber — one number to order everywhere", () => {
  it("40 × 30 of one storey, 4 downspouts: 40 ft everywhere, $340 at $8.50 (was 80 ft, $680); the length with the bends stays apart — 46", () => {
    const x = numbers(house(40, 30, 1));
    expect(x).toMatchObject({ ...all(40), real: 46, cents: 34000 });
  });
  it("the house of 124′ on the 2nd storey: 80 ft everywhere, $680 (was 120 ft, $1,020)", () => {
    expect(numbers(house(36, 26, 2))).toMatchObject({ ...all(80), cents: 68000 });
  });
  it("a length typed by the person, 14 ft: 20 each — 80 ft everywhere", () => {
    expect(numbers(house(40, 30, 1, { heightIn: 168 }))).toMatchObject(all(80));
  });
  it("the length is said beside only when the person typed another: 14 ft → «20′ · длина 14′»; by the storeys or a typed 10 ft — «10′» alone", () => {
    const first = (ds: Record<string, unknown>) => {
      const d = house(40, 30, 1, ds);
      const m = toMeasurement(d, { method: "cut" });
      const spec = measureSpec(d, computeGutterParts(m).parts, { m });
      const crew = drawingPdfHtml({ kind: "crew", drawing: d, spec, t, opts: { lang: "ru" }, company: { name: "A", licenses: [], contacts: [] }, who: "B", rough: false, date: "Dec 23, 2026", fmt: "ftin" } as never);
      return [houseCards(t, tn, spec, "ftin").find((c) => c.key === "ds-0")!.facts[0]!.value.replace(/\u00a0/g, " "), /длина 14′ × 4/.test(crew.replace(/\u00a0/g, " ")), /<small>/.test(crew)];
    };
    expect(first({})).toEqual(["10′", false, false]);
    expect(first({ heightIn: 120 })).toEqual(["10′", false, false]);
    expect(first({ heightIn: 168 })).toEqual(["20′ · длина 14′", true, false]);
  });
  it("the client's drawing of an estimate sent or signed before 10 ft a storey says what it said then — 46′; of a draft or none — today's", () => {
    const d = house(40, 30, 1);
    const db = (status?: string, engineVersion?: string) => ({ company: { modules: { gutters: { settings: {} } } }, estimates: status ? [{ id: "e", status, doc: { options: [{ id: "o", lines: [{ source: { module: "gutters", measurementId: "m", engineVersion } }] }] } }] : [] }) as never;
    const said = (over: ReturnType<typeof clientRules>) => {
      const m = toMeasurement(d, { method: "cut" });
      const rules = over ?? toRulesOverride(undefined);
      return pdfSpecRows(t, measureSpec(d, computeGutterParts(m, rules).parts, { rules, m }), "ftin").find((r) => r.group === "ds")!.qty.replace(/\u00a0/g, " ");
    };
    for (const s of ["approved", "awaiting_countersign", "sent"]) for (const v of ["14", "15", undefined]) expect(said(clientRules(db(s, v), "m")), `${s} ${v}`).toMatch(/46′$/);
    expect(said(clientRules(db("approved", "16"), "m"))).toMatch(/40′$/);
    expect(clientRules(db("draft", "15"), "m")).toBeUndefined();
    expect(clientRules(db("approved", "15"), "other")).toBeUndefined();
    expect(clientRules(db(), "m")).toBeUndefined();
  });
});
