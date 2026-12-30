/**
 * «Только для вас» under the estimate's totals (#5146 А1, founder 23.12: «сколько у меня наценка… по каждому разделу. Себестоимость,
 * прибыль»): the engine's figures (`optionProfit`, #5156) — the whole estimate and each section; «по N из M» while some lines have no
 * price or cost. Only for who sees costs, never on «Как увидит клиент».
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, computeCustomOption, type CustomLine, type CustomOption, type CustomSettings } from "@octo/estimating-engine";
import { profitValue } from "@/features/estimate/lineProfitWords";
import { ownPartFacts, ownProfit } from "@/features/estimate/ownProfit";
import { hiddenSpend } from "@/features/estimateRows";
import { autoGroups } from "@/features/sectionLayout";
import { tFor } from "@/i18n/translate";

const L = (id: string, cents: number, over: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: cents, ...over });
const S = (over: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" }, ...over });
const O = (lines: CustomLine[], sections?: CustomOption["sections"]): CustomOption => ({ id: "o", name: "Good", lines, ...(sections ? { sections } : {}) });
const title = (s: { title?: string }) => s.title ?? "?";
const of = (option: CustomOption, settings = S(), show = true) => ownProfit({ option, settings, show, title, loose: "Без раздела" });
const t = tFor("ru");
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
  it("С1: $1,842 of revenue, $956 of cost → «$886.00 (48%)»; the materials in one sum, the rest line by line", () => {
    const x = of(O([
      L("g", 65000, { group: "material", unitCostCents: 39000 }), L("d", 19200, { group: "material", unitCostCents: 11600 }), L("i", 100000, { group: "labor", unitCostCents: 0 }),
      L("w", 0, { name: "Wages", unitCostCents: 30000, clientVisible: false }), L("ad", 0, { name: "Ads", unitCostCents: 10000, clientVisible: false }), L("n", 0, { name: "Tools", unitCostCents: 5000, clientVisible: false }),
    ]))!;
    expect(x.whole).toMatchObject({ revenueCents: 184200, costCents: 95600, profitCents: 88600, pct: "48", missing: [] });
    expect([x.result, x.materialCents]).toEqual(["profit", 50600]);
    expect(x.costs).toEqual([{ id: "w", name: "Wages", costCents: 30000 }, { id: "ad", name: "Ads", costCents: 10000 }, { id: "n", name: "Tools", costCents: 5000 }]);
    expect(x.materialCents + x.costs.reduce((n, c) => n + c.costCents, 0)).toBe(x.whole.costCents);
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
  it("expenses only (a cost, no price): «Расходы», not a loss — for the whole and for a section (founder 26.12)", () => {
    const spend = [L("w", 0, { unitCostCents: 80000, sectionId: "h" }), L("ad", 0, { unitCostCents: 25000, sectionId: "h", clientVisible: false })];
    expect(of(O(spend))!).toMatchObject({ result: "spend", whole: { costCents: 105000 } });
    const x = of(O([L("a", 183593, { unitCostCents: 70433 }), ...spend], [{ id: "h", title: "Hidden" }]))!;
    expect(ownPartFacts(x.sections[0]!.part, t, money)).toEqual({ facts: ["Расходы $1050.00"], loss: false });
    expect(x.whole).toMatchObject({ profitCents: 8160, pct: "4" });
  });
  it("a section of an expense and a discount row: both said, no loss", () => {
    const x = of(O([L("a", 10000, { unitCostCents: 6000 }), L("w", 0, { unitCostCents: 80000, sectionId: "h" }), L("d", -5000, { sectionId: "h" })], [{ id: "h", title: "H" }]))!;
    expect(ownPartFacts(x.sections[0]!.part, t, money)).toEqual({ facts: ["Расходы $800.00", "Скидка $50.00"], loss: false });
  });
  it("a cost typed before the name counts at once; a line that waits for the client's choice (#5314) is no expense", () => {
    const a = L("a", 100000, { unitCostCents: 40000 });
    expect(of(O([a, L("n", 0, { name: "", unitCostCents: 5000 })]))!).toMatchObject({ whole: { profitCents: 55000 }, costs: [{ id: "a" }, { id: "n", name: "" }] });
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
  it("the top sections in their order and «Без раздела»; a subsection is inside its section; together — the whole estimate (its line with no cost aside)", () => {
    const x = of(o)!;
    expect(x.sections.map((r) => r.title)).toEqual(["Gutters", "Cleaning", "Без раздела"]);
    expect(x.sections.map((r) => r.part.profitCents)).toEqual([7000, 0, -500]);
    expect(x.sections.reduce((n, r) => n + r.part.profitCents, 0)).toBe(x.whole.profitCents - 5000);
  });
  it("the facts of a section: profit with its share, cost; partly known — «по N из M»; not known — what is missing; a loss", () => {
    const [g, c, d] = of(o)!.sections;
    expect(ownPartFacts(g!.part, t, money)).toEqual({ facts: ["Прибыль $70.00 (50%)", "себестоимость $70.00"], loss: false });
    expect(ownPartFacts(c!.part, t, money)).toEqual({ facts: ["Нет себестоимости"], loss: false });
    expect(ownPartFacts(d!.part, t, money)).toEqual({ facts: ["Убыток −$5.00 (−25%)", "себестоимость $25.00"], loss: true });
    expect(ownPartFacts({ ...g!.part, known: 1, counted: 2 }, t, money).facts).toEqual(["Прибыль $70.00", "себестоимость $70.00", "по 1 из 2"]);
  });
  it("a discount of the estimate and a discount row: the costs of the sections still add up to the whole, to the cent", () => {
    const x = of(O([...o.lines, L("off", -333, { sectionId: "s2" })], sections), S({ discount: { kind: "pct", value: "0.07" } }))!;
    const sum = (k: "profitCents" | "costCents") => x.sections.reduce((n, r) => n + r.part[k], 0);
    expect(sum("costCents")).toBe(x.whole.costCents);
    expect(x.whole.missing).toEqual(["c"]);
  });
  it("a discount row beside a line with no cost: the section says the discount, never a loss", () => {
    const x = of(O([L("a", 100000, { unitCostCents: 60000, sectionId: "s1" }), L("c", 10000, { sectionId: "s2" }), L("off", -2000, { sectionId: "s2" })], sections))!;
    expect(ownPartFacts(x.sections[1]!.part, t, money)).toEqual({ facts: ["Скидка $20.00", "по 1 из 2"], loss: false });
  });
  it("an estimate shown in groups by kind (`autoGroups`): the same whole, each kind its own", () => {
    const plain = O([L("a", 10000, { group: "material", unitCostCents: 6000 }), L("b", 5000, { group: "labor", unitCostCents: 1000 })]);
    const x = ownProfit({ option: autoGroups(plain)!, settings: S(), show: true, title: (s) => s.kind ?? "?", loose: "" })!;
    expect(x.whole).toEqual(of(plain)!.whole);
    expect(x.sections.map((r) => [r.title, r.part.profitCents])).toEqual([["material", 4000], ["labor", 4000]]);
  });
  it("an add-on not taken is out of the figures, and it is said", () => {
    const x = of(O([L("a", 10000, { unitCostCents: 6000 }), L("b", 5000, { unitCostCents: 100, optional: true })]))!;
    expect([x.whole.revenueCents, x.addOns]).toEqual([10000, true]);
    expect(of(O([L("a", 10000, { unitCostCents: 6000 }), L("b", 5000, { unitCostCents: 100, optional: true, selected: true })]))!.addOns).toBe(false);
  });
  it("no sections, or one that holds everything: no list — it would repeat the whole", () => {
    expect(of(O([L("a", 10000, { unitCostCents: 6000 })]))!.sections).toEqual([]);
    expect(of(O([L("a", 10000, { unitCostCents: 6000, sectionId: "s1" })], [{ id: "s1", title: "Gutters" }]))!.sections).toEqual([]);
  });
  it("an empty section is not listed", () => {
    expect(of(O(o.lines, [...sections, { id: "s3", title: "Empty" }]))!.sections.map((r) => r.title)).not.toContain("Empty");
  });
});

describe("«расход» of a line with a cost and no price (founder 26.12)", () => {
  const w = L("w", 0, { unitCostCents: 80000 });
  const see = { costsVisible: true, clientScreen: false };
  it("the client sees the line or not — the same; not for who sees no costs, nor on «Экран для клиента»", () => {
    expect([hiddenSpend(w, see), hiddenSpend({ ...w, clientVisible: false }, see)]).toEqual([80000, 80000]);
    expect([hiddenSpend(w, { ...see, costsVisible: false }), hiddenSpend(w, { ...see, clientScreen: true })]).toEqual([null, null]);
  });
  it("no word: a price is there, no cost, a cost of $0, the client's choice waited for", () => {
    const open = { ...w, source: { open: ["style"] } } as unknown as CustomLine;
    expect([L("a", 100, { unitCostCents: 50 }), L("b", 0), L("c", 0, { unitCostCents: 0 }), open].map((l) => hiddenSpend(l, see))).toEqual([null, null, null, null]);
  });
});
