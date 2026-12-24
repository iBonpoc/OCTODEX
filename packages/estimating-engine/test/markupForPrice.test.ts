import { describe, expect, it } from "vitest";
import { catalogPrice, markupBpsForPrice } from "../src/custom";

describe("#5146 А4: the markup of a typed client price", () => {
  it("gives the markup and the price comes back", () => {
    // $10.00 at 10.25 % = $11.03 cost; $13.00 to the client
    const r = markupBpsForPrice(1000, 1025, 1300);
    expect(r).toEqual({ ok: true, bps: 1791 });
    expect(catalogPrice(1000, 1025, 1791)).toBe(1300);
    expect(markupBpsForPrice(1000, 1025, 1213)).toEqual({ ok: true, bps: 1002 });
    expect(catalogPrice(1000, 1025, 1002)).toBe(1213);
  });
  it("the price at the cost is no markup, under it is refused", () => {
    expect(markupBpsForPrice(1000, 1025, 1103)).toEqual({ ok: true, bps: 0 });
    expect(markupBpsForPrice(1000, 1025, 1102)).toEqual({ ok: false, why: "below" });
    expect(markupBpsForPrice(10000, 0, 9999)).toEqual({ ok: false, why: "below" });
    // a cent under a $1000 cost rounds to 0 % — still under
    expect(markupBpsForPrice(100000, 0, 99999)).toEqual({ ok: false, why: "below" });
  });
  it("no cost — nothing to count from; past 1000 % — refused", () => {
    expect(markupBpsForPrice(0, 0, 500)).toEqual({ ok: false, why: "nocost" });
    expect(markupBpsForPrice(100, 0, 1100)).toEqual({ ok: true, bps: 100000 });
    expect(markupBpsForPrice(100, 0, 1101)).toEqual({ ok: false, why: "over" });
  });
  it("exact for every cent up to $100 of cost", () => {
    for (let price = 5000; price <= 5100; price++) {
      const r = markupBpsForPrice(5000, 0, price);
      expect(r.ok && catalogPrice(5000, 0, r.bps)).toBe(price);
    }
  });
});
