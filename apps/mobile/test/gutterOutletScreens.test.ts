/**
 * #4160 PR-B (founder 10.12: «как мне удалить даунспот, а аутлет оставить?… через аутлет вода перетекает в нижний гаттерс»; leader's
 * decisions 11.12 — spec 33-gutters-windows «Outlet без downspout» §9): the screens of an outlet only.
 * С7: the outlets have a count of their own («O1»), the downspouts count the pipes only — the canvas, the window, the list and the
 *     crew's papers say the same.
 * С8: the canvas — a small mark (`OUTLET` of the radius) with no words inside, «O1» a label beside it; no fittings word over it.
 * С9: the window — «Outlet № 1»; turned into an outlet by hand it is no more `auto` (the program would move or take it away).
 * С10: the crew's papers — the list's own rows «O1», the shop sheet's tag «O1» with dashes; the bottom chip counts the pipes only.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { tFor } from "../src/i18n/translate";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import { buildScene, type SceneOpts } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { OUTLET } from "../src/modules/gutters/canvas/dsMark";
import { setDsAttrs } from "../src/modules/gutters/canvas/edit";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { shopModel } from "../src/modules/gutters/view/shop/model";
import { summaryOf } from "../src/modules/gutters/draw/summary";
import { partTitleText, partWindowFor } from "../src/modules/gutters/draw/partWindow";
import { drawingPdfHtml } from "../src/modules/gutters/view/drawingPdf";

const ft = (n: number) => n * 12;
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS } });
const ds = (id: string, runId: string, atIn: number, more: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...more } as DrawnDownspout);
// the upper gutter drains through an outlet into the lower one; the lower one has two downspouts, the outlet stands between them in order
const d: Drawing = {
  runs: [run("up", [0, 0], [ft(20), 0]), run("low", [0, ft(15)], [ft(30), ft(15)])],
  downspouts: [ds("a", "low", 6), ds("o", "up", ft(19), { outletOnly: true }), ds("b", "low", ft(29))],
};
const opts: SceneOpts = { view: { k: 1, ox: 50, oy: 50 }, viewport: { w: 390, h: 900 }, fontSize: 13, padX: 4, gap: 4, dsText: (n) => `D${n}`, outletText: (n) => `O${n}`, storyText: (n) => `эт ${n}`, dsPad: 10, faceOff: 8, cornerText: (_k, _s, x) => `${x}°`, runText: (n, len) => `№${n} · ${len}` };
const ru = tFor("ru");

describe("#4160 PR-B: outlet only on the screens", () => {
  it("С7: the outlets' own count; the downspouts count the pipes only", () => {
    const nos = partNos(d);
    expect([...nos.ds]).toEqual([["a", 1], ["b", 2]]);
    expect([...nos.outlet]).toEqual([["o", 1]]);
    // back to a downspout: it takes its place among the pipes, the ones after it move (as a part taken away moves them, #4159)
    const back = partNos({ ...d, downspouts: d.downspouts.map((x) => (x.id === "o" ? { ...x, outletOnly: undefined } : x)) });
    expect([...back.ds]).toEqual([["a", 1], ["o", 2], ["b", 3]]);
    expect(back.outlet.size).toBe(0);
  });

  it("С8: the canvas — the small mark, no words inside, «O1» beside it, no fittings word", () => {
    const s = buildScene(d, opts);
    const o = s.ds.find((x) => x.id === "o")!;
    expect(o.outlet).toBe(true);
    expect(o.text).toBe("");
    expect(s.ds.find((x) => x.id === "b")!.text).toBe("D2");
    expect(s.labels.find((l) => l.id === "out:o")?.text).toBe("O1");
    expect(s.labels.some((l) => l.id === "ds:o")).toBe(false);
    expect(OUTLET).toBeGreaterThan(0.4);
    expect(OUTLET).toBeLessThan(1);
  });

  it("С9: the window «Outlet № 1»; turned by hand it is no more automatic", () => {
    const w = partWindowFor("ds", "part", { n: 1, outlet: true })!;
    expect(partTitleText(ru, w)).toBe("Outlet № 1");
    expect(partTitleText(tFor("en"), w)).toBe("Outlet #1");
    expect(partTitleText(ru, partWindowFor("ds", "part", { n: 2 })!)).toBe("Downspout № 2");
    const auto: Drawing = { ...d, downspouts: d.downspouts.map((x) => (x.id === "a" ? { ...x, auto: true } : x)) };
    const made = setDsAttrs(auto, "a", { outletOnly: true });
    const a = made.downspouts.find((x) => x.id === "a")!;
    expect(a.outletOnly).toBe(true);
    expect(a.auto).toBeUndefined();
    const back = setDsAttrs(made, "a", { outletOnly: undefined });
    expect(back.downspouts.find((x) => x.id === "a")!.outletOnly).toBeUndefined();
  });

  it("С10: the list, the crew's PDF, the shop sheet and the chip", () => {
    const spec = measureSpec(d, []);
    expect(spec.ds.map((x) => x.n)).toEqual([1, 2]);
    expect(spec.outlets).toEqual([{ n: 1, id: "o", run: 1, story: 1, size: String(DEFAULT_DS_ATTRS.size) }]);
    const html = drawingPdfHtml({ kind: "crew", drawing: d, spec, t: tFor("en"), opts: { lang: "en" }, company: { name: "Test Gutters LLC", licenses: [], contacts: [] }, who: "Kevin Brooks", rough: true, date: "12/11/2026" });
    expect(html).toContain("OUTLET ONLY — no downspout, drains to lower gutter");
    expect(html).toContain("<b>O1</b>");
    const shop = shopModel(d);
    expect(shop.ds.map((x) => x.tag).sort()).toEqual(["DS1", "DS2", "O1"]);
    const o = shop.ds.find((x) => x.tag === "O1")!;
    expect(o.outlet).toBe(true);
    expect(o.elbows).toEqual([]);
    const chip = summaryOf(d, [], null);
    expect(chip && chip.kind === "total" ? chip.dsCount : -1).toBe(2);
  });
});
