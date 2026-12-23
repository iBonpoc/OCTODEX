/** #5149: a downspout «onto the lower roof» from the 1st storey — there is no roof below: the pipe went out of the estimate (0 ft) with its work left in. Counted to the
 *  ground, said by «Проверка чертежа», never «Всё верно» */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { drawingChecks, NO_OK_CODES } from "../src/modules/gutters/canvas/checks";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { tFor } from "../src/i18n/translate";

const drawing = (story: number, ds: Record<string, unknown> = {}, install?: boolean) => fromElements([
  { id: "r", measurementId: "m", kind: "run", geom: { a: [0, 0], b: [240, 0] }, attrs: { story, ...(install === false ? { install } : {}) } },
  { id: "d", measurementId: "m", kind: "downspout", geom: { runId: "r", atIn: 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "corrugated", material: "aluminum", bottom: { kind: "lower_roof" }, ...ds } },
] as never);
const found = (d: ReturnType<typeof drawing>) => drawingChecks(d).filter((h) => h.code === "ds_roof_first");
const feet = (d: ReturnType<typeof drawing>) => computeGutterParts(toMeasurement(d, { method: "cut" })).parts.find((p) => p.key.startsWith("ds."))?.qty;

describe("unit:gutterRoofFirst5149", () => {
  it("from the 1st storey: 10 ft in the estimate and a finding that leads to this downspout; the engine says the same", () => {
    const d = drawing(1);
    expect(feet(d)).toBe("10");
    expect(found(d)).toEqual([{ code: "ds_roof_first", key: "ds_roof_first:d", runIds: ["r"], downspoutId: "d" }]);
    expect(computeGutterParts(toMeasurement(d, { method: "cut" })).advice.map((a) => a.code)).toContain("lower_roof_from_first_story");
    expect(NO_OK_CODES.has("ds_roof_first")).toBe(true);
    const x = hintText(tFor("ru"), found(d)[0]!, d, "ftin");
    expect([x.where, x.est]).toEqual(["Downspout №\u00a01 · Gutter №\u00a01", "В смете — 10 ft, до земли. Выберите другой низ"]);
  });
  it("the downspout's own storey decides; a typed height is a lower roof of its own; nothing said of what is not counted", () => {
    expect(found(drawing(2))).toEqual([]);
    expect(found(drawing(2, { story: 1 }))).toHaveLength(1);
    expect(found(drawing(1, { story: 2 }))).toEqual([]);
    expect(found(drawing(1, { heightIn: 60 }))).toEqual([]);
    expect(found(drawing(1, { outletOnly: true }))).toEqual([]);
    expect(found(drawing(1, { install: false }))).toEqual([]);
    expect(found(drawing(1, {}, false))).toEqual([]);
    expect(found(drawing(1, { bottom: { kind: "none" } }))).toEqual([]);
  });
});
