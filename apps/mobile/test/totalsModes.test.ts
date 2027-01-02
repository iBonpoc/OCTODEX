// Скидка / Налог / Депозит — one line each, «%» and «$» right in the row, an empty field is «none» (#5571)
import { describe, expect, it } from "vitest";
import type { Discount } from "@octo/estimating-engine";
import { depositFor, depositMode, discountFor, discountMode, forget, MONEY_MODES, noZeroDeposit, noZeroDiscount, remember, TAX_MODES, type ModeMemo } from "../src/features/estimate/totalsModes";

describe("the totals' switch", () => {
  it("reads the setting", () => {
    expect(discountMode(null)).toBe("off");
    expect(discountMode({ kind: "pct", value: "0.1" })).toBe("pct");
    expect(discountMode({ kind: "fixed", cents: 500 })).toBe("fixed");
    expect(depositMode({ kind: "none" })).toBe("off");
    expect(depositMode({ kind: "pct", bps: 1000 })).toBe("pct");
    expect(depositMode({ kind: "fixed", cents: 0 })).toBe("fixed");
  });
  it("a press on the other way: nothing typed there yet — none (no number of our own, the deposit's too)", () => {
    expect(discountFor("pct", null)).toBeNull();
    expect(discountFor("fixed", { kind: "pct", value: "0.1" })).toBeNull();
    expect(discountFor("off", { kind: "pct", value: "0.1" })).toBeNull();
    expect(depositFor("pct", { kind: "none" })).toEqual({ kind: "none" });
    expect(depositFor("fixed", { kind: "pct", bps: 2500 })).toEqual({ kind: "none" });
    expect(depositFor("off", { kind: "fixed", cents: 100 })).toEqual({ kind: "none" });
  });
  it("an empty field or 0 is «none»", () => {
    expect([noZeroDiscount({ kind: "pct", value: "0" }), noZeroDiscount({ kind: "fixed", cents: 0 }), noZeroDiscount(null)]).toEqual([null, null, null]);
    expect(noZeroDiscount({ kind: "pct", value: "0.005" })).toEqual({ kind: "pct", value: "0.005" });
    expect([noZeroDeposit({ kind: "pct", bps: 0 }), noZeroDeposit({ kind: "fixed", cents: 0 })]).toEqual([{ kind: "none" }, { kind: "none" }]);
    expect(noZeroDeposit({ kind: "fixed", cents: 1 })).toEqual({ kind: "fixed", cents: 1 });
  });
  it("a press on the position already chosen keeps the typed value", () => {
    const d = { kind: "pct" as const, value: "0.12" };
    expect(discountFor("pct", d)).toBe(d);
    const dep = { kind: "fixed" as const, cents: 7700 };
    expect(depositFor("fixed", dep)).toBe(dep);
  });
  it("the other way and back brings the typed value back (CRM review: a miss must not lose it)", () => {
    const typed = { kind: "fixed" as const, cents: 2500 };
    const memo = remember({}, typed);
    expect(discountFor("fixed", discountFor("off", typed, memo), memo)).toEqual(typed);
    expect(discountFor("pct", typed, memo)).toBeNull();
    const dep = { kind: "pct" as const, bps: 2500 };
    const m2 = remember({}, dep);
    expect(depositFor("pct", { kind: "none" }, m2)).toEqual(dep);
    expect(remember(m2, { kind: "none" })).toBe(m2);
    expect(remember({}, null)).toEqual({});
  });
  it("emptied by hand stays empty: a press of the squares does not bring the old number back", () => {
    let memo: ModeMemo<NonNullable<Discount>> = remember<Discount>({}, { kind: "pct", value: "0.1" });
    memo = remember<Discount>(memo, { kind: "fixed", cents: 5000 });
    memo = forget(memo, "pct");
    expect(discountFor("pct", null, memo)).toBeNull();
    expect(discountFor("fixed", null, memo)).toEqual({ kind: "fixed", cents: 5000 });
    expect(depositFor("pct", { kind: "none" }, forget(remember({}, { kind: "pct" as const, bps: 1000 }), "pct"))).toEqual({ kind: "none" });
  });
  it("the tax has no $ until the engine takes a tax sum (#2404)", () => {
    expect(MONEY_MODES).toEqual(["pct", "fixed"]);
    expect(TAX_MODES).toEqual(["pct"]);
  });
});
