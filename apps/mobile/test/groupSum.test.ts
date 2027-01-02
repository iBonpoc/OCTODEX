import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import { groupSum } from "../src/features/estimate/groupSum";

const L = (id: string, price: number, x: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: price, ...x });
const see = { costsVisible: true, clientScreen: false };

describe("the figures by a group's name — one rule (#5571)", () => {
  const ads = L("ads", 0, { unitCostCents: 25000, clientVisible: false }), wear = L("wear", 0, { unitCostCents: 7500, quantity: "2" });
  it("sold and spent stand apart, one is never taken from the other", () => {
    expect(groupSum([ads, L("job", 35000)], 35000, see)).toEqual({ soldCents: 35000, spentCents: 25000 });
    expect(groupSum([L("job", 35000, { unitCostCents: 1000 })], 35000, see)).toEqual({ soldCents: 35000, spentCents: 0 });
  });
  it("nothing sold — the expenses alone", () => {
    expect(groupSum([ads, wear], 0, see)).toEqual({ soldCents: null, spentCents: 40000 });
    expect(groupSum([L("free", 0), ads], 0, see)).toEqual({ soldCents: null, spentCents: 25000 });
  });
  it("prices that come to $0 are a sale still", () => {
    expect(groupSum([L("a", 500), L("off", -500), ads], 0, see)).toEqual({ soldCents: 0, spentCents: 25000 });
  });
  it("who does not see costs, and the client's screen: no expense is told", () => {
    expect(groupSum([ads, wear], 0, { ...see, costsVisible: false })).toEqual({ soldCents: 0, spentCents: 0 });
    expect(groupSum([ads, wear], 0, { ...see, clientScreen: true })).toEqual({ soldCents: 0, spentCents: 0 });
  });
  it("an add-on the client has not taken is in neither figure; taken — it is", () => {
    const line = L("job", 10000, { unitCostCents: 1000 }), extra = L("extra", 0, { unitCostCents: 80000, optional: true });
    expect(groupSum([line, extra], 10000, see)).toEqual({ soldCents: 10000, spentCents: 0 });
    expect(groupSum([line, { ...extra, selected: true }], 10000, see)).toEqual({ soldCents: 10000, spentCents: 80000 });
  });
  it("nothing in it — $0", () => {
    expect(groupSum([], 0, see)).toEqual({ soldCents: 0, spentCents: 0 });
  });
});
