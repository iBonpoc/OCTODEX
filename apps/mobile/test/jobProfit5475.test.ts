/**
 * #5475, #5474 (founder 26.12: «Пусть считаются автоматически хотя бы все, что есть в estimate»): the profit of a job — without the client's
 * tax, the costs of the signed estimate and of the approved change orders at once, the receipts never twice. The same as the estimate's own
 * profit to the cent. Before: the price WITH tax less the receipts alone ($11,025 on a $10,000 job that costs $6,000).
 */
import { describe, expect, it } from "vitest";
import { optionProfit, type CustomLine, type CustomOption, type CustomSettings, type TaxSettings } from "@octo/estimating-engine";
import { jobProfit } from "@/features/job/jobProfit";
import { costWords, fromWords, missingWords, partWords, profitWords } from "@/features/job/profitWords";
import { summarize, optionTotals, withAddons } from "@/features/estimateDoc";
import { changeOrderCount } from "@/data/changeOrders";
import type { ChangeOrder, ChangeOrderLine, DB, EstimateDoc, Expense, ExpenseCategory } from "@/data/types";
import { tFor } from "@/i18n/translate";

const TAX: TaxSettings = { enabled: true, rateBps: 1025, groups: { service: true, labor: true, material: true } };
const L = (id: string, group: CustomLine["group"], price: number, cost: number | undefined, over: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group, quantity: "1", unit: "ea", unitPriceCents: price, ...(cost === undefined ? {} : { unitCostCents: cost }), ...over });
/** $10,000: materials $4,000, labor $1,500, a permit $500 of our money */
const LINES = [L("pipe", "material", 600000, 400000, { catalogItemId: "it-pipe" }), L("work", "labor", 300000, 150000), L("permit", "service", 100000, 50000)];
const O = (lines = LINES, over: Partial<CustomOption> = {}): CustomOption => ({ id: "good", name: "Good", lines, ...over });
const S = (over: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, tax: TAX, deposit: { kind: "none" }, ...over });
const X = (amountCents: number, category: ExpenseCategory = "materials", n = 0): Expense => ({ id: `x-${category}-${amountCents}-${n}`, jobId: "j", vendor: "Depot", category, amountCents, at: "2026-12-26T12:00:00Z", memberId: "m" });
const CO = (lines: ChangeOrderLine[], over: Partial<ChangeOrder> = {}): ChangeOrder => ({ id: `co-${lines[0]!.id}`, jobId: "j", lines, ...changeOrderCount(lines, { mode: "added_on_top", enabled: true, rateBps: 1025 }), status: "approved", ...over });

function db(o: { doc?: EstimateDoc | null; optionId?: string; addonIds?: string[]; expenses?: Expense[]; changeOrders?: ChangeOrder[]; catalog?: object[]; job?: object } = {}): DB {
  const doc = o.doc === undefined ? { options: [O()], settings: S() } : o.doc;
  const a = doc && { optionId: o.optionId ?? doc.options[0]!.id, addonIds: o.addonIds ?? [] };
  const signed = doc ? doc.options.find((x) => x.id === a!.optionId) : undefined;
  const base = doc ? (signed ? summarize(doc, a!).totalCents : 1102500) : 1000000;
  const cos = o.changeOrders ?? [];
  return {
    jobs: [{ id: "j", propertyId: "p", title: "Job", status: "scheduled", amountCents: base + cos.filter((c) => c.status === "approved").reduce((s, c) => s + c.amountCents, 0), ...(doc ? { estimateId: "e" } : {}), ...o.job }],
    estimates: doc ? [{ id: "e", customerId: "c", propertyId: "p", title: "E", status: "approved", totalCents: base, doc, approval: { ...a!, signerName: "", signature: "", at: "", channel: "portal", totalCents: base, depositCents: 0, taxCents: signed ? optionTotals(doc, withAddons(signed, a!.addonIds)).tax : 102500 } }] : [],
    jobLines: [], invoices: [], expenses: o.expenses ?? [], changeOrders: cos, catalog: o.catalog ?? [{ id: "it-pipe", kind: "material", name: "Pipe" }, { id: "it-lift", kind: "labor", name: "Lift work" }],
  } as unknown as DB;
}
const of = (o: Parameters<typeof db>[0] = {}) => jobProfit(db(o), "j")!;
const t = tFor("ru");
const usd = (c: number) => `$${c / 100}`;

describe("the client's tax is not earned (red before: $11,025 of profit)", () => {
  it("$10,000 + 10.25% tax, costs $6,000 → $4,000 · 40%, before any receipt", () => {
    const p = of();
    expect([p.revenueCents, p.costCents, p.profitCents, p.marginPct]).toEqual([1000000, 600000, 400000, "40.0"]);
    expect(p.parts.map((x) => [x.key, x.cents, x.from])).toEqual([["material", 400000, "estimate"], ["labor", 150000, "estimate"], ["other", 50000, "estimate"]]);
  });
  it("the tax the server read from the signature wins; a job of its own lines — its own tax", () => {
    expect(of({ job: { contractTaxCents: 102500 } }).revenueCents).toBe(1000000);
    const d = db({ doc: null, job: { amountCents: 108000, taxEnabled: true, taxRateBps: 800 } });
    d.jobLines = [{ id: "l", jobId: "j", position: 0, name: "Faucet", quantity: "1", unitPriceCents: 100000, taxable: true, totalCents: 100000 }];
    expect(jobProfit(d, "j")).toMatchObject({ revenueCents: 100000, costCents: 0, planned: false });
  });
  it("a sum that did not come to this phone — nothing, never a guess", () => {
    expect(jobProfit(db({ job: { amountHidden: true } }), "j")).toBeNull();
    expect(jobProfit(db(), "gone")).toBeNull();
  });
});

describe("the job says what its estimate says, to the cent", () => {
  const odd = [L("a", "material", 1213, 1103, { quantity: "12.345" }), L("b", "labor", 9999, 3333, { quantity: "2.5" }), L("c", "service", 777, 0), L("d", "material", 5000, 1234, { optional: true }), L("off", "service", -1500, undefined)];
  for (const [name, settings] of [
    ["no discount", S()], ["a discount in %", S({ discount: { kind: "pct", value: "0.0725" } })], ["a discount in $", S({ discount: { kind: "fixed", cents: 3333 } })],
    ["tax on materials only", S({ tax: { ...TAX, groups: { service: false, labor: false, material: true } } })], ["no tax", S({ tax: { ...TAX, enabled: false } })],
  ] as const)
    for (const addonIds of [[], ["d"]])
      it(`${name}${addonIds.length ? ", the add-on taken" : ""}`, () => {
        const own = optionProfit(withAddons(O(odd), addonIds), settings).total;
        const p = of({ doc: { options: [O(odd)], settings }, addonIds });
        expect(own.known).toBe(own.counted);
        expect([p.revenueCents, p.costCents, p.profitCents, p.marginPct]).toEqual([own.netCents, own.costCents, own.profitCents, own.marginPct]);
      });
  it("Good / Better: only the signed one costs", () => {
    const doc = { options: [O(), O([L("copper", "material", 1500000, 900000)], { id: "better", name: "Better" })], settings: S() };
    expect(of({ doc, optionId: "good" })).toMatchObject({ costCents: 600000, profitCents: 400000 });
    expect(of({ doc, optionId: "better" })).toMatchObject({ revenueCents: 1500000, costCents: 900000, profitCents: 600000 });
  });
});

describe("a receipt is not a second cost of the same purchase", () => {
  it("under the estimate, equal, over it", () => {
    expect(of({ expenses: [X(320000)] }).profitCents).toBe(400000);
    expect(of({ expenses: [X(250000), X(150000)] }).profitCents).toBe(400000);
    expect(of({ expenses: [X(250000), X(180000)] }).profitCents).toBe(370000);
  });
  it("fuel and tools are in no estimate — added; a dump — against the services", () => {
    expect(of({ expenses: [X(6000, "fuel"), X(4000, "tools")] }).costCents).toBe(610000);
    expect(of({ expenses: [X(9000, "dump")] }).costCents).toBe(600000);
    expect(of({ expenses: [X(9000, "dump"), X(46000, "other")] }).costCents).toBe(605000);
  });
  it("another job's receipt and a common one are not this job's", () => {
    expect(of({ expenses: [{ ...X(900000), jobId: "k" }, { ...X(900000, "other"), jobId: null }] }).costCents).toBe(600000);
  });
  it("no estimate — what is written down, as before", () => {
    const p = of({ doc: null, expenses: [X(30000), X(5000, "dump"), X(1000, "fuel")] });
    expect([p.revenueCents, p.costCents, p.profitCents, p.planned]).toEqual([1000000, 36000, 964000, false]);
  });
});

describe("change orders", () => {
  const more = CO([{ id: "m", name: "Pipe", quantity: "2", unitPriceCents: 50000, unitCostCents: 30000, taxable: true, item: { id: "it-pipe", unit: "ea" } }]);
  it("a plus: its price without its tax and its cost; the receipts cover both", () => {
    expect(of({ changeOrders: [more] })).toMatchObject({ revenueCents: 1100000, costCents: 660000, profitCents: 440000 });
    expect(of({ changeOrders: [more], expenses: [X(460000)] }).costCents).toBe(660000);
    expect(of({ changeOrders: [more], expenses: [X(461000)] }).costCents).toBe(661000);
  });
  it("read back from the server its line has no item: the kind is the one its name has in the price list", () => {
    const bare = CO([{ id: "w", name: "Lift work", quantity: "1", unitPriceCents: 20000, unitCostCents: 8000, taxable: true }]);
    expect(of({ changeOrders: [bare] }).parts.find((x) => x.key === "labor")!.cents).toBe(158000);
  });
  it("a minus: the price goes down and its cost with it — its own, else the estimate's of the same item", () => {
    const out = (over: Partial<ChangeOrderLine>) => CO([{ id: "o", name: "Pipe", quantity: "0.5", unitPriceCents: -600000, taxable: true, item: { id: "it-pipe", unit: "ea", out: true }, ...over }]);
    expect(of({ changeOrders: [out({ unitCostCents: 400000 })] })).toMatchObject({ revenueCents: 700000, costCents: 400000, profitCents: 300000, missing: [] });
    expect(of({ changeOrders: [out({})] })).toMatchObject({ costCents: 400000, missing: [] });
    expect(of({ changeOrders: [out({ item: { id: "it-lift", unit: "ea", out: true } })] }).missing).toHaveLength(1);
  });
  it("a discount given later costs nothing; a draft and a declined one do not count", () => {
    expect(of({ changeOrders: [CO([{ id: "d", name: "Sorry for the delay", quantity: "1", unitPriceCents: -10000 }])] })).toMatchObject({ profitCents: 390000, missing: [] });
    expect(of({ changeOrders: [{ ...more, status: "draft" }, { ...more, id: "z", status: "declined" }] }).costCents).toBe(600000);
  });
});

describe("a cost nobody wrote is said, never $0", () => {
  const lines = [...LINES, L("Railing", "labor", 100000, undefined)];
  it("no margin, «до», the line by name", () => {
    const p = of({ doc: { options: [O(lines)], settings: S() } });
    expect([p.profitCents, p.marginPct, p.counted, p.missing.map((x) => x.name)]).toEqual([500000, null, 4, ["Railing"]]);
    expect([profitWords(p, t, usd), costWords(p, t, usd)]).toEqual(["до $5000", "от $6000"]);
    expect(missingWords(p, t)).toBe("Без себестоимости 1 из 4: Railing. Прибыль может быть меньше.");
  });
  it("a sample price of a material is not its cost; one a person set is", () => {
    const src = { module: "gutters", key: "k", priceCents: 600000, testPrice: true as const };
    const doc = (l: Partial<CustomLine>) => ({ options: [O([L("pipe", "material", 600000, 400000, { source: src, ...l }), LINES[1]!])], settings: S() });
    expect(of({ doc: doc({}) }).missing.map((x) => x.name)).toEqual(["pipe"]);
    expect(of({ doc: doc({ unitPriceCents: 650000 }) }).missing).toEqual([]);
  });
  it("the signed option is not in the document: every line is said, none guessed", () => {
    const p = of({ optionId: "gone" });
    expect([p.missing.length, p.blank, profitWords(p, t, usd), costWords(p, t, usd)]).toEqual([3, true, "—", "—"]);
  });
  it("four and more: two by name and how many more", () => {
    const p = of({ doc: { options: [O(["a", "b", "c", "d"].map((x) => L(x, "labor", 1000, undefined)))], settings: S() } });
    expect(missingWords(p, t)).toContain("a, b и ещё 2.");
  });
});

describe("the words", () => {
  it("the profit and where a cost is from", () => {
    expect(profitWords(of(), t, usd)).toBe("$4000 · 40%");
    expect([of(), of({ expenses: [X(500000)] }), of({ doc: null, expenses: [X(100)] })].map((x) => fromWords(x, t))).toEqual(["по смете", "по смете и по чекам", "по чекам"]);
    const p = of({ expenses: [X(320000), X(60000, "other")] });
    expect(p.parts.map((x) => partWords(x, t, usd))).toEqual([
      { label: "Материалы · по смете", value: "$4000 · чеков на $3200" },
      { label: "Работа · по смете", value: "$1500" },
      { label: "Остальное · по чекам", value: "$600 · в смете $500" },
    ]);
  });
});
