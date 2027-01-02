/** #5314: what the client has not chosen — the mark lives in the drawing, an open value is never priced, ordered or merged as a chosen one */
import { estimateScreenSource } from "./support/estimateScreen";
import { computeGutterParts } from "@octo/estimating-engine";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { addDownspout } from "@/modules/gutters/canvas/edit";
import { changeDs, changeRun } from "@/modules/gutters/canvas/attrs";
import { newDefaultsFromJson, patchDs, runFor, dsFor, storedDefaults, workingDefaults } from "@/modules/gutters/canvas/toolDefaults";
import { dsOpen, openForCount, openOf, runOpen } from "@/modules/gutters/canvas/undecided";
import { ALL_LATER, answer, answersToDefaults, askedNow, askedOf, chosenOf, chooseOpen, laterRest, missing, type MaterialAnswers } from "@/modules/gutters/draw/materialAnswers";
import { chosenText, materialText, recountedText } from "@/modules/gutters/openText";
import { drawingChecks } from "@/modules/gutters/canvas/checks";
import { fromElements, toElements } from "@/modules/gutters/canvas/model";
import { beforeSend } from "@/features/sendEstimate";
import { readFileSync } from "node:fs";
import { fromTemplate, splitCosts, templateOfEstimate, validTemplateDoc } from "@/features/estimateTemplate";
import { estimateListAmount, lineOpen, mayForce, newDoc, sendIssues } from "@/features/estimateDoc";
import { lineProblems } from "@/features/estimate/lineProblems";
import { bottomFacts } from "@/features/estimate/lineProfitWords";
import { detachDoc, docWithLines, repricedDoc } from "@/modules/gutters/estimateLink";
import { tFor } from "@/i18n/translate";
import { estimateSum } from "@/features/estimate/sumText";
import { countOfDrawing } from "@/modules/gutters/drawingCount";
import { linesFromParts, resyncAll, type ModuleLine, type Recounted } from "@/modules/gutters/estimate";
import { missingItems } from "@/modules/gutters/prices";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { choicesFor } from "@/modules/gutters/settings";
import { makeSeed } from "@/data/seed";
import gutters from "@/modules/gutters/module";
import { MODULE_DEMO_KEY, moduleDef, registerModule } from "@/modules/registry";

vi.stubGlobal("localStorage", { getItem: (k: string) => (k === MODULE_DEMO_KEY ? "on" : null), setItem: () => undefined, removeItem: () => undefined });
if (!moduleDef("gutters")) registerModule(gutters);
const catalog = makeSeed().catalog;
const ch = choicesFor({});
const CHOSEN: MaterialAnswers = { run: { profile: "k", size: "5", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "@run" } };
const drawing = (a: MaterialAnswers): Drawing => {
  const nd = answersToDefaults(ch, a);
  const d: Drawing = { runs: [{ id: "r1", a: [0, 0], b: [480, 0], attrs: runFor(ch, 1, nd) }], downspouts: [] };
  return addDownspout(d, "d1", [100, 0], 20, dsFor(ch, nd), ch);
};
let n = 0;
const lines = (d: Drawing) => linesFromParts(computeGutterParts(toMeasurement(d)).parts, catalog, (p) => p.key, () => `id${n++}`);
/** the estimate's lines of a drawing as «Смета» writes them (a line that waits keeps its gutters), and «Обновить смету» to another drawing */
const first = (d: Drawing): ModuleLine[] => resyncAll([], lines(d), undefined, catalog, undefined, countOfDrawing(d, undefined)).lines;
const upd = (was: readonly ModuleLine[], d: Drawing): ModuleLine[] => resyncAll(was, lines(d), undefined, catalog, undefined, countOfDrawing(d, undefined)).lines;

describe("#5314 undecided", () => {
  it("all later: marks on both, and an older build's reader of «для новых» keeps the word", () => {
    const nd = answersToDefaults(ch, ALL_LATER);
    expect(runOpen(nd.run!)).toEqual(["profile", "size", "color"]);
    expect(dsOpen(newDefaultsFromJson(JSON.parse(JSON.stringify(nd)))!.ds!)).toEqual(["kind", "size", "color"]);
  });
  it("С6. all chosen: no mark, no change of the count", () => {
    const d = drawing(CHOSEN);
    expect(openOf(d)).toEqual({ run: [], ds: [] });
    expect(openForCount(d)).toBe(d);
  });
  it("С2. colour later: every priced line keeps its price and none says white", () => {
    const was = lines(drawing(CHOSEN)), now = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "@later" } }));
    const sum = (ls: typeof was) => ls.map((l) => l.unitPriceCents).sort();
    expect(sum(now)).toEqual(sum(was));
    expect(now.some((l) => l.source!.key.includes("color=white"))).toBe(false);
  });
  it("profile later: one gutter line with no price, no fittings of a working profile; the downspout and the labor stay priced", () => {
    const ls = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } }));
    const open = ls.filter((l) => l.source!.open);
    expect(open.map((l) => [l.quantity, l.unitPriceCents, l.source!.noPrice, l.source!.open])).toEqual([["40", 0, true, ["profile"]]]);
    expect(ls.some((l) => l.source!.key.includes("part=end_cap") || l.source!.key.includes("part=hanger"))).toBe(false);
    expect(ls.some((l) => l.group === "labor" && l.unitPriceCents > 0)).toBe(true);
  });
  it("С4. chosen for the whole drawing: open ones take it, one set by hand stays; the downspout follows its gutter's colour", () => {
    const d0 = drawing(ALL_LATER);
    const hand = { ...d0.runs[0]!, id: "r2", a: [0, 200] as [number, number], b: [480, 200] as [number, number], attrs: drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "black" } }).runs[0]!.attrs };
    const d = chooseOpen({ ...d0, runs: [...d0.runs, hand] }, { run: { profile: "half_round", size: "6", color: "brown" }, ds: { kind: "roundPlain", size: "4" } }, ch);
    expect(openOf(d)).toEqual({ run: [], ds: [] });
    expect(d.runs.map((r) => [r.attrs.profile, r.attrs.size, r.attrs.color])).toEqual([["half_round", "6", "brown"], ["k", "5", "black"]]);
    expect([d.downspouts[0]!.shape, d.downspouts[0]!.size, d.downspouts[0]!.color]).toEqual(["round", "4", "brown"]);
  });
  it("picking the working value itself closes the mark", () => {
    const d = chooseOpen(drawing(ALL_LATER), { run: { color: "white" }, ds: {} }, ch);
    expect(openOf(d)).toEqual({ run: ["profile", "size"], ds: ["kind", "size"] });
  });
  it("profile later: nothing that counts by it — no screws, sealant, cut corners", () => {
    const keys = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } })).map((l) => l.source!.key).join("|");
    expect(keys).not.toMatch(/part=(sealant|screw|outlet)|work=(corner_cut|outlet_cut)/);
  });
  it("«Решить всё позже» fills only what is empty; the material is never asked, whatever the company offers; its copper has no colour to ask", () => {
    const some: MaterialAnswers = { run: { profile: "box" }, ds: {} };
    const all = laterRest(some, askedOf(ch));
    expect([all.run.profile, all.run.size, all.ds.kind]).toEqual(["box", "@later", "@later"]);
    expect(ch.offer.materials.length).toBeGreaterThan(1);
    expect(askedOf(ch)).toEqual({ run: ["profile", "size", "color"], ds: ["kind", "size", "color"] });
    const cu = choicesFor({ run: { material: "copper" }, ds: { material: "copper" } });
    expect(askedOf(cu)).toEqual({ run: ["profile", "size"], ds: ["kind", "size"] });
    expect(answersToDefaults(cu, ALL_LATER).run!.material).toBe("copper");
    expect(missing(some, askedOf(ch))[0]).toBe("run.size");
  });
  it("С8. the material is said, not asked: one name, or the gutter's and the downspout's apart", () => {
    const t = (k: string, p?: Record<string, string | number>) => (k === "mod.gutters.open.material" ? String(p!.what) : k.split(".").pop()!);
    expect(materialText(t, ch)).toBe("aluminum");
    expect(materialText(t, choicesFor({ run: { material: "copper" } }))).toBe("gutter copper, downspout aluminum");
  });
  it("a downspout's own colour and size answered in the window stay (#5319); «как у gutter» is no choice of its own", () => {
    const d = drawing({ run: { profile: "k", size: "6", color: "white" }, ds: { kind: "rectPlain", size: "2x3", color: "brown" } });
    expect([d.downspouts[0]!.color, d.downspouts[0]!.size]).toEqual(["brown", "2x3"]);
    expect(answersToDefaults(ch, CHOSEN).ds!.chosen).toBe("size");
  });
  it("`tbd` and `chosen`: never of the same property; an answer takes one off and puts the other", () => {
    const nd = answersToDefaults(ch, ALL_LATER);
    expect(nd.ds!.chosen).toBeUndefined();
    const picked = patchDs(ch, nd, { finish: "painted", color: "brown" });
    expect([dsOpen(picked.ds!), picked.ds!.chosen]).toEqual([["kind", "size"], "color"]);
  });
  it("a downspout with a colour of its own on a gutter whose colour is open: chosen; and its own answer wins over its gutter's", () => {
    const d = drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "@later" }, ds: { ...CHOSEN.ds, color: "black" } });
    expect([dsOpen(d.downspouts[0]!), d.downspouts[0]!.color]).toEqual([[], "black"]);
    const e = chooseOpen(drawing(ALL_LATER), { run: { color: "brown" }, ds: { color: "black" } }, ch);
    expect([e.runs[0]!.attrs.color, e.downspouts[0]!.color, openOf(e)]).toEqual(["brown", "black", { run: ["profile", "size"], ds: ["kind", "size"] }]);
  });
  it("the checks: an open gutter is of no kind — no «разные» against a chosen one", () => {
    const d = drawing({ ...CHOSEN, run: { ...CHOSEN.run, size: "@later" } });
    const two = { ...d, runs: [...d.runs, { ...d.runs[0]!, id: "r2", a: [0, 300] as [number, number], b: [480, 300] as [number, number], attrs: { ...drawing(CHOSEN).runs[0]!.attrs, size: "6" } }] };
    expect(drawingChecks(two, 30).some((h) => h.code === "mixed_gutter")).toBe(false);
  });
});

/** spec 89 §4: an older build does not read the mark — what it would do with a working value that no price list has (its code = ours with no mark) */
describe("#5314 an older build", () => {
  const old = (run: object, ds: object = {}) => {
    const attrs = { ...runFor(ch, 1), ...run } as ReturnType<typeof runFor>;
    const d = addDownspout({ runs: [{ id: "r1", a: [0, 0], b: [480, 0], attrs }], downspouts: [] }, "d1", [100, 0], 20, { ...dsFor(ch), ...ds }, ch);
    return { attrs, ls: linesFromParts(computeGutterParts(toMeasurement(d)).parts, catalog, (p) => p.key, () => "id") };
  };
  it("a size or a profile no list has: no price on the material, so the estimate is stopped by «нет цены»; the labor stays", () => {
    for (const { ls } of [old({ size: "TBD" }, { size: "TBD" }), old({ profile: "tbd" })]) {
      const gutter = ls.find((l) => l.source!.key.includes("part=gutter"))!;
      expect([gutter.unitPriceCents, gutter.source!.noPrice]).toEqual([0, true]);
      expect(ls.some((l) => l.group === "labor" && l.unitPriceCents > 0)).toBe(true);
    }
  });
  it("a colour no list has keeps the price: «TBD» is only a word on the line", () => {
    const gutter = old({ color: "TBD" }).ls.find((l) => l.source!.key.includes("part=gutter"))!;
    expect(gutter.unitPriceCents).toBeGreaterThan(0);
    expect(gutter.source!.key).toContain("color=TBD");
  });
  it("its limit: any edit of that part in the older build puts the company's size there", () => {
    expect(changeRun(old({ size: "TBD" }).attrs, { color: "brown" }, ch).size).toBe("5");
    expect(changeDs({ ...dsFor(ch), size: "TBD" }, { color: "brown" }, ch).size).toBe("2x3");
  });
});

/** spec 89 §4, protection А: what is written has no working value at all; this build reads it back whole */
describe("#5314 what is stored", () => {
  it("an open part goes to the measurement as TBD with its mark, and comes back the same", () => {
    const d = drawing({ ...ALL_LATER, run: { ...ALL_LATER.run, size: "6" } });
    const rows = toElements(d, "m");
    expect(rows.map((r) => [r.attrs.size, r.attrs.color])).toEqual([["TBD", "TBD"], ["TBD", "TBD"]]);
    const back = fromElements(JSON.parse(JSON.stringify(rows)));
    expect(back.runs[0]!.attrs).toEqual(d.runs[0]!.attrs);
    expect(back.runs[0]!.attrs.size).toBe("6");
    expect(back.downspouts[0]).toEqual(d.downspouts[0]);
    const nd = answersToDefaults(ch, ALL_LATER);
    const kept = newDefaultsFromJson(JSON.parse(JSON.stringify(storedDefaults(nd))))!;
    expect([kept.run!.size, kept.ds!.color]).toEqual(["TBD", "TBD"]);
    expect(workingDefaults(kept)).toEqual(nd);
    expect(storedDefaults(kept)).toEqual(kept);
  });
  it("С6. a chosen part is written as before, to the letter", () => {
    const d = drawing(CHOSEN);
    expect(toElements(d, "m").map((r) => r.attrs)).toEqual([d.runs[0]!.attrs, (({ id: _i, runId: _r, atIn: _a, ...x }) => x)(d.downspouts[0]!)]);
  });
  it("an older build touched it: its size is nobody's answer, a colour picked there is", () => {
    const [run] = toElements(drawing(ALL_LATER), "m");
    const attrs = changeRun(run!.attrs as never, { color: "brown" }, ch) as unknown as Record<string, unknown>;
    // the older build knows nothing of the marks: it keeps them
    const old = { ...attrs, tbd: run!.attrs.tbd, tbdWork: run!.attrs.tbdWork };
    const r = fromElements([{ ...run!, attrs: old }]).runs[0]!.attrs;
    expect([runOpen(r), r.size, r.color]).toEqual([["profile", "size"], "5", "brown"]);
  });
  it("a downspout an older build drew on an open gutter carries its TBD colour and no mark: open too", () => {
    const [run, ds] = toElements(drawing(ALL_LATER), "m");
    const d = fromElements([run!, { ...ds!, attrs: { shape: "rect", size: "2x3", material: "aluminum", color: "TBD" } }]);
    expect(dsOpen(d.downspouts[0]!)).toEqual(["color"]);
  });
});

describe("#5314 the estimate", () => {
  const db = makeSeed();
  const seeded = db.estimates.find((e) => e.doc?.options.length)!;
  const est = (ls: readonly ModuleLine[], status: "draft" | "approved" = "draft") => ({ ...seeded, status, approval: undefined, doc: { ...seeded.doc!, options: [{ ...seeded.doc!.options[0]!, lines: ls as never }] } });
  const open = lines(drawing({ ...CHOSEN, run: { ...CHOSEN.run, profile: "@later" } }));
  it("С3. a price typed by hand on an open line does not open the sending, not even «Всё равно»", () => {
    const priced = open.map((l) => (l.source!.open ? { ...l, unitPriceCents: 1200 } : l));
    const r = beforeSend(db, est(priced), { force: true });
    expect(r).toMatchObject({ ok: false, reason: "lines", canForce: false });
  });
  it("its sum is not counted: in no total, and the lists say so in words; chosen or signed — the sum as it was", () => {
    expect(estimateListAmount(est(open))).toEqual({ cents: 0, from: false, unsummed: true });
    const say = (e: ReturnType<typeof est>) => estimateSum(e, (c) => String(c), (k) => k);
    expect(say(est(open))).toBe("est.open.short");
    expect(say(est(lines(drawing(CHOSEN))))).toBe(String(seeded.totalCents));
    expect(say(est(open, "approved"))).toBe(String(seeded.totalCents));
  });
  it("saved and sent estimates of the seed do not change by a cent", () => {
    for (const e of db.estimates) {
      expect(estimateSum(e, (c) => String(c), (k) => k)).toBe(String(e.totalCents));
      expect(estimateListAmount(e).unsummed).toBeUndefined();
    }
  });
  it("С2. the colour chosen later: the same line — a price set by hand carries over, nothing is left «gone»", () => {
    const was = first(drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "@later" } })).map((l) => (l.source!.key.includes("part=gutter|") || l.source!.key.includes("part=gutter") ? { ...l, unitPriceCents: 1234 } : l));
    const now = upd(was, drawing({ ...CHOSEN, run: { ...CHOSEN.run, color: "brown" } }));
    expect(now.length).toBe(was.length);
    expect(now.some((l) => l.source!.gone || l.source!.key.includes("TBD"))).toBe(false);
    expect(now.find((l) => l.source!.key.includes("part=gutter"))!.unitPriceCents).toBe(1234);
  });
  const at = (a: Partial<MaterialAnswers["run"]>, ds: Partial<MaterialAnswers["ds"]> = {}) => drawing({ run: { ...CHOSEN.run, ...a }, ds: { ...CHOSEN.ds, ...ds } });
  const isGutter = (l: ModuleLine) => l.source!.key.includes("part=gutter|");
  const hand = (ls: ModuleLine[], cents = 1234) => ls.map((l) => (isGutter(l) || l.source!.key.includes("part=downspout") ? { ...l, id: `hand-${isGutter(l) ? "g" : "d"}`, unitPriceCents: cents, name: `${l.name} by hand` } : l));
  const later = "@later";
  it("п.2: ANY answer is the same line — its hand price, name and place go with it; nothing is «gone», nothing is billed twice", () => {
    for (const [was, now] of [
      [at({ profile: later, size: later, color: later }), at({ profile: "half_round", size: "6", color: "brown" })],
      [at({ size: later }), at({ size: "6" })],
      [at({ color: later }), at({ color: "brown" })],
      [at({}, { kind: later, size: later }), at({}, { kind: "roundPlain", size: "4" })],
      // a part of the answers: still open, still the same line
      [at({ profile: later, size: later, color: later }), at({ profile: later, size: later, color: "brown" })],
    ] as const) {
      const old = hand(first(was));
      const fresh = lines(now);
      const out = upd(old, now);
      expect(out.filter((l) => l.source!.gone)).toEqual([]);
      expect(out.map((l) => l.source!.key).sort()).toEqual(fresh.map((l) => l.source!.key).sort());
      expect(out.filter(isGutter).map((l) => [l.id, l.unitPriceCents, l.quantity])).toEqual([["hand-g", 1234, "40"]]);
      expect(out.filter((l) => l.source!.key.includes("part=downspout")).map((l) => [l.id, l.unitPriceCents])).toEqual([["hand-d", 1234]]);
    }
  });
  it("п.2: one open line answered in two ways — both take its price; answered as a line already there — one line, its feet once", () => {
    const run = (d: Drawing, id: string, y: number) => ({ ...d.runs[0]!, id, a: [0, y] as [number, number], b: [480, y] as [number, number] });
    const two = (a: Drawing, b: Drawing): Drawing => ({ ...a, runs: [run(a, "r1", 0), run(b, "r2", 300)] });
    const open = at({ size: later });
    const split = upd(hand(first(two(open, open))), two(at({ size: "5" }), at({ size: "6" })));
    expect(split.filter(isGutter).map((l) => [l.unitPriceCents, l.quantity, l.source!.gone])).toEqual([[1234, "40", undefined], [1234, "40", undefined]]);
    // beside a line of the price list: two prices are never one line (review 3 №7) — each keeps its own feet
    const was = first(two(at({ size: "5" }), open)).map((l) => (l.source!.open ? { ...l, unitPriceCents: 1234 } : l));
    const one = upd(was, two(at({ size: "5" }), at({ size: "5" })));
    expect(one.filter(isGutter).map((l) => [l.quantity, l.unitPriceCents, l.source!.gone]).sort()).toEqual([["40", 1234, undefined], ["40", 213, undefined]]);
    expect(upd(one, two(at({ size: "5" }), at({ size: "5" })))).toEqual(one);
  });
  it("п.2: «gone» only when the part is really taken off the drawing", () => {
    const was = hand(first(at({ size: later })));
    const d = at({});
    const noDs = upd(was, { ...d, downspouts: [] });
    expect(noDs.filter((l) => l.source!.gone).map((l) => l.id)).toEqual(["hand-d"]);
    // the gutter erased, another drawn in another material: the line that waited is not that one's
    const other: Drawing = { ...d, runs: [{ ...at({ color: "brown" }).runs[0]!, id: "r9" }], downspouts: [] };
    const g = upd(was, other);
    expect(g.filter((l) => l.source!.gone).map((l) => [l.id, l.source!.open]).sort()).toEqual([["hand-d", undefined], ["hand-g", undefined]]);
  });
  // --- the second review: whose feet, whatever the order of the answers
  const twoRuns = (a: Drawing, b: Drawing): Drawing => ({ ...a, runs: [a, b].map((d, i) => ({ ...d.runs[0]!, id: `r${i + 1}`, a: [0, i * 300] as [number, number], b: [480, i * 300] as [number, number] })) });
  const S = (x: string, y: string) => twoRuns(at({ size: x }), at({ size: y }));
  const g = (ls: readonly ModuleLine[]) => ls.filter(isGutter).map((l) => [l.source!.key.match(/size=(\w+)/)![1], String(l.quantity), l.unitPriceCents, l.name]);
  const HAND = { quantity: "90", unitPriceCents: 1200, name: "Мой желоб" };
  // the estimate itself: what a person deleted and typed as a quantity is kept in it between the updates
  type Doc = ReturnType<typeof newDoc>;
  const doc = (prev: Doc | undefined, d: Drawing, said?: (r: Recounted[]) => void) =>
    docWithLines(prev, lines(d).map((l) => ({ ...l, source: { ...l.source!, measurementId: "m-d" } })), "m-d", () => newDoc(undefined), catalog, "Gutters", said, countOfDrawing(d, undefined));
  const of = (d: Doc) => d.options[0]!.lines as ModuleLine[];
  const edit = (d: Doc, p: Partial<ModuleLine>, on: (l: ModuleLine) => boolean = isGutter): Doc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: (o.lines as ModuleLine[]).map((l) => (on(l) ? { ...l, ...p } : l)) as never })) });
  it("ревью 2 п.1: a hand quantity is of the gutters it was typed for — it gives way while the line is divided and is back when they are one line again, whoever is answered first; the price and the name stay on both", () => {
    const open = edit(doc(undefined, S(later, later)), HAND);
    const to = (was: Doc, x: string, y: string) => doc(was, S(x, y));
    const said = (x: string, y: string) => {
      const out: Recounted[] = [];
      doc(open, S(x, y), (r) => out.push(...r));
      return out;
    };
    const one = to(open, "5", later);
    expect(g(of(one)).sort()).toEqual([["5", "40", 1200, HAND.name], ["TBD", "40", 1200, HAND.name]]);
    for (const [x, y] of [["5", "6"], ["5", "5"]] as const) {
      const a = g(of(to(one, x, y))).sort();
      const b = g(of(to(to(open, later, y), x, y))).sort();
      expect(a).toEqual(b);
      expect(a).toEqual(x === y ? [["5", "90", 1200, HAND.name]] : [["5", "40", 1200, HAND.name], ["6", "40", 1200, HAND.name]]);
    }
    expect(g(of(to(open, "5", "6"))).sort()).toEqual([["5", "40", 1200, HAND.name], ["6", "40", 1200, HAND.name]]);
    // one answer for the whole line: the person's quantity stays, nothing to say
    expect(g(of(to(open, "5", "5")))).toEqual([["5", "90", 1200, HAND.name]]);
    // counted once more — nothing moves
    const again = to(open, "5", "6");
    expect(to(again, "5", "6")).toEqual(again);
    expect(new Set(of(again).map((l) => l.id)).size).toBe(of(again).length);
    expect(said("5", "5")).toEqual([]);
    for (const [x, y] of [["5", later], ["5", "6"]] as const) expect(said(x, y)).toEqual([{ was: "90", now: "80", unit: "ft" }]);
  });
  it("ревью 2 п.1: three lines, every order of the answers, an obligatory line and an extra — the same feet, never more than the drawing's", () => {
    const three = (a: readonly string[]): Drawing => ({ ...at({}), runs: a.map((size, i) => ({ ...at({ size }).runs[0]!, id: `r${i}`, a: [0, i * 300] as [number, number], b: [480, i * 300] as [number, number] })) });
    for (const extra of [false, true])
      for (const to of [["5", "5", "5"], ["5", "5", "6"], ["5", "6", "6"]]) {
        const seen = new Set<string>();
        for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
          const now = [later, later, later] as string[];
          let d = edit(doc(undefined, three(now)), { ...HAND, ...(extra ? { optional: true } : {}) });
          for (const i of order) {
            now[i] = to[i]!;
            d = doc(d, three(now));
            // (all three one line again — the quantity the person typed for the three of them)
            expect(of(d).filter(isGutter).reduce((n, l) => n + Number(l.quantity), 0)).toBe(now.every((x) => x === "5") ? 90 : 120);
            expect(of(d).filter(isGutter).reduce((n, l) => n + Number(l.source!.qty), 0)).toBe(120);
          }
          expect(of(d).filter(isGutter).every((l) => !!l.optional === extra)).toBe(true);
          seen.add(JSON.stringify(g(of(d)).sort()));
        }
        expect([...seen]).toHaveLength(1);
      }
  });
  it("ревью 2 п.1: joined with a line there already — the drawing's feet, both hand quantities said", () => {
    const was = edit(doc(undefined, S("5", later)), { quantity: "50" });
    const out: Recounted[] = [];
    const r = doc(was, S("5", "5"), (x) => out.push(...x));
    expect(of(r).filter(isGutter).map((l) => [String(l.quantity), l.source!.qty])).toEqual([["80", "80"]]);
    expect(out).toEqual([{ was: "100", now: "80", unit: "ft" }]);
  });
  it("ревью 2 п.7: «на выбор» and an obligatory line never join: each its own feet, now and at every next update", () => {
    for (const openIsExtra of [true, false]) {
      const was = edit(doc(undefined, S("5", later)), { optional: true, selected: false }, (l) => isGutter(l) && !!l.source!.open === openIsExtra);
      let d = doc(was, S("5", "5"));
      for (let i = 0; i < 2; i++) {
        expect(of(d).filter(isGutter).map((l) => [!!l.optional, String(l.quantity)]).sort()).toEqual([[false, "40"], [true, "40"]]);
        d = doc(d, S("5", "5"));
      }
    }
    // divided: both parts stay an extra
    const split = doc(edit(doc(undefined, S(later, later)), { optional: true, selected: false }), S("5", "6"));
    expect(of(split).filter(isGutter).map((l) => l.optional)).toEqual([true, true]);
  });
  it("ревью 2 п.5: a line deleted from the estimate does not come back with the answer — in one go or one by one, nor its feet in a live line", () => {
    const cut = (d: Doc, open: boolean) => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.filter((l) => !(isGutter(l as ModuleLine) && lineOpen(l) === open)) })) });
    const gs = (d: Doc) => g(of(d)).map((x) => x.slice(0, 2));
    const none = cut(doc(undefined, S(later, later)), true);
    expect(gs(doc(none, S("5", "5")))).toEqual([]);
    expect(gs(doc(doc(none, S("5", later)), S("5", "6")))).toEqual([]);
    const kept = cut(doc(undefined, S("5", later)), true);
    let d = doc(kept, S("5", "5"));
    expect(gs(d)).toEqual([["5", "40"]]);
    d = doc(d, S("5", "5"));
    expect(gs(d)).toEqual([["5", "40"]]);
  });
  it("ревью 2 п.2: «Сохранить как шаблон» keeps it closed: the new estimate says «нет цены», whatever stood in the line; a price opens it", () => {
    for (const price of [0, 1200]) {
      const e = est(lines(at({ size: later })).map((l) => (isGutter(l) ? { ...l, unitPriceCents: price } : l)));
      const t = templateOfEstimate(db, e, "T")!;
      expect(validTemplateDoc(splitCosts(t.doc).doc)).toBe(true);
      const made = fromTemplate(t.doc, catalog, {}, true);
      const ne = { ...e, doc: made.doc };
      expect(beforeSend(db, ne, { force: true })).toMatchObject({ ok: false, reason: "lines", canForce: false });
      expect(sendIssues(made.doc).noPrice.length).toBe(1);
      expect(made.checkPrice.length).toBeGreaterThan(0);
      const priced = { ...made.doc, options: made.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.unitPriceCents ? l : { ...l, unitPriceCents: 900 })) })) };
      expect(sendIssues(priced).noPrice).toEqual([]);
    }
  });
  it("ревью 2 п.3, п.8: the client's own view and the client's card take the sum by the common rule, never the stored cents alone", () => {
    const src = (f: string) => readFileSync(`src/${f}`, "utf8");
    expect(src("features/client/ClientSections.tsx")).not.toMatch(/waiting\.totalCents/);
    expect(src("features/estimate/ClientView.tsx")).toMatch(/openMarks=\{openMarks\}/);
    expect(src("app/p/[token].tsx")).toMatch(/openMarks=\{openMarks\}/);
    // a variant's sum in the list of variants too
    // a variant's sum in the list of variants and in its card (#5302): one place makes the text — the total, the button's label; «дороже на»
    // and the price of a changed line are said only when there are sums to say
    const view = src("features/EstimateView.tsx");
    // (after #5146 the one place is `variantSum`: the words of an open choice come first, before any sum is made)
    expect(view).not.toMatch(/money\(variantTotal\(|money\(optionTotals\(/);
    expect(view).toMatch(/const variantSum = [^]*?if \(openMarks\?\.size\) return \{ none: false, value: t\("est\.open\.total"\)[^]*?money\(total\)/);
    expect(view.match(/money\(total\)/g)).toHaveLength(1);
    expect(view.match(/sum\.value/g)!.length).toBeGreaterThanOrEqual(3);
    expect(view).toMatch(/d && !noMoney && !openPrice && !openMarks\?\.size/);
    expect(view).toMatch(/!openMarks\?\.has\(x\.price\.to\.id\) && !openMarks\?\.has\(x\.price\.from\.id\) \? priceChange/);
    expect(src("app/p/[token].tsx")).toMatch(/addonIds=\{approved \? addons : addonIds\}/);
  });
  it("the toast says what it was and what it is, in the reader's words", () => {
    expect(recountedText(tFor("ru"), [{ was: "90", now: "80", unit: "ft" }])).toBe("Количество взято из чертежа: было 90′, стало 80′");
    expect(recountedText(tFor("ru"), [])).toBeNull();
  });
  it("п.5: «Обновить цены» — the mark and the price always say the same", () => {
    const d = at({ color: later });
    const white = catalog.map((c) => (c.attributes?.part === "gutter" ? { ...c, attributes: { ...c.attributes, color: "white" }, variants: undefined } : c)) as typeof catalog;
    const parts = computeGutterParts(toMeasurement(d)).parts;
    const mk = (cat: typeof catalog) => linesFromParts(parts, cat, (p) => p.key, () => "id", undefined, "m-5");
    const m = { id: "m-5", label: null, status: "ready", propertyId: seeded.propertyId, leadId: null };
    const db5 = (cat: typeof catalog, ls: ModuleLine[]) => ({ ...db, catalog: cat, estimates: [est(ls)], moduleData: { gutters: { measurements: [m], elements: toElements(d, "m-5"), revisions: [] } } }) as never;
    const gutterOf = (cat: typeof catalog, ls: ModuleLine[]) => repricedDoc(db5(cat, ls), est(ls))!.options[0]!.lines.find((l) => isGutter(l as never)) as ModuleLine;
    // #5701: an item a colour is a price for every colour: an open one waits for nothing
    const a = mk(white).find((l) => isGutter(l as never))!;
    expect([a.unitPriceCents, a.source!.open, lineOpen(a)]).toEqual([mk(catalog).find((l) => isGutter(l as never))!.unitPriceCents, undefined, false]);
    // a line an older build left waiting for it: priced now
    const old = mk(white).map((l) => (isGutter(l as never) ? { ...l, unitPriceCents: 0, source: { ...l.source!, priceCents: 0, noPrice: true as const, open: ["color"] } } : l));
    const b = gutterOf(catalog, old);
    expect([b.unitPriceCents > 0, b.source!.open, lineOpen(b)]).toEqual([true, undefined, false]);
  });
  it("п.7: a size the picked profile is not made in is asked again — in the window, and in the drawing when it was chosen before", () => {
    const only = { ...ch, offer: { ...ch.offer, sizes: { ...ch.offer.sizes, k: ["5", "6"], half_round: ["6"] } } } as typeof ch;
    const a = answer({ run: { profile: "k", size: "5", color: "white" }, ds: {} }, "run", "profile", "half_round", only);
    expect(a.run).toEqual({ profile: "half_round", color: "white" });
    expect(answer({ run: { size: "6" }, ds: {} }, "run", "profile", "half_round", only).run.size).toBe("6");
    const d = at({ profile: later, size: "5" });
    expect(askedNow(d, { run: { profile: "half_round" }, ds: {} }, only).run).toEqual(["profile", "size"]);
    const next = chooseOpen(d, { run: { profile: "half_round" }, ds: {} }, only);
    expect(openOf(next).run).toEqual(["size"]);
    expect(openOf(chooseOpen(d, { run: { profile: "half_round", size: "6" }, ds: {} }, only)).run).toEqual([]);
  });
  it("п.8: the measurement deleted — a line nobody has priced still stops the send as «нет цены»; a price typed opens it", () => {
    const ls = lines(at({ size: later })).map((l) => ({ ...l, source: { ...l.source!, measurementId: "m-8" } }));
    const doc = detachDoc(est(ls).doc!, "m-8");
    const e = { ...est([]), doc };
    expect(beforeSend(db, e, { force: true })).toMatchObject({ ok: false, reason: "lines", canForce: false });
    expect(sendIssues(doc).noPrice.length).toBe(1);
    const priced = { ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.unitPriceCents ? l : { ...l, unitPriceCents: 900 })) })) };
    expect(sendIssues(priced).noPrice).toEqual([]);
  });
  it("п.1: «Всё равно» of the PDF is the send's own rule", () => {
    const i = sendIssues(est(open.map((l) => (l.source!.open ? { ...l, unitPriceCents: 1200 } : l))).doc!);
    expect([i.noPrice.length, i.open.length, mayForce(i)]).toEqual([0, 1, false]);
    const screen = estimateScreenSource();
    expect(screen).toContain("canForce={mayForce(pdfIssues)}");
    expect(screen).not.toMatch(/canForce=\{pdfIssues\.noPrice/);
  });
  it("п.9, п.10: «Как у gutter» alone chooses nothing; a part of the answers says what is left", () => {
    const d = drawing(ALL_LATER);
    expect(chooseOpen(d, { run: {}, ds: { color: "@run" } }, ch)).toBe(d);
    const t = tFor("ru") as never;
    expect(chosenText(t, chosenOf(d, chooseOpen(d, { run: { color: "white" }, ds: {} }, ch)))).toBe("Цвет выбран, осталось: gutter — вид, размер · downspout — вид, размер");
    const all = chooseOpen(d, { run: { profile: "k", size: "5", color: "white" }, ds: { kind: "rectPlain", size: "2x3" } }, ch);
    expect(chosenText(t, chosenOf(d, all))).toBeNull();
  });
  it("п.12, п.11: a line that waits has no price to read and no profit; its problem is the choice, not «нет цены»", () => {
    const l = open.find((x) => x.source!.open)!;
    expect(lineProblems(l as never, { costsVisible: true })).toEqual([]);
    expect(bottomFacts({ ...l, unitPriceCents: 1200 } as never, { costsVisible: true }, (k) => k)).toBeNull();
  });
  it("the price list: nothing is made of a part not chosen", () => {
    const parts = computeGutterParts(toMeasurement(drawing(ALL_LATER))).parts.map((part) => ({ key: part.key, part }));
    const made = missingItems("demo", parts, [], (p) => p.key);
    expect(made.filter((i) => /TBD|~/.test(JSON.stringify(i.attributes)))).toEqual([]);
  });
});
