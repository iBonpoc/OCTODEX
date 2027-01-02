/**
 * unit:gutterUndecidedLots — #5314, the fourth round: the lines that waited for a choice are counted ANEW from the drawing and the person's
 * decisions (`settleLots`), never from what the estimate said before. The seven finds of the third review, each red on 3c392989e, and the
 * properties checked on random chains of answers, hand changes, deletions and updates (a fixed seed).
 */
import { computeGutterParts, GUTTER_PARTS_VERSION } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { makeSeed } from "@/data/seed";
import type { EstimateDoc } from "@/data/types";
import { linesFromCatalog, mayForce, newDoc, sendIssues } from "@/features/estimateDoc";
import { duplicateLine, replaceLine } from "@/features/estimateRows";
import { editedTemplate, fromTemplate, templateForEdit, templateOfEstimate } from "@/features/estimateTemplate";
import { addDownspout } from "@/modules/gutters/canvas/edit";
import { dsFor, runFor } from "@/modules/gutters/canvas/toolDefaults";
import { deletedOf } from "@/modules/gutters/deletedLines";
import { answersToDefaults, type MaterialAnswers } from "@/modules/gutters/draw/materialAnswers";
import { countOfDrawing } from "@/modules/gutters/drawingCount";
import { linesFromParts, resyncAll, waitedForChoice, type DrawingCount, type ModuleLine } from "@/modules/gutters/estimate";
import { detachDoc, docWithLines, estimateAction, staleMeasurements } from "@/modules/gutters/estimateLink";
import { toElements } from "@/modules/gutters/canvas/model";
import { toStored } from "@/modules/gutters/canvas/undecided";
import { chosenEstimate } from "@/modules/gutters/purchase";
import { docWithLines as olderDocWithLines } from "./support/olderBuild/docWithLines";
import { linesFromParts as olderLinesFromParts } from "./support/olderBuild/estimate";
import { handChanges } from "@/modules/gutters/estimate";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import gutters from "@/modules/gutters/module";
import { choicesFor } from "@/modules/gutters/settings";
import { keepPrices } from "@/modules/gutters/recount";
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
const edit = (doc: EstimateDoc, on: (l: Line) => boolean, p: Partial<Line> | null): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => (on(l) ? (p ? [{ ...l, ...p }] : []) : [l])) })) });
const open = (l: Line) => isGutter(l) && keyOf(l).includes("TBD");
const ids = (doc: EstimateDoc) => linesOf(doc).map((l) => l.id);
const extra = { optional: true, selected: false };

describe("#5314 the third review's finds — each red before the count was made anew", () => {
  it("№1: a line divided twice into the same part never gets an id the estimate has", () => {
    const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }, { id: "r2", ft: 40, a: b }, { id: "r3", ft: 40, a: OPEN }] });
    let doc = edit(update(undefined, p(OPEN, OPEN)), isGutter, { unitPriceCents: 1500 });
    doc = update(doc, p(WHITE, OPEN));
    doc = update(doc, p(BROWN, OPEN));
    doc = update(doc, p(BROWN, WHITE));
    expect(g(doc)).toEqual([["TBD", "40", 1500, false], ["brown", "40", 1500, false], ["white", "40", 1500, false]]);
    expect(new Set(ids(doc)).size).toBe(ids(doc).length);
  });
  it("№2а, №2б: «на выбор» and an obligatory line of one part each keep their own gutters — longer, repainted", () => {
    const p = (ft: number, b: RunA): Plan => ({ runs: [{ id: "r1", ft, a: WHITE }, { id: "r2", ft: 40, a: b }] });
    let doc = edit(update(undefined, p(40, OPEN)), open, extra);
    doc = update(doc, p(40, WHITE));
    expect(g(doc)).toEqual([["white", "40", 213, false], ["white", "40", 213, true]]);
    doc = update(doc, p(60, WHITE));
    expect(g(doc)).toEqual([["white", "40", 213, true], ["white", "60", 213, false]]);
    doc = update(doc, p(60, BROWN));
    expect(g(doc)).toEqual([["brown", "40", 213, true], ["white", "60", 213, false]]);
  });
  it("#5457: gutters of a broken length (40′ 3″) — each line is whole feet, up, once; whatever the order of the answers, and again", () => {
    const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 40.25, a }, { id: "r2", ft: 40.25, a: b }, { id: "r3", ft: 20.25, a: WHITE }] });
    const first = edit(update(undefined, p(OPEN, OPEN)), open, { unitPriceCents: 1500 });
    expect(g(first)).toEqual([["TBD", "81", 1500, false], ["white", "21", 213, false]]); // 80′ 6″, 20′ 3″
    const end = [["brown", "41", 1500, false], ["white", "21", 213, false], ["white", "41", 1500, false]];
    for (const step of [p(WHITE, OPEN), p(OPEN, BROWN), p(WHITE, BROWN)]) {
      const doc = update(update(first, step), p(WHITE, BROWN));
      expect(g(doc)).toEqual(end);
      expect(g(update(doc, p(WHITE, BROWN)))).toEqual(end);
      expect(linesOf(doc).filter(isGutter).every((l) => !handChanges(l as never).qty)).toBe(true);
    }
    // the same decisions — one line of the sum: 100′ 9″
    expect(g(update(update(undefined, p(OPEN, OPEN)), p(WHITE, WHITE)))).toEqual([["white", "101", 213, false]]);
  });
  it("№2в: two lines answered in one update — each part is «на выбор» as its own line was", () => {
    const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 10, a }, { id: "r2", ft: 30, a: b }] });
    const doc = edit(update(undefined, p(NO_COLOR, OPEN)), (l) => isGutter(l) && !prop(l, "size").includes("TBD"), extra);
    expect(g(update(doc, p(BROWN, WHITE)))).toEqual([["brown", "10", 213, true], ["white", "30", 213, false]]);
  });
  it("#5571: a hidden line that waited: answered — at $0, hidden, waits for nothing; divided — each part so; never joined with a line the client sees", () => {
    const hide = (doc: EstimateDoc): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (isGutter(l) && waitedForChoice(l) ? { ...l, clientVisible: false } : l)) })) });
    const gutters = (doc: EstimateDoc) => linesOf(doc).filter(isGutter);
    const plan = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "a", ft: 40, a }, { id: "b", ft: 30, a: b }] });
    // one line of two gutters, hidden; each answered its own way
    const two = update(hide(update(undefined, plan(NO_SIZE, NO_SIZE))), plan(WHITE, BROWN));
    expect(gutters(two).map((l) => [l.unitPriceCents, l.clientVisible])).toEqual([[0, false], [0, false]]);
    expect([sendIssues(two).open, sendIssues(two).noPrice.filter((x) => gutters(two).some((l) => l.id === x.lineId))]).toEqual([[], []]);
    expect(update(two, plan(WHITE, BROWN))).toEqual(two);
    // the hidden one answered into the part of a seen one: two lines, the seen one alone is billed
    const one = gutters(update(hide(update(undefined, plan(NO_SIZE, WHITE))), plan(WHITE, WHITE)));
    expect(one.map((l) => [String(l.quantity), l.unitPriceCents > 0, l.clientVisible]).sort()).toEqual([["30", true, undefined], ["40", false, false]]);
    // «Удалить замер», a copy: the mark goes along — quiet while hidden, «нет цены» once shown
    const own = gutters(two)[0]!, free = detachDoc(two, M).options[0]!.lines.find((l) => l.id === own.id)!;
    const copy = duplicateLine(linesOf(two), own.id, () => "copy")!.lines.find((l) => l.id === "copy")!;
    for (const l of [free, copy]) {
      const says = (x: Line) => sendIssues({ ...two, options: [{ ...two.options[0]!, lines: [x] }] }).noPrice.length;
      expect([says(l), says({ ...l, clientVisible: undefined })]).toEqual([0, 1]);
    }
    // the recount by itself: a seen line repainted in the same count is billed once, the hidden part stays
    const three = (a: RunA, b: RunA, c: RunA): Plan => ({ runs: [{ id: "a", ft: 40, a }, { id: "b", ft: 10, a: b }, { id: "c", ft: 30, a: c }] });
    const was = hide(update(undefined, three(NO_SIZE, NO_SIZE, WHITE)));
    const only = (doc: EstimateDoc): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.filter(isGutter) })) });
    const now = keepPrices(only(was), only(update(was, three(WHITE, { ...BROWN, size: "6" }, BROWN))));
    expect(gutters(now).map((l) => [String(l.quantity), l.unitPriceCents > 0]).sort()).toEqual([["10", false], ["30", true], ["40", false]]);
  });
  it("№3: what a person deleted stays deleted — one by one or at once; and a deleted line takes no feet of another", () => {
    const p = (ft: number, b: RunA, c: RunA): Plan => ({ runs: [{ id: "r1", ft, a: WHITE }, { id: "r2", ft: 20, a: b }, { id: "r3", ft: 30, a: c }] });
    const noWhite = edit(update(undefined, p(10, OPEN, OPEN)), (l) => isGutter(l) && !open(l), null);
    expect(g(update(update(noWhite, p(10, WHITE, OPEN)), p(10, WHITE, WHITE)))).toEqual([["white", "50", 213, false]]);
    expect(g(update(noWhite, p(10, WHITE, WHITE)))).toEqual([["white", "50", 213, false]]);
    const noOpen = edit(update(undefined, p(10, OPEN, OPEN)), open, null);
    expect(g(update(noOpen, p(15, OPEN, OPEN)))).toEqual([["white", "15", 213, false]]);
    expect(g(update(update(noOpen, p(15, WHITE, OPEN)), p(15, WHITE, WHITE)))).toEqual([["white", "15", 213, false]]);
  });
  it("#5407: a number of end caps typed into the part's own line stays, in any order of the answers; longer, back, typed anew and taken off", () => {
    const p = (b: RunA, c?: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a: BROWN }, { id: "r2", ft: 30, a: b }, ...(c ? [{ id: "r3", ft: 20, a: c }] : [])] });
    const caps = (doc: EstimateDoc) => linesOf(doc).filter(isCap).map((l) => [prop(l, "color"), String(l.quantity), String(l.source!.qty)]).sort();
    const typed = edit(update(undefined, p(OPEN)), isCap, { quantity: "9" });
    for (const via of [[], [p(NO_COLOR)], [p(NO_SIZE)], [p(NO_SIZE), p(NO_COLOR)]]) {
      const said: unknown[] = [];
      const d = drawingOf(p(BROWN)), before = via.reduce(update, typed);
      const now = docWithLines(before, fresh(d), M, () => newDoc(undefined), catalog, "Gutters", (r) => void said.push(...r), countOf(d));
      expect(caps(now)).toEqual([["brown", "9", "4"]]);
      expect(said.filter((x) => (x as { unit: string }).unit === "ea")).toEqual([]);
      expect(update(now, p(BROWN))).toEqual(now);
      // one of them another way since: still theirs; a new number, and the drawing's own
      expect(caps(update(now, { runs: [p(BROWN).runs[0]!] }))).toEqual([["brown", "9", "2"]]);
      expect(caps(update(edit(now, isCap, { quantity: "12" }), p(BROWN)))).toEqual([["brown", "12", "4"]]);
      expect(caps(update(update(edit(now, isCap, { quantity: "4" }), p(BROWN)), { runs: [p(BROWN).runs[0]!] }))).toEqual([["brown", "2", "2"]]);
    }
    // the line's first gutter leaves it — another size, erased: the number stays; a new one, or the drawing's own given back, is the last word
    for (const via of [p(NO_COLOR), p(NO_SIZE)]) for (const r1 of [[{ id: "r1", ft: 40, a: { ...BROWN, size: "6" } }], []]) {
      const q = (...more: Plan["runs"]): Plan => ({ runs: [...r1, { id: "r2", ft: 30, a: BROWN }, ...more] });
      const five = (d: EstimateDoc) => linesOf(d).filter((l) => isCap(l) && prop(l, "size") === "5" && !l.source!.gone).map((l) => String(l.quantity));
      const left = update(update(update(typed, via), p(BROWN)), q()), r3 = { id: "r3", ft: 20, a: BROWN };
      expect(five(left)).toEqual(["9"]);
      const caps5 = (l: Line) => isCap(l) && prop(l, "size") === "5";
      expect(five(update(edit(left, caps5, { quantity: "3" }), q(r3)))).toEqual(["3"]);
      expect(five(update(edit(left, caps5, { quantity: "2" }), q(r3)))).toEqual(["4"]);
    }
    // the drawing comes to the very number on the way: it is the person's still
    const four = edit(update(undefined, p(NO_COLOR, NO_COLOR)), (l) => isCap(l) && prop(l, "color") === "brown", { quantity: "4" });
    for (const via of [[], [p(BROWN, NO_COLOR)], [p(NO_COLOR, BROWN)]]) expect(caps(update(via.reduce(update, four), p(BROWN, BROWN)))).toEqual([["brown", "4", "6"]]);
    const open4 = edit(update(undefined, p(OPEN, OPEN)), isCap, { quantity: "4" });
    for (const via of [[], [p(BROWN, OPEN)], [p(OPEN, BROWN)]]) expect(caps(update(via.reduce(update, open4), p(BROWN, BROWN)))).toEqual([["brown", "4", "6"]]);
    // a number the window «Изменить» wrote (#5517) stays too, and is the module's: no mark of a person's
    const win = edit(update(update(undefined, p(NO_COLOR)), p(BROWN)), isCap, { quantity: "9" });
    const linked = { ...win, options: win.options.map((o) => ({ ...o, lines: o.lines.map((l) => (isCap(l) ? { ...l, source: { ...l.source!, linked: { qty: "9" } } as never } : l)) })) } as EstimateDoc;
    const again = update(linked, p(BROWN));
    expect(caps(again)).toEqual([["brown", "9", "4"]]);
    expect((linesOf(again).find(isCap)!.source as { typed?: string }).typed).toBeUndefined();
    // the supplier's order of what was sold: the 9 and the 2 that waited
    const sold = edit(update(undefined, p(NO_COLOR)), (l) => isCap(l) && prop(l, "color") === "brown", { quantity: "9" });
    expect(linesOf(orderOf(sold, p(BROWN))).filter(isCap).reduce((a, l) => a + Number(l.quantity), 0)).toBe(11);
    const sold3 = edit(update(undefined, p(NO_COLOR, NO_COLOR)), (l) => isCap(l) && prop(l, "color") === "brown", { quantity: "9" });
    for (const c of [BROWN, WHITE]) expect(linesOf(orderOf(sold3, p(BROWN, c))).filter(isCap).reduce((a, l) => a + Number(l.quantity), 0)).toBe(13);
    // three gutters, both orders
    const three = edit(update(undefined, p(NO_COLOR, OPEN)), (l) => isCap(l) && prop(l, "color") === "brown", { quantity: "9" });
    for (const via of [[], [p(BROWN, OPEN)], [p(NO_COLOR, BROWN)], [p(NO_COLOR, NO_COLOR)]]) expect(caps(update(via.reduce(update, three), p(BROWN, BROWN)))).toEqual([["brown", "9", "6"]]);
  });
  it("№4: a copy of a line that waits never goes to the client at $0", () => {
    const p = (a: RunA): Plan => ({ runs: [{ id: "r1", ft: 56, a }] });
    let doc = update(undefined, p(NO_SIZE));
    const row = linesOf(doc).find(open)!;
    const d = duplicateLine(doc.options[0]!.lines, row.id, () => "copy")!;
    doc = { ...doc, options: [{ ...doc.options[0]!, lines: d.lines.map((l) => (l.id === row.id ? { ...l, quantity: "40" } : l.id === "copy" ? { ...l, quantity: "16" } : l)) }] };
    doc = update(doc, p(WHITE));
    const copy = linesOf(doc).find((l) => l.id === "copy")!;
    expect([copy.quantity, copy.unitPriceCents]).toEqual(["16", 0]);
    const issues = sendIssues(doc);
    expect(issues.noPrice.map((x) => x.lineId)).toEqual(["copy"]);
    expect(mayForce(issues)).toBe(false);
    // the line itself is answered: the person's 40′ stays (one answer for the whole line)
    expect(g(doc)).toEqual([["white", "40", 213, false]]);
  });
  it("№6: «нет цены» of a template's line lives through «Дублировать» in the template's editor", () => {
    const doc = update(undefined, { runs: [{ id: "r1", ft: 40, a: NO_SIZE }] });
    const tpl = templateOfEstimate({ catalog, customers: [], costsVisible: true } as never, { customerId: "c", doc }, "T")!;
    const live = { id: tpl.id, name: "T", doc: tpl.doc, costs: {} } as never;
    const inEditor = templateForEdit(live, true);
    const row = inEditor.options[0]!.lines.find((l) => l.unitPriceCents === 0 && l.unit === "ft")!;
    const copied = { ...inEditor, options: [{ ...inEditor.options[0]!, lines: duplicateLine(inEditor.options[0]!.lines, row.id, () => "copy")!.lines }] };
    const saved = editedTemplate(live, copied, true, "T")!;
    const made = fromTemplate(saved.doc, catalog, {}, true);
    const unpriced = sendIssues(made.doc).noPrice;
    expect(unpriced).toHaveLength(2);
    expect(mayForce(sendIssues(made.doc))).toBe(false);
  });
  it("№7: two hand prices are never one line; a hand price and the list's neither", () => {
    const p = (a: RunA, b: RunA, c?: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }, { id: "r2", ft: 40, a: b }, ...(c ? [{ id: "r3", ft: 40, a: c }] : [])] });
    let doc = update(undefined, p(NO_SIZE, NO_COLOR));
    doc = edit(doc, (l) => isGutter(l) && prop(l, "size").includes("TBD"), { unitPriceCents: 1500 });
    doc = edit(doc, (l) => isGutter(l) && prop(l, "color") === "TBD", { unitPriceCents: 1700 });
    const both = update(doc, p(WHITE, WHITE));
    expect(g(both)).toEqual([["white", "40", 1500, false], ["white", "40", 1700, false]]);
    expect(new Set(ids(both)).size).toBe(ids(both).length);
    expect(g(update(both, p(WHITE, WHITE)))).toEqual(g(both));
    // beside the list's price: the line of the price list keeps its own feet at its own price
    let one = edit(update(undefined, p(WHITE, NO_SIZE)), open, { unitPriceCents: 1500 });
    one = update(one, p(WHITE, WHITE));
    expect(g(one)).toEqual([["white", "40", 1500, false], ["white", "40", 213, false]]);
  });
});

describe("#5590: an expense the person put in the place of a line that waited for a choice", () => {
  const ads = { id: "ads", kind: "service", name: "Ads", unit: "ea", priceCents: 0, costCents: 5000 } as never;
  const put = (doc: EstimateDoc, on: (l: Line) => boolean): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (on(l) ? replaceLine(l, linesFromCatalog(ads, [ads])[0]!) : l)) })) });
  const is = (doc: EstimateDoc) => linesOf(doc).filter(isGutter).map((l) => [prop(l, "color"), String(l.quantity), l.unitPriceCents, l.catalogItemId === "ads" ? [l.name, l.unitCostCents] : "list"]).sort();
  const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }, { id: "r2", ft: 30, a: b }, { id: "r3", ft: 20, a: WHITE }] });
  it("answered at once, one by one, in any order: the expense goes with its gutters and is never joined with a line of the list", () => {
    const doc = put(update(undefined, p(NO_SIZE, NO_SIZE)), open);
    const end = [["brown", "40", 0, ["Ads", 5000]], ["white", "20", 213, "list"], ["white", "30", 0, ["Ads", 5000]]];
    const last = p(BROWN, WHITE);
    for (const via of [[], [p(BROWN, NO_SIZE)], [p(NO_SIZE, WHITE)]]) {
      const now = update(via.reduce(update, doc), last);
      expect(is(now)).toEqual(end);
      expect(update(now, last)).toEqual(now);
    }
  });
});

/** an older build's «Обновить» over the estimate: it writes each line's `source` anew and knows nothing of `els` — the section's memory stays */
const olderBuild = (doc: EstimateDoc): EstimateDoc => ({
  ...doc,
  options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => {
    const { els: _e, only: _o, own: _w, by: _b, ...src } = (l.source ?? {}) as Record<string, unknown>;
    return { ...l, source: src } as unknown as typeof l;
  }) })),
});
const feet = (doc: EstimateDoc) => linesOf(doc).filter((l) => isGutter(l) && !(l.source as { gone?: boolean }).gone).reduce((a, l) => a + Number(l.quantity), 0);

describe("#5314 the fifth review — red before", () => {
  it("№1: new → older → new build: a line the older build wrote anew is not «deleted» — its feet stay, open and answered; a line a person deleted still is", () => {
    for (const o of [NO_COLOR, NO_SIZE]) {
      const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }, { id: "r2", ft: 40, a: b }] });
      const old = olderBuild(update(undefined, p(o, o)));
      expect(feet(update(old, p(o, o)))).toBe(80);
      expect(mayForce(sendIssues(update(old, p(o, o))))).toBe(o === NO_COLOR);
      expect(linesOf(update(old, p(o, o))).filter((l) => isGutter(l) && waitedForChoice(l))).toHaveLength(1);
      expect(g(update(old, p(BROWN, BROWN)))).toEqual([["brown", "80", 213, false]]);
      expect(g(update(update(old, p(BROWN, o)), p(BROWN, BROWN)))).toEqual([["brown", "80", 213, false]]);
      // the older build answered one itself (its own line of the chosen part, no `els`)
      const mixed = olderBuild(update(update(undefined, p(o, o)), p(WHITE, o)));
      expect(feet(update(mixed, p(WHITE, WHITE)))).toBe(80);
    }
    // and the person's own deletion beside a plain line of the same part is a deletion still (the third review's №3)
    const q = (ft: number, b: RunA): Plan => ({ runs: [{ id: "r1", ft, a: WHITE }, { id: "r2", ft: 20, a: b }] });
    const cut = edit(update(undefined, q(10, NO_COLOR)), open, null);
    expect(g(update(update(cut, q(10, NO_COLOR)), q(15, WHITE)))).toEqual([["white", "15", 213, false]]);
  });
  it("№2: a quantity typed on the gutter and one typed on its end caps are two words — both stay, at «Обновить» and with the answer", () => {
    const p = (a: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }] });
    const cap = (l: Line) => keyOf(l).includes("part=end_cap|");
    const typed = edit(edit(update(undefined, p(NO_COLOR)), isGutter, { quantity: "90" }), cap, { quantity: "4" });
    for (const to of [NO_COLOR, BROWN]) {
      const now = update(typed, p(to));
      expect([linesOf(now).find(isGutter)!.quantity, linesOf(now).find(cap)!.quantity]).toEqual(["90", "4"]);
      expect(update(now, p(to))).toEqual(now);
    }
  });
  it("№3: the count without some gutters is made once for a list of them — however many options ask", () => {
    const d = drawingOf({ runs: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, ft: 20, a: NO_COLOR })) });
    const c = countOfDrawing(d, undefined);
    expect(c.without(["r1", "r2"])).toBe(c.without(["r1", "r2"]));
    expect(c.without([])).toBe(c.without([]));
    expect(c.without(["r1"])).not.toBe(c.without(["r2"]));
    // three options of one estimate: the second and the third ask nothing new
    const asked: string[] = [];
    const spy: DrawingCount = { ...c, without: (ids) => (asked.push(ids.join()), c.without(ids)) };
    const doc = docWithLines(undefined, fresh(d), M, () => newDoc(undefined), catalog, "Gutters", undefined, spy);
    const n1 = new Set(asked).size;
    const three = { ...doc, options: [0, 1, 2].map((i) => ({ ...doc.options[0]!, id: `o${i}`, lines: doc.options[0]!.lines.map((l) => ({ ...l, id: `${l.id}-${i}` })) })) };
    asked.length = 0;
    docWithLines(three, fresh(d), M, () => newDoc(undefined), catalog, "Gutters", undefined, spy);
    expect(new Set(asked).size).toBeLessThanOrEqual(n1);
    expect(asked.length).toBeGreaterThan(new Set(asked).size);
  });
});

describe("#5314 the fifth review — the order and the stale estimate", () => {
  const dbOf = (e: unknown, p: Plan, status: "ready" | "draft" = "ready") =>
    ({ catalog, company: undefined, estimates: [e], moduleData: { gutters: { measurements: [{ id: M, label: null, status, propertyId: "p1", leadId: null }], elements: toElements(drawingOf(p), M), revisions: [] } } }) as never;
  const p = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 40, a }, { id: "r2", ft: 40, a: b }] });
  it("№1: the supplier's order after new → older → new build: every foot of the gutter, in the chosen colour", () => {
    for (const o of [NO_COLOR, NO_SIZE]) {
      const doc = olderBuild(update(undefined, p(o, o)));
      const e = { id: "e-1", status: "approved", approval: { addonIds: [] }, doc };
      const out = chosenEstimate({ estimateId: "e-1" }, dbOf(e, p(BROWN, BROWN)), e as never).doc!.options[0]!.lines.filter(isGutter);
      expect(out.reduce((a, l) => a + Number(l.quantity), 0)).toBe(80);
      expect(out.every((l) => prop(l, "color") === "brown" && !keyOf(l).includes("TBD"))).toBe(true);
    }
  });
  it("№4: lines that wait, a drawing that waits for nothing, the measurement «ready» (a conflict of versions): the estimate is behind — «Обновить»", () => {
    const m = { id: M, status: "ready" as const, leadId: null, propertyId: "p1" };
    for (const o of [NO_COLOR, NO_SIZE]) {
      const e = { id: "e-1", status: "draft", doc: update(undefined, p(o, WHITE)) } as never;
      expect(estimateAction(dbOf(e, p(BROWN, WHITE)), m, true)).toEqual({ kind: "update", estimateId: "e-1" });
      expect(staleMeasurements(dbOf(e, p(BROWN, WHITE)), e).map((x) => x.id)).toEqual([M]);
      // still open — nothing to update; answered and updated — nothing either
      expect(estimateAction(dbOf(e, p(o, WHITE)), m, true).kind).toBe("open");
      expect(staleMeasurements(dbOf(e, p(o, WHITE)), e)).toEqual([]);
      const done = { id: "e-1", status: "draft", doc: update(update(undefined, p(o, WHITE)), p(BROWN, WHITE)) } as never;
      expect(estimateAction(dbOf(done, p(BROWN, WHITE)), m, true).kind).toBe("open");
      // a signed estimate is never changed: its order is counted from the drawing itself
      const signed = { id: "e-1", status: "approved", doc: update(undefined, p(o, WHITE)) } as never;
      expect(estimateAction(dbOf(signed, p(BROWN, WHITE)), m, true)).toMatchObject({ kind: "open", signed: true });
      expect(staleMeasurements(dbOf(signed, p(BROWN, WHITE)), signed)).toEqual([]);
    }
  });
});

/* ---------- random chains: the properties that must hold whatever the order ---------- */
const rnd = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const freeze = <T,>(v: T): T => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v as object)) freeze(x);
  }
  return v;
};
type Op = { el: string; kind: "run"; a: RunA } | { el: string; kind: "ds"; a: DsA } | { el: string; kind: "longer"; ft: number } | { el: string; kind: "erase" };
const apply = (p: Plan, op: Op): Plan => ({
  runs: p.runs.flatMap((r) => (r.id !== op.el ? [r] : op.kind === "erase" ? [] : op.kind === "longer" ? [{ ...r, ft: r.ft + op.ft }] : op.kind === "run" ? [{ ...r, a: op.a }] : [r])),
  ds: (p.ds ?? []).map((x) => (x.id === op.el && op.kind === "ds" ? { ...x, a: op.a } : x)),
});
const WHITE6: RunA = { profile: "k", size: "6", color: "white" };
const RUN_STATES: RunA[] = [OPEN, NO_SIZE, NO_COLOR, WHITE, BROWN, WHITE6];
const DS_OPEN: DsA = { kind: later, size: later };
const DS_ROUND: DsA = { kind: "roundPlain", size: "4" };
const isOpenA = (a: RunA | DsA) => Object.values(a).includes(later);
/** what an answer may make of it: a part of the answers, or all of them; a chosen one — another colour */
const nextRun = (a: RunA, r: () => number): RunA => {
  const to = a === OPEN ? [NO_COLOR, WHITE, BROWN, WHITE6, NO_SIZE] : a === NO_SIZE ? [WHITE, WHITE6] : a === NO_COLOR ? [WHITE, BROWN] : a === WHITE ? [BROWN] : [WHITE];
  return to[Math.floor(r() * to.length)]!;
};
let copies = 0;
interface Chain { plan: Plan; ops: Op[]; decide: (doc: EstimateDoc, r: () => number) => EstimateDoc }
function chainOf(seed: number, anyOpen: boolean): Chain {
  const r = rnd(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const runs = Array.from({ length: 2 + Math.floor(r() * 3) }, (_, i) => ({ id: `r${i}`, ft: 10 + 5 * Math.floor(r() * 8), a: anyOpen ? pick(RUN_STATES) : pick([WHITE, BROWN, WHITE6]) }));
  const ds = runs.filter(() => r() < 0.4).map((x, i) => ({ id: `d${i}`, run: x.id, a: anyOpen && r() < 0.6 ? DS_OPEN : {} }));
  const plan: Plan = { runs, ds };
  const ops: Op[] = [];
  let now = plan;
  for (let i = 0, n = 2 + Math.floor(r() * 5); i < n; i++) {
    const x = r();
    const run = pick(now.runs);
    const pipe = (now.ds ?? []).length ? pick(now.ds!) : undefined;
    const op: Op | undefined =
      x < 0.55 ? { el: run.id, kind: "run", a: nextRun(run.a, r) }
      : x < 0.7 && pipe ? { el: pipe.id, kind: "ds", a: pipe.a === DS_OPEN ? pick([{}, DS_ROUND]) : pipe.a === DS_ROUND ? {} : DS_ROUND }
      : x < 0.92 ? { el: run.id, kind: "longer", ft: 5 }
      : now.runs.length > 1 ? { el: run.id, kind: "erase" } : undefined;
    if (!op) continue;
    ops.push(op);
    now = apply(now, op);
  }
  // the person's hand in the first estimate: of each gutter and downspout line — «на выбор», a price, a name, a quantity, deleted, copied
  const decide = (doc: EstimateDoc, rr: () => number): EstimateDoc => {
    let out = doc;
    for (const l of linesOf(doc).filter((x) => isGutter(x) || isPipe(x) || isCap(x))) {
      const on = (x: Line) => x.id === l.id;
      // #5407: a number of pieces typed into the part's own line (one of a gutter whose profile is open has no line yet)
      if (isCap(l)) {
        if (!waitedForChoice(l) && rr() < 0.5) out = edit(out, on, { quantity: String(Math.floor(rr() * 10)) });
        continue;
      }
      if (rr() < 0.2) { out = edit(out, on, null); continue; }
      if (rr() < 0.3) out = edit(out, on, extra);
      if (rr() < 0.3) out = edit(out, on, { unitPriceCents: 1100 + 100 * Math.floor(rr() * 3) });
      if (rr() < 0.2) out = edit(out, on, { name: `Свой ${Math.floor(rr() * 2)}` });
      if (rr() < 0.25) out = edit(out, on, { quantity: String(Number(l.quantity) + 7) });
      // a copy of a line with no price yet (a priced line's copy is the person's own line on that item: it holds the item's part back, П23.1)
      if (rr() < 0.3 && l.unitPriceCents === 0) out = { ...out, options: [{ ...out.options[0]!, lines: duplicateLine(out.options[0]!.lines, l.id, () => `copy-${l.id}-${copies++}`)!.lines }] };
    }
    return out;
  };
  return { plan, ops, decide };
}
/** the same ops in another order — the ones of one gutter or downspout keep theirs (they do not commute) */
function shuffled(ops: readonly Op[], r: () => number): Op[] {
  const rest = ops.map((op) => ({ op, k: r() }));
  const byEl = new Map<string, Op[]>();
  for (const op of ops) byEl.set(op.el, [...(byEl.get(op.el) ?? []), op]);
  // an erased gutter takes its downspouts' answers along: they stay before it
  const order = rest.sort((a, b) => a.k - b.k).map((x) => x.op.el);
  const out: Op[] = [];
  for (const el of order) out.push(byEl.get(el)!.shift()!);
  return out;
}
const elsOfLine = (l: { source?: unknown }): string[] => ((l.source as { els?: string[] } | undefined)?.els ?? []);
const isModule = (l: { source?: unknown }) => (l.source as { module?: string } | undefined)?.module === "gutters";
/** what the estimate says, whatever the ids and the places of its lines */
/** (a line kept «нет в замере» is not told: its gutter is erased and a person had changed it — it is what the last update that saw its part
 *  left, the rule of `main`, П23.1; it is marked, it is the person's to look at, and the send asks about it) */
const said = (doc: EstimateDoc) =>
  linesOf(doc).filter((l) => !(l.source as { gone?: boolean } | undefined)?.gone).map((l) => JSON.stringify([keyOf(l), String(l.quantity), l.unitPriceCents, l.name, !!l.optional])).sort();
/** the feet of one gutter or downspout and the part it is now: counted alone */
const alone = new Map<string, { key: string; qty: number } | null>();
function ownFeet(p: Plan, id: string): { key: string; qty: number } | null {
  const run = p.runs.find((x) => x.id === id) ?? p.runs.find((x) => x.id === p.ds?.find((d) => d.id === id)?.run);
  const pipe = p.ds?.find((d) => d.id === id);
  if (!run) return null;
  const k = JSON.stringify([run, pipe]);
  if (!alone.has(k)) {
    const l = fresh(drawingOf({ runs: [run], ds: pipe ? [pipe] : [] })).find(pipe ? isPipe : isGutter);
    alone.set(k, l ? { key: keyOf(l), qty: Number(l.quantity) } : null);
  }
  return alone.get(k)!;
}

/* ---------- the sixth review: the build before «Не выбрано» rewrites the estimate ---------- */
/** the drawing as the older build reads it from the base: what waits is stored as the word «TBD» in the size or the colour (`toStored`),
 *  and the list of what waits is a field it does not know — so its count has no mark of it */
const asOlder = <A extends object>(attrs: A): A => { const { tbd: _t, ...a } = toStored(attrs as never) as A & { tbd?: string }; return a as A; };
const olderDrawing = (d: Drawing): Drawing => ({
  ...d,
  runs: d.runs.map((r) => ({ ...r, attrs: asOlder(r.attrs) })),
  downspouts: d.downspouts.map(({ id, runId, atIn, ...x }) => ({ id, runId, atIn, ...asOlder(x) }) as Drawing["downspouts"][number]),
});
/** «Обновить смету» of the older build — its own code (test/support/olderBuild, main word for word) */
const olderUpdate = (prev: EstimateDoc | undefined, p: Plan): EstimateDoc =>
  olderDocWithLines(prev, olderLinesFromParts(computeGutterParts(toMeasurement(olderDrawing(drawingOf(p)))).parts, catalog, (x) => x.key, () => `old${n++}`, undefined, M) as never, M, () => newDoc(undefined), catalog, "Gutters");
const dbFor = (e: unknown, p: Plan) => ({ catalog, company: undefined, estimates: [e], moduleData: { gutters: { measurements: [{ id: M, label: null, status: "ready", propertyId: "p1", leadId: null }], elements: toElements(drawingOf(p), M), revisions: [] } } }) as never;
/** the supplier's order of the estimate as it is, signed now */
/** (its lines say the version of the count that wrote them, as «Смета» of either build stamps it: the order counts by that one) */
const stamped = (doc: EstimateDoc): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (isModule(l) ? { ...l, source: { ...(l.source as object), engineVersion: GUTTER_PARTS_VERSION } } : l)) })) }) as EstimateDoc;
const orderOf = (doc0: EstimateDoc, p: Plan) => { const doc = stamped(doc0); const e = { id: "e-1", status: "approved", approval: { addonIds: [] }, doc }; return chosenEstimate({ estimateId: "e-1" }, dbFor(e, p), e as never).doc!; };
const stock = (l: { source?: unknown }) => isModule(l) && (isGutter(l) || isPipe(l));
const liveStock = (doc: EstimateDoc) => linesOf(doc).filter((l) => stock(l) && !(l.source as { gone?: boolean }).gone);
const row5 = (l: Line) => [prop(l, "color"), String(l.quantity), l.unitPriceCents, !!l.optional];

describe("#5314 the sixth review — the older build wrote the estimate (red before)", () => {
  const P2 = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 100, a }, { id: "r2", ft: 40, a: b }] });
  const P3 = (a: RunA, b: RunA): Plan => ({ runs: [{ id: "r1", ft: 100, a: WHITE }, { id: "r2", ft: 40, a }, { id: "r3", ft: 20, a: b }] });
  const white = (l: Line) => isGutter(l) && !open(l);
  /** the estimate and the supplier's order after r2 is answered «Brown» */
  const both = (doc: EstimateDoc) => [g(update(doc, P2(WHITE, BROWN))), linesOf(orderOf(doc, P2(WHITE, BROWN))).filter(isGutter).map(row5).sort()];
  it("the older build's own code writes an open size as the bare word and keeps no gutters with its lines", () => {
    const doc = olderUpdate(undefined, P2(WHITE, NO_SIZE));
    expect(linesOf(doc).filter(isGutter).map((l) => [prop(l, "size"), String(l.quantity), elsOfLine(l)]).sort()).toEqual([["5", "100", []], ["TBD", "40", []]]);
    expect(linesOf(olderUpdate(undefined, P2(WHITE, NO_COLOR))).filter(isGutter).map((l) => prop(l, "color")).sort()).toEqual(["TBD", "white"]);
  });
  for (const [name, o] of [["colour", NO_COLOR], ["size (№3: the bare «TBD» is a line that waited)", NO_SIZE]] as const) {
    const base = () => olderUpdate(undefined, P2(WHITE, o));
    it(`${name}: «на выбор» of the line that waited stays with its gutter — the plain line is not «на выбор»`, () => {
      const out = [["brown", "40", 213, true], ["white", "100", 213, false]];
      expect(both(edit(base(), open, extra))).toEqual([out, out]);
    });
    it(`${name}: its hand price stays with its gutter`, () => {
      const out = [["brown", "40", 900, false], ["white", "100", 213, false]];
      expect(both(edit(base(), open, { unitPriceCents: 900 }))).toEqual([out, out]);
    });
    it(`${name}: a price typed into the plain line — one plain line, as typed`, () => {
      const out = [["brown", "40", 213, false], ["white", "100", 777, false]];
      expect(both(edit(base(), white, { unitPriceCents: 777 }))).toEqual([out, out]);
    });
    it(`${name}: a quantity typed into the plain line stays`, () => {
      const out = [["brown", "40", 213, false], ["white", "110", 213, false]];
      expect(both(edit(base(), white, { quantity: "110" }))).toEqual([out, out]);
    });
    it(`${name}: the plain line a person deleted is not back`, () => {
      const out = [["brown", "40", 213, false]];
      expect(both(edit(base(), white, null))).toEqual([out, out]);
    });
    it(`${name}: a quantity typed into the line that waited stays — while it waits, and with its one answer`, () => {
      const typed = edit(base(), open, { quantity: "47" });
      expect(g(update(typed, P2(WHITE, o))).map((x) => x[1]).sort()).toEqual(["100", "47"]);
      const out = [["brown", "47", 213, false], ["white", "100", 213, false]];
      expect(both(typed)).toEqual([out, out]);
      expect(g(update(update(typed, P2(WHITE, o)), P2(WHITE, BROWN)))).toEqual(out);
    });
    it(`${name}: nothing typed — the estimate of the drawing, each foot once`, () => {
      const out = [["brown", "40", 213, false], ["white", "100", 213, false]];
      expect(both(base())).toEqual([out, out]);
    });
  }
  for (const [name, second] of [["both waited", NO_COLOR], ["the second was White", WHITE]] as const)
    it(`the final review (${name}): this build answers one gutter, the older build the other into the same part — all its feet, not the first gutter's alone`, () => {
      const Q = (x: RunA, y: RunA): Plan => ({ runs: [{ id: "r1", ft: 60, a: x }, { id: "r2", ft: 40, a: y }] });
      const mine = update(update(undefined, Q(NO_COLOR, second)), Q(BROWN, second));
      const theirs = olderUpdate(mine, Q(BROWN, BROWN));
      expect(g(theirs)).toEqual([["brown", "100", 213, false]]);
      const out = update(theirs, Q(BROWN, BROWN));
      expect(g(out)).toEqual([["brown", "100", 213, false]]);
      expect(linesOf(orderOf(theirs, Q(BROWN, BROWN))).filter(isGutter).map(row5)).toEqual([["brown", "100", 213, false]]);
    });
  it("№2: one line of two gutters «на выбор», one of them answered — it is «на выбор» still, in the estimate and in the order", () => {
    const doc = edit(olderUpdate(undefined, P3(NO_COLOR, NO_COLOR)), open, extra);
    const one = update(doc, P3(BROWN, NO_COLOR));
    expect(g(one)).toEqual([["TBD", "20", 213, true], ["brown", "40", 213, true], ["white", "100", 213, false]]);
    expect(g(update(one, P3(BROWN, BROWN)))).toEqual([["brown", "60", 213, true], ["white", "100", 213, false]]);
    expect(linesOf(orderOf(doc, P3(BROWN, BROWN))).filter(isGutter).map(row5).sort()).toEqual([["brown", "60", 213, true], ["white", "100", 213, false]]);
  });
  it("no one reading — the decision goes nowhere: answered into a part that has a line (the plain line as it was), or with a gutter drawn since (the line is «нет в замере»)", () => {
    // r2 answered «White»: the plain White line is the person's, the «на выбор» of the other line is not its
    const doc = edit(olderUpdate(undefined, P2(WHITE, NO_COLOR)), open, extra);
    const same = update(doc, P2(WHITE, WHITE));
    expect(liveStock(same).map(row5)).toEqual([["white", "140", 213, false]]);
    expect(linesOf(same).filter((l) => isGutter(l) && (l.source as { gone?: boolean }).gone).map((l) => [String(l.quantity), !!l.optional])).toEqual([["40", true]]);
    // r2 answered «Brown» and another Brown gutter drawn since: the line's 40′ are r2's — the 30′ of the other are plain
    const more = (ft: number): Plan => ({ runs: [...P2(WHITE, BROWN).runs, { id: "r3", ft, a: BROWN }] });
    const told = [["brown", "30", 213, false], ["brown", "40", 213, true], ["white", "100", 213, false]];
    expect(liveStock(update(doc, more(30))).map(row5).sort()).toEqual(told);
    // (the order is of what the estimate sold: a gutter drawn after it is not in it)
    expect(liveStock(orderOf(doc, more(30))).map(row5).sort()).toEqual(told.slice(1));
    // … and of 40′ too: either may be the line's — neither is; all the Brown is plain, the line is «нет в замере»
    const none = [["brown", "80", 213, false], ["white", "100", 213, false]];
    expect(liveStock(update(doc, more(40))).map(row5).sort()).toEqual(none);
    // the supplier's order is of what was sold, line by line as signed — there the 40′ sold at $9.00 are bought with their own line
    // whichever of the two alike it is, and beside the plain line when the answer is its part: never lost
    const priced = edit(olderUpdate(undefined, P2(WHITE, NO_COLOR)), open, { unitPriceCents: 900 });
    expect(liveStock(update(priced, more(40))).map(row5).sort()).toEqual(none);
    expect(liveStock(orderOf(priced, more(40))).map(row5).sort()).toEqual([["brown", "40", 900, false], ["white", "100", 213, false]]);
    expect(liveStock(update(priced, P2(WHITE, WHITE))).map(row5)).toEqual([["white", "140", 213, false]]);
    expect(liveStock(orderOf(priced, P2(WHITE, WHITE))).map(row5).sort()).toEqual([["white", "100", 213, false], ["white", "40", 900, false]]);
    expect(linesOf(update(doc, more(40))).filter((l) => isGutter(l) && (l.source as { gone?: boolean }).gone).map((l) => [String(l.quantity), !!l.optional])).toEqual([["40", true]]);
  });
});

describe("#5314 random chains (fixed seed)", () => {
  const CHAINS = 1000;
  it(`${CHAINS} chains with open choices: the feet add up, the order and the number of updates do not matter, ids are unique, «на выбор» and the hand price stay with their gutters, nothing unchosen is sent at $0, an update changes nothing twice, nothing given is changed in place`, () => {
    let updates = 0, divided = 0, deletedSeen = 0, handEdits = 0, ordered = 0, exact = 0;
    for (let seed = 1; seed <= CHAINS; seed++) {
      const c = chainOf(seed, true);
      const first = update(undefined, c.plan);
      const pinned = new Set(linesOf(first).flatMap(elsOfLine));
      const decided = freeze(c.decide(first, rnd(seed * 7919)));
      // the person's decisions, by the gutters they were made of (or by the part, for a line that never waited)
      const was = new Map(linesOf(first).filter((l) => isGutter(l) || isPipe(l)).map((l) => [l.id, l]));
      const kept = new Map(linesOf(decided).map((l) => [l.id, l]));
      const elDecision = new Map<string, { deleted: boolean; optional: boolean; price: number | null }>();
      const plainDeleted = new Set<string>();
      for (const [id, l] of was) {
        const now = kept.get(id);
        const d = { deleted: !now, optional: !!now?.optional, price: now && now.unitPriceCents !== l.unitPriceCents ? now.unitPriceCents : null };
        for (const e of elsOfLine(l)) elDecision.set(e, d);
        if (!now && !elsOfLine(l).length) plainDeleted.add(keyOf(l));
      }
      if (elDecision.size && [...elDecision.values()].some((d) => d.deleted)) deletedSeen++;
      const check = (doc: EstimateDoc, p: Plan, where: string, typedSince = false) => {
        const ls = linesOf(doc);
        // ids are unique
        expect(new Set(ls.map((l) => l.id)).size, `${where}: ids`).toBe(ls.length);
        // the feet of the drawing = the lines' feet + what a person deleted
        const want = new Map<string, number>(), slack = new Map<string, number>();
        const els = [...p.runs.map((x) => x.id), ...(p.ds ?? []).filter((x) => p.runs.some((q) => q.id === x.run)).map((x) => x.id)];
        for (const e of els) {
          const own = ownFeet(p, e);
          if (!own) continue;
          // (#5624: a gutter goes with its line into another colour — a deleted one is deleted there, one that is here is here in the colour of a deleted one)
          const start = ownFeet(c.plan, e)?.key ?? "", same = start.replace(/color=[^|]*/, "") === own.key.replace(/color=[^|]*/, "");
          const gone = pinned.has(e) ? !!elDecision.get(e)?.deleted : plainDeleted.has(same ? start : own.key);
          // (one that was of another part in between — another size — came into that part by its key, by the colour it had then)
          const other = c.ops.some((op) => op.el === e && op.kind !== "longer" && op.kind !== "erase" && (ownFeet({ runs: p.runs.map((x) => (x.id === e && op.kind === "run" ? { ...x, a: op.a } : x)), ds: (p.ds ?? []).map((x) => (x.id === e && op.kind === "ds" ? { ...x, a: op.a } : x)) }, e)?.key ?? "").replace(/color=[^|]*/, "") !== own.key.replace(/color=[^|]*/, "")) || !same;
          if (!pinned.has(e) && other && plainDeleted.size) slack.set(own.key, (slack.get(own.key) ?? 0) + own.qty);
          want.set(own.key, (want.get(own.key) ?? 0) + (gone ? 0 : own.qty));
        }
        const have = new Map<string, number>();
        for (const l of ls) if (isModule(l) && (isGutter(l) || isPipe(l)) && !(l.source as { gone?: boolean }).gone) have.set(keyOf(l), (have.get(keyOf(l)) ?? 0) + Number((l.source as { qty: string }).qty));
        for (const k of new Set([...want.keys(), ...have.keys()])) {
          const off = Math.abs((have.get(k) ?? 0) - (want.get(k) ?? 0));
          if (off && slack.has(k)) expect(off, `${where}: feet of ${k}`).toBeLessThanOrEqual(slack.get(k)!);
          else expect([k, have.get(k) ?? 0], `${where}: feet`).toEqual([k, want.get(k) ?? 0]), exact++;
        }
        // «на выбор» and a hand price are where their gutters are; a deleted gutter is in no line
        for (const e of els) {
          const d = elDecision.get(e);
          if (!d) continue;
          const own = ownFeet(p, e);
          const its = ls.filter((l) => isModule(l) && elsOfLine(l).includes(e) && (isGutter(l) || isPipe(l)));
          // (#5624: after another colour the only line of a part is a plain one, whatever gutters answered since are in it)
          const row = its.length || d.deleted ? its : ls.filter((l) => isModule(l) && !(l.source as { only?: boolean }).only && !(l.source as { gone?: boolean }).gone && keyOf(l) === own?.key);
          if (d.deleted) expect(row.map((l) => l.id), `${where}: deleted ${e}`).toEqual([]);
          else if (!typedSince) {
            expect(row.length, `${where}: one line of ${e}`).toBe(1);
            expect([keyOf(row[0]!), !!row[0]!.optional], `${where}: «на выбор» ${e}`).toEqual([own!.key, d.optional]);
            if (d.price !== null) expect(row[0]!.unitPriceCents, `${where}: price ${e}`).toBe(d.price);
          }
        }
        // nothing unchosen or unpriced goes to the client at $0
        const issues = sendIssues(doc);
        const held = new Set([...issues.open, ...issues.noPrice].map((x) => x.lineId));
        for (const l of ls) {
          if (Number(l.quantity) === 0) continue;
          const waits = Array.isArray((l.source as { open?: unknown } | undefined)?.open) && !(l.source as { gone?: boolean }).gone;
          if (l.unitPriceCents === 0 || waits) expect(held.has(l.id), `${where}: ${l.name} would be sent`).toBe(true);
        }
        if (held.size) expect(mayForce(issues), where).toBe(false);
      };
      const walk = (ops: readonly Op[], each: boolean, r: () => number, name: string): EstimateDoc => {
        let doc = decided, p = c.plan;
        ops.forEach((op, i) => {
          p = apply(p, op);
          if (!each && i < ops.length - 1) return;
          for (let k = 0, n = each && r() < 0.3 ? 2 : 1; k < n; k++) {
            const next = freeze(update(doc, p));
            updates++;
            if (k) expect(next, `${seed} ${name}: a second update`).toEqual(doc);
            doc = next;
          }
          check(doc, p, `seed ${seed} ${name} op ${i}`);
        });
        if (!ops.length) doc = freeze(update(doc, p));
        // counted once more — nothing moves
        expect(update(doc, p), `seed ${seed} ${name}: again`).toEqual(doc);
        return doc;
      };
      const a = walk(c.ops, true, rnd(seed + 1), "one by one");
      const b = walk(c.ops, false, rnd(seed + 2), "at once");
      const other = shuffled(c.ops.filter((op) => op.kind !== "erase"), rnd(seed + 3));
      // #5624: what a person wrote in a line goes along with its gutters into another colour; they join a line there or not, and step by step it may be
      // another line than at once. The feet are the drawing's by any way (`check` above)
      const recoloured = c.ops.some((op, i) => op.kind === "run" && (!isOpenA(c.plan.runs.find((x) => x.id === op.el)?.a ?? {}) || c.ops.slice(0, i).some((x) => x.kind === "run" && x.el === op.el && !isOpenA(x.a))));
      if (!recoloured) ordered++;
      if (!recoloured) expect(said(b), `seed ${seed}: at once is one by one`).toEqual(said(a));
      if (!recoloured && !c.ops.some((op) => op.kind === "erase")) expect(said(walk(other, true, rnd(seed + 4), "another order")), `seed ${seed}: another order`).toEqual(said(a));
      // the person's hand between the updates too — on a gutter, a downspout, the end caps: what they typed is there after «Обновить» of the
      // same drawing, to the letter (fifth review №5), and the feet still add up
      {
        const r = rnd(seed + 5);
        let doc = decided, p = c.plan;
        for (const [i, op] of c.ops.entries()) {
          p = apply(p, op);
          doc = freeze(update(doc, p));
          const row = linesOf(doc).filter((l) => isModule(l) && (isGutter(l) || isPipe(l) || isCap(l)) && !(l.source as { gone?: boolean }).gone);
          const l = row[Math.floor(r() * row.length)];
          if (!l) continue;
          const x = r();
          const typed = freeze(edit(doc, (y) => y.id === l.id, x < 0.35 ? { quantity: String(Number(l.quantity) + 3) } : x < 0.7 ? { unitPriceCents: 5000 + handEdits } : { name: `Свой ${handEdits}` }));
          // (a price and a name no other line has: two lines of one part with the SAME decisions are one line at the next update — by design)
          handEdits++;
          const next = freeze(update(typed, p));
          updates++;
          expect(next.options[0]!.lines.map((y) => [y.id, String(y.quantity), y.unitPriceCents, y.name, !!y.optional]), `seed ${seed} typed at op ${i}: ${keyOf(l)}`).toEqual(typed.options[0]!.lines.map((y) => [y.id, String(y.quantity), y.unitPriceCents, y.name, !!y.optional]));
          expect(update(next, p), `seed ${seed} typed at op ${i}: again`).toEqual(next);
          check(next, p, `seed ${seed} typed op ${i}`, true);
          doc = next;
        }
      }
      if (linesOf(a).some((l) => elsOfLine(l).length && (l.source as { only?: boolean }).only)) divided++;
    }
    // the chains do reach what they are for
    expect(updates).toBeGreaterThan(CHAINS * 4);
    expect(ordered).toBeGreaterThan(CHAINS / 5);
    expect(exact).toBeGreaterThan(updates * 1.5);
    expect(divided).toBeGreaterThan(CHAINS / 10);
    expect(deletedSeen).toBeGreaterThan(CHAINS / 10);
    expect(handEdits).toBeGreaterThan(CHAINS);
  }, 120_000);

  const REWRITES = 600;
  it(`${REWRITES} chains where the older build (its own code) writes the estimate between the updates: each foot is counted once or its line is marked, a decision stays with its own gutters, a plain line nobody answered into is as it was`, () => {
    let rewrites = 0, carried = 0, marked = 0, orders = 0;
    const hand = (l: Line) => { const h = handChanges(l as never); return !!l.optional || h.price || h.name || h.qty; };
    const waits = (l: { source?: unknown }) => keyOf(l).includes("TBD");
    const kindOf = (l: { source?: unknown }) => (isGutter(l) ? "g" : "p");
    for (let seed = 1; seed <= REWRITES; seed++) {
      const c = chainOf(seed, true);
      const r = rnd(seed * 31 + 7);
      let p = c.plan;
      const openEls = (plan: Plan, kind: string) => (kind === "g" ? plan.runs.filter((x) => isOpenA(x.a)).map((x) => x.id) : (plan.ds ?? []).filter((x) => isOpenA(x.a) && plan.runs.some((q) => q.id === x.run)).map((x) => x.id));
      const elsNow = (plan: Plan) => [...plan.runs.map((x) => x.id), ...(plan.ds ?? []).filter((x) => plan.runs.some((q) => q.id === x.run)).map((x) => x.id)];
      /** the parts of the drawing: the feet of each, and whose they are */
      const partsOf = (plan: Plan) => {
        const m = new Map<string, { qty: number; of: string[] }>();
        for (const l of fresh(drawingOf(plan)).filter(stock)) m.set(keyOf(l), { qty: Number((l.source as { qty: string }).qty), of: [] });
        for (const e of elsNow(plan)) { const own = ownFeet(plan, e); if (own) m.get(own.key)?.of.push(`${e}:${own.qty}`); }
        return m;
      };
      // whose decisions there are: the gutters of the lines a person changed, and the plain parts they changed
      const decidedEls = new Set<string>();
      const decidedKeys = new Set<string>();
      // #5624: the gutters of a plain part a person changed: in another colour the decision goes along
      const along = new Set<string>();
      let deleted = false;
      /** the lines of their own gutters, as the section remembers them (an older build keeps the line and not whose it is) */
      const memOf = (d: EstimateDoc) => new Map((((d.options[0]!.sections ?? []) as { pins?: { i?: string; k: string; e: string[] }[] }[])[0]?.pins ?? []).flatMap((x) => (x.i && linesOf(d).some((l) => l.id === x.i && keyOf(l) === x.k) ? [[x.i, x.e] as const] : [])));
      const person = (before: EstimateDoc, after: EstimateDoc, plan: Plan) => {
        const now = new Map(linesOf(after).map((l) => [l.id, l]));
        const mem = memOf(before);
        for (const l of linesOf(before).filter(stock)) {
          const x = now.get(l.id);
          if (x && JSON.stringify([x.quantity, x.unitPriceCents, x.name, !!x.optional]) === JSON.stringify([l.quantity, l.unitPriceCents, l.name, !!l.optional])) continue;
          if (!x) deleted = true;
          // (a line of its own gutters is theirs after the older build too: the section remembers whose it is)
          const own = elsOfLine(l).length ? elsOfLine(l) : (mem.get(l.id) ?? []);
          if (own.length) for (const e of own) decidedEls.add(e);
          else if (waits(l)) for (const e of openEls(plan, kindOf(l))) decidedEls.add(e);
          else decidedKeys.add(keyOf(l));
        }
        for (const l of linesOf(after)) if (!linesOf(before).some((y) => y.id === l.id) && stock(l)) decidedKeys.add(keyOf(l)); // a copy is the person's own line
      };
      const decide = (doc: EstimateDoc, plan: Plan) => { const out = freeze(c.decide(doc, rnd(seed * 7919 + rewrites))); person(doc, out, plan); return out; };
      let doc = freeze(r() < 0.5 ? olderUpdate(undefined, p) : update(undefined, p));
      if (r() < 0.7) doc = decide(doc, p);
      /** the drawing the estimate was last written from, by either build */
      let seen = p;
      let sold: { doc: EstimateDoc; changed: boolean } | undefined;
      const at = Math.floor(r() * (c.ops.length + 1));
      const step = (i: number) => {
        if (i === at) {
          // the older build opens the estimate and presses «Обновить»; the person may type into what it wrote
          doc = freeze(olderUpdate(doc, p));
          rewrites++;
          seen = p;
          if (r() < 0.6) doc = decide(doc, p);
          sold = { doc, changed: false };
        }
      };
      const newer = (where: string, before: Plan) => {
        const was = doc;
        const next = freeze(update(doc, p));
        expect(update(next, p), `${where}: again`).toEqual(next);
        const ls = linesOf(next);
        expect(new Set(ls.map((l) => l.id)).size, `${where}: ids`).toBe(ls.length);
        // each foot once: no part has more feet in its lines than the drawing has, and no line is of a part the drawing has not (it is marked)
        const want = partsOf(p);
        const have = new Map<string, number>();
        // (a copy a person made is their own line, beside the count)
        for (const l of liveStock(next)) if (!l.id.startsWith("copy-")) have.set(keyOf(l), (have.get(keyOf(l)) ?? 0) + Number((l.source as { qty: string }).qty));
        for (const [k, q] of have) expect([k, q <= (want.get(k)?.qty ?? 0)], `${where}: feet twice or of nothing (${q} of ${want.get(k)?.qty ?? 0})`).toEqual([k, true]);
        if (!deleted) for (const [k, x] of want) expect([k, have.get(k) ?? 0], `${where}: feet`).toEqual([k, x.qty]);
        // a decision is on the lines of its own gutters, or of the part it was typed into
        for (const e of elsNow(before)) if (decidedKeys.has(ownFeet(before, e)?.key ?? "")) along.add(e);
        const may = new Set([...decidedKeys, ...[...decidedEls, ...along].flatMap((e) => ownFeet(p, e)?.key ?? [])]);
        for (const l of liveStock(next)) if (hand(l)) expect([keyOf(l), may.has(keyOf(l))], `${where}: a decision on a line that is not its`).toEqual([keyOf(l), true]);
        // a plain line of a part nothing was answered into or taken from is as it was
        const parts0 = partsOf(before);
        for (const l of liveStock(was)) {
          // (the only line of its part: two lines of one part after the older build are its double count of a divided line — put right)
          if (waits(l) || elsOfLine(l).length || memOf(was).has(l.id) || JSON.stringify(parts0.get(keyOf(l))) !== JSON.stringify(want.get(keyOf(l))) || !want.has(keyOf(l)) || liveStock(was).filter((y) => keyOf(y) === keyOf(l)).length > 1) continue;
          const x = ls.find((y) => y.id === l.id);
          expect([x?.id, String(x?.quantity), x?.unitPriceCents, x?.name, !!x?.optional], `${where}: the plain line ${keyOf(l)}`).toEqual([l.id, String(l.quantity), l.unitPriceCents, l.name, !!l.optional]);
        }
        if (ls.some((l) => stock(l) && (l.source as { gone?: boolean }).gone)) marked++;
        if (liveStock(next).some((l) => hand(l) && !waits(l) && [...decidedEls].some((e) => ownFeet(p, e)?.key === keyOf(l)))) carried++;
        doc = next;
      };
      c.ops.forEach((op, i) => {
        step(i);
        // (an answer is to what waits: another choice for what was chosen is a change of the drawing, as a longer gutter is)
        const waited = op.kind === "run" ? isOpenA(p.runs.find((x) => x.id === op.el)?.a ?? {}) : op.kind === "ds" ? isOpenA((p.ds ?? []).find((x) => x.id === op.el)?.a ?? {}) : false;
        p = apply(p, op);
        if (sold && !waited) sold.changed = true;
        if (r() < 0.6 || i === c.ops.length - 1) { newer(`seed ${seed} op ${i}`, seen); seen = p; }
      });
      step(c.ops.length);
      newer(`seed ${seed} end`, seen);
      // the supplier's order of what the older build wrote, answered since and nothing else changed: every foot sold is bought, none twice
      const done = !p.runs.some((x) => isOpenA(x.a)) && !(p.ds ?? []).some((x) => isOpenA(x.a));
      if (sold && !sold.changed && done) {
        const feet = (d: EstimateDoc) => ["g", "p"].map((k) => liveStock(d).filter((l) => kindOf(l) === k).reduce((a, l) => a + Number((l.source as { qty: string }).qty), 0));
        const order = orderOf(sold.doc, p);
        expect(liveStock(order).some(waits), `seed ${seed}: the order waits for nothing`).toBe(false);
        expect(feet(order), `seed ${seed}: the order's feet`).toEqual(feet(sold.doc));
        orders++;
      }
    }
    expect(rewrites).toBe(REWRITES);
    expect(carried).toBeGreaterThan(REWRITES / 10);
    expect(marked).toBeGreaterThan(0);
    expect(orders).toBeGreaterThan(REWRITES / 20);
  }, 240_000);

  it("300 chains of the final review: this build answers some gutters of a line that waited, the older build the others (or re-colours a chosen one) into the same part — its feet are all the drawing's, once", () => {
    let joined = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = rnd(seed * 104729);
      const count = 2 + Math.floor(r() * 3);
      const first: Plan = { runs: Array.from({ length: count }, (_, i) => ({ id: `r${i}`, ft: 20 + 5 * Math.floor(r() * 9), a: i > 0 && r() < 0.3 ? WHITE : NO_COLOR })) };
      const to = (plan: Plan, ids: readonly string[]): Plan => ({ runs: plan.runs.map((x) => (ids.includes(x.id) ? { ...x, a: BROWN } : x)) });
      const waiting = first.runs.filter((x) => isOpenA(x.a)).map((x) => x.id);
      const mine = waiting.filter((_, i) => i === 0 || r() < 0.4);
      const theirs = first.runs.map((x) => x.id).filter((id) => !mine.includes(id) && r() < 0.7);
      const p1 = to(first, mine);
      const p2 = to(p1, theirs);
      const older = freeze(olderUpdate(freeze(update(update(undefined, first), p1)), p2));
      const out = freeze(update(older, p2));
      expect(update(out, p2), `seed ${seed}: again`).toEqual(out);
      const want = [...new Map(p2.runs.map((x) => [x.a.color, p2.runs.filter((y) => y.a.color === x.a.color).reduce((q, y) => q + y.ft, 0)])).entries()].map(([c, q]) => [c === later ? "TBD" : c, q]).sort();
      const feet = (d: EstimateDoc) => { const m = new Map<string, number>(); for (const l of liveStock(d).filter(isGutter)) m.set(prop(l, "color")!, (m.get(prop(l, "color")!) ?? 0) + Number((l.source as { qty: string }).qty)); return [...m.entries()].sort(); };
      expect(feet(out), `seed ${seed}: ${JSON.stringify([first, mine, theirs])}`).toEqual(want);
      if (!p2.runs.some((x) => isOpenA(x.a))) expect(feet(orderOf(older, p2)), `seed ${seed}: the order`).toEqual(want);
      if (mine.length && theirs.length) joined++;
    }
    expect(joined).toBeGreaterThan(100);
  }, 120_000);

  it("600 chains with nothing open: the estimate is counted as before — the drawing's count changes nothing, the estimate keeps no memory of it", () => {
    let counted = 0;
    for (let seed = 1; seed <= 600; seed++) {
      const c = chainOf(seed, false);
      let withCount = freeze(c.decide(update(undefined, c.plan), rnd(seed * 7919)));
      let plain = withCount;
      let p = c.plan;
      for (const op of c.ops) {
        // (another colour is what the count by the gutters is for, #5624: colourSameLine5624)
        if (op.kind === "run" && op.a.size === p.runs.find((x) => x.id === op.el)?.a.size) break;
        counted++;
        p = apply(p, op);
        const d = drawingOf(p);
        const next = fresh(d);
        const ids0 = n;
        withCount = freeze(docWithLines(withCount, next, M, () => newDoc(undefined), catalog, "Gutters", undefined, countOf(d)));
        plain = freeze(docWithLines(plain, next, M, () => newDoc(undefined), catalog, "Gutters"));
        expect(n).toBe(ids0);
        // (the section remembers the colours counted, #5624, and nothing of a choice)
        const said = (x: EstimateDoc) => ({ ...x, options: x.options.map((o) => ({ ...o, sections: o.sections?.map((y) => ({ ...y, colours: undefined, cw: undefined })) })) });
        expect(said(withCount), `seed ${seed}`).toEqual(said(plain));
        const o = withCount.options[0]!;
        expect(o.lines.some((l) => elsOfLine(l).length), `seed ${seed}`).toBe(false);
        expect([deletedOf(o, M).gone, deletedOf(o, M).hq], `seed ${seed}`).toEqual([[], []]);
      }
    }
    expect(counted).toBeGreaterThan(600);
  }, 60_000);

  it("the count is the update's own: `resyncAll` with the drawing leaves the lines of a part nobody waited for to the old rule", () => {
    const p: Plan = { runs: [{ id: "r1", ft: 40, a: WHITE }, { id: "r2", ft: 20, a: BROWN }] };
    const d = drawingOf(p);
    const was = fresh(d).map((l) => (isGutter(l) ? { ...l, quantity: "99", unitPriceCents: 1 } : l));
    const next = fresh(drawingOf({ runs: [{ id: "r1", ft: 45, a: WHITE }, { id: "r2", ft: 20, a: BROWN }] }));
    expect(resyncAll(was, next, undefined, catalog, undefined, countOf(d)).lines).toEqual(resyncAll(was, next, undefined, catalog).lines);
  });
});
