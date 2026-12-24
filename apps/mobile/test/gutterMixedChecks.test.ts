/**
 * #4508 (этап 0 — #4508 коммент 7785622154, «да» руководителя 16.12): разные gutter / downspout в одном замере — подсказка в «Проверить»
 * и «Сделать одинаковыми». Номера — С1…С6 этапа 0.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { drawingChecks, markOk } from "../src/modules/gutters/canvas/checks";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { sameDownspouts, sameGutters } from "../src/modules/gutters/canvas/same";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { toMeasurement, type Drawing, type DrawnRun } from "../src/modules/gutters/geometry";
import { choicesFor, toRulesOverride } from "../src/modules/gutters/settings";
import { translate } from "../src/i18n/translate";

const run = (id: string, x: number, len: number, attrs: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a: [x, 0], b: [x + len, 0], attrs: { ...DEFAULT_RUN_ATTRS, ...attrs } });
const ds = (id: string, runId: string, o: Partial<typeof DEFAULT_DS_ATTRS> = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn: 12, ...o });
const t = (key: string, p?: Record<string, string | number>) => translate("ru", key as never, p);
const mixed = (d: Drawing) => drawingChecks(d).filter((h) => h.code === "mixed_gutter" || h.code === "mixed_ds");

// three gutters 5″ K-Style and one 6″ K-Style, apart (no corners); a downspout on each
const BASE: Drawing = {
  runs: [run("r1", 0, 240, { size: "5" }), run("r2", 1000, 240, { size: "5" }), run("r3", 2000, 240, { size: "5" }), run("r4", 3000, 120, { size: "6" })],
  downspouts: [ds("d1", "r1"), ds("d2", "r2"), ds("d3", "r3"), ds("d4", "r4")],
};

describe("#4508: разные gutter / downspout в одном замере", () => {
  it("С1: одинаковые — подсказки нет", () => {
    const same: Drawing = { ...BASE, runs: BASE.runs.map((r) => ({ ...r, attrs: { ...r.attrs, size: "5" } })) };
    expect(mixed(same)).toEqual([]);
  });
  it("С2: gutter двух размеров — подсказка, главный (по длине) первым, место — gutter другого вида; текст по правилу 33", () => {
    const [h] = mixed(BASE);
    expect(h?.code).toBe("mixed_gutter");
    expect(h?.variants?.map((v) => [v.key, v.count])).toEqual([["k:5", 3], ["k:6", 1]]);
    expect(h?.runIds).toEqual(["r4"]);
    const x = hintText(t as never, h!, BASE, "ftin");
    expect(x.title).toBe("Gutter разных видов");
    expect(x.est).toBe("Сделайте одинаковыми, если так не задумано");
    expect(x.where).toBe("5″ K-Style · 3 шт., 6″ K-Style · 1 шт.");
  });
  it("С3: downspout разного размера — подсказка, частый первым", () => {
    const d: Drawing = { ...BASE, runs: BASE.runs.map((r) => ({ ...r, attrs: { ...r.attrs, size: "5" } })), downspouts: [...BASE.downspouts.slice(0, 3), ds("d4", "r4", { size: "3x4" })] };
    const [h] = mixed(d);
    expect(h?.code).toBe("mixed_ds");
    expect(h?.variants?.map((v) => [v.key, v.count])).toEqual([[`rect:plain:${DEFAULT_DS_ATTRS.size}`, 3], ["rect:plain:3x4", 1]]);
    expect(hintText(t as never, h!, d, "ftin").where).toMatch(/3×4 · 1 шт\./);
  });
  it("С4: «только снять» и «только выпуск» не считаются", () => {
    const off: Drawing = { ...BASE, runs: BASE.runs.map((r) => (r.id === "r4" ? { ...r, attrs: { ...r.attrs, install: false } } : r)) };
    expect(mixed(off)).toEqual([]);
    const outlet: Drawing = { runs: BASE.runs.slice(0, 3), downspouts: [ds("d1", "r1"), ds("d2", "r2", { size: "3x4", outletOnly: true })] };
    expect(mixed(outlet)).toEqual([]);
  });
  it("С5: «Сделать одинаковыми» — подсказки нет, смета считает все gutter одного размера; размер под профиль через changeRun", () => {
    const ch = choicesFor({});
    const d = sameGutters(BASE, "k:5", ch);
    expect(mixed(d)).toEqual([]);
    expect(d.runs.map((r) => r.attrs.size)).toEqual(["5", "5", "5", "5"]);
    const gutterKeys = (x: Drawing) => computeGutterParts(toMeasurement(x), toRulesOverride({})).parts.map((p) => p.key).filter((k) => k.startsWith("gutter."));
    expect(gutterKeys(BASE).length).toBe(2); // two stocks before: 5″ and 6″
    expect(gutterKeys(d).length).toBe(1);
    // half round: the hanger of its family comes with it (changeRun), the size of the picked kind
    const hr = sameGutters(BASE, "half_round:6", ch);
    expect(hr.runs.every((r) => r.attrs.profile === "half_round" && r.attrs.size === "6" && r.attrs.hanger.startsWith("hr_"))).toBe(true);
    // downspouts
    const d2: Drawing = { ...BASE, downspouts: [...BASE.downspouts.slice(0, 3), ds("d4", "r4", { size: "3x4" })] };
    expect(sameDownspouts(d2, `rect:plain:${DEFAULT_DS_ATTRS.size}`, ch).downspouts.map((x) => x.size)).toEqual(Array(4).fill(DEFAULT_DS_ATTRS.size));
    // nothing to change — the same drawing (no empty «Назад»)
    expect(sameGutters(d, "k:5", ch)).toBe(d);
  });
  it("С6: «Оставить так» хранится; появился третий вид — подсказка снова", () => {
    const [h] = mixed(BASE);
    const kept = markOk(BASE, h!);
    expect(mixed(kept)).toEqual([]);
    expect(drawingChecks(kept, 40, true).some((x) => x.code === "mixed_gutter")).toBe(true);
    const third: Drawing = { ...kept, runs: [...kept.runs, run("r5", 4000, 120, { size: "7" })] };
    expect(mixed(third).map((x) => x.code)).toEqual(["mixed_gutter"]);
  });
});
