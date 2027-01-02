import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import { groupSum } from "../src/features/estimate/groupSum";

const L = (id: string, price: number, x: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: price, ...x });
const see = { costsVisible: true, clientScreen: false };

describe("the sum by a group's name (#5571)", () => {
  const ads = L("ads", 0, { unitCostCents: 25000, clientVisible: false }), wear = L("wear", 0, { unitCostCents: 7500, quantity: "2" });
  it("expenses only — what they cost, a minus", () => {
    expect(groupSum([ads, wear], 0, see)).toEqual({ cents: -40000, spend: true });
  });
  it("one line with a price — the client's sum, the expenses do not touch it", () => {
    expect(groupSum([ads, L("job", 35000)], 35000, see)).toEqual({ cents: 35000, spend: false });
    expect(groupSum([L("free", 0), ads], 0, see)).toEqual({ cents: 0, spend: false });
  });
  it("who does not see costs, and the client's screen: no expense is told", () => {
    expect(groupSum([ads, wear], 0, { ...see, costsVisible: false })).toEqual({ cents: 0, spend: false });
    expect(groupSum([ads, wear], 0, { ...see, clientScreen: true })).toEqual({ cents: 0, spend: false });
  });
  it("nothing in it — $0", () => {
    expect(groupSum([], 0, see)).toEqual({ cents: 0, spend: false });
  });
});
