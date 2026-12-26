/**
 * Spec 79 (#3449): the drawing's checks — no downspout, the water's path to a downspout (the «slope»), a corner almost closed,
 * a downspout off its gutter; «Так задумано» keeps a hint away; every limit on both sides.
 */
import { describe, expect, it } from "vitest";
import { drawingChecks as drawingChecksBy, shownHints as shownHintsBy, unmarkOk, waterChains, markOk, waterPath } from "../src/modules/gutters/canvas/checks";
import { findCorners, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);
const shownHints = (d: Parameters<typeof shownHintsBy>[0], ft = 40, ...rest: [over?: Parameters<typeof shownHintsBy>[2]]) => shownHintsBy(d, ft, ...rest);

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
  it("two gutters of 30 ft through a corner, both downspouts at the far end: enough (2 of 2), the path 57 ft — the place is wrong", () => {
    const x = d([run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [360, 360])], [ds("d1", "r2", 360), ds("d2", "r2", 324)]);
    const [h] = drawingChecks(x);
    expect(h).toEqual(expect.objectContaining({ code: "far_ds", lengthIn: 684, limitIn: 480 }));
    // the canvas goes to the gutter the farthest water starts on
    expect(h!.runIds[0]).toBe("r1");
  });
  it("a gutter of 60 ft with the downspout in the middle: the path 30 ft is fine, the number is not — 1 of 2 (#5149: one rule of the number)", () => {
    expect(drawingChecks(d([run("r1", [0, 0], [720, 0])], [ds("d1", "r1", 360)]))).toEqual([expect.objectContaining({ code: "ds_short", have: 1, need: 2, lengthIn: 720 })]);
    expect(waterPath([run("r1", [0, 0], [720, 0])], [ds("d1", "r1", 360)])).toEqual({ pathIn: 360, runId: "r1" });
  });
  it("the limit: 40 ft is fine, 40 ft 1″ is a hint; the company's 50 ft moves it", () => {
    const one = (L: number) => d([run("r1", [0, 0], [L, 0])], [ds("d1", "r1", 0)]);
    expect(codes(one(479))).toEqual([]);
    expect(codes(one(480))).toEqual([]);
    expect(codes(one(481))).toEqual(["ds_short"]);
    expect(codes(one(481), 50)).toEqual([]);
    expect(codes(one(601), 50)).toEqual(["ds_short"]);
    // the same limits of the path, with downspouts enough
    const two = (L: number) => d([run("r1", [0, 0], [L, 0])], [ds("d1", "r1", 0), ds("d2", "r1", 1)]);
    expect(codes(two(481))).toEqual([]);
    expect(codes(two(482))).toEqual(["far_ds"]);
    expect(codes(two(601), 50)).toEqual([]);
    expect(codes(two(602), 50)).toEqual(["far_ds"]);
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
    expect(drawingChecks(x)).toEqual([expect.objectContaining({ code: "ds_short", lengthIn: 600, need: 2 })]);
    expect(waterPath(x.runs, x.downspouts)!.pathIn).toBe(600);
  });
  it("ends joined through a third one (A–B and B–C within 1″, A–C not): one node, never an endless path (review №2)", () => {
    const x = [run("A", [-100, 0], [0, 0]), run("C", [1.8, 0], [1.8, 100]), run("B", [0.9, 0], [0.9, -100])];
    const w = waterPath(x, [ds("d1", "A", 0)])!;
    expect(Number.isFinite(w.pathIn)).toBe(true);
    expect(w.pathIn).toBe(200);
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
  it("two parallel gutters one beside the other are two edges of the roof, no forgotten corner (founder 25.12: № 4 and № 5, 26″ apart)", () => {
    // № 4 — 12′ 10″, a degree off the level as traced on a photo; № 5 — 10′, starts under its end, 26″ lower
    const step = (off: number, turn = 0) => {
      const a = (turn * Math.PI) / 180, B: [number, number] = [150, -off];
      return d([run("r1", [0, -3], [154, 0]), run("r2", B, [B[0] + 120 * Math.cos(a), B[1] + 120 * Math.sin(a)])], [ds("d1", "r1", 154), ds("d2", "r2", 120)]);
    };
    expect(codes(step(26))).toEqual([]);
    expect(codes(step(26, 10))).toEqual([]); // drawn by hand: a few degrees off are parallel still
    // the lines turn: a corner that was not closed
    expect(codes(step(26, -90))).toEqual(["near_corner"]);
    expect(codes(step(26, 30))).toEqual(["near_corner"]);
    // drawn the other way round — the same two edges
    const back = d([run("r1", [154, 0], [0, -3]), run("r2", [150, -26], [270, -26])], [ds("d1", "r1", 0), ds("d2", "r2", 120)]);
    expect(codes(back)).toEqual([]);
  });
  it("one straight line with a gap in it is said still, a little crooked too", () => {
    const line = (y: number) => d([run("r1", [0, 0], [154, 0]), run("r2", [180, y], [300, y])], [ds("d1", "r1", 0), ds("d2", "r2", 120)]);
    expect([codes(line(0)), codes(line(4))]).toEqual([["near_corner"], ["near_corner"]]);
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
  const far = d([run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [360, 360])], [ds("d1", "r2", 360), ds("d3", "r2", 324)]);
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
    const again = { ...kept, runs: [kept.runs[0]!, run("r9", [360, 0], [360, 360])], downspouts: [ds("d1", "r9", 360), ds("d3", "r9", 324)] };
    expect(drawingChecks(again)).toEqual([]);
  });
  it("a path that grew by 10 ft or more is a new place: the kept hint comes back (review №3в)", () => {
    const kept = markOk(far, drawingChecks(far)[0]!);
    const longer = { ...kept, runs: [kept.runs[0]!, run("r2", [360, 0], [360, 600])], downspouts: [ds("d1", "r2", 600), ds("d3", "r2", 564)] };
    expect(drawingChecks(longer).map((h) => [h.code, h.lengthIn])).toEqual([["far_ds", 924]]);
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
      // #5149: the toast and the folded group say what became of it in one word
      expect(d["mod.gutters.check.okDone"], lang).toBe(d["mod.gutters.check.kept"]);
    }
    expect(ru["mod.gutters.check.ok" as keyof typeof ru]).toBe("Оставить так");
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

// #4257 (founder 12.12): different profiles or sizes on a corner do not happen (they are repairs) — no hint about it, the estimate as it was
describe("unit:gutterDrawingChecks — no hint for a corner of two kinds (#4257)", () => {
  it("K-Style 5″ ↔ Half Round 6″ at a corner, one downspout each — nothing to say", () => {
    const x = d([run("r1", [0, 0], [240, 0], { profile: "k", size: "5" }), run("r2", [240, 0], [240, 240], { profile: "half_round", size: "6" })], [ds("d1", "r1", 0), ds("d2", "r2", 240)]);
    expect(drawingChecks(x).map((h) => h.code)).not.toContain("corner_mixed");
    expect(drawingChecks(x, 40, true).map((h) => h.code)).not.toContain("corner_mixed");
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
  it("#4257: the words of the corner of two kinds are gone in every language", () => {
    for (const dict of [ru, en, es] as unknown as Record<string, string>[]) expect(Object.keys(dict).filter((k) => k.startsWith("mod.gutters.check.corner_mixed"))).toEqual([]);
  });
});

// #4253 (GroupRow lead tone, DS §8): the sheet's findings carry the triangle in the warn tone; one marked «Оставить так» stays neutral
describe("#4253 — the warn tone of the hints' triangle (ChecksSheet)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/modules/gutters/draw/ChecksSheet.tsx", import.meta.url), "utf8");
  it("the estimate's hint and a hint not kept — warn; a kept one — no tone", () => {
    // the estimate's hint and (#4508) a mixed-kinds hint not kept (#4790: no price item any more)
    expect(src.match(/lead=\{\{ icon: "warn", tone: "warn" \}\}/g)).toHaveLength(2);
    expect(src).toContain('lead={isKept ? { icon: "warn" } : { icon: "warn", tone: "warn" }}');
    expect(src).not.toMatch(/lead=\{\{ icon: "warn" \}\}/);
  });
});
