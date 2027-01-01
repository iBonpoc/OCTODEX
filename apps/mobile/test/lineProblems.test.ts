import { lineMarks, noPriceMark } from "../src/features/estimateDoc";
/**
 * #4403: which lines of the editor are marked and counted — the chip, the banners and the «next» step read this one rule.
 * «Нет цены» = a line the client sees at $0 whose price was forgotten (#5571; which ones — expensePlain5571.test.ts); «Нет себестоимости» = a line with no cost, only for who sees costs;
 * quantity 0 is not a problem (the line never reaches the client).
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "../src/data/types";
import { docProblems, marksBeside, nextProblem, lineProblems, problemQueue, type LineProblem } from "../src/features/estimate/lineProblems";

const line = (id: string, x: Partial<CustomLine> = {}) => ({ id, group: "material", name: id, quantity: "10", unit: "ft", unitPriceCents: 500, unitCostCents: 300, ...x }) as CustomLine;
const doc = (...options: CustomLine[][]) => ({ options: options.map((lines, i) => ({ id: `o${i}`, name: "", lines })) }) as unknown as EstimateDoc;
const own = { costsVisible: true };
/** no price, and it was forgotten (#5571) */
const np = { unitPriceCents: 0, source: noPriceMark() };

describe("unit:lineProblems — the lines marked in the editor (#4403)", () => {
  it("a priced line with a cost has no problem", () => expect(lineProblems(line("a"), own)).toEqual([]));
  it("$0 price → noPrice; no cost → noCost; both → both", () => {
    expect(lineProblems(line("a", { ...np }), own)).toEqual(["noPrice"]);
    expect(lineProblems(line("b", { unitCostCents: undefined }), own)).toEqual(["noCost"]);
    expect(lineProblems(line("c", { ...np, unitCostCents: undefined }), own)).toEqual(["noPrice", "noCost"]);
  });
  it("quantity 0 is not a problem: no mark, not counted", () => {
    expect(lineProblems(line("z", { quantity: "0", unitPriceCents: 0, unitCostCents: undefined }), own)).toEqual([]);
  });
  it("a line hidden from the client is not «без цены»", () => {
    expect(lineProblems(line("h", { ...np, clientVisible: false }), own)).toEqual([]);
  });
  it("who does not see costs (the technician) or the client screen: no «нет себестоимости»", () => {
    expect(lineProblems(line("t", { unitCostCents: undefined }), { costsVisible: false })).toEqual([]);
    expect(lineProblems(line("t", { unitCostCents: undefined }), { costsVisible: true, clientScreen: true })).toEqual([]);
    expect(lineProblems(line("p", { ...np }), { costsVisible: false })).toEqual(["noPrice"]);
  });
  it("#5146: an add-on the client has not taken has a cost to fill too — every line says its profit", () => {
    expect(lineProblems(line("o", { unitCostCents: undefined, optional: true, selected: false }), own)).toEqual(["noCost"]);
  });
  it("a discount row (a price below zero) asks for no cost — the engine counts it as $0 (#5156)", () => expect(lineProblems(line("d", { unitPriceCents: -500, unitCostCents: undefined }), own)).toEqual([]));
  it("$0 written as the cost is a cost, not «нет себестоимости»", () => expect(lineProblems(line("f", { unitCostCents: 0 }), own)).toEqual([]));
  it("docProblems: every option, in the order of the document, with the option's place", () => {
    const d = doc([line("a"), line("b", { ...np })], [line("c", { unitCostCents: undefined }), line("d", { ...np })]);
    const r = docProblems(d, own);
    expect(r.noPrice).toEqual([{ lineId: "b", optionId: "o0", optionIndex: 0 }, { lineId: "d", optionId: "o1", optionIndex: 1 }]);
    expect(r.noCost.map((x) => x.lineId)).toEqual(["c"]);
  });
  it("#5146 problemQueue: the lines with no price first (they stop the send), then no cost only; a line with neither stands once", () => {
    const d = doc([line("a", { unitCostCents: undefined }), line("b", { ...np, unitCostCents: undefined }), line("c"), line("d", { ...np })]);
    expect(problemQueue(docProblems(d, own)).map((x) => [x.lineId, x.kind])).toEqual([["b", "noPrice"], ["d", "noPrice"], ["a", "noCost"]]);
    expect(problemQueue(docProblems(d, { costsVisible: false })).map((x) => x.lineId)).toEqual(["b", "d"]);
  });
  it("nextProblem: the next after the last shown — a fixed line does not make the step skip the next one (crm-review)", () => {
    const st = (id: string, kind: LineProblem = "noPrice") => ({ lineId: id, optionId: "o0", optionIndex: 0, kind });
    const order = ["a", "b", "c", "d"];
    expect(nextProblem([], null, order)).toBeNull();
    expect(nextProblem([st("a"), st("b"), st("c")], null, order)).toEqual(st("a"));
    // A shown and fixed: the queue is [B, C] — the next is B (by place it was C)
    expect(nextProblem([st("b"), st("c")], st("a"), order)).toEqual(st("b"));
    expect(nextProblem([st("a"), st("b"), st("c")], st("b"), order)).toEqual(st("c"));
    // after the last unpriced line — the first with no cost, though it stands above in the document
    expect(nextProblem([st("c"), st("a", "noCost")], st("c"), order)).toEqual(st("a", "noCost"));
    // the last shown: round to the first
    expect(nextProblem([st("b"), st("a", "noCost")], st("a", "noCost"), order)).toEqual(st("b"));
    // the shown line was deleted (not in the document): from the first
    expect(nextProblem([st("b")], st("zz"), order)).toEqual(st("b"));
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
