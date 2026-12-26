/**
 * #5457, #5445 (the founder 26.12): «Old gutter system removal» in the app — one line of the estimate for the job, 4 prices by the storey in the price
 * list. A company's old prices by the foot are neither carried over nor deleted: the service starts with no price, and an estimate of an older version stays.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { goneLines, linesFromParts, noPriceLines, resyncLines, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { findItem, laborRows, missingItems, partName, priceFromOtherDegree } from "../src/modules/gutters/prices";
import { rulesOfVersion } from "../src/modules/gutters/settings";

const C = "11111111-1111-4111-8111-111111111111";
const en = tFor("en");
const name = (p: PartQty) => partName(en, p, "ftin");
const item = (id: string, unit: string, priceCents: number, attributes: Record<string, string>): CatalogItem => ({ id, companyId: C, kind: "labor", name: id, unit, priceCents, attributes }) as CatalogItem;
/** the company's own prices by the foot, with and without a storey */
const OLD = [
  item("tear", "ft", 200, { work: "tearoff" }), item("tear2", "ft", 250, { work: "tearoff", story: "2" }),
  item("teards", "ft", 150, { work: "tearoff_ds", story: "2" }), item("guard", "ft", 100, { work: "guard_remove" }), item("haul", "ea", 10000, { work: "haul" }),
];
const D: Drawing = {
  runs: [
    { id: "a", a: [0, 0], b: [360, 0], lengthIn: 360, attrs: { ...DEFAULT_RUN_ATTRS, story: 1, tearOff: true, tearOffGuard: true } },
    { id: "b", a: [0, 600], b: [240, 600], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, story: 2, install: false } },
  ],
  downspouts: [],
};
const partsOf = (version: string) => computeGutterParts(toMeasurement(D), rulesOfVersion({}, version)).parts;
let n = 0;
const linesOf = (version: string, catalog: CatalogItem[]) => linesFromParts(partsOf(version), catalog, name, () => `l${++n}`, "rev", "m", "2026-12-26T00:00:00Z", version);
const workOf = (l: ModuleLine) => /work=([a-z_]+)/.exec((l.source as LineSource).key)?.[1] ?? "";
const off = (ls: readonly ModuleLine[]) => ls.filter((l) => ["system_removal", "tearoff", "tearoff_ds", "guard_remove"].includes(workOf(l)));
const service = { ...item("svc2", "ea", 45000, { work: "system_removal", story: "2" }), name: "Old gutter system removal" };

describe("unit:gutterRemoval5457 — the estimate", () => {
  it("one line, 1 ea, by the highest storey, its own price", () => {
    expect(off(linesOf("18", [...OLD, item("svc1", "ea", 30000, { work: "system_removal", story: "1" }), service])).map((l) => [l.name, l.quantity, l.unit, l.unitPriceCents, l.catalogItemId]))
      .toEqual([["Old gutter system removal", "1", "ea", 45000, "svc2"]]);
  });
  it("no price of its own: «no price» — never $0 in silence, never the old price by the foot or another storey's", () => {
    for (const list of [OLD, [...OLD, item("svc1", "ea", 30000, { work: "system_removal", story: "1" })]]) {
      const lines = linesOf("18", list), [l] = off(lines);
      expect(l).toMatchObject({ unitPriceCents: 0, source: { noPrice: true } });
      expect(l!.catalogItemId).toBeUndefined();
      expect(noPriceLines(lines).map((x) => x.id)).toContain(l!.id);
    }
  });
  it("an estimate of version 17 or older is counted as it was written: by the foot, by the company's own prices", () => {
    for (const v of ["14", "16", "17"]) {
      expect(off(linesOf(v, OLD)).map((l) => [workOf(l), l.quantity, l.unitPriceCents]).sort(), v).toEqual([["guard_remove", "30", 100], ["tearoff", "20", 250], ["tearoff", "30", 200]]);
    }
  });
  it("«Update» of a draft of version 17: the lines by the foot go, the one service comes; one changed by hand is kept and marked", () => {
    const catalog = [...OLD, service], old = linesOf("17", catalog), next = linesOf("18", catalog);
    expect(off(resyncLines(old, next, undefined, catalog)).map((l) => [workOf(l), l.quantity, l.unitPriceCents])).toEqual([["system_removal", "1", 45000]]);
    const typed = old.map((l) => (workOf(l) === "guard_remove" ? { ...l, unitPriceCents: 175 } : l));
    const out = resyncLines(typed, next, undefined, catalog);
    expect(off(out).map(workOf).sort()).toEqual(["guard_remove", "system_removal"]);
    expect(goneLines(out).map(workOf)).toEqual(["guard_remove"]);
  });
});

describe("unit:gutterRemoval5457 — the price list", () => {
  const rows = laborRows().filter((r) => r.part.attrs.work === "system_removal");
  it("four rows by the storey, each; no row by the foot", () => {
    expect(rows.map((r) => [r.part.attrs.story, r.part.unit])).toEqual([["1", "ea"], ["2", "ea"], ["3", "ea"], ["4", "ea"]]);
    expect(laborRows().filter((r) => ["tearoff", "tearoff_ds", "guard_remove"].includes(r.part.attrs.work!))).toEqual([]);
    expect(laborRows().filter((r) => r.part.attrs.work === "haul")).toHaveLength(1);
  });
  it("its name in the three languages", () => {
    const said = (["en", "ru", "es"] as const).map((l) => partName(tFor(l), rows[0]!.part, "ftin"));
    expect(said[0]).toMatch(/^Old gutter system removal/);
    expect(said[1]).toMatch(/^Демонтаж старой системы/);
    expect(said[2]).toMatch(/^Retiro del sistema de canaletas viejo/);
  });
  it("«Create the items»: four with no price, marked; the company's old items stay as they are", () => {
    const before = JSON.stringify(OLD);
    const made = missingItems(C, rows, OLD, name);
    expect(made.map((i) => [i.attributes!.story, i.priceCents, i.placeholder, i.unit])).toEqual([["1", 0, true, "ea"], ["2", 0, true, "ea"], ["3", 0, true, "ea"], ["4", 0, true, "ea"]]);
    expect(JSON.stringify(OLD)).toBe(before);
    expect(off(linesOf("18", [...OLD, ...made]))[0]).toMatchObject({ unitPriceCents: 0, source: { noPrice: true } });
    for (const r of rows) { expect(findItem(OLD, r.part)).toBeUndefined(); expect(priceFromOtherDegree(OLD, r.part)).toBe(false); }
  });
});
