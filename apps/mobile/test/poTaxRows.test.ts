/**
 * unit:poTaxRows — #4985 (founder 20.12, #4912): the purchase order's tax rate (purchase_orders.tax_rate_ppm, 10.25 % by
 * default, changed in the order) between the app and the database rows, and the sums through the engine (poTotals).
 * Red before the fix: no rate in the row, no poTaxPpm. Test data.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_PO_TAX_PPM, poTotals } from "@octo/estimating-engine";
import { poTaxPpm, poToRow, posFromRows } from "../src/features/purchaseOrderRows";
import type { PurchaseOrder } from "../src/data/types";

const order = (over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: "po-1", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: "2026-12-20T12:00:00Z", lines: [], ...over,
});
const row = (over: Record<string, unknown> = {}) => ({ id: "po-1", status: "draft", revision: 0, fulfillment: "delivery", created_at: "2026-12-20T12:00:00Z", ...over });

describe("unit:poTaxRows — #4985", () => {
  it("the row carries the order's rate (0 % too); an order without one sends none (never the default over the office's)", () => {
    expect(poToRow(order({ taxRatePpm: 91250 }), "co-1").tax_rate_ppm).toBe(91250);
    expect(poToRow(order({ taxRatePpm: 0 }), "co-1").tax_rate_ppm).toBe(0);
    expect("tax_rate_ppm" in poToRow(order(), "co-1")).toBe(false);
    expect(DEFAULT_PO_TAX_PPM).toBe(102500);
  });
  it("read back: the server's rate; 0 % stays 0 (not the default)", () => {
    expect(posFromRows([row({ tax_rate_ppm: 95000 })], [], [])[0]!.taxRatePpm).toBe(95000);
    expect(posFromRows([row({ tax_rate_ppm: 0 })], [], [])[0]!.taxRatePpm).toBe(0);
  });
  it("a server without the column, null or a broken value: the default", () => {
    expect(posFromRows([row()], [], [])[0]!.taxRatePpm).toBe(102500);
    expect(posFromRows([row({ tax_rate_ppm: null })], [], [])[0]!.taxRatePpm).toBe(102500);
    expect(posFromRows([row({ tax_rate_ppm: -5 })], [], [])[0]!.taxRatePpm).toBe(102500);
  });
  it("poTaxPpm: the order's own or the default", () => {
    expect(poTaxPpm({ taxRatePpm: 0 })).toBe(0);
    expect(poTaxPpm({})).toBe(102500);
    expect(poTaxPpm({ taxRatePpm: 2_000_000 })).toBe(102500);
  });
  it("the sums of an order read back (engine): priced lines, the tax at its rate, the unpriced counted", () => {
    const [o] = posFromRows(
      [row({ tax_rate_ppm: 102500 })],
      [{ id: "l1", po_id: "po-1", position: 0, name: "Coil", qty: 1, unit: "ea" }, { id: "l2", po_id: "po-1", position: 1, name: "Screws", qty: 2, unit: "bag" }],
      [{ line_id: "l1", unit_cost_cents: 20580 }],
    );
    expect(poTotals(o!.lines, poTaxPpm(o!))).toEqual({ subtotalCents: 20580, taxCents: 2109, totalCents: 22689, unpriced: 1 });
  });
});
