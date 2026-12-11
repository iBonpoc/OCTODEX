/**
 * Spec 79 (#3449): the drawing's checks — no downspout, the water's path to a downspout (the «slope»), a corner almost closed,
 * a downspout off its gutter; «Так задумано» keeps a hint away; every limit on both sides.
 */
import { describe, expect, it } from "vitest";
import { drawingChecks, shownHints, unmarkOk, waterChains, dropOver, markOk, waterPath } from "../src/modules/gutters/canvas/checks";
import { findCorners, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const run = (id: string, a: P, b: P, attrs: Partial<DrawnRun["attrs"]> = {}, extra: Partial<DrawnRun> = {}): DrawnRun =>
  ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", story: 1, ...attrs }, ...extra }) as DrawnRun;
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout =>
  ({ id, runId, atIn, shape: "rect", size: "2x3", story: 1, ...extra }) as unknown as DrawnDownspout;
const d = (runs: DrawnRun[], downspouts: DrawnDownspout[] = []): Drawing => ({ runs, downspouts });
const codes = (x: Drawing, ft?: number) => drawingChecks(x, ft).map((h) => h.code).sort();

describe("unit:gutterDrawingChecks — no_ds (С1, С6)", () => {
  it("a gutter of 30 ft with no downspout: «без downspout», its length", () => {
    const h = drawingChecks(d([run("r1", [0, 0], [360, 0])]));
    expect(h).toEqual([expect.objectContaining({ code: "no_ds", runIds: ["r1"], lengthIn: 360 })]);
  });
  it("a downspout put on it: the hint is gone by itself", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [360, 0])], [ds("d1", "r1", 0)]))).toEqual([]);
  });
  it("a chain through a corner with a downspout on one gutter: the other is not «без downspout»", () => {
    expect(codes(d([run("r1", [0, 0], [240, 0]), run("r2", [240, 0], [240, 240])], [ds("d1", "r2", 240)]))).toEqual([]);
  });
  it("a gutter split from its neighbour on purpose («Разъединить угол») is a chain of its own", () => {
    const x = d([run("r1", [0, 0], [240, 0], { openEnds: { b: true } }), run("r2", [240, 0], [240, 240], { openEnds: { a: true } })], [ds("d1", "r2", 240)]);
    expect(drawingChecks(x).map((h) => [h.code, h.runIds])).toEqual([["no_ds", ["r1"]]]);
  });
  it("only ONE end split (the other moved away and back) is still a corner — as the drawing and the estimate see it (review №1)", () => {
    const x = d([run("r1", [0, 0], [240, 0]), run("r2", [240, 0], [240, 240], { openEnds: { a: true } })], [ds("d1", "r2", 240)]);
    expect(findCorners(x)).toHaveLength(1);
    expect(waterChains(x.runs).map((c) => c.map((r) => r.id))).toEqual([["r1", "r2"]]);
    expect(codes(x)).toEqual([]);
  });
  it("another storey is another chain; a gutter that only comes off (spec 73) needs no downspout", () => {
    const x = d([run("r1", [0, 0], [240, 0]), run("r2", [240, 0], [240, 240], { story: 2 }), run("old", [0, 100], [240, 100], { install: false })], [ds("d1", "r1", 0)]);
    expect(drawingChecks(x).map((h) => [h.code, h.runIds])).toEqual([["no_ds", ["r2"]]]);
    expect(waterChains(x.runs).map((c) => c.map((r) => r.id))).toEqual([["r1"], ["r2"]]);
  });
  it("the typed length wins over the drawn one", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [100, 0], {}, { lengthIn: 365 })]))[0]!.lengthIn).toBe(365);
  });
});

describe("unit:gutterDrawingChecks — far_ds: the water's path (С2, С3)", () => {
  it("two gutters of 30 ft through a corner, the downspout at the far end: the path 60 ft, the drop 1½″", () => {
    const x = d([run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [360, 360])], [ds("d1", "r2", 360)]);
    const [h] = drawingChecks(x);
    expect(h).toEqual(expect.objectContaining({ code: "far_ds", lengthIn: 720, dropIn: 1.5 }));
    // the canvas goes to the gutter the farthest water starts on
    expect(h!.runIds[0]).toBe("r1");
  });
  it("a gutter of 60 ft with the downspout in the middle: the path 30 ft — no hint", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [720, 0])], [ds("d1", "r1", 360)]))).toEqual([]);
    expect(waterPath([run("r1", [0, 0], [720, 0])], [ds("d1", "r1", 360)])).toEqual({ pathIn: 360, runId: "r1" });
  });
  it("the limit: 40 ft is fine, 40 ft 1″ is a hint; the company's 50 ft moves it", () => {
    const one = (L: number) => d([run("r1", [0, 0], [L, 0])], [ds("d1", "r1", 0)]);
    expect(codes(one(479))).toEqual([]);
    expect(codes(one(480))).toEqual([]);
    expect(codes(one(481))).toEqual(["far_ds"]);
    expect(codes(one(481), 50)).toEqual([]);
    expect(codes(one(601), 50)).toEqual(["far_ds"]);
  });
  it("two downspouts at both ends of 80 ft: the water meets in the middle — 40 ft, no hint", () => {
    expect(waterPath([run("r1", [0, 0], [960, 0])], [ds("a", "r1", 0), ds("b", "r1", 960)])!.pathIn).toBe(480);
  });
  it("a T: three gutters meeting at one point, the downspout at that point — the longest arm counts", () => {
    const x = [run("r1", [0, 0], [300, 0]), run("r2", [300, 0], [600, 0]), run("r3", [300, 0], [300, 500])];
    expect(waterPath(x, [ds("d1", "r1", 300)])).toEqual({ pathIn: 500, runId: "r3" });
  });
  it("the path is by the typed length: drawn 300″, typed 600″, the downspout at the start — 50 ft, a hint (review №4)", () => {
    const x = d([run("r1", [0, 0], [300, 0], {}, { lengthIn: 600 })], [ds("d1", "r1", 0)]);
    expect(drawingChecks(x)).toEqual([expect.objectContaining({ code: "far_ds", lengthIn: 600 })]);
  });
  it("ends joined through a third one (A–B and B–C within 1″, A–C not): one node, never an endless path (review №2)", () => {
    const x = [run("A", [-100, 0], [0, 0]), run("C", [1.8, 0], [1.8, 100]), run("B", [0.9, 0], [0.9, -100])];
    const w = waterPath(x, [ds("d1", "A", 0)])!;
    expect(Number.isFinite(w.pathIn)).toBe(true);
    expect(w.pathIn).toBe(200);
  });
  it("the drop: 1/4″ per 10 ft, to 1/8″", () => {
    expect([dropOver(120), dropOver(480), dropOver(720), dropOver(500)]).toEqual([0.25, 1, 1.5, 1]);
  });
});

describe("unit:gutterDrawingChecks — near_corner (С4)", () => {
  // two short gutters of 24″: the limit is 12″ (the least); free ends `gap` apart
  const pair = (gap: number) => d([run("r1", [0, 0], [24, 0]), run("r2", [24 + gap, 0], [24 + gap, 24])], [ds("d1", "r1", 0), ds("d2", "r2", 24)]);
  it("11″ and 12″ apart: «почти сходятся», with the ends; 13″ — no", () => {
    expect(drawingChecks(pair(11))).toEqual([expect.objectContaining({ code: "near_corner", runIds: ["r1", "r2"], ends: [1, 0], gapIn: 11 })]);
    expect(codes(pair(12))).toEqual(["near_corner"]);
    expect(codes(pair(13))).toEqual([]);
  });
  it("joined ends (a corner) are no hint", () => {
    expect(codes(pair(0))).toEqual([]);
  });
  it("long gutters: the limit is a quarter of the shorter one", () => {
    const x = (gap: number) => d([run("r1", [0, 0], [400, 0]), run("r2", [400 + gap, 0], [400 + gap, 400])], [ds("d1", "r1", 0), ds("d2", "r2", 400)]);
    expect(codes(x(100))).toEqual(["near_corner"]);
    expect(codes(x(101))).toEqual([]);
  });
  it("two gutters already joined at their other ends (a sharp angle) are no forgotten corner (review №7)", () => {
    expect(codes(d([run("r1", [0, 0], [100, 0]), run("r2", [0, 0], [100, 20])], [ds("d1", "r1", 0)]))).toEqual([]);
  });
  it("ends split on purpose, another storey, or an end already joined to a third gutter — no hint", () => {
    const split = d([run("r1", [0, 0], [24, 0], { openEnds: { b: true } }), run("r2", [30, 0], [30, 24])], [ds("d1", "r1", 0), ds("d2", "r2", 24)]);
    expect(codes(split)).toEqual([]);
    const storey = d([run("r1", [0, 0], [24, 0]), run("r2", [30, 0], [30, 24], { story: 2 })], [ds("d1", "r1", 0), ds("d2", "r2", 24)]);
    expect(codes(storey)).toEqual([]);
    const third = d([run("r1", [0, 0], [24, 0]), run("r3", [24, 0], [24, -24]), run("r2", [30, 0], [30, 24])], [ds("d1", "r1", 0), ds("d2", "r2", 24)]);
    expect(codes(third)).toEqual([]);
  });
});

describe("unit:gutterDrawingChecks — ds_off_run", () => {
  it("a downspout whose gutter is gone", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [120, 0])], [ds("d1", "r1", 0), ds("d2", "gone", 0)])).map((h) => [h.code, h.downspoutId])).toEqual([["ds_off_run", "d2"]]);
  });
});

describe("unit:gutterDrawingChecks — «Так задумано» (С5)", () => {
  const far = d([run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [360, 360])], [ds("d1", "r2", 360)]);
  it("a kept hint is not shown again; the others still are", () => {
    const x = { ...far, downspouts: [...far.downspouts, ds("d2", "gone", 0)] };
    const [first] = drawingChecks(x);
    const after = markOk(x, first!);
    expect(drawingChecks(after).map((h) => h.code)).toEqual(drawingChecks(x).filter((h) => h.key !== first!.key).map((h) => h.code));
    // twice — one key, not two
    const twice = markOk(after, first!);
    expect([...twice.runs.flatMap((r) => r.attrs.checkOk ?? []), ...twice.downspouts.flatMap((x) => x.checkOk ?? [])]).toEqual([first!.key]);
  });
  it("it lives in the drawing (survives saving it) and never goes to the engine", () => {
    const [h] = drawingChecks(far);
    const kept = JSON.parse(JSON.stringify(markOk(far, h!))) as Drawing;
    expect(drawingChecks(kept)).toEqual([]);
    const m = toMeasurement(kept);
    expect(m.runs.some((r) => "checkOk" in r)).toBe(false);
    // a downspout ON a gutter carrying the field: it never reaches the engine (review №5: one off every gutter is dropped anyway)
    const live = d([run("r1", [0, 0], [120, 0])], [ds("d1", "r1", 0, { checkOk: ["x"] })]);
    expect(toMeasurement(live).downspouts).toHaveLength(1);
    expect(toMeasurement(live).downspouts.some((x) => "checkOk" in x)).toBe(false);
  });
  it("the mark stays when a gutter other than the chain's head is deleted (review №3а)", () => {
    const [h] = drawingChecks(far);
    expect(h!.holder).toBe("r1");
    const kept = markOk(far, h!);
    // r2 (where the farthest water was not) taken off and drawn anew with the downspout at the same place
    const again = { ...kept, runs: [kept.runs[0]!, run("r9", [360, 0], [360, 360])], downspouts: [ds("d1", "r9", 360)] };
    expect(drawingChecks(again)).toEqual([]);
  });
  it("a path that grew by 10 ft or more is a new place: the kept hint comes back (review №3в)", () => {
    const kept = markOk(far, drawingChecks(far)[0]!);
    const longer = { ...kept, runs: [kept.runs[0]!, run("r2", [360, 0], [360, 600])], downspouts: [ds("d1", "r2", 600)] };
    expect(drawingChecks(longer).map((h) => [h.code, h.lengthIn])).toEqual([["far_ds", 960]]);
  });
  it("an old drawing without the field: as before", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [360, 0])], [ds("d1", "r1", 0)]))).toEqual([]);
  });
  it("the kept ones are listed apart (the sheet's folded group); «Показать снова» / «Вернуть» brings one back", () => {
    const [h] = drawingChecks(far);
    const kept = markOk(far, h!);
    expect(drawingChecks(kept, 40, true).map((x) => x.key)).toEqual([h!.key]);
    expect(drawingChecks(far, 40, true)).toEqual([]);
    const back = unmarkOk(kept, h!);
    expect(drawingChecks(back).map((x) => x.key)).toEqual([h!.key]);
    expect(drawingChecks(back, 40, true)).toEqual([]);
    // nothing kept: the same drawing object back (no empty commit)
    expect(unmarkOk(far, h!)).toBe(far);
    // kept twice — the same drawing (no empty step of «Назад», no second toast; review 79-2 №3)
    expect(markOk(kept, h!)).toBe(kept);
  });
  it("shownHints: «Нет downspout» is not said while the drawing has no downspout at all («Дальше: downspout» says it)", () => {
    const none = d([run("r1", [0, 0], [360, 0])]);
    expect(shownHints(none)).toEqual([]);
    expect(drawingChecks(none).map((x) => x.code)).toEqual(["no_ds"]);
    const one = d([run("r1", [0, 0], [360, 0]), run("r2", [0, 100], [360, 100])], [ds("d1", "r1", 0)]);
    expect(shownHints(one).map((x) => [x.code, x.runIds])).toEqual([["no_ds", ["r2"]]]);
  });
});

// #4163 (founder 10.12: «что делает, когда я нажимаю „так задумано“?»): one decision word in the whole app — the drawing's hints, the
// banner «Не хватает downspout» and the DS's compact banner say the same; «соединить углом?» asked with no button to answer (→ #4212)
describe("#4163 — the words of the hints", () => {
  const dicts = { ru, en, es } as unknown as Record<string, Record<string, string>>;
  it("the decision is one word everywhere, and it is not «Так задумано»", () => {
    for (const [lang, d] of Object.entries(dicts)) {
      expect(d["mod.gutters.check.ok"], lang).toBe(d["ds.banner.dismiss"]);
      expect(d["mod.gutters.check.okDone"], lang).toContain(d["mod.gutters.check.ok"]!.toLowerCase());
    }
    expect(ru["mod.gutters.check.ok" as keyof typeof ru]).toBe("Всё верно");
  });
  it("a hint asks for no step it has no button for («соединить углом?», «Добавить downspout?»)", () => {
    expect(ru["mod.gutters.check.near_corner" as keyof typeof ru]).not.toMatch(/соединить/i);
    expect(en["mod.gutters.check.near_corner" as keyof typeof en]).not.toMatch(/join/i);
    expect(es["mod.gutters.check.near_corner" as keyof typeof es]).not.toMatch(/unir/i);
    // the row of a hint says the finding in two lines at most on 390 (GroupRow wrap, DS §8 #4168; #4149 — never cut): no tail question
    expect(ru["mod.gutters.check.far_ds" as keyof typeof ru]).not.toMatch(/Добавить/);
    expect(en["mod.gutters.check.far_ds" as keyof typeof en]).not.toMatch(/Add/);
    expect(es["mod.gutters.check.far_ds" as keyof typeof es]).not.toMatch(/Añadir/);
  });
  it("the length's old words are gone: no «По рисунку», a line under the fields instead", () => {
    for (const d of Object.values(dicts)) {
      for (const k of ["mod.gutters.attr.reset", "mod.gutters.attr.quickDrawn", "mod.gutters.attr.drawnLabel", "mod.gutters.check.hintWeb"]) expect(d[k], k).toBeUndefined();
      expect(d["mod.gutters.attr.drawnNote"]).toBeTruthy();
    }
  });
});

// #4177 (spec 79 §5.5, С12–С16): a corner of two gutters of a different kind — said, never fixed; the estimate takes the first one's
describe("unit:gutterDrawingChecks — corner_mixed (С12–С16)", () => {
  const ks = run("r1", [0, 0], [240, 0], { profile: "k", size: "5" });
  const hr = (id = "r2", attrs: Partial<DrawnRun["attrs"]> = {}) => run(id, [240, 0], [240, 240], { profile: "half_round", size: "6", ...attrs });
  const mixed = (x: Drawing, kept = false) => drawingChecks(x, 40, kept).filter((h) => h.code === "corner_mixed");
  const dss = [ds("d1", "r1", 0), ds("d2", "r2", 240)];

  it("С12: K-Style 5″ ↔ Half Round 6″ at a corner — one hint, first in the list; the corner's ends; kept on the least id", () => {
    const x = d([ks, hr()], dss);
    const all = drawingChecks(x);
    expect(all[0]).toEqual(expect.objectContaining({ code: "corner_mixed", runIds: ["r1", "r2"], ends: [1, 0], holder: "r1" }));
    expect(mixed(x)).toHaveLength(1);
  });
  it("С12: one profile, another size (5″ ↔ 6″) — a hint too", () => {
    expect(mixed(d([ks, run("r2", [240, 0], [240, 240], { profile: "k", size: "6" })], dss))).toHaveLength(1);
  });
  it("С14: «Всё верно» keeps it away; the second gutter's size changed — a new place, the hint is back", () => {
    const x = d([ks, hr()], dss);
    const kept = markOk(x, mixed(x)[0]!);
    expect(mixed(kept)).toEqual([]);
    expect(mixed(kept, true)).toHaveLength(1);
    const resized: Drawing = { ...kept, runs: kept.runs.map((r) => (r.id === "r2" ? { ...r, attrs: { ...r.attrs, size: "5" } } : r)) };
    expect(mixed(resized)).toHaveLength(1);
    // the same kind back — the old mark keeps it away again (as far_ds)
    expect(mixed({ ...resized, runs: kept.runs })).toEqual([]);
  });
  it("С15: no hint — one kind; another storey; ends split on both sides; a gutter that only comes off; a gutter with no size", () => {
    expect(mixed(d([ks, run("r2", [240, 0], [240, 240], { profile: "k", size: "5" })], dss))).toEqual([]);
    expect(mixed(d([ks, hr("r2", { story: 2 })], dss))).toEqual([]);
    expect(mixed(d([run("r1", [0, 0], [240, 0], { openEnds: { b: true } }), hr("r2", { openEnds: { a: true } })], dss))).toEqual([]);
    expect(mixed(d([ks, hr("r2", { install: false })], dss))).toEqual([]);
    expect(mixed(d([ks, hr("r2", { size: undefined })], dss))).toEqual([]);
  });
  it("С16: the key is the gutters (sorted), their ends and kinds — the runs' order in the drawing does not move it", () => {
    const a = mixed(d([ks, hr()], dss))[0]!;
    const b = mixed(d([hr(), ks], dss))[0]!;
    expect(b.key).toBe(a.key);
    expect(a.key).toBe("corner_mixed:r1:r2:10:k/5|half_round/6");
    // kept in one order — kept in the other
    expect(mixed(markOk(d([hr(), ks], dss), a))).toEqual([]);
  });
  it("a gutter lying on another (an old drawing) — one hint, as the estimate counts it once", () => {
    expect(mixed(d([ks, hr(), hr("r3")], dss))).toHaveLength(1);
  });
  it("three gutters at one point — a hint for each pair of different kinds; marked twice — the same drawing (no empty «Назад»)", () => {
    const x = d([ks, hr(), run("r3", [240, 0], [480, 0], { profile: "box", size: "7" })], dss);
    const hs = mixed(x);
    expect(new Set(hs.map((h) => h.key)).size).toBe(hs.length);
    const once = markOk(x, hs[0]!);
    expect(markOk(once, hs[0]!)).toBe(once);
  });
});

describe("#4177 — the kind as the app says it, one function for the window and the checks", async () => {
  const { runKindText, unbroken } = await import("../src/modules/gutters/draw/kindText");
  const t = (key: string, p?: Record<string, string | number>) => {
    const s = (ru as Record<string, string>)[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ""));
  };
  it("«K-Style 5″»; no size — the profile alone; kept whole on a line", () => {
    expect(runKindText(t as never, { profile: "k", size: "5" } as never)).toBe("K-Style 5″");
    expect(runKindText(t as never, { profile: "half_round" } as never)).toBe(ru["mod.gutters.attr.p.half_round" as keyof typeof ru]);
    expect(unbroken("Half Round 6″")).not.toMatch(/ /);
    expect(unbroken("K-Style 5″")).not.toMatch(/[ -]/);
  });
  it("the words: the corner, the two gutters, what the estimate counts — in every language", () => {
    for (const dict of [ru, en, es] as unknown as Record<string, string>[]) {
      expect(dict["mod.gutters.check.corner_mixed"]).toMatch(/\{a\}.*\{b\}/);
      expect(dict["mod.gutters.check.corner_mixedWhere"]).toMatch(/\{n\}.*\{m\}/);
      expect(dict["mod.gutters.check.corner_mixedEst"]).toMatch(/\{a\}/);
    }
  });
});
