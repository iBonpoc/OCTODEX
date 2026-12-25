/**
 * #4159 (founder 10.12: «сверху должно быть написано даунспот номер 3… должно быть понятно, к какому гаттерсу этот даунспот относится»):
 * ONE count of the parts' numbers (canvas/partNo.ts) — the canvas, the windows, the measurement and the crew's PDF say the same.
 * С1: a downspout whose gutter is gone has no number, the ones after it are not moved on one screen and not on another (before #4159
 *     the window counted every downspout, the canvas only the drawn ones — «D2» on the canvas was «Downspout 3» in the window).
 * С2: gutter № 1 taken away (and its downspout with it) — the numbers move, and move the same everywhere.
 * С4: a gutter too short on the screen for «№ 1 · 3′ 4″» keeps «3′ 4″» (the length is not lost for the number); picked — all of it.
 * С3: the words — «Downspout № 2», «Gutter № 2 · K-Style 5″ · 23′ 11″», the canvas's «№ 2 · 23′ 11″»; EN «#2».
 */
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";
import type { DocPrim } from "../src/features/docPages";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import { buildScene, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { labelWidth } from "../src/modules/gutters/canvas/labels";
import { fmtLen } from "../src/modules/gutters/canvas/format";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { partTitleText, partWindowFor } from "../src/modules/gutters/draw/partWindow";

const ft = (n: number) => n * 12;
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS } });
const ds = (id: string, runId: string): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn: 6 } as DrawnDownspout);
// three gutters apart; «b» on the 2nd gutter first, then one on the 1st, one whose gutter is gone, one on the 3rd
const d: Drawing = {
  runs: [run("r1", [0, 0], [ft(30), 0]), run("r2", [0, ft(15)], [ft(20), ft(15)]), run("r3", [0, ft(30)], [ft(12), ft(30)])],
  downspouts: [ds("b", "r2"), ds("a", "r1"), ds("gone", "rX"), ds("c", "r3")],
};
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 900 }, fontSize: 13, padX: 4, gap: 4, dsText: (n) => `D${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k, _s, x) => `${x}°`, runText: (n, len) => `№${n} · ${len}` };
const t = tFor("ru");
const stamp = { company: "Test Gutters LLC", address: "1 Main St", date: "12/11/2026", rough: true };
const texts = (items: DocPrim[]) => items.filter((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x").map((p) => p.s);

/** every place that says a downspout's number, by its id */
function everywhere(x: Drawing) {
  const nos = partNos(x);
  const scene = buildScene(x, opts);
  const spec = measureSpec(x, []);
  const paper = texts(blueprint(x, t, stamp).items);
  return { nos, scene, spec, paper };
}

describe("unit:gutterPartNo — one count of the parts' numbers (#4159)", () => {
  it("С1: gutters by their place; downspouts by their place among the drawn ones — the one off a gutter has none", () => {
    const { nos, scene, spec, paper } = everywhere(d);
    expect([...nos.run]).toEqual([["r1", 1], ["r2", 2], ["r3", 3]]);
    expect([...nos.ds]).toEqual([["b", 1], ["a", 2], ["c", 3]]);
    // the canvas
    expect(scene.ds.map((x) => [x.id, x.text])).toEqual([["b", "D1"], ["a", "D2"], ["c", "D3"]]);
    // the measurement (crew list) and the PDF
    expect(spec.ds.map((x) => [x.id, x.n])).toEqual([["b", 1], ["a", 2], ["c", 3]]); // the one off a gutter is not listed
    expect(paper).toEqual(expect.arrayContaining(["D1", "D2", "D3"]));
    expect(paper).not.toContain("D4");
    // the window says the canvas's number (DrawScreen: partWindowFor(…, { n: nos.ds.get(id) }))
    expect(partTitleText(t, partWindowFor("ds", "part", { n: nos.ds.get("c")! })!)).toBe("Downspout № 3");
    // the canvas's gutter label carries its number
    expect(scene.labels.filter((l) => l.kind === "len").map((l) => [l.id, l.text])).toContainEqual(["len:r1", "№1 · 30′"]);
  });

  it("С2: gutter № 1 taken away with its downspout — the numbers move the same on the canvas, in the list and on paper", () => {
    const x: Drawing = { runs: d.runs.filter((r) => r.id !== "r1"), downspouts: d.downspouts.filter((s) => s.runId !== "r1") };
    const { nos, scene, spec, paper } = everywhere(x);
    expect([...nos.run]).toEqual([["r2", 1], ["r3", 2]]);
    expect([...nos.ds]).toEqual([["b", 1], ["c", 2]]);
    expect(scene.ds.map((s) => [s.id, s.text])).toEqual([["b", "D1"], ["c", "D2"]]);
    expect(spec.ds.map((s) => [s.id, s.n])).toEqual([["b", 1], ["c", 2]]);
    expect(paper).toEqual(expect.arrayContaining(["D1", "D2"]));
    expect(paper).not.toContain("D3");
  });

  it("#3557: a wall going down the screen at its edge keeps its number — it needs the height of the words, not their width; no room outside — inside", () => {
    // a wall 40 px long, its outside is past the left edge of the screen: «№1 · 3′ 4″» is wider than 40
    const x: Drawing = { runs: [run("w", [0, 40], [0, 0])], downspouts: [] };
    for (const ox of [12, 378]) {
      const l = buildScene(x, { ...opts, view: { k: 1, ox, oy: 400 } }).labels.find((q) => q.id === "len:w")!;
      expect(l.text).toContain("№1");
      expect([l.x - l.w / 2 >= 0, l.x + l.w / 2 <= 390]).toEqual([true, true]);
    }
  });

  it("С3: the words — RU «№ 2» (no break), EN «#2», ES «n.º 2»", () => {
    expect(t("mod.gutters.win.ds", { n: 2 })).toBe("Downspout № 2");
    expect(t("mod.gutters.win.dsOn", { n: 2, kind: "K-Style 5″", len: "23′ 11″" })).toBe("Gutter № 2 · K-Style 5″ · 23′ 11″");
    expect(t("mod.gutters.attr.lineNo", { n: 2, len: "23′ 11″" })).toBe("Gutter № 2 · 23′ 11″");
    expect(t("mod.gutters.runLen", { n: 2, len: "23′ 11″" })).toBe("№ 2 · 23′ 11″");
    expect(tFor("en")("mod.gutters.win.ds", { n: 2 })).toBe("Downspout #2");
    expect(tFor("es")("mod.gutters.win.dsOn", { n: 2, kind: "K", len: "1′" })).toBe("Gutter n.º 2 · K · 1′");
  });
  it("С4: a short gutter keeps its length when the number does not fit; the picked one says both", () => {
    const len = fmtLen(40, "ftin");
    const wBare = labelWidth(len, opts.fontSize, opts.padX), wFull = labelWidth(`№1 · ${len}`, opts.fontSize, opts.padX);
    const k = (wBare + wFull) / 2 / 40; // on the screen: wider than the length alone, narrower than the number and the length
    const x: Drawing = { runs: [run("s", [0, 0], [40, 0])], downspouts: [] };
    const o: SceneOpts = { ...opts, view: { k, ox: 100, oy: 100 }, fmt: "ftin" };
    expect(buildScene(x, o).labels.find((l) => l.id === "len:s")?.text).toBe(len);
    expect(buildScene(x, { ...o, selected: "s" }).labels.find((l) => l.id === "len:s")?.text).toBe(`№1 · ${len}`);
  });
});
