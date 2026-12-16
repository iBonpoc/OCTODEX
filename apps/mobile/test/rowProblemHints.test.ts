/**
 * #4454 (rule 33): from 820 the problem banners of the estimate editor are one line (their words only for the screen reader) — the
 * open line says what to do under the field with the problem. Not on a phone (the full banner says it), a signed estimate, the
 * client's screen.
 */
import { describe, expect, it } from "vitest";
import { rowProblemHints } from "../src/features/estimate/lineProblems";

describe("#4454: what to do — under the field of the open line", () => {
  it("С1: from 820, no price → the no-price words under «Цена»; no cost → the no-cost words under «Себестоимость»", () => {
    expect(rowProblemHints(["noPrice", "noCost"], { wide: true, fromBanner: true })).toEqual({ price: "est.prob.rowPriceHint", cost: "est.prob.rowCostHint" });
    expect(rowProblemHints(["noCost"], { wide: true, fromBanner: true })).toEqual({ cost: "est.prob.rowCostHint" });
  });
  it("С2: a phone → nothing (the full banner under the list says it — not twice)", () => {
    expect(rowProblemHints(["noPrice", "noCost"], { wide: false, fromBanner: true })).toEqual({});
  });
  it("С3: a signed estimate or «Экран для клиента» → nothing", () => {
    expect(rowProblemHints(["noPrice"], { wide: true, fromBanner: true, locked: true })).toEqual({});
    expect(rowProblemHints(["noPrice"], { wide: true, fromBanner: true, clientScreen: true })).toEqual({});
  });
  it("С5: a line opened by hand (a new line is $0 until its price is typed) → nothing", () => {
    expect(rowProblemHints(["noPrice"], { wide: true, fromBanner: false })).toEqual({});
  });
  it("С4: no problem → nothing", () => {
    expect(rowProblemHints([], { wide: true, fromBanner: true })).toEqual({});
  });
});
