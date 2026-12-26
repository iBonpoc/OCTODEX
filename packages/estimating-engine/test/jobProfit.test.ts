/** #5475, #5474: what a job costs — the estimate's costs stand in it at once, a receipt never counts the same purchase twice. Whole cents. */
import { describe, expect, it } from "vitest";
import { costPlan, jobProfitOf, type CostPlan, type JobSpent, type PlanLine } from "../src/jobProfit";

let n = 0;
const L = (group: PlanLine["group"], cost: number | undefined, over: Partial<PlanLine> = {}): PlanLine => ({ id: `l${n++}`, name: "x", group, quantity: "1", unitPriceCents: 10000, ...(cost === undefined ? {} : { unitCostCents: cost }), ...over });
const spent = (o: Partial<JobSpent> = {}): JobSpent => ({ material: 0, service: 0, extra: 0, ...o });
const plan = (o: Partial<CostPlan> = {}): CostPlan => ({ material: 400000, labor: 150000, service: 50000, counted: 5, missing: [], ...o });
const parts = (p: ReturnType<typeof jobProfitOf>) => p.parts.map((x) => [x.key, x.cents, x.from, ...(x.against === undefined ? [] : [x.against])]);

describe("costPlan — the known costs by kind", () => {
  it("quantity × cost, each line rounded half up; three kinds apart", () => {
    const p = costPlan([L("material", 333, { quantity: "2.5" }), L("material", 100, { quantity: "3" }), L("labor", 5000), L("service", 700)]);
    expect([p.material, p.labor, p.service, p.counted, p.missing.length]).toEqual([833 + 300, 5000, 700, 4, 0]);
  });
  it("an add-on only when taken; quantity 0 and a blank row do not count", () => {
    const p = costPlan([L("material", 100, { optional: true }), L("material", 200, { optional: true, selected: true }), L("labor", 5000, { quantity: "0" }), L("labor", undefined, { name: " ", unitPriceCents: 0 })]);
    expect([p.material, p.labor, p.counted, p.missing.length]).toEqual([200, 0, 1, 0]);
  });
  it("no cost, a sample one, a quantity that is no number — named, never a silent $0; $0 written is a cost, a discount row costs nothing", () => {
    const p = costPlan([L("material", undefined, { name: "Pipe" }), L("material", 900, { name: "Clip", sample: true }), L("labor", 100, { name: "Work", quantity: "abc" }), L("labor", 0), L("service", undefined, { unitPriceCents: -500 })]);
    expect(p.missing.map((x) => x.name)).toEqual(["Pipe", "Clip", "Work"]);
    expect([p.material, p.labor, p.service, p.counted]).toEqual([0, 0, 0, 5]);
  });
  it("work taken off that no line tells: it does not count as a line, its cost is said not known", () => {
    const p = costPlan([L("material", 300), L("service", undefined, { name: "Off", removed: true, unitPriceCents: -100 })]);
    expect([p.material, p.counted, p.missing]).toEqual([300, 1, [{ id: p.missing[0]!.id, name: "Off", removed: true }]]);
  });
});

describe("jobProfitOf — the estimate and the receipts are one purchase", () => {
  it("no receipts yet: everything by the estimate — $10,000 − $6,000", () => {
    const p = jobProfitOf(1000000, plan(), spent());
    expect([p.costCents, p.profitCents, p.marginPct, p.planned]).toEqual([600000, 400000, "40.0", true]);
    expect(parts(p)).toEqual([["material", 400000, "estimate"], ["labor", 150000, "estimate"], ["other", 50000, "estimate"]]);
  });
  it("materials: a receipt under the estimate changes nothing, an equal one the same, a larger one is the cost", () => {
    const by = (material: number) => jobProfitOf(1000000, plan(), spent({ material }));
    expect([by(320000).profitCents, parts(by(320000))[0]]).toEqual([400000, ["material", 400000, "estimate", 320000]]);
    expect([by(400000).profitCents, parts(by(400000))[0]]).toEqual([400000, ["material", 400000, "estimate"]]);
    expect([by(430000).profitCents, parts(by(430000))[0]]).toEqual([370000, ["material", 430000, "receipts", 400000]]);
  });
  it("a dump and «other» stand against the services; fuel and tools are in no estimate — added on top", () => {
    const p = jobProfitOf(1000000, plan(), spent({ service: 9000, extra: 6000 }));
    expect(p.costCents).toBe(606000);
    expect(parts(p).slice(2)).toEqual([["other", 50000, "estimate", 9000], ["extra", 6000, "receipts"]]);
    const over = jobProfitOf(1000000, plan(), spent({ service: 70000, extra: 6000 }));
    expect([over.costCents, parts(over)[2]]).toEqual([626000, ["other", 76000, "receipts", 50000]]);
  });
  it("no service in the estimate: such a receipt is added whole", () => {
    const p = jobProfitOf(1000000, plan({ service: 0 }), spent({ service: 25000 }));
    expect([p.costCents, parts(p)[2]]).toEqual([575000, ["other", 25000, "receipts"]]);
  });
  it("no estimate: only what is written down, and never exact — what the job itself costs is not known (red before: exact, 96.4%)", () => {
    const p = jobProfitOf(1000000, null, spent({ material: 30000, service: 5000, extra: 1000 }));
    expect([p.costCents, p.profitCents, p.planned, p.missing.length]).toEqual([36000, 964000, false, 0]);
    expect(parts(p)).toEqual([["material", 30000, "receipts"], ["other", 6000, "receipts"]]);
    for (const s of [spent({ material: 30000 }), spent()]) expect(jobProfitOf(1000000, null, s)).toMatchObject({ sure: "atMost", marginPct: null, open: true, blank: false });
  });
  it("a cost not known: no margin, the lines named; nothing known at all — blank; an expense makes it say something", () => {
    const missing = [{ id: "a", name: "A" }];
    expect(jobProfitOf(1000000, plan({ missing }), spent())).toMatchObject({ profitCents: 400000, marginPct: null, counted: 5, missing, blank: false });
    const none = plan({ material: 0, labor: 0, service: 0, counted: 1, missing });
    expect(jobProfitOf(1000000, none, spent()).blank).toBe(true);
    expect(jobProfitOf(1000000, none, spent({ material: 100 })).blank).toBe(false);
  });
  it("which way the number can be wrong: added — not more, taken off — not less, both — about", () => {
    const a = { id: "a", name: "A" };
    const off = { id: "b", name: "B", removed: true as const };
    const sure = (missing: CostPlan["missing"]) => jobProfitOf(1000000, plan({ missing }), spent()).sure;
    expect([sure([]), sure([a]), sure([off]), sure([a, off])]).toEqual(["exact", "atMost", "atLeast", "about"]);
  });
  it("the job itself has no known cost: never exact, never «not less», no margin", () => {
    const off = { id: "b", name: "B", removed: true as const };
    for (const missing of [[], [off]]) expect(jobProfitOf(1000000, plan({ missing, open: true }), spent())).toMatchObject({ sure: "atMost", marginPct: null, open: true });
  });
  it("a loss; no price — no margin", () => {
    expect(jobProfitOf(500000, plan(), spent())).toMatchObject({ profitCents: -100000, marginPct: "-20.0" });
    expect(jobProfitOf(0, plan(), spent()).marginPct).toBeNull();
  });
});
