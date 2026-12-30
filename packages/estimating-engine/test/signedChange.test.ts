/** #5522: the work changed after the signature — which quantity at which price, and the document's sum (question 51). */
import { describe, expect, it } from "vitest";
import { changeOrderTotals } from "../src/changeOrder.js";
import { computeOption, type Discount } from "../src/estimate.js";
import { keptBack, partChange, signedChangeTotals, type AgreedChange, type ChangedLine } from "../src/signedChange.js";

const tax = { mode: "added_on_top" as const, enabled: true, rateBps: 1025, ratePpm: 102500 };
const off = { mode: "added_on_top" as const, enabled: false, rateBps: 0 };
const TEN: Discount = { kind: "pct", value: "0.1" };
/** a plain downspout as the estimate had it: pipe, elbows, outlet, straps, installation */
const D3: [number, number][] = [[10, 700], [3, 900], [1, 800], [2, 350], [1, 3600]];
const lines = (sign = -1, over: (i: number) => Partial<ChangedLine> = () => ({})): ChangedLine[] => D3.map(([q, p], i) => ({ quantity: sign * q, unitPriceCents: p, taxable: true, discounted: true, ...over(i) }));
/** the document of these sums, line by line — as the server counts it */
const asDoc = (ls: ChangedLine[], t: ReturnType<typeof signedChangeTotals>, x: Parameters<typeof changeOrderTotals>[1]) => changeOrderTotals([
  ...ls.map((l) => ({ name: "", quantity: Math.abs(Number(l.quantity)), unitPriceCents: Number(l.quantity) < 0 ? -l.unitPriceCents : l.unitPriceCents, taxable: l.taxable })),
  ...[[t.discount.taxable + t.keep.taxable, true], [t.discount.untaxed + t.keep.untaxed, false]].map(([c, taxable]) => ({ name: "", quantity: 1, unitPriceCents: c as number, taxable: taxable as boolean })),
], x);

describe("the sum of what was taken off", () => {
  const sum = (ls: ChangedLine[], x: typeof tax, d: Discount = null, keep = 0) => {
    const t = signedChangeTotals(ls, x, d, keep);
    expect([asDoc(ls, t, x).total || 0, asDoc(ls, t, x).tax || 0]).toEqual([t.totalCents, t.taxCents]);
    return t;
  };
  it("А: no tax, no discount −$148.00; Б: tax on all −$163.17; Б2: on the materials alone −$159.48", () => {
    expect(sum(lines(), off as typeof tax).totalCents).toBe(-14800);
    expect(sum(lines(), tax)).toMatchObject({ totalCents: -16317, taxCents: -1517, discount: { taxable: 0, untaxed: 0 } });
    expect(sum(lines(-1, (i) => ({ taxable: i < 4 })), tax).totalCents).toBe(-15948);
  });
  it("В: 10 % — −$146.85, the discount a line of its own; Г: $100 stays whole", () => {
    expect(sum(lines(), tax, TEN)).toMatchObject({ discount: { taxable: 1480, untaxed: 0 }, subtotalCents: -13320, taxCents: -1365, totalCents: -14685, keepMax: 13320 });
    expect(sum(lines(), tax, { kind: "fixed", cents: 10000 }).totalCents).toBe(-16317);
  });
  it("labour not taxed, 10 %: the discount in two lines, each with its own tax", () => {
    expect(sum(lines(-1, (i) => ({ taxable: i < 4 })), tax, TEN)).toMatchObject({ discount: { taxable: 1120, untaxed: 360 }, totalCents: -(10080 + 1033 + 3240) });
  });
  it("within a cent a line of «the estimate before less the estimate after»", () => {
    const all = (n: number) => computeOption([{ name: "g", quantity: 360, unitPriceCents: 300, taxable: true }, ...D3.map(([q, p]) => ({ name: "", quantity: q * n, unitPriceCents: p, taxable: true }))], tax, TEN).total;
    expect(all(9)).toBe(239331);
    expect(all(8) - all(9)).toBe(-14686);
  });
  it("«Оставить за материалы»: as asked, no more than the minus; nothing is kept of a plus", () => {
    expect(sum(lines(), tax, TEN, 5000)).toMatchObject({ keep: { taxable: 5000, untaxed: 0 }, totalCents: -(8320 + 853) });
    for (const k of [13320, 13321, 99999999]) expect(sum(lines(), tax, TEN, k)).toMatchObject({ keep: { taxable: 13320, untaxed: 0 }, totalCents: 0, taxCents: 0 });
    expect(sum(lines(), tax, TEN, -5)).toMatchObject({ keep: { taxable: 0, untaxed: 0 }, totalCents: -14685 });
    expect(sum(lines(1), tax, TEN, 5000)).toMatchObject({ keepMax: 0, keep: { taxable: 0, untaxed: 0 }, totalCents: 14685 });
    expect(() => signedChangeTotals(lines(), tax, null, 0.5)).toThrow(RangeError);
  });
  it("…whatever is taxed, taken off and put on: never above $0, and $0.01 less than the most is still a minus or $0", () => {
    let seed = 7;
    const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const ls = Array.from({ length: 1 + r(5) }, () => ({ quantity: (r(2) ? 1 : -1) * (1 + r(40)) / 4, unitPriceCents: r(5000), taxable: !!r(2), discounted: !!r(2) }));
      const d: Discount = r(2) ? { kind: "pct", value: r(3000) / 10000 } : null;
      const t0 = sum(ls, tax, d);
      if (t0.keepMax === 0) { expect(t0.totalCents).toBeGreaterThanOrEqual(-1); continue; }
      for (const k of [t0.keepMax, t0.keepMax * 2, t0.keepMax - 1, r(t0.keepMax)]) expect(sum(ls, tax, d, k).totalCents).toBeLessThanOrEqual(0);
    }
  });
});

describe("one part: what comes off and at which price", () => {
  const signed = [{ id: "l", quantity: "27", unitPriceCents: 900 }];
  const A = (quantity: string, unitPriceCents = 900, id: string | undefined = "l"): AgreedChange => ({ quantity, unitPriceCents, ...(id ? { id } : {}) });
  const of = (...x: Parameters<typeof partChange>) => partChange(...x).map((c) => [c.quantity, c.unitPriceCents, c.discounted]);
  it("the signed price; no more than there is; «all» — whatever was signed", () => {
    expect(of(signed, [], "-3")).toEqual([["-3", 900, true]]);
    expect(of([{ ...signed[0]!, quantity: "2" }], [], "-3")).toEqual([["-2", 900, true]]);
    expect(of([{ ...signed[0]!, quantity: "30" }], [], "all")).toEqual([["-30", 900, true]]);
    expect(of([], [], "-3")).toEqual([]);
  });
  it("less what was agreed already", () => {
    expect(of([{ ...signed[0]!, quantity: "5" }], [A("-3")], "-3")).toEqual([["-2", 900, true]]);
    expect(of(signed, [A("-27")], "-3")).toEqual([]);
  });
  it("put back: at the price it came off at, the discount with it; more than signed — without one", () => {
    expect(of(signed, [A("-3", 500)], "3")).toEqual([["3", 500, true]]);
    expect(of(signed, [A("-3")], "5")).toEqual([["3", 900, true], ["2", 900, false]]);
    expect(of(signed, [], "2")).toEqual([["2", 900, false]]);
    // off, back, off again
    expect(of(signed, [A("-3"), A("3")], "all")).toEqual([["-27", 900, true]]);
  });
  it("a thing added later comes off at its own price; a signed one — at the signed", () => {
    expect(of(signed, [A("3", 0)], { added: { q: "-3", things: [] } })).toEqual([["-3", 0, false]]);
    expect(of(signed, [A("3", 0)], "-3")).toEqual([["-3", 900, true]]);
    expect(of(signed, [A("3", 0)], { added: { q: "-3", things: [] }, rest: "-3" })).toEqual([["-3", 0, false], ["-3", 900, true]]);
    expect(of([], [A("2", 1200, "")], "all")).toEqual([["-2", 1200, false]]);
  });
  it("a part in two lines of the estimate, at two prices", () => {
    expect(partChange([{ id: "a", quantity: "2", unitPriceCents: 900 }, { id: "b", quantity: "25", unitPriceCents: 800 }], [], "-3")).toEqual([
      { quantity: "-2", unitPriceCents: 900, discounted: true, id: "a" }, { quantity: "-1", unitPriceCents: 800, discounted: true, id: "b" }]);
  });
  it("a thing added later, off and on again: at the price it came off at, still without a discount", () => {
    expect(of(signed, [A("3", 0), A("-3", 0, "")], "3")).toEqual([["3", 0, false]]);
    expect(of(signed, [A("3", 0), A("-3", 0, ""), A("3", 0)], { added: { q: "-3", things: [] } })).toEqual([["-3", 0, false]]);
  });
  it("whose minus comes back: told by document, of the agreed changes and of this one", () => {
    const said: string[] = [];
    partChange(signed, [{ ...A("-3"), doc: "a" }, { ...A("-3"), doc: "b" }, { ...A("1"), doc: "c" }], "4", { moved: (m) => said.push([m.doc, m.how, m.worth.toString(), m.now].join(" ")) });
    expect(said).toEqual(["a off 2700 false", "b off 2700 false", "b back 900 false", "b back 1800 true", "a back 1800 true"]);
  });
  it("what was kept goes back as its parts do: a half, all, less what went back before, never more", () => {
    const kept = { taxable: 5000, untaxed: 101 }, no = { taxable: 0, untaxed: 0 };
    expect(keptBack([{ kept, off: 200, back: 100 }], no)).toEqual({ taxable: 2500, untaxed: 51 });
    expect(keptBack([{ kept, off: 200, back: 200 }], { taxable: 2500, untaxed: 51 })).toEqual({ taxable: 2500, untaxed: 50 });
    expect(keptBack([{ kept, off: 200, back: 900 }, { kept, off: 0, back: 0 }, { kept, off: 5, back: 0 }], no)).toEqual(kept);
    expect(keptBack([{ kept, off: 200, back: 100 }], { taxable: 9000, untaxed: 900 })).toEqual(no);
  });
  it("what comes back comes as it went: the signed thing with its price and discount, the added one with its own — not the last that went", () => {
    const at = (out: string[], inn: string[]) => ({ still: { out: new Set(out), in: new Set(inn) } });
    const chain: AgreedChange[] = [
      { quantity: "3", unitPriceCents: 700, id: "l", things: ["d10"], ...at([], ["d10"]) }, { ...A("-3"), doc: "a", things: ["d3"], ...at(["d3"], ["d10"]) },
      { quantity: "-3", unitPriceCents: 700, doc: "b", things: ["d10"], ...at(["d3"], []) }];
    const told: string[] = [], back = (m: Parameters<typeof partChange>[2], c = chain) => partChange(signed, c, m, { moved: (x) => { if (x.now) told.push(`${x.doc} ${x.how}`); } }).map((c) => [c.quantity, c.unitPriceCents, c.discounted, c.things]);
    expect(back({ back: { q: "3", things: ["d3"] }, still: { out: new Set(), in: new Set() } })).toEqual([["3", 900, true, ["d3"]]]);
    expect(back({ again: { q: "3", things: ["d10"] } })).toEqual([["3", 700, false, ["d10"]]]);
    expect(told).toEqual(["a back", "b back"]);
    // one goes, the other comes, in one change: two lines, not nothing
    expect(back({ added: { q: "-3", things: ["d10"] }, back: { q: "3", things: ["d3"] } }, chain.slice(0, 2))).toEqual([["-3", 700, false, ["d10"]], ["3", 900, true, ["d3"]]]);
    // a new one in the place of a signed one — the same part stays
    expect(back({ signed: { q: "-3", things: ["d5"] }, fresh: { q: "3", things: ["d11"] } })).toEqual([]);
  });
  it("a line that names no thing: the last that went, and it is said", () => {
    expect(partChange(signed, [A("-3", 500), A("-3")], { back: { q: "3", things: ["d3"] } })).toEqual([{ quantity: "3", unitPriceCents: 900, discounted: true, id: "l", things: ["d3"], guess: true }]);
  });
  it("a part the estimate had not: the price given", () => expect(of([], [], "2", { addCents: 1500 })).toEqual([["2", 1500, false]]));
});
