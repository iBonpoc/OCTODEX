/**
 * #4469 (#4461, 16.12: «$0.00» on the Gutters tab): a measurement's row says «Без цены» for an estimate with no price, the sum in whole
 * dollars otherwise (rule 31; the core's rule #4134 `totalShown`).
 */
import { describe, expect, it } from "vitest";
import type { Estimate, EstimateDoc } from "../src/data/types";
import { newDoc } from "../src/features/estimateDoc";
import { moneyWholeText } from "../src/i18n/translate";
import { listSum } from "../src/modules/gutters/list/listSum";

const line = (id: string, unitPriceCents: number, noPrice?: true) => ({ id, name: id, group: "material", quantity: "2", unit: "ea", unitPriceCents, ...(noPrice ? { source: { module: "gutters", measurementId: "m1", key: id, noPrice: true } } : {}) });
const est = (lines: unknown[], status: Estimate["status"] = "draft", totalCents = 0): Estimate =>
  ({ id: "e1", status, totalCents, doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines }] } as unknown as EstimateDoc }) as Estimate;

describe("unit:gutterListSum — the Gutters tab's sum (#4469)", () => {
  it("С1: no line has a price — «Без цены», never $0.00", () => {
    expect(listSum(est([line("a", 0, true), line("b", 0, true)]), "m1")).toEqual({ kind: "noPrice" });
    expect(moneyWholeText(0)).toBe("$0.00"); // what the row said before
  });
  it("С2: priced — the sum, whole dollars on the overview", () => {
    const r = listSum(est([line("a", 12345)], "draft", 24690), "m1");
    expect(r).toEqual({ kind: "sum", cents: 24690 });
    expect(moneyWholeText(24690)).toBe("$247");
  });
  it("С3: some lines priced — the sum of the priced (as the estimate's card)", () => {
    expect(listSum(est([line("a", 500), line("b", 0, true)], "draft", 1000), "m1")).toEqual({ kind: "sum", cents: 1000 });
  });
});

/** #5509 (the founder 26.12: «2 одинаковые цифры»): two measurements, one estimate (#3054) — each row says its own part */
describe("unit:gutterListSum — a measurement's part of an estimate of several (#5509)", () => {
  const of = (id: string, mid: string, cents: number, more: object = {}, source: object = {}) => ({ id, name: id, group: "material", quantity: "2", unit: "ea", unitPriceCents: cents, ...more, source: { module: "gutters", measurementId: mid, key: id, ...source } });
  const own = { id: "own", name: "Soffit", group: "service", quantity: "1", unit: "ea", unitPriceCents: 70000 };
  const removal = { removal: { m1: { s: 1, n: "Old gutter system removal" }, m2: { s: 2, n: "Old gutter system removal" } } };
  const opts = (options: { id: string; lines: unknown[] }[], more: Partial<Estimate> = {}): Estimate => ({ ...est([], "draft", 999999), doc: { ...newDoc(), options: options.map((o) => ({ name: o.id, ...o })) } as unknown as EstimateDoc, ...more }) as Estimate;

  it("С4: one measurement (and the person's own line) — the estimate's total, as before", () => {
    expect(listSum(est([of("a", "m1", 100), own], "draft", 70200), "m1")).toEqual({ kind: "sum", cents: 70200 });
  });
  it("С5: two measurements — each its own lines, never the same total twice; the person's own line is in neither", () => {
    const e = est([of("a", "m1", 100), of("b", "m1", 250), of("c", "m2", 1000), own], "draft", 72700);
    expect(listSum(e, "m1")).toEqual({ kind: "sum", cents: 700 });
    expect(listSum(e, "m2")).toEqual({ kind: "sum", cents: 2000 });
  });
  it("С6: the one «Old gutter system removal» of both is counted once — in the measurement whose line it is", () => {
    const e = est([of("a", "m1", 100), of("c", "m2", 1000), of("r", "m2", 30000, { quantity: "1" }, removal)], "draft", 32200);
    expect([listSum(e, "m1"), listSum(e, "m2")]).toEqual([{ kind: "sum", cents: 200 }, { kind: "sum", cents: 32000 }]);
  });
  it("С7: a measurement that has only the shared removal of another — no sum at all, not «$0.00»", () => {
    expect(listSum(est([of("r", "m2", 30000, {}, removal)], "draft", 60000), "m1")).toEqual({ kind: "none" });
  });
  it("С8: «Без цены» is this measurement's: none of its lines priced, though the other's are; some priced — their sum", () => {
    const e = est([of("a", "m1", 0, {}, { noPrice: true }), of("c", "m2", 1000), of("d", "m2", 0, {}, { noPrice: true })], "draft", 2000);
    expect(listSum(e, "m1")).toEqual({ kind: "noPrice" });
    expect(listSum(e, "m2")).toEqual({ kind: "sum", cents: 2000 });
  });
  it("С9: a line waits for the client's choice — «ждёт выбора» for the estimate, as before (#5314)", () => {
    const e = est([of("a", "m1", 0, {}, { open: ["color"] }), of("c", "m2", 1000)]);
    expect([listSum(e, "m1").kind, listSum(e, "m2").kind]).toEqual(["unsummed", "unsummed"]);
  });
  it("С10: several options — the cheapest one that has its lines (what the estimate's own row counts)", () => {
    const e = opts([{ id: "o1", lines: [of("a", "m1", 500), of("b", "m2", 900)] }, { id: "o2", lines: [of("a2", "m1", 300), of("b2", "m2", 800)] }, { id: "o3", lines: [of("a3", "m1", 100)] }]);
    expect(listSum(e, "m1")).toEqual({ kind: "sum", cents: 200 });
    expect(listSum(e, "m2")).toEqual({ kind: "sum", cents: 1600 });
  });
  it("С11: signed — the option the client chose, with the add-ons he took and without those he did not", () => {
    const e = opts(
      [{ id: "o1", lines: [of("a", "m1", 100), of("b", "m2", 100)] }, { id: "o2", lines: [of("a2", "m1", 300), of("x", "m1", 50, { optional: true }), of("y", "m1", 7, { optional: true }), of("b2", "m2", 800)] }],
      { status: "approved", approval: { optionId: "o2", addonIds: ["x"], totalCents: 2300 } as unknown as Estimate["approval"] },
    );
    expect(listSum(e, "m1")).toEqual({ kind: "sum", cents: 700 });
    expect(listSum(e, "m2")).toEqual({ kind: "sum", cents: 1600 });
  });
  it("С12: an add-on not taken, a zero quantity and a line hidden from the client add nothing; quantities by the engine, whole cents", () => {
    const e = est([of("a", "m1", 333, { quantity: "12.5" }), of("o", "m1", 900, { optional: true }), of("z", "m1", 900, { quantity: "0" }), of("h", "m1", 0, { clientVisible: false }), of("c", "m2", 1)]);
    expect(listSum(e, "m1")).toEqual({ kind: "sum", cents: 4163 }); // 12.5 × 333 = 4162.5
    // only a $0 line can be hidden from the client: a priced one counts in the estimate — and here
    expect(listSum(est([of("h", "m1", 40, { clientVisible: false }), of("c", "m2", 1)]), "m1")).toEqual({ kind: "sum", cents: 80 });
  });
});
