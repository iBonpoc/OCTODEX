/**
 * #4143: «Итого по замеру» of the measurement card — «Без цены» when no line has a price, else the priced sum and «без цены: N».
 * The sums are the engine's (`measurementTotal` → `lineTotal`, rule 8; its lines — gutterMeasurementTotal.test.ts).
 */
import { describe, expect, it } from "vitest";
import { totalShown } from "../src/modules/gutters/view/totalShown";

describe("unit:gutterTotalShown — the card's total (#4143)", () => {
  it("С1: no line has a price — «Без цены», never $0.00", () => {
    expect(totalShown({ totalCents: 0, noPrice: 10, lines: 10 })).toEqual({ kind: "noPrice" });
  });
  it("С2: some lines without a price — the priced sum and how many are left out", () => {
    expect(totalShown({ totalCents: 124_000, noPrice: 3, lines: 10 })).toEqual({ kind: "sum", cents: 124_000, noPrice: 3 });
  });
  it("С3: every line priced — the sum alone; a real $0 the company chose stays a sum", () => {
    expect(totalShown({ totalCents: 52_550, noPrice: 0, lines: 4 })).toEqual({ kind: "sum", cents: 52_550, noPrice: 0 });
    expect(totalShown({ totalCents: 0, noPrice: 0, lines: 2 })).toEqual({ kind: "sum", cents: 0, noPrice: 0 });
  });
});
