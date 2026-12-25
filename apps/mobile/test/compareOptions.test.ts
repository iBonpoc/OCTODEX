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
    expect(d.changed.map((x) => [x.name, !!x.qty, !!x.price])).toEqual([["Downspout", true, false]]);
    expect(includedNames(good)).toEqual(["Downspout", "Reseal corners"]);
  });
  it("a changed price is said, the same line is not", () => {
    const dear = { ...good, id: "x", lines: [line("x1", "Downspout", "3", 9500), good.lines[1]!] };
    expect(compareOptions(good, dear).changed.map((x) => !!x.price)).toEqual([true]);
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
  it("a dearer namesake is never switched on for the client", () => {
    const steel = { ...better, lines: [line("b4", "Leaf guard · Steel", "1", 120000, { optional: true }), line("b5", "Leaf guard", "1", 30000, { optional: true })] };
    expect(addonsOn(["g3"], good, steel)).toEqual([]);
  });
  it("quantity and price changed — both are said", () => {
    const both = { ...good, id: "y", lines: [line("y1", "Downspout", "4", 9500), good.lines[1]!] };
    expect(compareOptions(good, both).changed.map((x) => [!!x.qty, !!x.price])).toEqual([[true, true]]);
  });
  it("an add-on only one variant has stays picked there and back", () => {
    const solo = { ...good, lines: [...good.lines, line("g9", "Heat cable", "1", 5000, { optional: true })] };
    const there = carryAddons(["g9"], solo, better);
    expect(addonsOn(there, better, solo)).toContain("g9");
  });
  it("only the signed variant's ids are signed", () => {
    expect(ownAddons(better, carryAddons(["g3"], good, better))).toEqual(["b3"]);
  });
});
