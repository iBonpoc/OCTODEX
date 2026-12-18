/**
 * #537 (founder 18.12, answer А; spec 33-gutters-estimate П23.8г): the price list changed, the drawing did not — a DRAFT estimate of the
 * measurement says how many lines the price list prices otherwise now, and «Обновить цены» puts the new prices on the module's lines
 * nobody priced by hand. Quantities, hand prices, own lines, «gone» lines stay; a sent or signed estimate is never touched; a changed
 * drawing says «Замер изменился» instead (its «Обновить» takes the new prices too).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { DEFAULT_TAX, GUTTER_PARTS_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import type { ModuleLine } from "../src/modules/gutters/estimate";
import { pricesNowOf, repriceRun, repricedDoc, stalePriceCount } from "../src/modules/gutters/estimateLink";
import { markUndo } from "../src/data/undo";
import { laborRows, materialRows, missingItems } from "../src/modules/gutters/prices";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
const M = "m1";
const list = (cents: number): CatalogItem[] =>
  missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: cents, ...(it.kind === "material" ? { costCents: cents, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const elements = [{ id: "x", measurementId: M, kind: "run", geom: { a: [0, 0], b: [240, 0] }, attrs: {} }];
const data = (status: "ready" | "draft" = "ready") => ({ gutters: { measurements: [{ id: M, status, leadId: "l1", propertyId: null }], elements } });
// the estimate as «Смета» wrote it with the OLD price list ($12.34), the parts version of now
const oldLines = (): ModuleLine[] =>
  [...pricesNowOf({ moduleData: data() as never, catalog: list(1234) }, M).values()].map((l, i) => ({ ...l, id: `l${i}`, source: { ...l.source, engineVersion: GUTTER_PARTS_VERSION } }));
const est = (lines: readonly (ModuleLine | CustomLine)[], status: Estimate["status"] = "draft"): Estimate =>
  ({ id: "e1", status, customerId: "c1", doc: { options: [{ id: "o1", name: "O", lines: lines as CustomLine[] }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } } as EstimateDoc }) as unknown as Estimate;
const dbOf = (e: Estimate, cents: number, status: "ready" | "draft" = "ready") => ({ estimates: [e], moduleData: data(status), catalog: list(cents) }) as never;

describe("«Обновить цены» on a draft from a drawing (#537)", () => {
  it("С1: the price list changed: the draft says how many lines, «Обновить цены» puts the new prices, quantities stay", () => {
    const ls = oldLines();
    expect(ls.length).toBeGreaterThan(2);
    const e = est(ls);
    const db = dbOf(e, 2000);
    expect(stalePriceCount(db, e)).toBe(ls.length);
    const d = repricedDoc(db, e)!;
    const out = d.options[0]!.lines as unknown as ModuleLine[];
    for (const l of out) {
      expect(l.unitPriceCents).toBe(2000);
      expect(l.source!.priceCents).toBe(2000); // the module's price now: the next update knows it is not a hand price
      expect(String(l.quantity)).toBe(String(ls.find((x) => x.id === l.id)!.quantity));
    }
    // nothing more to say after it
    expect(stalePriceCount(dbOf(est(out), 2000), est(out))).toBe(0);
  });

  it("С2: a price typed by hand, an own line and a «gone» line stay as they are", () => {
    const ls = oldLines();
    const hand = { ...ls[0]!, unitPriceCents: 9999 };
    const gone = { ...ls[1]!, source: { ...ls[1]!.source!, gone: true as const } };
    const own = { id: "own", name: "Haul away", group: "service" as const, quantity: "1", unit: "ea", unitPriceCents: 5000 };
    const e = est([hand, gone, ...ls.slice(2), own]);
    const db = dbOf(e, 2000);
    expect(stalePriceCount(db, e)).toBe(ls.length - 2);
    const out = repricedDoc(db, e)!.options[0]!.lines;
    expect(out.find((l) => l.id === hand.id)!.unitPriceCents).toBe(9999);
    expect(out.find((l) => l.id === gone.id)!.unitPriceCents).toBe(1234);
    expect(out.find((l) => l.id === "own")).toEqual(own);
  });

  it("С3: a sent or signed estimate is never repriced", () => {
    for (const status of ["sent", "approved"] as const) {
      const e = est(oldLines(), status);
      expect(stalePriceCount(dbOf(e, 2000), e), status).toBe(0);
      expect(repricedDoc(dbOf(e, 2000), e), status).toBeNull();
    }
  });

  it("С4: the drawing changed — no word on prices («Замер изменился» says it; its «Обновить» takes the new prices)", () => {
    const e = est(oldLines());
    expect(stalePriceCount(dbOf(e, 2000, "draft"), e)).toBe(0);
  });

  it("С5: the same prices — nothing to say, nothing written", () => {
    const e = est(oldLines());
    expect(stalePriceCount(dbOf(e, 1234), e)).toBe(0);
    expect(repricedDoc(dbOf(e, 1234), e)).toBeNull();
  });

  it("С1: the press reads the store of now: saves the repriced draft and gives its «Вернуть»; nothing to change — said, nothing saved", () => {
    const e = est(oldLines());
    const saved: { doc: EstimateDoc }[] = [];
    const undo = markUndo(() => true);
    const store = { db: dbOf(e, 2000), saveEstimate: (x: { doc: EstimateDoc }) => (saved.push(x), undo) } as never;
    expect(repriceRun("e1")(store)).toEqual({ saidKey: "mod.gutters.est.pricesDone", undo });
    expect((saved[0]!.doc.options[0]!.lines[0] as ModuleLine).unitPriceCents).toBe(2000);
    const same = { db: dbOf(e, 1234), saveEstimate: () => { throw new Error("no save"); } } as never;
    expect(repriceRun("e1")(same)).toEqual({ refusedKey: "mod.gutters.est.pricesNone" });
  });
});
