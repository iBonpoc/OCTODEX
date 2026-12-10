/** #3459 (variant B; design- and crm-reviewer 10.12): who is told what about lines with no price on the measurement card. */
import { describe, expect, it } from "vitest";
import { noPriceBanner } from "../src/modules/gutters/view/noPriceBanner";

describe("the measurement card's «no price» banner (#3459)", () => {
  it("nothing without a price — nothing, for every role", () => {
    for (const r of ["tech", "dispatcher", "director", "sales"] as const) expect(noPriceBanner(r, 0)).toBeNull();
  });
  it("those who change prices (every role but the technician): warn with «Цены»", () => {
    for (const r of ["dispatcher", "director", "sales"] as const) expect(noPriceBanner(r, 5)).toEqual({ tone: "warn", prices: true });
  });
  it("the technician: info, no «Цены» (he cannot change prices — a dead end, both reviewers)", () => {
    expect(noPriceBanner("tech", 5)).toEqual({ tone: "info", prices: false });
  });
});
