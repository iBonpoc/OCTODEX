/** Debt 5 of «Сметы» №1, #5516: after a tech's change the server has no share; the office sees the profit counted from its document,
 *  or «not counted» with how many lines have no cost — never an empty place. */
import { describe, expect, it } from "vitest";
import { costComplete, firstNoCostLine, profitView } from "../src/features/estimateDoc";
import { profitValue, profitWords } from "../src/features/estimate/lineProfitWords";
import { ownProfit } from "../src/features/estimate/ownProfit";
import { docMoney } from "../src/features/estimate/rowLine";
import { tFor } from "../src/i18n/translate";
import type { EstimateDoc } from "../src/data/types";

const settings = { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } };
const doc = (lines: Record<string, unknown>[]): EstimateDoc =>
  ({ options: [{ id: "o", name: "A", recommended: true, lines: lines.map((l, i) => ({ id: `l${i}`, name: `L${i}`, group: "labor", unit: "ea", quantity: "1", ...l })) }], settings }) as unknown as EstimateDoc;

describe("profitView", () => {
  it("the document has no costs: the server's share alone, in whole percents", () => {
    expect(profitView({ marginPct: "39.6", doc: doc([{ unitPriceCents: 100 }]) })).toEqual({ kind: "profit", cents: null, pct: "40" });
  });
  it("every line has a cost: the sum and the share from the document, not the server's", () => {
    expect(profitView({ marginPct: null, doc: doc([{ unitPriceCents: 10000, unitCostCents: 6000 }, { unitPriceCents: 10000, unitCostCents: 4000 }]) })).toEqual({ kind: "profit", cents: 10000, pct: "50" });
    expect(profitView({ marginPct: "11.0", doc: doc([{ unitPriceCents: 184200, unitCostCents: 95600 }]) })).toEqual({ kind: "profit", cents: 88600, pct: "48" });
  });
  it("a line without a cost: not counted, with how many", () => {
    expect(profitView({ marginPct: null, doc: doc([{ unitPriceCents: 10000, unitCostCents: 6000 }, { unitPriceCents: 500 }, { unitPriceCents: 700 }]) })).toEqual({ kind: "missing", lines: 2 });
  });
  it("a quantity-0 line and an add-on the client did not take do not count", () => {
    const d = doc([{ unitPriceCents: 10000, unitCostCents: 5000 }, { unitPriceCents: 500, quantity: "0" }, { unitPriceCents: 700, optional: true }]);
    expect(profitView({ marginPct: null, doc: d })).toEqual({ kind: "profit", cents: 5000, pct: "50" });
    expect(profitView({ marginPct: null, doc: d, approval: { optionId: "o", addonIds: ["l2"] } })).toEqual({ kind: "missing", lines: 1 });
  });
  describe("the card says what the bottom of the editor says — one rule", () => {
    const hid = { clientVisible: false };
    const off = (d: EstimateDoc, cents: number): EstimateDoc => ({ ...d, settings: { ...d.settings, discount: { kind: "fixed", cents } } });
    const ru = tFor("ru");
    /** the last line of «Только для вас», as TotalsBreakdown writes it */
    const bottom = (d: EstimateDoc) => {
      const o = ownProfit({ option: d.options[0]!, settings: d.settings, show: true, title: () => "", loose: "" });
      if (!o) return null;
      if (o.result === "spend") return `${ru("est5516.spend")} ${docMoney(o.whole.costCents)}`;
      return `${ru(o.result === "loss" ? "est5146.own.loss" : "est.tot.profit")} ${profitValue({ profit: o.whole.profitCents, pct: o.whole.pct }, docMoney)}`;
    };
    it.each([
      ["prices, a profit", doc([{ unitPriceCents: 184200, unitCostCents: 95600 }]), "Прибыль $886.00 (48%)"],
      ["prices, the discount takes the whole revenue", off(doc([{ unitPriceCents: 10000, unitCostCents: 6000 }]), 10000), "Убыток −$60.00"],
      ["no line has a price", doc([{ unitPriceCents: 0, unitCostCents: 6000 }]), "Расходы $60.00"],
      ["expenses alone, hidden from the client", doc([{ unitPriceCents: 0, unitCostCents: 5000, ...hid }, { unitPriceCents: 0, unitCostCents: 1000, ...hid }]), "Расходы $60.00"],
      ["a free job that costs nothing", off(doc([{ unitPriceCents: 10000, unitCostCents: 0 }]), 10000), "Прибыль $0.00"],
      ["nothing priced, no cost", doc([{ unitPriceCents: 0 }]), null],
    ])("%s", (_, d, said) => {
      const v = profitView({ marginPct: null, doc: d });
      expect(v && v.kind !== "missing" ? profitWords(v, ru, docMoney) : v).toBe(said);
      expect(bottom(d)).toBe(said);
    });
    it("counted from the document — never the server's share instead", () => expect(profitView({ marginPct: "12.0", doc: doc([{ unitPriceCents: 0, unitCostCents: 6000 }]) })).toEqual({ kind: "spend", cents: 6000 }));
  });
  it("the server's share below zero, less than half a percent, is a loss", () => {
    expect(profitView({ marginPct: "-0.3" })).toEqual({ kind: "profit", cents: null, pct: "<1", loss: true });
    expect(profitView({ marginPct: "-6.2" })).toEqual({ kind: "profit", cents: null, pct: "-6", loss: true });
  });
  it("«Сумма не посчитана»: no profit beside it; once signed — counted", () => {
    const d = doc([{ unitPriceCents: 10000, unitCostCents: 6000 }, { unitPriceCents: 5000, unitCostCents: 1000, source: { module: "m", key: "k", open: ["x"] } }]);
    expect(profitView({ status: "draft", marginPct: "50.0", doc: d })).toBeNull();
    expect(profitView({ status: "approved", marginPct: null, doc: d })).toMatchObject({ kind: "profit", cents: 8000 });
  });
  it("the line that opens is one of the N: a quantity the document stores as 0 is not", () => {
    const d = doc([{ unitPriceCents: 10000, quantity: "0.00001" }, { unitPriceCents: 500 }]);
    expect(profitView({ marginPct: null, doc: d })).toEqual({ kind: "missing", lines: 1 });
    expect(firstNoCostLine(d.options[0]!)).toBe("l1");
  });
  it("nothing to count: no document, no lines", () => {
    expect(profitView({ marginPct: null })).toBeNull();
    expect(profitView({ marginPct: null, doc: doc([]) })).toBeNull();
  });
  it("a discount row (a price below zero, no cost) costs $0 — one rule everywhere (#5146, #5156): the profit, «first with no cost», the saved margin", () => {
    const d = doc([{ unitPriceCents: 10000, unitCostCents: 5000 }, { unitPriceCents: -2000 }]);
    expect(profitView({ marginPct: null, doc: d })).toEqual({ kind: "profit", cents: 3000, pct: "38" });
    expect(firstNoCostLine(d.options[0]!)).toBeNull();
    expect(costComplete(d.options[0]!)).toBe(true);
    expect(costComplete(doc([{ unitPriceCents: 0 }]).options[0]!)).toBe(false);
  });
});
