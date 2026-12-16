import { lineMarks } from "../src/features/estimateDoc";
/**
 * #4403: which lines of the editor are marked and counted — the chip, the banners and the «next» step read this one rule.
 * «Без цены» = a line the client sees priced $0; «Нет себестоимости» = a counted line with no cost, only for who sees costs;
 * quantity 0 is not a problem (the line never reaches the client).
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "../src/data/types";
import { docProblems, marksBeside, nextProblem, lineProblems } from "../src/features/estimate/lineProblems";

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
  it("nextProblem: by id in the document order — a fixed line does not make the step skip the next one (crm-review)", () => {
    const pl = (id: string) => ({ lineId: id, optionId: "o0", optionIndex: 0 });
    const order = ["a", "b", "c", "d"];
    expect(nextProblem([], null, order)).toBeNull();
    expect(nextProblem([pl("a"), pl("b"), pl("c")], null, order)).toEqual({ line: pl("a"), place: 1 });
    // A shown and fixed: the list is [B, C] — the next is B (by place it was C), «1 из 2»
    expect(nextProblem([pl("b"), pl("c")], "a", order)).toEqual({ line: pl("b"), place: 1 });
    // B shown, not fixed: the next is C, «2 из 3»
    expect(nextProblem([pl("a"), pl("b"), pl("c")], "b", order)).toEqual({ line: pl("c"), place: 3 });
    // the last shown: round to the first
    expect(nextProblem([pl("a"), pl("c")], "c", order)).toEqual({ line: pl("a"), place: 1 });
    // the shown line was deleted (not in the document): from the first
    expect(nextProblem([pl("b")], "zz", order)).toEqual({ line: pl("b"), place: 1 });
  });
  it("#4415: a line from a measurement at $0 — «Без цены» once (the row's chip), the module's other marks stay", () => {
    const fromModule = line("m", { unitPriceCents: 0, source: { module: "gutters", key: "k.outlet", noPrice: true } });
    const marks = lineMarks(fromModule);
    expect(marks).toEqual(["module", "noPrice"]);
    const probs = lineProblems(fromModule, own);
    expect(probs).toContain("noPrice");
    const shown = [...marksBeside(marks, probs), ...probs.filter((k) => k === "noPrice")];
    expect(shown.filter((m) => m === "noPrice")).toHaveLength(1);
    expect(marksBeside(marks, probs)).toEqual(["module"]);
    // a hidden line has no row chip: the module's «Без цены» stays — the word is not lost
    const hidden = line("h", { unitPriceCents: 0, clientVisible: false, source: { module: "gutters", key: "k.outlet", noPrice: true } });
    expect(marksBeside(lineMarks(hidden), lineProblems(hidden, own))).toEqual(["module", "noPrice"]);
  });
});
