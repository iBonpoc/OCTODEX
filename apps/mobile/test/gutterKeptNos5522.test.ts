/**
 * #5522 (the coordinator's decision 30.12: «после подписи номера не сдвигаются (D1, D2, D4, D5; новый — D6), в чертеже, 3D, PDF, листе
 * бригады и закупке одинаково. До подписи — как сейчас»): canvas/partNo.ts `keepNos` + attrs.no.
 * С1: D3 taken off after the signature — D1, D2, D4, D5 on every place, also read back from the elements alone (the crew's phone).
 * С2: a new one is D6; D6 taken off too — the next is D7, never a number the client has seen on another pipe.
 * С3: before the signature nothing is written and the numbers move as before.
 * С4: two phones gave one number to two parts — the later one is numbered anew; a gutter copied with its number too.
 * С5: a downspout turned into an outlet takes an outlet's number; a broken record is as none.
 * С6: the number is no part of the pipe — the count of material and the change of the money do not see it.
 */
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";
import { keepNos, keptNoOf, partNos } from "../src/modules/gutters/canvas/partNo";
import { buildScene, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { shopModel } from "../src/modules/gutters/view/shop/model";

const ft = (n: number) => n * 12;
const run = (id: string, y: number): DrawnRun => ({ id, a: [0, ft(y)] as P, b: [ft(30), ft(y)] as P, attrs: { ...DEFAULT_RUN_ATTRS } });
const ds = (id: string, runId: string, atIn: number, o: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...o } as DrawnDownspout);
const signed: Drawing = {
  runs: [run("r1", 0), run("r2", 20), run("r3", 40)],
  downspouts: [ds("a", "r1", 6), ds("b", "r1", 340), ds("c", "r2", 6), ds("d", "r2", 340), ds("e", "r3", 6)],
};
const without = (d: Drawing, ...ids: string[]): Drawing => ({ ...d, downspouts: d.downspouts.filter((x) => !ids.includes(x.id)) });
const plus = (d: Drawing, x: DrawnDownspout): Drawing => ({ ...d, downspouts: [...d.downspouts, x] });
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 900 }, fontSize: 13, padX: 4, dsText: (n) => `D${n}`, storyText: (n) => `${n}`, dsPad: 10, faceOff: 8, cornerText: (_k, _s, x) => `${x}°`, runText: (n, len) => `№${n} · ${len}` };
/** the canvas, 3D (its `nos`), the PDF, the crew's list and the purchase sheets */
function everywhere(x: Drawing) {
  const paper = blueprint(x, tFor("en"), { company: "Test Gutters LLC", address: "1 Main St", date: "12/30/2026", rough: false }).items.flatMap((p) => (p.t === "x" && /^D\d+/.test(p.s) ? [Number(/^D(\d+)/.exec(p.s)![1])] : []));
  return {
    canvas: buildScene(x, opts).ds.map((v) => Number(v.text.slice(1))),
    house: [...partNos(x).ds.values()],
    crew: measureSpec(x, []).ds.map((v) => v.n),
    shop: shopModel(x, 10).ds.map((v) => v.n),
    paper: [...new Set(paper)],
  };
}
const says = (d: Drawing, ns: number[]) => {
  for (const [where, got] of Object.entries(everywhere(d))) expect([...got].sort((a, b) => a - b), where).toEqual(ns);
};
const stored = (d: Drawing, id = "m") => fromElements(JSON.parse(JSON.stringify(toElements(d, id))) as ReturnType<typeof toElements>);

describe("unit:gutterKeptNos — the numbers stay after the signature (#5522)", () => {
  it("С1: D3 taken off — D1, D2, D4, D5 in every place, and read from the elements alone", () => {
    says(signed, [1, 2, 3, 4, 5]);
    const now = keepNos(signed, without(signed, "c"));
    says(now, [1, 2, 4, 5]);
    says(stored(now), [1, 2, 4, 5]);
    expect(partNos(stored(now)).ds.get("d")).toBe(4);
  });
  it("С2: a new one is D6; taken off too, the next is D7 — also when the last one is gone", () => {
    const one = keepNos(signed, without(signed, "c"));
    const two = keepNos(one, plus(one, ds("n", "r2", 100)));
    expect(partNos(two).ds.get("n")).toBe(6);
    says(two, [1, 2, 4, 5, 6]);
    const three = stored(keepNos(two, without(two, "n", "e")));
    says(three, [1, 2, 4]);
    expect(partNos(plus(three, ds("z", "r2", 100))).ds.get("z")).toBe(7);
    expect(partNos(keepNos(three, plus(three, ds("z", "r2", 100)))).ds.get("z")).toBe(7);
  });
  it("С2: a gutter taken off — the others keep their numbers in the list, on paper and in 3D", () => {
    const now = keepNos(signed, { runs: signed.runs.filter((r) => r.id !== "r1"), downspouts: signed.downspouts.filter((x) => x.runId !== "r1") });
    expect([...partNos(now).run]).toEqual([["r2", 2], ["r3", 3]]);
    expect(measureSpec(now, []).runs.map((r) => r.n)).toEqual([2, 3]);
    expect(blueprint(now, tFor("en"), { rough: false }).items.length).toBeGreaterThan(0);
    says(now, [3, 4, 5]);
  });
  it("С2: taken off and put back — its own number, read from the elements alone too; a pipe back as an outlet — an outlet's", () => {
    const off = stored(keepNos(signed, without(signed, "c", "b")));
    const back = keepNos(off, plus(off, ds("c", "r2", 6)));
    expect(partNos(back).ds.get("c")).toBe(3);
    expect(partNos(stored(keepNos(back, plus(back, ds("b", "r1", 340))))).ds.get("b")).toBe(2);
    expect(partNos(keepNos(off, plus(off, ds("c", "r2", 6, { outletOnly: true })))).outlet.get("c")).toBe(1);
    for (const off of [3, [], { c: 3 }, { c: [1, 0] }, { c: [5, 1] }]) expect(keptNoOf({ n: 1, tops: [1, 1, 1], off })).toEqual({ n: 1, tops: [1, 1, 1] });
  });
  it("С3: before the signature — as now: the numbers move, nothing is written", () => {
    const d = without(signed, "c");
    says(d, [1, 2, 3, 4]);
    expect(toElements(d, "m").some((e) => "no" in e.attrs)).toBe(false);
  });
  it("С4: one number on two parts — the first keeps it, the second gets the next one", () => {
    const base = keepNos(signed, without(signed, "c"));
    const left = keepNos(base, plus(base, ds("x", "r1", 100))).downspouts.at(-1)!, right = keepNos(base, plus(base, ds("y", "r2", 100))).downspouts.at(-1)!;
    const both = partNos({ ...base, downspouts: [...base.downspouts, left, right] }).ds;
    expect([both.get("x"), both.get("y")]).toEqual([6, 7]);
    const copy = { ...base, runs: [...base.runs, { ...base.runs[0]!, id: "r1copy" }] };
    expect(partNos(copy).run.get("r1copy")).toBe(4);
  });
  it("С5: a pipe turned into an outlet takes an outlet's number; a broken record is as none", () => {
    const now = keepNos(signed, { ...signed, downspouts: signed.downspouts.map((x) => (x.id === "c" ? ({ ...x, outletOnly: true } as DrawnDownspout) : x)) });
    const n = partNos(now);
    expect([n.outlet.get("c"), n.ds.get("c"), n.ds.get("d")]).toEqual([1, undefined, 4]);
    for (const bad of [null, 3, {}, { n: 0, tops: [1, 1, 1] }, { n: 1.5, tops: [1, 1, 1] }, { n: 1, tops: [1, 1] }, { n: 1, tops: [1, "x", 1] }]) expect(keptNoOf(bad)).toBeUndefined();
  });
  it("С6: the number is not the pipe: the count of material is the same with it and without", () => {
    const d = without(signed, "c");
    expect(toMeasurement(keepNos(signed, d))).toEqual(toMeasurement(d));
  });
});
