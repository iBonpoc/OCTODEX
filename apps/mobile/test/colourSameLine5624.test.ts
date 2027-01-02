/**
 * #5624 (the founder 01.01: «цвет у гаттерса это спецификация только… у него цена одинаковая… Можно поменять цвет просто на какой хочешь»): the colour changed on
 * the drawing is the same line of the estimate with another word: its id, place, price, cost, quantity and whatever a person wrote stay; the client's sum
 * does not move for the colour. Nothing is billed twice, nothing is lost.
 */
import { computeGutterParts } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { makeSeed } from "@/data/seed";
import type { EstimateDoc } from "@/data/types";
import { newDoc, sendIssues } from "@/features/estimateDoc";
import { addDownspout } from "@/modules/gutters/canvas/edit";
import { dsFor, runFor } from "@/modules/gutters/canvas/toolDefaults";
import { answersToDefaults, type MaterialAnswers } from "@/modules/gutters/draw/materialAnswers";
import { countOfDrawing } from "@/modules/gutters/drawingCount";
import { linesFromParts, type DrawingCount, type ModuleLine } from "@/modules/gutters/estimate";
import { docWithLines } from "@/modules/gutters/estimateLink";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import gutters from "@/modules/gutters/module";
import { choicesFor } from "@/modules/gutters/settings";
import { MODULE_DEMO_KEY, moduleDef, registerModule } from "@/modules/registry";

vi.stubGlobal("localStorage", { getItem: (k: string) => (k === MODULE_DEMO_KEY ? "on" : null), setItem: () => undefined, removeItem: () => undefined });
if (!moduleDef("gutters")) registerModule(gutters);
const catalog = makeSeed().catalog;
const ch = choicesFor({});
const M = "m-lots";
const later = "@later";
type RunA = Partial<MaterialAnswers["run"]>;
type DsA = Partial<MaterialAnswers["ds"]>;
const WHITE: RunA = { profile: "k", size: "5", color: "white" };
const BROWN: RunA = { profile: "k", size: "5", color: "brown" };
const OPEN: RunA = { profile: later, size: later, color: later };
const NO_COLOR: RunA = { profile: "k", size: "5", color: later };
const NO_SIZE: RunA = { profile: "k", size: later, color: "white" };
const DS: MaterialAnswers["ds"] = { kind: "rectPlain", size: "2x3", color: "white" };
/** the drawing of a test: gutters apart from each other (id, feet, what is chosen) and downspouts on them */
interface Plan { runs: { id: string; ft: number; a: RunA }[]; ds?: { id: string; run: string; a: DsA }[] }
function drawingOf(p: Plan): Drawing {
  let d: Drawing = { runs: p.runs.map((r, i) => ({ id: r.id, a: [0, i * 300], b: [r.ft * 12, i * 300], attrs: runFor(ch, 1, answersToDefaults(ch, { run: { ...(WHITE as MaterialAnswers["run"]), ...r.a }, ds: DS })) })), downspouts: [] };
  for (const x of p.ds ?? []) {
    const i = p.runs.findIndex((r) => r.id === x.run);
    if (i >= 0) d = addDownspout(d, x.id, [60, i * 300], 20, dsFor(ch, answersToDefaults(ch, { run: WHITE as MaterialAnswers["run"], ds: { ...DS, ...x.a } })), ch);
  }
  return d;
}
let n = 0;
const counted = new Map<string, ModuleLine[]>();
/** the lines the module writes for a drawing (counted once for a drawing: the chains of one seed come to the same drawings), each time with ids of its own */
const fresh = (d: Drawing): ModuleLine[] => {
  const k = JSON.stringify(d);
  if (!counted.has(k)) counted.set(k, linesFromParts(computeGutterParts(toMeasurement(d)).parts, catalog, (p) => p.key, () => "", undefined, M));
  return counted.get(k)!.map((l) => ({ ...l, id: `id${n++}` }));
};
type Line = EstimateDoc["options"][number]["lines"][number];
const counts = new Map<string, DrawingCount>();
/** the count of a drawing, kept: the chains of one drawing ask the same again and again */
function countOf(d: Drawing): DrawingCount {
  const k = JSON.stringify(d);
  const was = counts.get(k);
  if (was) return was;
  const c = countOfDrawing(d, undefined);
  const memo = new Map<string, ReadonlyMap<string, string>>();
  const kept: DrawingCount = { ...c, without: (ids) => memo.get(ids.join()) ?? (memo.set(ids.join(), c.without(ids)), memo.get(ids.join())!) };
  counts.set(k, kept);
  return kept;
}
/** «Смета» / «Обновить смету» of this drawing */
const update = (prev: EstimateDoc | undefined, p: Plan): EstimateDoc => {
  const d = drawingOf(p);
  return docWithLines(prev, fresh(d), M, () => newDoc(undefined), catalog, "Gutters", undefined, countOf(d));
};
const linesOf = (doc: EstimateDoc) => doc.options[0]!.lines as (Line & { source?: ModuleLine["source"] })[];
const keyOf = (l: { source?: unknown }) => String((l.source as { key?: string } | undefined)?.key ?? "");
const isGutter = (l: { source?: unknown }) => keyOf(l).includes("part=gutter|");
const isPipe = (l: { source?: unknown }) => keyOf(l).includes("part=downspout|");
const isCap = (l: { source?: unknown }) => keyOf(l).includes("part=end_cap|");
const prop = (l: { source?: unknown }, k: string) => new RegExp(`\\|${k}=([^|]*)`).exec(keyOf(l))?.[1] ?? "";
/** a gutter line as a test reads it: colour (or «TBD»), feet, price, «на выбор» */
const g = (doc: EstimateDoc) => linesOf(doc).filter(isGutter).map((l) => [prop(l, "color"), String(l.quantity), l.unitPriceCents, !!l.optional]).sort();

type Item = (typeof catalog)[number];
const elsOf = (l: Line) => !!(l.source as { els?: string[] } | undefined)?.els?.length;
const of = (doc: EstimateDoc, on: (l: Line) => boolean = isGutter) => linesOf(doc).filter(on).map((l) => [prop(l, "color"), String(l.quantity), l.unitPriceCents]);
const edit = (doc: EstimateDoc, on: (l: Line) => boolean, p: Partial<Line> | null): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => (on(l) ? (p ? [{ ...l, ...p } as Line] : []) : [l])) })) });
const R = (...xs: [number, RunA][]): Plan => ({ runs: xs.map(([ft, a], i) => ({ id: `r${i}`, ft, a })) });
/** the list's price of a foot: the demo prices change */
const LIST = linesOf(update(undefined, R([10, WHITE]))).find(isGutter)!.unitPriceCents;
const BLACK: RunA = { profile: "k", size: "5", color: "black" };
/** the sum of the parts that have a colour */
const sum = (doc: EstimateDoc) => linesOf(doc).filter((l) => isGutter(l) || isCap(l) || isPipe(l)).filter((l) => !l.optional).reduce((a, l) => a + Math.round(Number(l.quantity) * l.unitPriceCents), 0);
const color = (c: string) => (l: Line) => isGutter(l) && prop(l, "color") === c;
/** counted, and once more: nothing moves */
const go = (doc: EstimateDoc | undefined, p: Plan, list = catalog) => { const at = (d: EstimateDoc | undefined) => { const dr = drawingOf(p); return docWithLines(d, freshOf(dr, list), M, () => newDoc(undefined), list, "Gutters", undefined, countOf(dr)); }; const a = at(doc); expect(at(a)).toEqual(a); return a; };
const freshOf = (d: Drawing, list: readonly Item[]) => linesFromParts(computeGutterParts(toMeasurement(d)).parts, list, (p) => p.key, () => `id${n++}`, undefined, M);

describe("#5624: another colour is the same line", () => {
  it("С1: the whole colour: the same line in its place — id, price, cost, quantity; only the word and the key are other", () => {
    const was = go(undefined, R([40, WHITE], [30, { ...WHITE, size: "6" }])), now = go(was, R([40, BROWN], [30, { ...WHITE, size: "6" }]));
    expect(now.options[0]!.lines.map((l) => l.id)).toEqual(was.options[0]!.lines.map((l) => l.id));
    expect(sum(now)).toBe(sum(was));
    expect(of(now)[0]).toEqual(["brown", "40", LIST]);
    const [a, b] = [linesOf(was)[0]!, linesOf(now)[0]!];
    expect([b.unitCostCents, b.catalogItemId, (b.source as { variant?: object }).variant]).toEqual([a.unitCostCents, a.catalogItemId, { attr: "color", value: "brown" }]);
    expect(b.name).toContain(keyOf(b) && "brown");
  });
  it("a price, a quantity, a name, a cost, «на выбор», hidden at $0 — each stays", () => {
    const was = go(undefined, R([40, WHITE]));
    for (const p of [{ unitPriceCents: 1500 }, { quantity: "47" }, { name: "My gutter" }, { unitCostCents: 77, source: { ...linesOf(was).find(isGutter)!.source, listed: undefined } }, { optional: true, selected: false }, { unitPriceCents: 0, clientVisible: false }] as Partial<Line>[]) {
      const typed = edit(was, isGutter, p), now = go(typed, R([40, BROWN]));
      const say = (d: EstimateDoc) => linesOf(d).filter(isGutter).map((l) => [l.id, String(l.quantity), l.unitPriceCents, l.unitCostCents, !!l.optional, l.clientVisible, "name" in p ? l.name : ""]);
      expect(say(now), JSON.stringify(p)).toEqual(say(typed));
      expect(sum(now)).toBe(sum(typed));
      expect(say(go(now, R([40, WHITE]))), JSON.stringify(p)).toEqual(say(typed));
    }
  });
  it("some of the gutters: the line keeps the rest, the new colour is a line of the same price and decisions; a hand quantity is not billed twice", () => {
    const was = go(undefined, R([30, WHITE], [20, WHITE])), next = R([30, BROWN], [20, WHITE]);
    expect(of(go(was, next)).sort()).toEqual([["brown", "30", LIST], ["white", "20", LIST]]);
    expect(of(go(edit(was, isGutter, { unitPriceCents: 1500 }), next)).sort()).toEqual([["brown", "30", 1500], ["white", "20", 1500]]);
    expect(of(go(edit(was, isGutter, { quantity: "60" }), next)).sort()).toEqual([["brown", "30", LIST], ["white", "30", LIST]]);
    expect(of(go(edit(was, isGutter, { quantity: "40" }), next)).sort()).toEqual([["brown", "30", LIST], ["white", "10", LIST]]);
    expect(of(go(edit(was, isGutter, { quantity: "0" }), next)).sort()).toEqual([["brown", "0", LIST], ["white", "0", LIST]]);
    // «на выбор» too
    expect(linesOf(go(edit(was, isGutter, { optional: true, selected: false }), next)).filter(isGutter).map((l) => !!l.optional)).toEqual([true, true]);
  });
  it("two colours at once: two lines still, and each of them may change", () => {
    const was = go(undefined, R([30, WHITE], [20, BROWN]));
    expect(of(was).sort()).toEqual([["brown", "20", LIST], ["white", "30", LIST]]);
    const priced = edit(was, color("white"), { unitPriceCents: 1500 });
    expect(of(go(priced, R([30, BLACK], [20, BROWN]))).sort()).toEqual([["black", "30", 1500], ["brown", "20", LIST]]);
    // both to new ones: by their feet
    expect(of(go(priced, R([30, BLACK], [20, WHITE]))).sort()).toEqual([["black", "30", 1500], ["white", "20", LIST]]);
    expect(of(go(priced, R([30, BROWN], [20, WHITE]))).sort()).toEqual([["brown", "30", 1500], ["white", "20", LIST]]);
    // a new gutter of another colour is a new line at the list's price
    expect(of(go(priced, R([30, WHITE], [20, BROWN], [10, BLACK]))).sort()).toEqual([["black", "10", LIST], ["brown", "20", LIST], ["white", "30", 1500]]);
  });
  it("С2: two colours became one: one line; typed quantities go along; with two prices — two lines of the one colour, each its own", () => {
    const was = go(undefined, R([30, WHITE], [20, BROWN])), one = R([30, BROWN], [20, BROWN]);
    expect(of(go(was, one))).toEqual([["brown", "50", LIST]]);
    expect(sum(go(was, one))).toBe(sum(was));
    expect(of(go(edit(was, color("white"), { quantity: "35" }), one))).toEqual([["brown", "55", LIST]]);
    expect(of(go(edit(was, color("brown"), { quantity: "25" }), one))).toEqual([["brown", "55", LIST]]);
    // two prices, or «на выбор» beside an obligatory one: two lines of the one colour, each its own — the sum is the same, the send is not held
    for (const c of ["white", "brown"]) for (const p of [{ unitPriceCents: 1500 }, { optional: true, selected: false }] as Partial<Line>[]) {
      const typed = edit(was, color(c), p), now = go(typed, one), what = `${c} ${JSON.stringify(p)}`;
      const say = (d: EstimateDoc) => linesOf(d).filter(isGutter).map((l) => [l.id, String(l.quantity), l.unitPriceCents, !!l.optional]).sort();
      expect(say(now), what).toEqual(say(typed));
      expect(linesOf(now).filter(isGutter).map((l) => prop(l, "color")), what).toEqual(["brown", "brown"]);
      expect([sum(now), sendIssues(now).gone, sendIssues(now).open], what).toEqual([sum(typed), [], []]);
      const [a, b] = [linesOf(now).find((l) => l.quantity === "30" && isGutter(l))!, linesOf(now).find((l) => l.quantity === "20" && isGutter(l))!];
      // a gutter drawn since: its feet once, both prices stay
      for (const add of [BROWN, WHITE]) {
        const more = go(now, R([30, BROWN], [20, BROWN], [10, add]));
        expect(linesOf(more).filter(isGutter).reduce((q, l) => q + Number(l.quantity), 0), what).toBe(60);
        for (const l of [a, b]) expect(linesOf(more).find((y) => y.id === l.id)?.unitPriceCents, what).toBe(l.unitPriceCents);
      }
      // one of them deleted — deleted still; back to two colours, or both to a third — the same two
      for (const l of [a, b]) expect(of(go(edit(now, (y) => y.id === l.id, null), one)).map(([, q]) => q), what).toEqual([l === a ? "20" : "30"]);
      for (const next of [R([30, WHITE], [20, BROWN]), R([30, BLACK], [20, BLACK])]) expect(say(go(now, next)), what).toEqual(say(typed));
    }
    // the gutter is erased, not of another colour: its line never takes another's of the same feet
    const priced = edit(go(undefined, R([30, WHITE], [30, BROWN])), color("white"), { unitPriceCents: 1500 });
    expect(of(go(priced, { runs: [{ id: "r1", ft: 30, a: BROWN }] })).sort()).toEqual([["brown", "30", LIST], ["white", "30", 1500]]);
    // …nor one whose line a person deleted, nor one their own line stands for; its pieces neither, whatever the feet
    for (const p of [{}, { unitPriceCents: 1500 }]) {
      const cut = edit(edit(go(undefined, R([30, WHITE], [20, BROWN])), (l) => (isGutter(l) || isCap(l)) && prop(l, "color") === "brown", null), (l) => isGutter(l) || isCap(l), p);
      const left = go(cut, { runs: [{ id: "r1", ft: 20, a: BROWN }] });
      expect(linesOf(left).filter((l) => (isGutter(l) || isCap(l)) && prop(l, "color") === "brown"), JSON.stringify(p)).toEqual([]);
      const o = was.options[0]!, item = linesOf(was).find(isGutter)!.catalogItemId;
      const own = { id: "own", name: "Mine", group: "material", quantity: "30", unit: "ft", unitPriceCents: 900, catalogItemId: item } as Line;
      const mine: EstimateDoc = edit({ ...was, options: [{ ...o, lines: [...o.lines.filter((l) => !isGutter(l) || prop(l, "color") === "white"), own], sections: o.sections?.map((x) => ({ ...x, keys: (x as { keys?: string[] }).keys?.filter((k) => !/part=gutter.*/.test(k) || /white/.test(k)) })) as never }] }, color("white"), p);
      expect(linesOf(go(mine, { runs: [{ id: "r1", ft: 30, a: BROWN }] })).filter((l) => isGutter(l) && prop(l, "color") === "brown"), JSON.stringify(p)).toEqual([]);
    }
    // an extra the client took beside one he did not; a copy of a line of its own gutters goes along with it
    const opt = edit(edit(was, color("white"), { optional: true, selected: true }), color("brown"), { optional: true, selected: false }), both = go(opt, one);
    expect(linesOf(both).filter(isGutter).map((l) => [String(l.quantity), !!l.selected]).sort()).toEqual([["20", false], ["30", true]]);
    const pinned = go(edit(was, color("white"), { unitPriceCents: 1500 }), one), o3 = pinned.options[0]!;
    const copied: EstimateDoc = { ...pinned, options: [{ ...o3, lines: o3.lines.flatMap((l) => (isGutter(l) && l.unitPriceCents === 1500 ? [l, { ...l, id: "copy", quantity: "5" }] : [l])) }] };
    expect(of(go(copied, R([30, WHITE], [20, BROWN]))).sort()).toEqual([["brown", "20", LIST], ["white", "30", 1500], ["white", "5", 1500]]);
    // both into a third colour at once
    for (const p of [{ unitPriceCents: 1500 }, { optional: true, selected: false }, { unitPriceCents: 0, clientVisible: false }] as Partial<Line>[]) for (const c of ["white", "brown"]) {
      const typed = edit(was, (l) => (isGutter(l) || isCap(l)) && prop(l, "color") === c, p), now = go(typed, R([30, BLACK], [20, BLACK]));
      expect([sum(now), sendIssues(now).gone], `${c} ${JSON.stringify(p)}`).toEqual([sum(typed), []]);
    }
    // some of the gutters into a colour that has a line of another price: they keep theirs
    const some = go(edit(go(undefined, R([30, WHITE], [10, WHITE], [20, BROWN])), color("white"), { unitPriceCents: 1500 }), R([30, WHITE], [10, BROWN], [20, BROWN]));
    expect(of(some).sort()).toEqual([["brown", "10", 1500], ["brown", "20", LIST], ["white", "30", 1500]]);
    // the typed price made the list's: one line again
    const typed = edit(was, color("white"), { unitPriceCents: 1500 });
    expect(of(go(edit(go(typed, one), (l) => l.unitPriceCents === 1500, { unitPriceCents: LIST, source: { ...linesOf(go(typed, one)).find((l) => l.unitPriceCents === 1500)!.source, by: undefined } as never }), one))).toEqual([["brown", "50", LIST]]);
  });
  it("С3: what a person deleted is not back in another colour, and hides no new gutter; a copy of a line goes along", () => {
    const was = go(undefined, R([40, WHITE]));
    for (const next of [R([40, BROWN]), R([40, BLACK]), R([40, WHITE])]) {
      const now = go(edit(was, isGutter, null), next);
      expect(of(now)).toEqual([]);
      expect(of(go(now, { runs: [...next.runs, { id: "new", ft: 10, a: next.runs[0]!.a === BLACK ? BROWN : BLACK }] })).map(([, q]) => q)).toEqual(["10"]);
    }
    // erased since, and one of another colour drawn in the same update or later: a new gutter, to be seen
    const cut = edit(go(undefined, R([40, WHITE], [20, { ...WHITE, size: "6" }])), color("white"), null);
    const two6: Plan["runs"][number] = { id: "r1", ft: 20, a: { ...WHITE, size: "6" } };
    for (const via of [cut, go(cut, { runs: [two6] })]) expect(of(go(via, { runs: [two6, { id: "new", ft: 7, a: BLACK }] })).filter(([c]) => c === "black")).toEqual([["black", "7", LIST]]);
    // beside another colour, into that colour and into a third: only the deleted gutter is away
    const pair = edit(go(undefined, R([30, WHITE], [20, BROWN])), color("white"), null);
    for (const a of [BROWN, BLACK, WHITE]) expect(of(go(pair, R([30, a], [20, BROWN])))).toEqual([["brown", "20", LIST]]);
    const o = was.options[0]!, two: EstimateDoc = { ...was, options: [{ ...o, lines: o.lines.flatMap((l) => (isGutter(l) ? [{ ...l, quantity: "25" }, { ...l, id: "copy", quantity: "15" }] : [l])) }] };
    expect(of(go(two, R([40, BROWN])))).toEqual([["brown", "25", LIST], ["brown", "15", LIST]]);
    // the copy above the line its own went into: the line of the part is still the part's, the copy a copy — again and longer
    const p2 = go(undefined, R([30, BLACK], [20, BROWN])), o2 = p2.options[0]!;
    const withCopy: EstimateDoc = { ...p2, options: [{ ...o2, lines: o2.lines.flatMap((l) => (color("black")(l) ? [l, { ...l, id: "copy", quantity: "7" }] : [l])) }] };
    expect(of(go(withCopy, R([30, BROWN], [20, BROWN])))).toEqual([["brown", "50", LIST], ["brown", "7", LIST]]);
    expect(of(go(go(withCopy, R([30, BROWN], [20, BROWN])), R([40, BROWN], [20, BROWN])))).toEqual([["brown", "60", LIST], ["brown", "7", LIST]]);
    // the person's own line on the same item holds no part of a line back
    const own = { id: "own", name: "Mine", group: "material", quantity: "1", unit: "ft", unitPriceCents: 900, catalogItemId: linesOf(was).find(isGutter)!.catalogItemId } as Line;
    const two0 = go(undefined, R([30, WHITE], [10, WHITE])), beside: EstimateDoc = { ...two0, options: [{ ...two0.options[0]!, lines: [...two0.options[0]!.lines, own] }] };
    expect(of(go(beside, R([30, BROWN], [10, WHITE]))).sort()).toEqual([["brown", "30", LIST], ["white", "10", LIST]]);
  });
  it("the lines that stood by their gutters already: typed, a copy in the colour they come to, one a gutter answered into (the fifth review)", () => {
    // a typed 0 beside a deleted colour is never below zero, a typed 60 is 60 in all
    for (const q of ["0", "60"]) {
      let doc = edit(go(undefined, R([30, WHITE], [20, WHITE], [10, BROWN])), color("brown"), null);
      doc = go(edit(go(doc, R([30, WHITE], [20, WHITE], [10, WHITE])), isGutter, { quantity: q }), R([30, WHITE], [20, WHITE], [10, WHITE]));
      const now = go(doc, R([30, WHITE], [20, BLACK], [10, WHITE]));
      expect(linesOf(now).filter(isGutter).reduce((a, l) => a + Number(l.quantity), 0), q).toBe(Number(q));
      expect(linesOf(now).filter(isGutter).every((l) => Number(l.quantity) >= 0), q).toBe(true);
    }
    // a copy in the colour the other line comes to, above its line too
    for (const above of [false, true]) {
      const was = go(undefined, R([40, WHITE], [30, BLACK])), o = was.options[0]!;
      const doc: EstimateDoc = { ...was, options: [{ ...o, lines: o.lines.flatMap((l) => (color("white")(l) ? [l, { ...l, id: "copy" }] : [l])) }] };
      if (above) doc.options[0]!.lines = [...doc.options[0]!.lines].reverse();
      const now = go(doc, R([40, WHITE], [30, WHITE]));
      expect(linesOf(now).filter((l) => isGutter(l) && !l.source!.gone).map((l) => String(l.quantity)).sort(), `${above}`).toEqual(["40", "70"]);
    }
    // a gutter answered into a line of a typed price; the line's other gutter of another colour since
    const doc = go(edit(go(undefined, R([30, WHITE], [20, NO_COLOR])), isGutter, { unitPriceCents: 1500 }), R([30, WHITE], [20, WHITE]));
    expect(of(go(doc, R([30, BROWN], [20, WHITE]))).sort()).toEqual([["brown", "30", 1500], ["white", "20", 1500]]);
    expect(of(go(doc, R([30, BROWN], [20, BLACK]))).sort()).toEqual([["black", "20", 1500], ["brown", "30", 1500]]);
  });
  it("a colour beside another change in one step — erased, waits for a choice, another size, longer, one more: every foot once, a line of an erased gutter is marked", () => {
    // the line of its own gutter is erased (waits again) while another gutter of the part takes a new colour
    const doc = go(edit(go(undefined, R([30, WHITE], [20, BROWN], [15, BROWN])), color("white"), { unitPriceCents: 1500 }), R([30, BROWN], [20, BROWN], [15, BROWN]));
    const live = (d: EstimateDoc) => linesOf(d).filter((l) => isGutter(l) && !l.source!.gone);
    expect(live(doc).map((l) => [String(l.quantity), l.unitPriceCents]).sort()).toEqual([["30", 1500], ["35", LIST]]);
    const erased = go(doc, { runs: [{ id: "r1", ft: 20, a: BLACK }, { id: "r2", ft: 15, a: BROWN }] });
    expect(live(erased).map((l) => [prop(l, "color"), String(l.quantity), l.unitPriceCents]).sort()).toEqual([["black", "20", LIST], ["brown", "15", LIST]]);
    expect(sendIssues(erased).gone).toHaveLength(1);
    let x = 11, steps = 0;
    const r = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
    const any = <T,>(ts: readonly T[]) => ts[Math.floor(r() * ts.length)]!;
    const states = [WHITE, BROWN, BLACK, WHITE, BROWN, NO_COLOR, { ...WHITE, size: "6" }, { ...BROWN, size: "6" }];
    for (let i = 0; i < 1000; i++) {
      let runs = Array.from({ length: 3 }, (_, k) => ({ id: `r${k}`, ft: 10 + 5 * Math.floor(r() * 6), a: any(states) as RunA })), ids = 3;
      let d = update(undefined, { runs });
      for (let k = 0; k < 4; k++) {
        for (const l of linesOf(d).filter((y) => isGutter(y) || isCap(y))) if (r() < 0.3) d = edit(d, (y) => y.id === l.id, any([{ unitPriceCents: 1500 }, { optional: true, selected: false }, { quantity: String(Math.floor(r() * 50)) }] as Partial<Line>[]));
        runs = runs.flatMap((y) => (r() < 0.12 && runs.length > 1 ? [] : [{ ...y, a: r() < 0.6 ? any(states) : y.a, ft: r() < 0.2 ? y.ft + 5 : y.ft }]));
        if (!runs.length || r() < 0.15) runs = [...runs, { id: `r${ids++}`, ft: 20, a: any(states) }];
        d = update(d, { runs });
        const sumOf = (ls: readonly { source?: unknown }[], on: (l: never) => boolean) => { const m: Record<string, number> = {}; for (const l of ls.filter((y) => on(y as never) && !(y.source as { gone?: true }).gone)) m[keyOf(l)] = (m[keyOf(l)] ?? 0) + Number((l.source as { qty: string }).qty); return m; };
        for (const on of [isGutter, isCap]) expect(sumOf(linesOf(d), on), `${i}.${k}`).toEqual(sumOf(fresh(drawingOf({ runs })), on));
        // (the lines: a word about a quantity of a choice taken back may go a count later, #5314)
        expect(linesOf(update(d, { runs })), `${i}.${k} again`).toEqual(linesOf(d));
        steps++;
      }
    }
    expect(steps).toBe(4000);
  }, 60_000);
  it("another build counted the drawing since (it keeps the section's memory and knows nothing of colours): what it remembers is not believed", () => {
    const was = go(undefined, R([20, BLACK], [40, BROWN])), other = go(undefined, R([20, BROWN], [40, BLACK]));
    // that build's lines over ours, its section's memory ours
    const theirs: EstimateDoc = { ...was, options: [{ ...was.options[0]!, lines: linesOf(other), sections: was.options[0]!.sections?.map((x) => ({ ...x, w: undefined })) }] };
    const typed = edit(theirs, color("brown"), { unitPriceCents: 1500 });
    expect(of(go(typed, R([20, BROWN], [40, BLACK]))).sort()).toEqual([["black", "40", LIST], ["brown", "20", 1500]]);
  });
  it("an estimate made before the colours were remembered: the whole house in another colour is the same line; a part a person deleted is not taken for it", () => {
    const old = (d: EstimateDoc): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, sections: o.sections?.map((y) => ({ ...y, colours: undefined, cw: undefined })) })) });
    const typed = edit(old(go(undefined, R([30, WHITE], [20, WHITE]))), isGutter, { unitPriceCents: 1500 });
    expect(of(go(typed, R([30, BROWN], [20, BROWN])))).toEqual([["brown", "50", 1500]]);
    const cut = edit(old(go(undefined, R([20, BROWN], [20, WHITE]))), (l) => (isGutter(l) || isCap(l)) && prop(l, "color") === "white", null);
    expect(linesOf(go(cut, { runs: [{ id: "r1", ft: 20, a: WHITE }] })).filter((l) => (isGutter(l) || isCap(l)) && !l.source!.gone)).toEqual([]);
  });
  it("a list of before with an item for every colour: the price and the cost stay, the item is the new colour's; the same with no price for it", () => {
    const gutter = linesOf(go(undefined, R([40, WHITE]))).find(isGutter)!, base = catalog.find((c) => c.id === gutter.catalogItemId)!;
    const each = (brown: number | null): Item[] => [...catalog.filter((c) => c.id !== base.id), { ...base, id: "w", kind: "service", name: "Gutter White", attributes: { ...base.attributes, color: "white" }, priceCents: 1200, costCents: 500 } as Item, ...(brown === null ? [] : [{ ...base, id: "b", kind: "service", name: "Gutter Brown", attributes: { ...base.attributes, color: "brown" }, priceCents: brown, costCents: 600, placeholder: !brown } as Item])];
    for (const brown of [1200, 1300, 0, null]) {
      const list = each(brown), was = go(undefined, R([30, WHITE], [20, WHITE]), list);
      expect(of(was)).toEqual([["white", "50", 1200]]);
      for (const next of [R([30, BROWN], [20, BROWN]), R([30, BROWN], [20, WHITE])]) {
        const now = go(was, next, list), ls = linesOf(now).filter(isGutter);
        expect(sum(now), `${brown}`).toBe(sum(was));
        // a name and a price typed: the item is the new colour's all the same (one with no price yet is passed by, #5701)
        if (brown !== null) for (const l of linesOf(go(edit(was, isGutter, { name: "My gutter", unitPriceCents: 1500 }), next, list)).filter((x) => isGutter(x) && prop(x, "color") === "brown")) expect([l.name, l.unitPriceCents, l.catalogItemId]).toEqual(["My gutter", 1500, brown ? "b" : "w"]);
        for (const l of ls.filter((x) => prop(x, "color") === "brown")) expect([l.unitPriceCents, l.catalogItemId, sendIssues(now).noPrice.some((x) => x.lineId === l.id)], `${brown}`).toEqual([1200, brown ? "b" : "w", false]);
      }
    }
  });
  it("1500 random estimates: any prices, quantities (0 too), «на выбор», hidden, copies, deleted and own lines — the colour alone moves neither the sum nor the feet, a copy stays, a deleted gutter stays deleted, again — nothing", () => {
    let x = 7, changed = 0, apart = 0;
    const r = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
    const any = <T,>(ts: readonly T[]) => ts[Math.floor(r() * ts.length)]!;
    const billed = (d: EstimateDoc) => linesOf(d).filter((l) => isGutter(l) || isCap(l) || isPipe(l)).filter((l) => !l.optional || l.selected).reduce((a, l) => a + Math.round(Number(l.quantity) * l.unitPriceCents), 0);
    for (let i = 0; i < 1500; i++) {
      const COLOURS = [WHITE, BROWN, BLACK];
      let runs = Array.from({ length: 2 + Math.floor(r() * 3) }, (_, k) => ({ id: `r${k}`, ft: 10 + 5 * Math.floor(r() * 6), a: r() < 0.15 ? NO_COLOR : any(COLOURS) as RunA }));
      let ds = runs.filter(() => r() < 0.4).map((y, k) => ({ id: `d${k}`, run: y.id, a: { color: any(["white", "brown"]) } as DsA }));
      let doc = update(undefined, { runs, ds });
      // the choices made: from here every gutter has a colour
      const hand = () => {
        for (const l of linesOf(doc).filter((y) => isGutter(y) || isCap(y) || isPipe(y))) {
          const on = (y: Line) => y.id === l.id, k = r();
          if (k < 0.12) doc = edit(doc, on, { unitPriceCents: any([1500, 1700]) });
          else if (k < 0.24) doc = edit(doc, on, { quantity: String(Math.floor(r() * 60)) });
          else if (k < 0.32) doc = edit(doc, on, { optional: true, selected: r() < 0.5 });
          else if (k < 0.37) doc = edit(doc, on, { unitPriceCents: 0, clientVisible: false });
          // (a line deleted beside its copy leaves the copy for the part's own line)
          else if (k < 0.42 && !linesOf(doc).some((y) => y.id !== l.id && keyOf(y) === keyOf(l))) doc = edit(doc, on, null);
          else if (k < 0.5) { const o = doc.options[0]!; doc = { ...doc, options: [{ ...o, lines: o.lines.flatMap((y) => (y.id === l.id ? [y, { ...y, id: `copy-${n++}`, quantity: "3" }] : [y])) }] }; }
        }
      };
      hand();
      runs = runs.map((y) => (y.a === NO_COLOR ? { ...y, a: any(COLOURS) } : y));
      doc = update(doc, { runs, ds });
      doc = update(doc, { runs, ds });
      for (let k = 0; k < 3; k++) {
        if (k) hand(), (doc = update(doc, { runs, ds }));
        const live = (d: EstimateDoc) => linesOf(d).filter((l) => (isGutter(l) || isCap(l) || isPipe(l)) && !l.source!.gone);
        const feet = (d: EstimateDoc) => [isGutter, isCap, isPipe].map((on) => live(d).filter((l) => on(l) && !l.id.startsWith("copy")).reduce((a, l) => a + Number(l.source!.qty), 0));
        const was = { sum: billed(doc), feet: feet(doc), copies: live(doc).filter((l) => l.id.startsWith("copy")).map((l) => [l.id, String(l.quantity)]).sort() };
        runs = runs.map((y) => (r() < 0.5 ? { ...y, a: any(COLOURS) } : y));
        ds = ds.map((y) => (r() < 0.3 ? { ...y, a: { color: any(["white", "brown"]) } } : y));
        const now = update(doc, { runs, ds }), what = `${i}.${k}`;
        if (live(now).some((l) => elsOf(l))) apart++;
        expect({ sum: billed(now), feet: feet(now), copies: live(now).filter((l) => l.id.startsWith("copy")).map((l) => [l.id, String(l.quantity)]).sort() }, what).toEqual(was);
        expect(linesOf(now).every((l) => Number(l.quantity) >= 0), what).toBe(true);
        expect(new Set(linesOf(now).map((l) => l.id)).size, what).toBe(linesOf(now).length);
        expect(update(now, { runs, ds }), `${what} again`).toEqual(now);
        changed++;
        doc = now;
      }
    }
    expect([changed, apart > 300]).toEqual([4500, true]);
  }, 60_000);
});
