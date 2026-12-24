import { describe, expect, it } from "vitest";
import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import { addonsOn, carryAddons, compareOptions, includedNames, ownAddons } from "@/features/estimate/compareOptions";
import { optionTotals, withAddons } from "@/features/estimateDoc";
import { newDoc } from "@/features/estimateDoc";

const line = (id: string, name: string, quantity: string, unitPriceCents: number, more: Partial<CustomLine> = {}): CustomLine =>
  ({ id, name, quantity, unit: "ea", unitPriceCents, kind: "material", taxable: false, ...more }) as CustomLine;
const good: CustomOption = { id: "g", name: "Good", lines: [line("g1", "Downspout", "3", 8500), line("g2", "Reseal corners", "1", 5000), line("g3", "Leaf guard", "1", 10000, { optional: true })] };
const better: CustomOption = { id: "b", name: "Better", lines: [line("b1", "Downspout", "4", 8500), line("b2", "Splash blocks", "4", 2000), line("b3", "Leaf guard", "1", 10000, { optional: true })] };

describe("#5146 Б1: what a variant has against the first", () => {
  it("added, not included, changed — add-ons are not in the lists", () => {
    const d = compareOptions(good, better);
    expect(d.added).toEqual(["Splash blocks"]);
    expect(d.removed).toEqual(["Reseal corners"]);
    expect(d.changed.map((x) => [x.kind, x.name])).toEqual([["qty", "Downspout"]]);
    expect(includedNames(good)).toEqual(["Downspout", "Reseal corners"]);
  });
  it("a changed price is said, the same line is not", () => {
    const dear = { ...good, id: "x", lines: [line("x1", "Downspout", "3", 9500), good.lines[1]!] };
    expect(compareOptions(good, dear).changed.map((x) => x.kind)).toEqual(["price"]);
    expect(compareOptions(good, good)).toEqual({ added: [], removed: [], changed: [] });
  });
});

describe("#5146 Б1: a chosen add-on goes with the client to the other variant", () => {
  const doc = { ...newDoc(0), options: [good, better] };
  const total = (o: CustomOption, ids: string[]) => optionTotals(doc, withAddons(o, ids)).total;
  it("chosen in Good — chosen in Better, and the total counts it", () => {
    expect(total(better, ["g3"])).toBe(42000); // before: the other variant's id counts nothing
    expect(addonsOn(["g3"], good, better)).toEqual(["b3"]);
    expect(total(better, addonsOn(["g3"], good, better))).toBe(52000);
  });
  it("taken off in Better — off in Good too", () => {
    const there = carryAddons(["g3"], good, better);
    const off = there.filter((id) => id !== "b3");
    expect(addonsOn(off, better, good)).toEqual([]);
  });
  it("only the signed variant's ids are signed", () => {
    expect(ownAddons(better, carryAddons(["g3"], good, better))).toEqual(["b3"]);
  });
});
