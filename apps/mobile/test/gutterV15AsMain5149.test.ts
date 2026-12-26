/**
 * #5149: a signed estimate of version 15 — every place says exactly what main said before 10 ft a storey: the fixture was
 * written by THIS file's `numbers` run on main's code. House 40 × 30: the card $680, the review and the client's drawing 46′, the order 50 ft,
 * the plate 50′, the invoice's «Materials» 80′ and 5 sticks. What the client has seen does not change; no extra pipe is ordered.
 * #5457: the live views of the drawing (review, drawing PDF, shop sheet) say the new names — the fixture was rewritten for the words only;
 * the invoice's «Materials» of an estimate written before the renaming is word for word as it was.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts } from "@octo/estimating-engine";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { gutterDocPages } from "../src/modules/gutters/docAppendix";
import { summaryOf } from "../src/modules/gutters/draw/summary";
import { estimateRules } from "../src/modules/gutters/estimateVersion";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchAttrs } from "../src/modules/gutters/prices";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { measurementTotal } from "../src/modules/gutters/estimate";
import { houseCards } from "../src/modules/gutters/view/houseRows";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { orderRows } from "../src/modules/gutters/view/shop/schedules";
import { shopModel } from "../src/modules/gutters/view/shop/model";
import { readRules } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";
import main from "./fixtures/gutterV15Main.json";

const t = tFor("ru");
const tn = ((base: string, n: number) => `${base} ${n}`) as never;
const c = [[0, 0], [480, 0], [480, 360], [0, 360]];
const CASES: Record<string, { story: number; ds?: Record<string, unknown>; bottom?: Record<string, unknown> }> = {
  "one storey": { story: 1 },
  "two storeys": { story: 2 },
  "a typed 14 ft": { story: 1, ds: { heightIn: 168 } },
  "an extension of 4 ft": { story: 1, bottom: { kind: "extension", lengthIn: 48 } },
};
const elementsOf = ({ story, ds, bottom }: (typeof CASES)[string]) => [
  ...c.map((a, i) => ({ id: `r${i}`, measurementId: "m", kind: "run", geom: { a, b: c[(i + 1) % 4] }, attrs: { story } })),
  ...c.map((_, i) => ({ id: `d${i}`, measurementId: "m", kind: "downspout", geom: { runId: `r${i}`, atIn: 24 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: bottom ?? { kind: "none" }, ...ds } })),
] as never[];
const dbOf = (engineVersion: string) => ({
  company: { modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings: { use: { appendixInvoice: true } } } } },
  estimates: [{ id: "e", status: "approved", doc: { options: [{ id: "o", lines: [{ source: { module: "gutters", measurementId: "m", engineVersion } }] }] } }],
});
function numbers(x: (typeof CASES)[string], version: string) {
  const elements = elementsOf(x);
  const db = dbOf(version);
  const settings = db.company.modules.gutters.settings;
  const over = estimateRules(db as never, "m")!;
  const d = fromElements(elements);
  const m = toMeasurement(d, { method: readRules(settings).corner });
  const parts = computeGutterParts(m, over).parts;
  const item = { id: "ds", kind: "material", name: "ds", unit: "ft", priceCents: 850, costCents: 850, attributes: matchAttrs(parts.find((p) => p.key.startsWith("ds."))!) };
  const spec = measureSpec(d, parts, { rules: over, m });
  const pdf = (kind: "client" | "crew") => drawingPdfHtml({ kind, drawing: d, spec, t, opts: { lang: "ru" }, company: { name: "A", licenses: [], contacts: [] }, who: "B", rough: false, date: "Dec 23, 2026", fmt: "ftin" } as never);
  const r = readRules(settings);
  const job = { id: "j", estimateId: "e" };
  const sum = summaryOf(d, parts, null, false, over.dsPerStory === false);
  return {
    card: measurementTotal(parts.filter((p) => p.key.startsWith("ds.")), [item] as never),
    review: houseCards(t, tn, spec, "ftin"),
    client: pdf("client").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<style[\s\S]*?<\/style>/g, ""),
    crew: pdf("crew").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<style[\s\S]*?<\/style>/g, ""),
    sheet: orderRows({ t: tFor("en"), rules: { ...r, wasteFt: over.wasteFt, dsStickFt: over.dsStickIn! / 12, engine: over }, parts, fmt: "ftin" } as never, shopModel(d, r.storyFt, r.corner, over)),
    // #5318: `grown`, `noteAny` — what the core is told besides the line itself; the line is main's
    order: gutterPurchaseLines(job as never, { ...db, catalog: [item] } as never, { elements }).map(({ grown: _g, noteAny: _n, ...l }) => l),
    appendix: gutterDocPages({ job: job as never, lang: "en" }, { ...db, catalog: [item] } as never, { elements }),
    plate: sum,
  };
}

describe("unit:gutterV15AsMain5149 — a signed estimate of version 15 is what main said, place by place", () => {
  for (const [name, x] of Object.entries(CASES)) it(name, () => {
    expect(JSON.parse(JSON.stringify(numbers(x, "15")))).toEqual((main as Record<string, unknown>)[name]);
  });
  it("the numbers of the 40 × 30 house: $680, 46′, 50 ft, 80′ and 5 sticks; of version 16 — 40 everywhere", () => {
    const key = (v: string) => {
      const n = numbers(CASES["one storey"]!, v);
      const s = (o: unknown) => JSON.stringify(o).replace(/\u00a0/g, " ");
      return { card: /68000|34000/.exec(s(n.card))?.[0], review: n.review.find((k) => k.key === "ds-0")!.figure, client: /шт · (\d+′)/.exec(s(n.client))?.[1], order: n.order[0]!.qty, plate: n.plate?.kind === "total" && n.plate.pipeFt, appendix: /(\d+) × 10′[^"]*","(\d+)/.exec(s(n.appendix))?.slice(1) };
    };
    expect(key("15")).toEqual({ card: "68000", review: "46′", client: "46′", order: "50", plate: 50, appendix: ["5", "80"] });
    expect(key("16")).toEqual({ card: "34000", review: "40′", client: "40′", order: "40", plate: 40, appendix: ["4", "40"] });
  });
});
