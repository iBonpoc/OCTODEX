/** engine:purchase — the core supplier order (docs/specs/37 §3): packs of the purchase unit, decimal. */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, DEFAULT_TAX_PPM } from "../src/custom";
import { DEFAULT_PO_TAX_PPM, orderCostCents, packCostCents, poTotals, purchasePacks, sumQty } from "../src/purchase";

describe("purchasePacks", () => {
  it("rounds up to whole packs (65 brackets, a box of 50 → 2 boxes)", () => {
    expect(purchasePacks("65", "50")).toEqual({ packs: "2", checkPack: false });
    expect(purchasePacks("50", "50")).toEqual({ packs: "1", checkPack: false });
    expect(purchasePacks("0", "50")).toEqual({ packs: "0", checkPack: false });
  });
  it("a fractional pack size (2.6 ft a lb): 152.5 ft → 59 lb", () => {
    expect(purchasePacks("152.5", "2.6").packs).toBe("59");
  });
  it("no pack size: one unit a pack, rounded up, «check the pack size»", () => {
    expect(purchasePacks("12.2")).toEqual({ packs: "13", checkPack: true });
    expect(purchasePacks("3", "")).toEqual({ packs: "3", checkPack: true });
    expect(purchasePacks("3", "0")).toEqual({ packs: "3", checkPack: true });
  });
  it("a negative quantity is an error", () => {
    expect(() => purchasePacks("-1", "2")).toThrow();
  });
  it("sums decimals exactly (0.1 + 0.2 = 0.3)", () => {
    expect(sumQty(["0.1", "0.2"])).toBe("0.3");
    expect(sumQty([])).toBe("0");
  });
});

describe("pack and order costs (test prices)", () => {
  it("a box of 50 at $0.37 an item = $18.50; a coil lb of 2.6 ft at $1.15 a ft = $2.99 (half up)", () => {
    expect(packCostCents(37, "50")).toBe(1850);
    expect(packCostCents(115, "2.6")).toBe(299);
    expect(packCostCents(115)).toBe(115);
  });
  it("an order: 2 boxes × $18.50 + 1.5 × $3.33 (4.995 → 5.00) = $42.00", () => {
    expect(orderCostCents([{ qty: "2", costCents: 1850 }, { qty: "1.5", costCents: 333 }])).toBe(4200);
  });
});

// #4985 (founder 20.12, #4912): a purchase order always shows prices, the tax at the bottom and the total; the tax is the
// order's own rate (ppm, 10.25 % = 102500 by default), once on the subtotal, half up. Lines without a price: counted apart.
describe("poTotals (#4985)", () => {
  it("TX21: $205.80 of coil at 10.25 % → tax $21.09, total $226.89", () => {
    expect(poTotals([{ qty: "1", costCents: 20580 }], 102500)).toEqual({ subtotalCents: 20580, taxCents: 2109, totalCents: 22689, unpriced: 0 });
  });
  it("the tax once on the subtotal, not line by line (half up)", () => {
    // 3 × $0.05 = $0.15; 10.25 % of 15 = 1.5375 → 2 (line by line: 0.5125 → 1 each, 3 in all)
    const t = poTotals([{ qty: "1", costCents: 5 }, { qty: "1", costCents: 5 }, { qty: "1", costCents: 5 }], 102500);
    expect(t).toEqual({ subtotalCents: 15, taxCents: 2, totalCents: 17, unpriced: 0 });
  });
  it("lines as orderCostCents: packs × cost a pack, whole cents half up per line", () => {
    expect(poTotals([{ qty: "2.5", costCents: 333 }, { qty: "3", costCents: 1000 }], 0)).toEqual({ subtotalCents: 833 + 3000, taxCents: 0, totalCents: 3833, unpriced: 0 });
  });
  it("9.125 % (a rate bps cannot hold)", () => {
    // 10000 × 0.09125 = 912.5 → 913
    expect(poTotals([{ qty: "1", costCents: 10000 }], 91250).taxCents).toBe(913);
  });
  it("lines without a price: left out of the sums and counted", () => {
    expect(poTotals([{ qty: "2", costCents: 1000 }, { qty: "5" }, { qty: "1", costCents: undefined }], 102500))
      .toEqual({ subtotalCents: 2000, taxCents: 205, totalCents: 2205, unpriced: 2 });
  });
  it("an empty order: zeros", () => {
    expect(poTotals([], 102500)).toEqual({ subtotalCents: 0, taxCents: 0, totalCents: 0, unpriced: 0 });
  });
  it("a rate out of 0…1 000 000 ppm or not whole: an error (the server's check)", () => {
    expect(() => poTotals([{ qty: "1", costCents: 100 }], -1)).toThrow();
    expect(() => poTotals([{ qty: "1", costCents: 100 }], 1_000_001)).toThrow();
    expect(() => poTotals([{ qty: "1", costCents: 100 }], 1.5)).toThrow();
  });
  it("DEFAULT_PO_TAX_PPM is 10.25 % (the founder's default, as the column's)", () => {
    expect(DEFAULT_PO_TAX_PPM).toBe(102500);
    // #5147: one standard rate for everything; a new estimate still has no tax until it is turned on
    expect(DEFAULT_TAX_PPM).toBe(DEFAULT_PO_TAX_PPM);
    expect(DEFAULT_TAX).toMatchObject({ enabled: false, rateBps: 0 });
  });
});
