import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, DEFAULT_TAX, GUTTER_PARTS_VERSION as ENGINE_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import { linesFromParts, resyncLines, type ModuleLine } from "../src/modules/gutters/estimate";
import { engineChangedFor, engineOlder, engineStaleMeasurements, estimateAction } from "../src/modules/gutters/estimateLink";
import { measurementState } from "../src/modules/gutters/measurements";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
let n = 0;
const uid = () => `l${++n}`;
const parts = computeGutterParts(sampleJob({})).parts;
const catalog: CatalogItem[] = missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const M = "m1";
const linesAt = (v?: string) => linesFromParts(parts, catalog, name, uid, "rev1", M, "2026-11-12T10:00:00Z", v);
const estimate = (lines: readonly (CustomLine | ModuleLine)[], status: Estimate["status"] = "draft"): Estimate =>
  ({ id: "e1", status, doc: { options: [{ id: "o1", name: "O", lines: lines as CustomLine[] }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } } as EstimateDoc }) as unknown as Estimate;
const m = { id: M, status: "ready" as const, leadId: "l", propertyId: null };

/** #1355: the version of the parts rule goes up with the new waste and corner defaults; the old estimates are NOT recounted silently — they are told */
describe("#1355: the parts version went up, old estimates are told, never recounted", () => {
  const LAST = "1"; // what the lines of an estimate made before #1355 carry
  const old = (status: Estimate["status"] = "draft") => estimate(linesAt(LAST) as ModuleLine[], status);
  it("the parts version is 17 (#5445, #5457: a drain's set, 3 round elbows, a strap of the coil, an extension as pipe, paint by every colour; 16 — #5149: 10 ft of downspout a storey; 15 — #5149: the founder's 16.11 numbers — end caps and section joints no fasteners, an outlet 2, a corner 1 sealant point, 20 points a tube, a bent downspout 1 point; 14 — #4704: defaults — a corner 5 rivets, no waste, a strap 2 anchors and 2 #8 screws of the downspout's colour; 13 — #4191: a flex extension by the piece; 12 — #4197: a splash guard under an outlet; 11 — #4190: an extension's length in the sticks; 10 — #4160: an outlet only; 9 — #4164: a painted downspout's extension is its colour; 8 — spec 73: tear-off by storey, «Только снять», haul, guard installation; 7 — G2: a downspout's own storey, bends of a plain one with no bought elbows, elbow angles and offset B as parts of their own, the stand's heads; 6: «Расход v2» PR-2: soldering kit, fasteners' metal, expansion by metal; 5: PR-1б: bends on site, the round default, Д1; 4: elbows by default by kind; 3: a fixed 10 ft of waste; 2: an outside corner 14″)", () => {
    expect(ENGINE_VERSION).toBe("18");
    expect(engineOlder("16")).toBe(true);
    expect(engineOlder(LAST)).toBe(true);
    // an estimate of version 6 is told «Расчёт изменился» and updated by a person's action only (the next test's rule)
    expect(engineOlder("6")).toBe(true);
  });
  it("an estimate made before it says «Расчёт изменился», and its lines are exactly what they were (no silent recount)", () => {
    const e = old();
    const before = JSON.stringify(e.doc!.options[0]!.lines);
    expect(engineChangedFor(e, M)).toBe(true);
    expect(measurementState({ estimates: [e] }, m, true)).toMatchObject({ engineChanged: true });
    expect(estimateAction({ estimates: [e] }, m, true)).toEqual({ kind: "update", estimateId: "e1" }); // offered, not done
    expect(JSON.stringify(e.doc!.options[0]!.lines)).toBe(before); // asking changed nothing
  });
  it("spec 73 (v8): an estimate of version 7 says «Расчёт изменился», its lines — the storeyless tear-off too — stay as they were", () => {
    const e = estimate(linesAt("7") as ModuleLine[]);
    const before = JSON.stringify(e.doc!.options[0]!.lines);
    expect(engineOlder("7")).toBe(true);
    expect(engineChangedFor(e, M)).toBe(true);
    expect(estimateAction({ estimates: [e] }, m, true)).toEqual({ kind: "update", estimateId: "e1" });
    expect(JSON.stringify(e.doc!.options[0]!.lines)).toBe(before);
  });
  it("a signed estimate is only told: «Открыть», never «Обновить»", () => {
    expect(estimateAction({ estimates: [old("approved")] }, m, true)).toMatchObject({ kind: "open", signed: true });
  });
  it("only after the person's «Обновить» the lines take the current version", () => {
    const lines = old().doc!.options[0]!.lines as ModuleLine[];
    const out = resyncLines(lines, linesAt(ENGINE_VERSION) as ModuleLine[]);
    expect(engineChangedFor(estimate(out), M)).toBe(false);
  });
});
