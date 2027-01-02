/**
 * «Только для вас» under the estimate's totals (#5146 А1, founder 23.12: «сколько у меня наценка… по каждому разделу. Себестоимость,
 * прибыль»): the engine's figures (`optionProfit`, #5156) — the whole estimate and each section; «по N из M» while some lines have no
 * price or cost. Only for who sees costs, never on «Как увидит клиент».
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, computeCustomOption, type CustomLine, type CustomOption, type CustomSettings } from "@octo/estimating-engine";
import { profitValue } from "@/features/estimate/lineProfitWords";
import { ownProfit } from "@/features/estimate/ownProfit";
import { hiddenSpend } from "@/features/estimateRows";
import { autoGroups } from "@/features/sectionLayout";

const L = (id: string, cents: number, over: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: cents, ...over });
const S = (over: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" }, ...over });
const O = (lines: CustomLine[], sections?: CustomOption["sections"]): CustomOption => ({ id: "o", name: "Good", lines, ...(sections ? { sections } : {}) });
const title = (s: { title?: string }) => s.title ?? "?";
const of = (option: CustomOption, settings = S(), show = true) => ownProfit({ option, settings, show, title, loose: "Без раздела" });
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

describe("«Только для вас»: whose it is", () => {
  const o = O([L("a", 10000, { unitCostCents: 6000 })]);
  it("not for who does not see costs, nor on «Как увидит клиент» (`show` false)", () => {
    expect(of(o)).not.toBeNull();
    expect(of(o, S(), false)).toBeNull();
  });
  it("nothing typed yet: no «$0 cost, $0 profit»", () => {
    expect(of(O([]))).toBeNull();
    expect(of(O([L("a", 0, { name: "" })]))).toBeNull();
    expect(of(O([L("a", 0)]))).toBeNull();
  });
});

describe("revenue − cost = profit (#5516, founder 30.12)", () => {
  it("С1: $1,842 of revenue, $956 of cost → «$886.00 (48%)»", () => {
    const x = of(O([
      L("g", 65000, { group: "material", unitCostCents: 39000 }), L("d", 19200, { group: "material", unitCostCents: 11600 }), L("i", 100000, { group: "labor", unitCostCents: 0 }),
      L("w", 0, { name: "Wages", unitCostCents: 30000, clientVisible: false }), L("ad", 0, { name: "Ads", unitCostCents: 10000, clientVisible: false }), L("n", 0, { name: "Tools", unitCostCents: 5000, clientVisible: false }),
    ]))!;
    expect(x.whole).toMatchObject({ revenueCents: 184200, costCents: 95600, profitCents: 88600, pct: "48", missing: [] });
    expect(x.result).toBe("profit");
    expect(x.sections).toEqual([{ id: "", title: null, costCents: 95600 }]); // no sections: one row, no made-up name
    expect(profitValue({ profit: x.whole.profitCents, pct: x.whole.pct }, money)).toBe("$886.00 (48%)");
  });
  it("after the discount and without the client's tax: the estimate's own net, cost and margin", () => {
    const o = O([L("a", 100000, { unitCostCents: 60000 }), L("b", 50000, { unitCostCents: 20000 })]);
    const s = S({ discount: { kind: "pct", value: "0.1" }, tax: { enabled: true, rateBps: 1025, groups: { service: true, labor: true, material: true } } });
    const x = of(o, s)!.whole, totals = computeCustomOption(o, s);
    expect([x.revenueCents, x.costCents, x.profitCents]).toEqual([totals.net, totals.cost, totals.margin]);
    expect(x).toMatchObject({ revenueCents: 135000, profitCents: 55000, pct: "41" });
  });
  it("a line without a cost: its price is in the revenue, no percent, how many and which", () => {
    const x = of(O([L("a", 10000, { unitCostCents: 6000 }), L("b", 5000), L("c", 0, { unitCostCents: 100 })]))!;
    expect(x.whole).toMatchObject({ revenueCents: 15000, costCents: 6100, profitCents: 8900, pct: null, missing: ["b"] });
    expect(x.result).toBe("profit");
  });
  it("no cost written at all: «none» — the profit is not the whole revenue", () => {
    const x = of(O([L("a", 10000), L("b", 5000)]))!;
    expect([x.result, x.whole.missing]).toEqual(["none", ["a", "b"]]);
  });
  it("a loss: the sum and the percent with a minus", () => {
    const x = of(O([L("a", 184200, { unitCostCents: 195600 })]))!;
    expect(x.result).toBe("loss");
    expect(profitValue({ profit: x.whole.profitCents, pct: x.whole.pct }, money)).toBe("−$114.00 (−6%)");
  });
  it("expenses only (a cost, no price): «Расходы», not a loss (founder 26.12); in a section — its cost", () => {
    const spend = [L("w", 0, { unitCostCents: 80000, sectionId: "h" }), L("ad", 0, { unitCostCents: 25000, sectionId: "h", clientVisible: false })];
    expect(of(O(spend))!).toMatchObject({ result: "spend", whole: { costCents: 105000 } });
    const x = of(O([L("a", 183593, { unitCostCents: 70433 }), ...spend], [{ id: "h", title: "Hidden" }]))!;
    expect(x.sections).toEqual([{ id: "h", title: "Hidden", costCents: 105000 }, { id: "", title: "Без раздела", costCents: 70433 }]);
    expect(x.whole).toMatchObject({ profitCents: 8160, pct: "4" });
  });
  it("a cost typed before the name counts at once; a line that waits for the client's choice (#5314) is no expense", () => {
    const a = L("a", 100000, { unitCostCents: 40000 });
    expect(of(O([a, L("n", 0, { name: "", unitCostCents: 5000 })]))!).toMatchObject({ whole: { profitCents: 55000 }, sections: [{ costCents: 45000 }] });
    const open = { ...L("o", 0, { unitCostCents: 80000 }), source: { open: ["style"] } } as unknown as CustomLine;
    expect(of(O([a, open]))!.whole).toMatchObject({ profitCents: 60000, missing: ["o"] });
  });
});

describe("by sections", () => {
  const sections = [{ id: "s1", title: "Gutters" }, { id: "s1a", title: "Back", parentId: "s1" }, { id: "s2", title: "Cleaning" }];
  const o = O(
    [
      L("a", 10000, { unitCostCents: 6000, sectionId: "s1" }),
      L("b", 4000, { unitCostCents: 1000, sectionId: "s1a" }),
      L("c", 5000, { sectionId: "s2" }),
      L("d", 2000, { unitCostCents: 2500 }),
    ],
    sections,
  );
  const rows = (x: ReturnType<typeof of>) => x!.sections.map((r) => [r.title, r.costCents]);
  it("each of his sections by its name, in the estimate's order, $0 too; a subsection is inside its section; lines of no section — last (#5571)", () => {
    expect(rows(of(o))).toEqual([["Gutters", 7000], ["Cleaning", 0], ["Без раздела", 2500]]);
  });
  it("an empty section is there with $0; lines in a section only — no «Без раздела»", () => {
    expect(rows(of(O([L("a", 10000, { unitCostCents: 6000, sectionId: "s1" })], [{ id: "s1", title: "Услуги" }, { id: "s3", title: "Empty" }])))).toEqual([["Услуги", 6000], ["Empty", 0]]);
  });
  it("the rows add up to the whole cost, to the cent — with a discount, a discount row, a fraction", () => {
    const x = of(O([...o.lines, L("off", -333, { sectionId: "s2" }), L("f", 999, { quantity: "1.333", unitCostCents: 777, sectionId: "s2" })], sections), S({ discount: { kind: "pct", value: "0.07" } }))!;
    expect(x.sections.reduce((n, r) => n + r.costCents, 0)).toBe(x.whole.costCents);
    expect(x.whole.missing).toEqual(["c"]);
  });
  it("a line whose section is gone counts as of no section", () => {
    expect(rows(of(O([L("a", 10000, { unitCostCents: 6000, sectionId: "s1" }), L("z", 100, { unitCostCents: 50, sectionId: "gone" })], [{ id: "s1", title: "G" }])))).toEqual([["G", 6000], ["Без раздела", 50]]);
  });
  it("an estimate shown in groups by kind (`autoGroups`): the same whole, each group its own", () => {
    const plain = O([L("a", 10000, { group: "material", unitCostCents: 6000 }), L("b", 5000, { group: "labor", unitCostCents: 1000 })]);
    const x = ownProfit({ option: autoGroups(plain)!, settings: S(), show: true, title: (s) => s.kind ?? "?", loose: "" })!;
    expect(x.whole).toEqual(of(plain)!.whole);
    expect(rows(x)).toEqual([["material", 6000], ["labor", 1000]]);
  });
  it("an add-on not taken is out of the figures, and it is said", () => {
    const x = of(O([L("a", 10000, { unitCostCents: 6000 }), L("b", 5000, { unitCostCents: 100, optional: true })]))!;
    expect([x.whole.revenueCents, x.addOns]).toEqual([10000, true]);
    expect(of(O([L("a", 10000, { unitCostCents: 6000 }), L("b", 5000, { unitCostCents: 100, optional: true, selected: true })]))!.addOns).toBe(false);
  });
});
