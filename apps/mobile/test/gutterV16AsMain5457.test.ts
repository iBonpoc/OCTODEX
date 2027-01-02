/**
 * #5445, #5457 (version 17): an estimate sent or signed by version 14, 15 or 16 and its order say exactly what main said before the counts
 * changed. The fixture was written by THIS file's `numbers` run on main's code (26658bb86), the price list in it too (every part of every
 * case has a price of its own, so a part counted twice, lost or priced by another item is seen).
 * The renaming of #5457 rewrote the words only (names of the live views, the coil's note of the order) — never a quantity, a price or a key. #5483 the same:
 * the order's note of the coil alone.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { readFileSync } from "node:fs";
import { computeGutterParts, resolveGutterRules, type PartQty } from "@octo/estimating-engine";
import { draftsForJob } from "../src/features/purchaseOrders";
import { dsCode } from "../src/modules/gutters/canvas/attrs";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { estimateRules } from "../src/modules/gutters/estimateVersion";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { readRules } from "../src/modules/gutters/settings";
import { orderRows } from "../src/modules/gutters/view/shop/schedules";
import { shopModel } from "../src/modules/gutters/view/shop/model";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { tFor } from "../src/i18n/translate";
import { ALL_CASES, SETTINGS, VERSIONS } from "./gutterV16Cases";

const file = new URL("./fixtures/gutterV16Main.json", import.meta.url);
const main = JSON.parse(readFileSync(file, "utf8")) as { catalog: never[]; numbers: Record<string, unknown> };
const en = tFor("en");

/** the parts of a drawing by the rules its estimate was written with */
export function partsAs(elements: never[], version: string, settings: unknown): PartQty[] {
  const db = { company: { modules: { gutters: { settings } } }, estimates: [{ id: "e", status: "approved", doc: { options: [{ id: "o", lines: [{ source: { module: "gutters", measurementId: "m", engineVersion: version } }] }] } }] };
  return computeGutterParts(toMeasurement(fromElements(elements), { method: readRules(settings).corner }), estimateRules(db as never, "m")).parts;
}
export function numbers(elements: never[], later: never[] | undefined, version: string, settings: unknown, catalog: never[]) {
  const parts = partsAs(elements, version, settings);
  let n = 0;
  const lines = linesFromParts(parts, catalog, (p) => p.key, () => `l${++n}`, "rev", "m", "2026-12-20T00:00:00Z", version);
  const job = { id: "j", estimateId: "e" };
  const revision = { id: "rev", measurementId: "m", revision: 1, elements, parts, engineVersion: "0.1" };
  const db = {
    company: { modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings } } }, catalog, jobs: [job], jobLines: [], suppliers: [],
    estimates: [{ id: "e", status: "approved", approval: { optionId: "o" }, doc: { options: [{ id: "o", lines }] } }],
  };
  const order = (now: never[]) => draftsForJob(db as never, "j", gutterPurchaseLines(job as never, db as never, { elements: now, revisions: [revision] }), true)
    .flatMap((g) => g.lines.map((l) => [l.name, l.qty, l.unit, l.costCents, l.note ?? ""].join(" | "))).sort();
  const over = estimateRules(db as never, "m")!, rules = resolveGutterRules(over), r = readRules(settings), d = fromElements(elements);
  return {
    client: lines.map((l) => [l.source!.key, l.quantity, l.unit, l.unitPriceCents].join(" | ")),
    order: order(elements),
    ...(later ? { grown: order(later) } : {}),
    ds: measureSpec(d, parts, { rules: over, m: toMeasurement(d, { method: r.corner }) }).ds,
    codes: d.downspouts.map((x) => dsCode(x, rules)),
    checks: drawingChecks(d, r.runPerDsFt, false, over).map((h) => h.key),
    sheet: orderRows({ t: en, rules: { ...r, wasteFt: over.wasteFt, dsStickFt: over.dsStickIn! / 12, engine: over }, parts, fmt: "ftin" } as never, shopModel(d, r.storyFt, r.corner, over)),
  };
}

describe("unit:gutterV16AsMain5457 — estimates and orders of versions 14–16 are what main said", () => {
  for (const [name, c] of Object.entries(ALL_CASES)) for (const [sName, settings] of Object.entries(SETTINGS)) it(`${name} · ${sName}`, () => {
    for (const v of VERSIONS) expect(JSON.parse(JSON.stringify(numbers(c.elements, c.later, v, settings, main.catalog))), `version ${v}`).toEqual(main.numbers[`${name}|${sName}|${v}`]);
  });
});
