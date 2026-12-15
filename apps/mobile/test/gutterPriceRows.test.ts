/**
 * #4373 (#4370 б): «Цены и прайс» lists the sample's parts AND the parts of the company's drawn measurements; «Всё есть» only when every one is priced.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { CatalogItem } from "../src/data/types";
import { addRun } from "../src/modules/gutters/canvas/edit";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { matchAttrs, materialRows, missingItems, partName } from "../src/modules/gutters/prices";
import { measuredRows, priceRows, rowsOfParts } from "../src/modules/gutters/priceRows";
import { choicesFor, newRunAttrs } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";

const ch = choicesFor({});
const M = { id: "m1", status: "draft", leadId: null, propertyId: null } as unknown as MeasurementRow;
/** a measurement with one straight 40 ft run of the given gutter size (not the sample's) */
const withRun = (size: string) => {
  const attrs = { ...newRunAttrs(ch), size } as never;
  const d = addRun({ runs: [], corners: [], downspouts: [] } as never, "r1", [0, 0], [480, 0], attrs);
  const els = toElements(d, "m1");
  const base = withGutterData(makeSeed(), putMeasurement(M));
  return withGutterData(base, (g) => ({ ...g, elements: els }));
};
const sizes = (rows: ReturnType<typeof materialRows>) => new Set(rows.map((r) => String(r.part.attrs.size ?? "")).filter(Boolean));

describe("#4373: price rows by the real drawings", () => {
  it("no measurement with a drawing → the sample's rows, nothing more", () => {
    const db = withGutterData(makeSeed(), putMeasurement(M));
    expect(measuredRows(db, undefined)).toEqual([]);
    expect(priceRows(db, undefined).map((r) => r.key)).toEqual(materialRows(undefined).map((r) => r.key));
  });
  it("a run of another size adds its parts (gutter, end cap, hanger…) to the sample's, each once, the sample's first", () => {
    const sample = sizes(materialRows(undefined));
    const other = ["5", "6"].find((s) => !sample.has(s)) ?? "6";
    const db = withRun(other);
    const own = measuredRows(db, undefined);
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((r) => String(r.part.attrs.size) === other)).toBe(true);
    const all = priceRows(db, undefined);
    const base = materialRows(undefined);
    expect(all.slice(0, base.length).map((r) => r.key)).toEqual(base.map((r) => r.key));
    expect(all.length).toBeGreaterThan(base.length);
    expect(new Set(all.map((r) => r.key)).size).toBe(all.length);
    // only this measurement's rows when asked
    expect(measuredRows(db, undefined, "nope")).toEqual([]);
  });
  it("«Всё есть» is false while a drawn part has no item: the missing list grows by exactly those parts, and is empty once they are made", () => {
    const sample = sizes(materialRows(undefined));
    const other = ["5", "6"].find((s) => !sample.has(s)) ?? "6";
    const db = withRun(other);
    const name = (p: Parameters<typeof partName>[1]) => partName(tFor("en"), p);
    const base = missingItems("c1", materialRows(undefined), [], name);
    const all = missingItems("c1", priceRows(db, undefined), [], name);
    expect(all.length).toBeGreaterThan(base.length);
    const catalog: CatalogItem[] = all.map((it) => ({ ...it, attributes: it.attributes }));
    expect(missingItems("c1", priceRows(db, undefined), catalog, name)).toEqual([]);
  });
  it("rowsOfParts: labor and the supplier's own (purchase) parts are not rows; one row per item", () => {
    const p = (o: object) => ({ key: "gutter", kind: "material", unit: "ft", attrs: { part: "gutter" }, section: "gutter", ...o }) as never;
    const rows = rowsOfParts([p({}), p({}), p({ kind: "labor" }), p({ use: "purchase", attrs: { part: "coil" } })]);
    expect(rows).toHaveLength(1);
    expect(matchAttrs(rows[0]!.part).part).toBe("gutter");
  });
});
