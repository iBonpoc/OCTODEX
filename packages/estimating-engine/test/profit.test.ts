/**
 * #5147 / #5146: profit, margin and markup of an option and of its sections — only from the lines that can be counted
 * («посчитано known из counted»), after the discount, without tax. Test prices.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, computeCustomOption, type CustomLine, type CustomOption, type CustomSettings } from "../src/custom.js";
import { costUnknown, lineFigures, optionProfit, priceGap, wholePct, type OptionProfit } from "../src/profit.js";

const line = (x: Partial<CustomLine> & { id: string }): CustomLine => ({ name: x.id, group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000, ...x });
const settings = (x: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" }, ...x });
const option = (lines: CustomLine[], sections?: CustomOption["sections"]): CustomOption => ({ id: "o", name: "A", lines, ...(sections ? { sections } : {}) });
const pct = (value: string): CustomSettings["discount"] => ({ kind: "pct", value });
const fixed = (cents: number): CustomSettings["discount"] => ({ kind: "fixed", cents });

/** the top sections + «без раздела» = the whole option, to the cent and to the line */
const expectSums = (r: OptionProfit, tops: string[]) => {
  for (const k of ["netCents", "costCents", "profitCents", "known", "counted"] as const) {
    expect(tops.reduce((s, id) => s + r.bySection[id]![k], r.unsectioned[k]), k).toBe(r.total[k]);
  }
};

describe("optionProfit: only the lines with a known cost, after the discount", () => {
  it("$100 (cost $60) + $50 (cost unknown), 10% off → $90, profit $30, margin 33.3%, markup 50.0%, 1 of 2", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "b", unitPriceCents: 5000 })]);
    expect(optionProfit(o, settings({ discount: pct("0.1") })).total).toEqual({
      netCents: 9000, costCents: 6000, profitCents: 3000, marginPct: "33.3", markupPct: "50.0", known: 1, counted: 2,
    });
  });
  it("every cost known → the same profit and margin as the estimate's totals", () => {
    const o = option([
      line({ id: "a", quantity: "2.5", unitPriceCents: 2040, unitCostCents: 1300 }),
      line({ id: "b", unitPriceCents: 3333, unitCostCents: 1111 }),
      line({ id: "c", quantity: "3", unitPriceCents: 777, unitCostCents: 0 }),
    ]);
    for (const discount of [null, pct("0.0333"), fixed(1001)]) {
      const s = settings({ discount });
      const t = computeCustomOption(o, s);
      const r = optionProfit(o, s).total;
      expect([r.netCents, r.costCents, r.profitCents, r.marginPct]).toEqual([t.net, t.cost, t.margin, t.marginPct]);
      expect([r.known, r.counted]).toEqual([3, 3]);
    }
  });
  it("a loss: negative profit, margin and markup", () => {
    const r = optionProfit(option([line({ id: "a", unitCostCents: 12500 })]), settings()).total;
    expect([r.profitCents, r.marginPct, r.markupPct]).toEqual([-2500, "-25.0", "-20.0"]);
  });
  it("the tax never changes the profit", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 })]);
    const tax = { ...DEFAULT_TAX, enabled: true, rateBps: 1025 };
    expect(optionProfit(o, settings({ tax }))).toEqual(optionProfit(o, settings()));
  });
  it("an add-on counts only when chosen", () => {
    const addon = line({ id: "x", unitPriceCents: 5000, unitCostCents: 1000, optional: true });
    const a = line({ id: "a", unitCostCents: 6000 });
    expect(optionProfit(option([a, addon]), settings()).total).toMatchObject({ profitCents: 4000, known: 1, counted: 1 });
    expect(optionProfit(option([a, { ...addon, selected: true }]), settings()).total).toMatchObject({ profitCents: 8000, known: 2, counted: 2 });
  });
  it("a blank row and a line with quantity 0 are not counted at all", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "z", quantity: "0" }), line({ id: "z4", quantity: "0.00001" }), line({ id: "b", name: " ", unitPriceCents: 0 })]);
    expect(optionProfit(o, settings()).total).toMatchObject({ profitCents: 4000, known: 1, counted: 1 });
  });
  it("cost $0 is known: margin 100%, markup — none (nothing to divide by)", () => {
    const r = optionProfit(option([line({ id: "a", unitCostCents: 0 })]), settings()).total;
    expect(r).toEqual({ netCents: 10000, costCents: 0, profitCents: 10000, marginPct: "100.0", markupPct: null, known: 1, counted: 1 });
  });
  it("the whole estimate discounted to $0: no margin %, the loss stays", () => {
    const r = optionProfit(option([line({ id: "a", unitCostCents: 6000 })]), settings({ discount: fixed(99999) })).total;
    expect([r.netCents, r.profitCents, r.marginPct, r.markupPct]).toEqual([0, -6000, null, "-100.0"]);
  });
  it("nothing to count: zeros and no percent", () => {
    const zero = { netCents: 0, costCents: 0, profitCents: 0, marginPct: null, markupPct: null, known: 0, counted: 0 };
    expect(optionProfit(option([]), settings({ discount: fixed(500) }))).toMatchObject({ total: zero, bySection: {}, unsectioned: zero });
  });
});

describe("optionProfit: lines without a price, with a minus, being typed", () => {
  it("a cost with no price counts at once, the client sees the line or not (founder 26.12)", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "b", unitPriceCents: 0, unitCostCents: 5000 })]);
    expect(optionProfit(o, settings()).total).toMatchObject({ costCents: 11000, profitCents: -1000, known: 2, counted: 2 });
    const hidden = { ...o, lines: o.lines.map((l) => (l.id === "b" ? { ...l, clientVisible: false as const } : l)) };
    expect(optionProfit(hidden, settings())).toEqual(optionProfit(o, settings()));
  });
  it("the founder's estimate: $1,835.93, materials $704.33, salaries $800, ads $250, wear $75 — profit $6.60, 0.4%", () => {
    const e = (id: string, unitCostCents: number) => line({ id, unitPriceCents: 0, unitCostCents, sectionId: "h" });
    const o = option([line({ id: "m", unitPriceCents: 183593, unitCostCents: 70433 }), e("s", 80000), e("r", 25000), e("w", 7500)], [{ id: "h" }]);
    const r = optionProfit(o, settings());
    expect(r.total).toEqual({ netCents: 183593, costCents: 182933, profitCents: 660, marginPct: "0.4", markupPct: "0.4", known: 4, counted: 4 });
    // a section of expenses: not a loss of a sale, no «markup −100%»
    expect(r.bySection.h).toEqual({ netCents: 0, costCents: 112500, profitCents: -112500, marginPct: null, markupPct: null, known: 3, counted: 3, expenseOnly: true });
    expectSums(r, ["h"]);
  });
  it("expenses with a discount row in a section: an expense and a discount, never «markup −106%»", () => {
    const o = option([line({ id: "m", unitCostCents: 6000 }), line({ id: "w", unitPriceCents: 0, unitCostCents: 80000, sectionId: "h" }), line({ id: "d", unitPriceCents: -5000, sectionId: "h" })], [{ id: "h" }]);
    const r = optionProfit(o, settings());
    expect(r.bySection.h).toMatchObject({ netCents: -5000, costCents: 80000, markupPct: null, marginPct: null, expenseOnly: true });
    expectSums(r, ["h"]);
  });
  it("an expense does not switch a discount row on while the priced line has no cost", () => {
    const o = option([line({ id: "m", unitPriceCents: 100000 }), line({ id: "d", unitPriceCents: -10000 }), line({ id: "w", unitPriceCents: 0, unitCostCents: 80000 })]);
    expect(optionProfit(o, settings()).total).toMatchObject({ netCents: 0, costCents: 80000, known: 1, counted: 3, expenseOnly: true });
  });
  it("one line of its own: no price and seen by the client — no figures", () => {
    expect(lineFigures(line({ id: "a", unitPriceCents: 0, unitCostCents: 5000 }))).toBeNull();
  });
  it("a cost that is no number (a broken document) is unknown, never $0", () => {
    for (const bad of [null, NaN] as unknown as number[]) {
      const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "b", unitCostCents: bad })]);
      expect(optionProfit(o, settings()).total).toMatchObject({ profitCents: 4000, known: 1, counted: 2 });
    }
  });
  it("a line hidden from the client at $0 is an expense: known", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "h", unitPriceCents: 0, unitCostCents: 1000, clientVisible: false })]);
    expect(optionProfit(o, settings()).total).toMatchObject({ costCents: 7000, profitCents: 3000, known: 2, counted: 2 });
  });
  it("a negative price (a discount row) counts as it is; sums hold with a discount", () => {
    const o = option([line({ id: "a", unitPriceCents: 10001, unitCostCents: 6000, sectionId: "s" }), line({ id: "m", unitPriceCents: -1000, unitCostCents: 0 })], [{ id: "s" }]);
    const s = settings({ discount: pct("0.0777") });
    const r = optionProfit(o, s);
    expect(r.total.profitCents).toBe(computeCustomOption(o, s).margin);
    expectSums(r, ["s"]);
    // a price below zero: a percent of it would show a loss as a plus
    expect([r.unsectioned.marginPct, r.unsectioned.markupPct]).toEqual([null, null]);
  });
  it("a discount row with no cost costs $0: $1000 (cost $600) and −$200 → profit $200, 25.0%, 2 of 2", () => {
    const o = option([line({ id: "a", unitPriceCents: 100000, unitCostCents: 60000, sectionId: "s" }), line({ id: "m", unitPriceCents: -20000 })], [{ id: "s" }]);
    const r = optionProfit(o, settings());
    expect(r.total).toEqual({ netCents: 80000, costCents: 60000, profitCents: 20000, marginPct: "25.0", markupPct: "33.3", known: 2, counted: 2 });
    expectSums(r, ["s"]);
  });
  it("a discount row alone is no figure: with no other cost known there is nothing to show, not a loss of $200", () => {
    const o = option([line({ id: "a", unitPriceCents: 100000 }), line({ id: "m", unitPriceCents: -20000 })]);
    expect(optionProfit(o, settings()).total).toEqual({ netCents: 0, costCents: 0, profitCents: 0, marginPct: null, markupPct: null, known: 0, counted: 2 });
  });
  it("a section where only a discount row is known says so: its minus is the discount, not a loss; the sums still agree", () => {
    const o = option(
      [line({ id: "a", unitPriceCents: 100000, unitCostCents: 60000, sectionId: "s" }), line({ id: "b", unitPriceCents: 10000, sectionId: "z" }), line({ id: "d", unitPriceCents: -2000, sectionId: "z" })],
      [{ id: "s" }, { id: "z" }],
    );
    const r = optionProfit(o, settings());
    expect(r.bySection.z).toMatchObject({ netCents: -2000, known: 1, counted: 2, discountOnly: true });
    expect([r.bySection.s!.discountOnly, r.total.discountOnly]).toEqual([undefined, undefined]);
    expectSums(r, ["s", "z"]);
  });
  it("a quantity still being typed: the line is not known, the rest is counted, no error", () => {
    const a = line({ id: "a", unitCostCents: 6000 });
    const want = optionProfit(option([a]), settings({ discount: pct("0.1") })).total;
    for (const quantity of ["", "abc", "-", "NaN", "Infinity", "1e400"]) {
      const r = optionProfit(option([line({ id: "t", quantity, unitCostCents: 1 }), a]), settings({ discount: pct("0.1") })).total;
      expect(r, quantity).toEqual({ ...want, counted: 2 });
    }
  });
});

describe("optionProfit: sections", () => {
  const sections = [{ id: "roof" }, { id: "mat", parentId: "roof" }, { id: "wall" }];
  const lines = () => [
    line({ id: "a", sectionId: "roof", unitPriceCents: 3333, unitCostCents: 1000 }),
    line({ id: "b", sectionId: "mat", unitPriceCents: 3333, unitCostCents: 2000 }),
    line({ id: "c", sectionId: "wall", unitPriceCents: 3333 }),
    line({ id: "d", unitPriceCents: 3333, unitCostCents: 500 }),
    line({ id: "e", sectionId: "gone", unitPriceCents: 3333, unitCostCents: 500 }),
  ];
  it("the leftover cents go by the largest remainder, in order when equal", () => {
    // $1.00 off five lines of $33.33 → 20¢ each; $1.02 → 20.4¢ each: the first two take the two extra cents
    const r = optionProfit(option(lines(), sections), settings({ discount: fixed(102) }));
    expect(r.bySection.mat!.netCents).toBe(3333 - 21);
    expect(r.bySection.roof!.netCents).toBe(2 * (3333 - 21));
    expect(r.unsectioned.netCents).toBe(2 * (3333 - 20));
    // unequal: 1¢ off 100 + 200 → the larger remainder takes it, not the first line
    const u = optionProfit(option([line({ id: "x", unitPriceCents: 100, unitCostCents: 0 }), line({ id: "y", unitPriceCents: 200, unitCostCents: 0, sectionId: "s" })], [{ id: "s" }]), settings({ discount: fixed(1) }));
    expect([u.unsectioned.netCents, u.bySection.s!.netCents]).toEqual([100, 199]);
  });
  it("equal remainders are equal: $3.01, $0.01, $0.01 less $1.01 — the first takes the last cent", () => {
    const l = [301, 1, 1].map((unitPriceCents, i) => line({ id: `l${i}`, unitPriceCents, unitCostCents: 0, sectionId: i ? "s" : undefined }));
    const r = optionProfit(option(l, [{ id: "s" }]), settings({ discount: fixed(101) }));
    expect([r.unsectioned.netCents, r.bySection.s!.netCents]).toEqual([301 - 101, 2]);
  });
  it("broken sections: null, a repeated id, a subsection of nothing, the 41st — their lines go to «без раздела», the sums hold", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}` }));
    const broken = [null, { id: "a" }, { id: "a", parentId: "b" }, { id: "x", parentId: "gone" }] as unknown as typeof many;
    const l = ["a", "x", "s36", "s37"].map((sectionId, i) => line({ id: `l${i}`, sectionId, unitCostCents: 0 }));
    const r = optionProfit(option(l, [...broken, ...many]), settings({ discount: fixed(7) }));
    expect([r.bySection.a!.counted, r.bySection.x, r.bySection.s35!.counted, r.bySection.s36, r.unsectioned.counted]).toEqual([1, undefined, 0, undefined, 3]);
    expect(r.unsectioned.netCents + r.bySection.a!.netCents).toBe(r.total.netCents);
  });
  it("a subsection lies in its section and is not counted twice; Σ of the parts = the whole", () => {
    for (const discount of [null, fixed(1), fixed(103), pct("0.0333"), pct("0.1")]) {
      const r = optionProfit(option(lines(), sections), settings({ discount }));
      expectSums(r, ["roof", "wall"]);
      expect([r.bySection.roof!.counted, r.bySection.mat!.counted, r.unsectioned.counted, r.total.counted]).toEqual([2, 1, 2, 5]);
    }
  });
  it("a section with no known cost: zeros, no percent, 0 of 1; an empty one — 0 of 0", () => {
    const r = optionProfit(option(lines(), [...sections, { id: "empty" }]), settings());
    expect(r.bySection.wall).toEqual({ netCents: 0, costCents: 0, profitCents: 0, marginPct: null, markupPct: null, known: 0, counted: 1 });
    expect(r.bySection.empty).toMatchObject({ known: 0, counted: 0 });
  });
  it("the document is never changed", () => {
    const o = option(lines(), sections);
    const before = JSON.stringify(o);
    optionProfit(o, settings({ discount: pct("0.1") }));
    expect(JSON.stringify(o)).toBe(before);
  });
});

describe("lineFigures: one line's profit, markup and margin (#5146, founder 23.12: «$100 вместе с налогом», «продажная 130»)", () => {
  const fig = (x: Partial<CustomLine>) => {
    const r = lineFigures(line({ id: "a", ...x }));
    return r && [r.profitCents, r.markupPct, r.marginPct];
  };
  it("cost $100 with the tax, price $130 → $30, markup 30%, margin 23.1%", () => expect(fig({ unitPriceCents: 13000, unitCostCents: 10000 })).toEqual([3000, "30.0", "23.1"]));
  it("the quantity counts: 3 of them → $90, the same percents", () => expect(fig({ quantity: "3", unitPriceCents: 13000, unitCostCents: 10000 })).toEqual([9000, "30.0", "23.1"]));
  it("sold below the cost → a loss, not hidden", () => expect(fig({ quantity: "2", unitPriceCents: 8000, unitCostCents: 9500 })).toEqual([-3000, "-15.8", "-18.8"]));
  it("no price, no cost, no quantity yet → nothing to say", () => {
    expect(fig({ unitPriceCents: 0, unitCostCents: 10000 })).toBeNull();
    expect(fig({ unitPriceCents: 13000 })).toBeNull();
    expect(fig({ quantity: "", unitPriceCents: 13000, unitCostCents: 10000 })).toBeNull();
  });
  it("a cost of $0 written on purpose: all profit, no markup (nothing to divide by)", () => expect(fig({ unitPriceCents: 13000, unitCostCents: 0 })).toEqual([13000, null, "100.0"]));
  it("an add-on the client has not taken says its figures too", () => expect(fig({ optional: true, selected: false, unitPriceCents: 13000, unitCostCents: 10000 })).toEqual([3000, "30.0", "23.1"]));
});

describe("priceGap — a variant beside the first one (#5146)", () => {
  it("dearer, cheaper, the same", () => {
    expect(priceGap(86236, 77236)).toEqual({ dearer: true, cents: 9000 });
    expect(priceGap(70000, 77236)).toEqual({ dearer: false, cents: 7236 });
    expect(priceGap(77236, 77236)).toBeNull();
  });
});

describe("costUnknown — one rule for every place (#5146)", () => {
  it("not written — unknown; $0 written — a cost; a discount row — $0", () => {
    expect(costUnknown(line({ id: "a" }))).toBe(true);
    expect(costUnknown(line({ id: "a", unitPriceCents: 0 }))).toBe(true);
    expect(costUnknown(line({ id: "a", unitCostCents: 0 }))).toBe(false);
    expect(costUnknown(line({ id: "a", unitPriceCents: -500 }))).toBe(false);
  });
});

describe("the whole estimate (#5516): every line in the revenue, revenue − cost = profit", () => {
  it("the revenue is the estimate's net, tax aside; a line with no cost is in it, named, and there is no percent", () => {
    const o = option([line({ id: "a", unitCostCents: 6000 }), line({ id: "b", unitPriceCents: 5000 }), line({ id: "off", unitPriceCents: -1000 })]);
    const s = settings({ discount: pct("0.1"), tax: { ...DEFAULT_TAX, enabled: true, rateBps: 1025 } });
    expect(optionProfit(o, s).whole).toEqual({
      revenueCents: 12600, costCents: 6000, profitCents: 6600, pct: null, missing: ["b"], costs: [{ id: "a", group: "labor", costCents: 6000 }],
    });
    expect(optionProfit(o, s).whole.revenueCents).toBe(computeCustomOption(o, s).net);
  });
  it("every cost known → the same profit as the totals, for any discount, and the costs add up", () => {
    const o = option([line({ id: "a", quantity: "2.5", unitPriceCents: 2040, unitCostCents: 1300 }), line({ id: "b", unitPriceCents: 3333, unitCostCents: 1111 }), line({ id: "w", unitPriceCents: 0, unitCostCents: 777, clientVisible: false })]);
    for (const discount of [null, pct("0.0333"), fixed(1001)]) {
      const w = optionProfit(o, settings({ discount })).whole, t = computeCustomOption(o, settings({ discount }));
      expect([w.revenueCents, w.costCents, w.profitCents]).toEqual([t.net, t.cost, t.margin]);
      expect(w.costs.reduce((n, x) => n + x.costCents, 0)).toBe(w.costCents);
      expect(w.revenueCents - w.costCents).toBe(w.profitCents);
    }
  });
  it("wholePct: rounded once, a loss with its minus, a crumb is «<1», nothing to take it of — null", () => {
    expect([wholePct(88600, 184200), wholePct(-11400, 184200), wholePct(1445, 10000), wholePct(1450, 10000), wholePct(1, 3000), wholePct(0, 3000), wholePct(5, 0), wholePct(-1, 3000)]).toEqual(["48", "-6", "14", "15", "<1", "0", null, "<1"]);
  });
});
