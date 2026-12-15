/**
 * #4403: which lines of the editor are marked and counted — the chip, the banners and the «next» step read this one rule.
 * «Без цены» = a line the client sees priced $0; «Нет себестоимости» = a counted line with no cost, only for who sees costs;
 * quantity 0 is not a problem (the line never reaches the client).
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "../src/data/types";
import { docProblems, lineProblems } from "../src/features/estimate/lineProblems";

const line = (id: string, x: Partial<CustomLine> = {}) => ({ id, group: "material", name: id, quantity: "10", unit: "ft", unitPriceCents: 500, unitCostCents: 300, ...x }) as CustomLine;
const doc = (...options: CustomLine[][]) => ({ options: options.map((lines, i) => ({ id: `o${i}`, name: "", lines })) }) as unknown as EstimateDoc;
const own = { costsVisible: true };

describe("unit:lineProblems — the lines marked in the editor (#4403)", () => {
  it("a priced line with a cost has no problem", () => expect(lineProblems(line("a"), own)).toEqual([]));
  it("$0 price → noPrice; no cost → noCost; both → both", () => {
    expect(lineProblems(line("a", { unitPriceCents: 0 }), own)).toEqual(["noPrice"]);
    expect(lineProblems(line("b", { unitCostCents: undefined }), own)).toEqual(["noCost"]);
    expect(lineProblems(line("c", { unitPriceCents: 0, unitCostCents: undefined }), own)).toEqual(["noPrice", "noCost"]);
  });
  it("quantity 0 is not a problem: no mark, not counted", () => {
    expect(lineProblems(line("z", { quantity: "0", unitPriceCents: 0, unitCostCents: undefined }), own)).toEqual([]);
  });
  it("a line hidden from the client is not «без цены»", () => {
    expect(lineProblems(line("h", { unitPriceCents: 0, clientVisible: false }), own)).toEqual([]);
  });
  it("who does not see costs (the technician) or the client screen: no «нет себестоимости»", () => {
    expect(lineProblems(line("t", { unitCostCents: undefined }), { costsVisible: false })).toEqual([]);
    expect(lineProblems(line("t", { unitCostCents: undefined }), { costsVisible: true, clientScreen: true })).toEqual([]);
    expect(lineProblems(line("p", { unitPriceCents: 0 }), { costsVisible: false })).toEqual(["noPrice"]);
  });
  it("an add-on the client has not taken has no cost problem", () => {
    expect(lineProblems(line("o", { unitCostCents: undefined, optional: true, selected: false }), own)).toEqual([]);
    expect(lineProblems(line("o", { unitCostCents: undefined, optional: true, selected: true }), own)).toEqual(["noCost"]);
  });
  it("docProblems: every option, in the order of the document, with the option's place", () => {
    const d = doc([line("a"), line("b", { unitPriceCents: 0 })], [line("c", { unitCostCents: undefined }), line("d", { unitPriceCents: 0 })]);
    const r = docProblems(d, own);
    expect(r.noPrice).toEqual([{ lineId: "b", optionId: "o0", optionIndex: 0 }, { lineId: "d", optionId: "o1", optionIndex: 1 }]);
    expect(r.noCost.map((x) => x.lineId)).toEqual(["c"]);
  });
});
