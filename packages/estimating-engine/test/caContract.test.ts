import { describe, it, expect } from "vitest";
import { invoicedCents, jobLinesBelowInvoiced } from "../src/caContract.js";

describe("job lines never go below what is invoiced (db T69)", () => {
  const inv = [{ totalCents: 30_000 }, { totalCents: 10_000, void: true }, { totalCents: 5_000 }];
  it("void invoices do not count", () => {
    expect(invoicedCents(inv)).toBe(35_000);
  });
  it("below — refused; equal or above — fine", () => {
    expect(jobLinesBelowInvoiced(34_999, inv)).toBe(true);
    expect(jobLinesBelowInvoiced(35_000, inv)).toBe(false);
    expect(jobLinesBelowInvoiced(0, [])).toBe(false);
  });
});
