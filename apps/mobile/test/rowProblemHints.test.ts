/**
 * #4454 (rule 33): «Нет цены» is one line (#5146, its words only for the screen reader) — from 820 the line it opens says what to do
 * under «Цена». Not on a phone, a signed estimate, the client's screen. Nothing about the cost (#5146: the row's mark says it).
 */
import { describe, expect, it } from "vitest";
import { rowProblemHints } from "../src/features/estimate/lineProblems";

describe("#4454: what to do — under the field of the open line", () => {
  it("С1: from 820, no price → the no-price words under «Цена»; the cost is not said", () => {
    expect(rowProblemHints(["noPrice", "noCost"], { wide: true, fromBanner: true })).toEqual({ price: "est.prob.rowPriceHint" });
    expect(rowProblemHints(["noCost"], { wide: true, fromBanner: true })).toEqual({});
  });
  it("С2: a phone → nothing (the line over the buttons says the action)", () => {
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
