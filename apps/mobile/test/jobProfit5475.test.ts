/**
 * #5475, #5474 (founder 26.12: «Пусть считаются автоматически хотя бы все, что есть в estimate»): the profit of a job — without the client's
 * tax, the costs of the signed estimate and of the approved change orders at once, the receipts never twice. The same as the estimate's own
 * profit to the cent. Before: the price WITH tax less the receipts alone ($11,025 on a $10,000 job that costs $6,000).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { optionProfit, type CustomLine, type CustomOption, type CustomSettings, type TaxSettings } from "@octo/estimating-engine";
import { jobProfit } from "@/features/job/jobProfit";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { changeOrderFromRow } from "@/cloud/repo";
import gutters from "@/modules/gutters/module";
import { moduleDef, registerModule } from "@/modules/registry";
import { testPriceCents } from "@/modules/gutters/prices";
import { toChangeOrderLine } from "@/features/changeOrder/changeOrderSheetRule";
import { costWords, fromWords, missingWords, partWords, profitTitle, profitWords, ruleWords, visitSum } from "@/features/job/profitWords";
import { newLine, summarize, optionTotals, withAddons } from "@/features/estimateDoc";
import { changeOrderCount } from "@/data/changeOrders";
import type { ChangeOrder, ChangeOrderLine, DB, EstimateDoc, Expense, ExpenseCategory } from "@/data/types";
import { tFor } from "@/i18n/translate";

if (!moduleDef("gutters")) registerModule(gutters);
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
  it("no estimate — what is written down, and «не больше», no % (red before: exact; 100% with nothing written)", () => {
    const p = of({ doc: null, expenses: [X(30000), X(5000, "dump"), X(1000, "fuel")] });
    expect([p.revenueCents, p.costCents, p.profitCents, p.planned]).toEqual([1000000, 36000, 964000, false]);
    expect([profitWords(p, t, usd), costWords(p, t, usd), fromWords(p, t)]).toEqual(["не больше $9640", "не меньше $360", "по чекам"]);
    const none = of({ doc: null });
    expect([profitWords(none, t, usd), costWords(none, t, usd), none.marginPct]).toEqual(["не больше $10000", "Расходов пока нет", null]);
    expect([visitSum(none, "Цена", t, usd), visitSum(p, "Цена", t, usd)]).toEqual(["Цена $10000. Расходов пока нет.", "Цена $10000 − расходы не меньше $360."]);
    expect([costWords(none, tFor("en"), usd), costWords(none, tFor("es"), usd)]).toEqual(["No costs yet", "Aún no hay gastos"]);
    for (const x of [p, none]) expect(missingWords(x, t)).toBe("Сметы нет, поэтому не знаем, во что обходится сама работа. Прибыль может быть меньше показанной.");
  });
  it("an old quick estimate with no lines: «В смете нет позиций», not «Сметы нет» (red before)", () => {
    const d = db({ doc: null, job: { estimateId: "old" }, expenses: [X(30000)] });
    d.estimates = [{ id: "old", customerId: "c", propertyId: "p", title: "E", status: "approved", totalCents: 1000000 }] as unknown as DB["estimates"];
    const p = jobProfit(d, "j")!;
    expect([profitWords(p, t, usd), p.marginPct]).toEqual(["не больше $9700", null]);
    expect(missingWords(p, t)).toBe("В смете нет позиций, поэтому не знаем, во что обходится сама работа. Прибыль может быть меньше показанной.");
    Object.assign(d.estimates[0]!, { lines: [{ name: "Gutters", qty: "1", totalCents: 1000000 }] });
    expect(missingWords(jobProfit(d, "j")!, t)).toMatch(/^В смете нет себестоимости, поэтому не знаем/);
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
  it("a draft and a declined one do not count", () => {
    expect(of({ changeOrders: [{ ...more, status: "draft" }, { ...more, id: "z", status: "declined" }] }).costCents).toBe(600000);
  });
  it("no estimate: a change order's cost counts, but what the job itself costs is not known — «не больше», no % (red before: exact · 94.5%)", () => {
    const p = of({ doc: null, changeOrders: [{ ...more, lines: [{ ...more.lines[0]!, quantity: "1", unitPriceCents: 100000, unitCostCents: 60000 }], amountCents: 100000, taxCents: 0 }] });
    expect([p.revenueCents, p.costCents, p.profitCents, p.estimated, p.sure, p.marginPct]).toEqual([1100000, 60000, 1040000, false, "atMost", null]);
    expect([profitWords(p, t, usd), costWords(p, t, usd)]).toEqual(["не больше $10400", "не меньше $600"]);
    expect(missingWords(p, t)).toBe("Сметы нет, поэтому не знаем, во что обходится сама работа. Прибыль может быть меньше показанной.");
    expect([fromWords(p, t), partWords(p.parts[0]!, p, t, usd).label]).toEqual(["по изменениям заказа", "Материалы"]);
    expect(ruleWords(p, t)).toMatch(/^Это расходы из одобренных изменений\./);
  });
  it("no estimate, work taken off: «не больше» too (red before: «не меньше»)", () => {
    const p = of({ doc: null, changeOrders: [{ ...CO([typed({ name: "Old faucet", unitPriceCents: 10000 }, true)]), amountCents: -10000, taxCents: 0 }] });
    expect([profitWords(p, t, usd), costWords(p, t, usd), p.marginPct, p.missing]).toEqual(["не больше $9900", "Расходов пока нет", null, []]);
  });
});

/** a line as the real sheet makes it: «＋ Новая позиция» / «Убрать из работ» — a typed line, no price-list item */
const typed = (over: Partial<CustomLine>, remove = false) => toChangeOrderLine(newLine("service", over), true, remove);
/** the order as another phone reads it: the server keeps the document without costs, the costs aside */
const reloaded = (c: ChangeOrder): ChangeOrder =>
  changeOrderFromRow(
    { id: c.id, job_id: c.jobId, status: c.status, amount_cents: c.amountCents, tax_cents: c.taxCents, doc: { lines: JSON.parse(JSON.stringify(c.lines.map(({ unitCostCents: _, ...l }) => l))) } },
    c.lines.filter((l) => l.unitCostCents !== undefined).map((l) => ({ change_order_id: c.id, line_id: l.id, unit_cost_cents: l.unitCostCents })),
  );
const both = (name: string, run: (as: (c: ChangeOrder) => ChangeOrder) => void) => {
  it(name, () => run((c) => c));
  it(`${name} — after a reload from the server`, () => run(reloaded));
};

describe("«Убрать из работ»: the line's cost goes with it", () => {
  const VANITY = L("Custom vanity", "material", 200000, 120000);
  const doc = (...more: CustomLine[]) => ({ options: [O([...LINES, ...more])], settings: S() });
  both("the whole line, typed by its name (red before: $2,800 · 28%)", (as) => {
    const p = of({ doc: doc(VANITY), changeOrders: [as(CO([typed({ name: " custom  Vanity", quantity: "1", unitPriceCents: 200000 }, true)]))] });
    expect([p.revenueCents, p.costCents, p.profitCents, p.marginPct, p.sure]).toEqual([1000000, 600000, 400000, "40.0", "exact"]);
  });
  both("a part of it at the same price: that part of the cost", (as) => {
    const p = of({ doc: doc(L("Tile", "material", 10000, 6000, { quantity: "20", unit: "ea" })), changeOrders: [as(CO([typed({ name: "Tile", quantity: "5", unitPriceCents: 10000 }, true)]))] });
    expect([p.costCents, p.profitCents, p.sure]).toEqual([600000 + 90000, 400000 + 60000, "exact"]);
  });
  it("the whole sum as «1 × $2,000» of a line «20 × $100»: the whole line", () => {
    expect(of({ doc: doc(L("Tile", "material", 10000, 6000, { quantity: "20" })), changeOrders: [CO([typed({ name: "Tile", unitPriceCents: 200000 }, true)])] })).toMatchObject({ profitCents: 400000, sure: "exact" });
  });
  it("from the price list: by the item, whatever the price now", () => {
    const l = toChangeOrderLine(newLine("material", { name: "Pipe", quantity: "0.5", unitPriceCents: 650000, unitCostCents: 999999, catalogItemId: "it-pipe" }), true, true);
    expect(of({ changeOrders: [CO([l])] })).toMatchObject({ costCents: 400000, sure: "exact" });
  });
  it("a line an earlier change order added goes too; taken off twice — only once, then not known", () => {
    const added = CO([typed({ name: "Shelf", unitPriceCents: 50000, unitCostCents: 30000 })]);
    const off = CO([typed({ name: "Shelf", unitPriceCents: 50000 }, true)]);
    expect(of({ changeOrders: [off, added] })).toMatchObject({ costCents: 600000, sure: "exact" });
    expect(of({ changeOrders: [added, off, CO([typed({ name: "Shelf", unitPriceCents: 50000 }, true)])] }).sure).toBe("atLeast");
  });
  it("no such line, another sum (it may be a discount), two lines of different costs, more than there is — not exact, never a guess", () => {
    const sure = (l: Partial<CustomLine>, ...lines: CustomLine[]) => {
      const p = of({ doc: doc(...lines), changeOrders: [CO([typed(l, true)])] });
      return [p.sure, p.costCents - lines.reduce((x, y) => x + y.unitCostCents! * Number(y.quantity), 0), p.marginPct];
    };
    const no = ["atLeast", 600000, null];
    expect(sure({ name: "Sorry for the delay", unitPriceCents: 10000 })).toEqual(no);
    expect(sure({ name: "Custom vanity", unitPriceCents: 50000 }, VANITY)).toEqual(no);
    expect(sure({ name: "Custom vanity", unitPriceCents: 200000 }, VANITY, { ...VANITY, id: "v2", unitCostCents: 90000 })).toEqual(no);
    expect(sure({ name: "Custom vanity", quantity: "2", unitPriceCents: 200000 }, VANITY)).toEqual(no);
  });
  both("taken off with no price: it is taken off, not added (red before: «не больше», one more line)", (as) => {
    const free = (name: string, quantity = "1") => of({ doc: doc(VANITY), changeOrders: [as(CO([typed({ name, quantity, unitPriceCents: 0 }, true)]))] });
    expect(free("Custom vanity")).toMatchObject({ costCents: 600000, profitCents: 600000, sure: "exact", counted: 3 });
    expect(free("Something else")).toMatchObject({ costCents: 720000, sure: "atLeast", counted: 4 });
    expect(free("Custom vanity", "0.5").sure).toBe("atLeast");
  });
  it("the words turn round: «не меньше»", () => {
    const p = of({ changeOrders: [CO([typed({ name: "Sorry for the delay", unitPriceCents: 10000 }, true)])] });
    expect([profitWords(p, t, usd), costWords(p, t, usd)]).toEqual(["не меньше $3900", "не больше $6000"]);
    expect(missingWords(p, t)).toBe("Не знаем, сколько расходов ушло вместе с убранным: Sorry for the delay. Прибыль может быть больше показанной.");
  });
  it("a line with no cost taken off whole: nothing is unknown any more; a part of it — still «не больше»", () => {
    const rail = L("Railing", "labor", 100000, undefined, { quantity: "2" });
    const off = (quantity: string) => of({ doc: doc(rail), changeOrders: [CO([typed({ name: "Railing", quantity, unitPriceCents: 100000 }, true)])] });
    expect(off("2")).toMatchObject({ profitCents: 400000, sure: "exact", counted: 3, missing: [] });
    expect([off("1").sure, off("1").missing.length]).toEqual(["atMost", 1]);
  });
  it("one unknown added and one unknown taken off — «примерно»", () => {
    const p = of({ doc: doc(L("Railing", "labor", 100000, undefined)), changeOrders: [CO([typed({ name: "Sorry", unitPriceCents: 10000 }, true)])] });
    expect([p.sure, profitWords(p, t, usd)]).toEqual(["about", "примерно $4900"]);
  });
});

describe("the kind of cost is kept with the line", () => {
  both("+$1,000 / $600 of a renamed material, receipts $4,600 → $4,400 (red before: $3,800)", (as) => {
    const l = toChangeOrderLine(newLine("material", { name: "Extra run for the garage", quantity: "1", unitPriceCents: 100000, unitCostCents: 60000, catalogItemId: "it-pipe" }), true);
    expect(of({ changeOrders: [as(CO([l]))], expenses: [X(460000)] }).profitCents).toBe(440000);
  });
  both("a typed line of labor", (as) => {
    const c = CO([toChangeOrderLine(newLine("labor", { name: "Night shift", unitPriceCents: 20000, unitCostCents: 8000 }), true)]);
    expect(of({ changeOrders: [as(c)] }).parts.find((x) => x.key === "labor")!.cents).toBe(158000);
  });
  it("the item comes back whole", () => {
    const c = CO([toChangeOrderLine(newLine("material", { name: "P", quantity: "1", unitPriceCents: 1, catalogItemId: "it-pipe" }), true, true)]);
    expect(reloaded(c).lines[0]).toMatchObject({ item: { id: "it-pipe", unit: "ea", out: true }, group: "material" });
  });
});

describe("a cost nobody wrote is said, never $0", () => {
  const lines = [...LINES, L("Railing", "labor", 100000, undefined)];
  it("no margin, «до», the line by name", () => {
    const p = of({ doc: { options: [O(lines)], settings: S() } });
    expect([p.profitCents, p.marginPct, p.counted, p.missing.map((x) => x.name)]).toEqual([500000, null, 4, ["Railing"]]);
    expect([profitWords(p, t, usd), costWords(p, t, usd)]).toEqual(["не больше $5000", "не меньше $6000"]);
    expect(missingWords(p, t)).toBe("Не знаем себестоимость: Railing (1 из 4). Прибыль может быть меньше показанной.");
  });
  it("a sample SELLING price does not cancel a cost a person wrote (red before)", () => {
    const source = { module: "gutters", key: "k", priceCents: 600000, testPrice: true as const };
    const p = of({ doc: { options: [O([L("pipe", "material", 600000, 400000, { source }), LINES[1]!])], settings: S() } });
    expect([p.missing, p.costCents]).toEqual([[], 550000]);
  });
  it("a cost the module made up is not ours", () => {
    const source = { module: "gutters", key: "k", section: "gutter", priceCents: 600000, testPrice: true as const };
    const item = { id: "it-pipe", kind: "material", name: "Pipe", unit: "ft", placeholder: true, attributes: { part: "gutter" } };
    const p = of({ catalog: [item], doc: { options: [O([L("pipe", "material", 600000, testPriceCents({ section: "gutter", unit: "ft" }), { unit: "ft", source, catalogItemId: "it-pipe" }), LINES[1]!])], settings: S() } });
    expect(p.missing.map((x) => x.name)).toEqual(["pipe"]);
  });
  it("the signed option is not in the document: every line is said, none guessed", () => {
    const p = of({ optionId: "gone" });
    expect([p.missing.length, p.blank, profitWords(p, t, usd), costWords(p, t, usd)]).toEqual([3, true, "—", "—"]);
  });
  it("four and more: two by name and how many more", () => {
    const p = of({ doc: { options: [O(["a", "b", "c", "d"].map((x) => L(x, "labor", 1000, undefined)))], settings: S() } });
    expect(missingWords(p, t)).toContain("a, b и ещё 2 (4 из 4).");
  });
});

describe("the words", () => {
  it("the profit and where a cost is from", () => {
    expect(profitWords(of(), t, usd)).toBe("$4000 · 40%");
    expect([of(), of({ expenses: [X(500000)] }), of({ doc: null, expenses: [X(100)] })].map((x) => fromWords(x, t))).toEqual(["по смете", "по смете и по чекам", "по чекам"]);
    const p = of({ expenses: [X(320000), X(60000, "other")] });
    expect(p.parts.map((x) => partWords(x, p, t, usd))).toEqual([
      { label: "Материалы", value: "$4000 · по чекам пока $3200" },
      { label: "Работа", value: "$1500" },
      { label: "Услуги и прочее · по чекам", value: "$600 · в смете $500" },
    ]);
    expect(ruleWords(p, t)).toBe("Это расходы из сметы и одобренных изменений. Чеки заменяют их, только если вышло дороже.");
    expect(ruleWords(of({ expenses: [X(100, "fuel")] }), t)).toContain("Бензин и инструмент прибавляются.");
    expect([t(profitTitle(false)), t(profitTitle(true))]).toEqual(["Ожидаемая прибыль", "Прибыль"]);
  });
});

describe("who sees it", () => {
  const src = (f: string) => readFileSync(join(__dirname, "..", "src", "app", f, "[id].tsx"), "utf8");
  it("the visit paints green only an exact profit (red before: a job with no estimate)", () => {
    expect(src("visit")).toContain('tone={p.sure !== "exact" ? "ink" : p.profitCents >= 0 ? "ok" : "bad"}');
  });
  it("the visit counts the profit only for who sees the profit AND the costs", () => {
    const calls = [...src("visit").matchAll(/jobProfit\(db, /g)];
    expect(calls).toHaveLength(1);
    expect(src("visit").slice(0, calls[0]!.index)).toMatch(/\{job && canSeeProfit\(store\.role\) && seeCosts\(db, store\.role, store\.mode\)\s+\? \(\(\) => \{\s+const p = $/);
  });
});
