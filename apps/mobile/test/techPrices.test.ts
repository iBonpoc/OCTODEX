/** unit:techPrices — the technician does not see the prices of positions (#5146); what he takes and his own estimate stay. */
import { describe, expect, it } from "vitest";
import { hidesPrices, officeEstimate } from "../src/features/techPrices";

const tech = { role: "tech" as const, me: "m-1" };
describe("unit:techPrices (#5146)", () => {
  it("only the technician's screens hide the prices", () => {
    expect((["tech", "director", "dispatcher", "sales"] as const).map(hidesPrices)).toEqual([true, false, false, false]);
  });
  it("the office's estimate has no prices, his own keeps them; an unknown author is not him", () => {
    expect(officeEstimate({ createdBy: "m-2" }, tech)).toBe(true);
    expect(officeEstimate({}, tech)).toBe(true);
    expect(officeEstimate({ createdBy: "m-1" }, tech)).toBe(false);
    expect(officeEstimate({ createdBy: "m-2" }, { ...tech, role: "director" })).toBe(false);
  });
});
