/**
 * #4197 PR-2a (spec 79 §5.7): an outlet only (#4160) drains into the gutter under it on a lower storey (`water.ts` `lowerGutter`);
 * none — the drawing's check «Под outlet нет gutter — воде некуда уйти» (`outlet_nowhere`), «Всё верно» kept on the downspout.
 */
import { describe, expect, it } from "vitest";
import { drawingChecks, markOk, unmarkOk } from "../src/modules/gutters/canvas/checks";
import { lowerGutter, pointOn } from "../src/modules/gutters/canvas/water";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const run = (id: string, a: P, b: P, story: number, over: Partial<DrawnRun["attrs"]> = {}, extra: Partial<DrawnRun> = {}): DrawnRun =>
  ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", story, ...over }, ...extra }) as DrawnRun;
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout =>
  ({ id, runId, atIn, shape: "rect", size: "2x3", story: 1, bottom: { kind: "none" }, ...extra }) as unknown as DrawnDownspout;
const outlet = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}) => ds(id, runId, atIn, { outletOnly: true, ...extra });
// the upper gutter (storey 2) 30 ft along y = 0; downspouts on it at both ends drain the upper chain itself
const up = run("up", [0, 0], [360, 0], 2);
const upDs = ds("dU", "up", 360);
const nowhere = (d: Drawing) => drawingChecks(d).filter((h) => h.code === "outlet_nowhere");
const tr = (key: string, p?: Record<string, string | number>) => {
  let s = (ru as Record<string, string>)[key] ?? key;
  for (const [k, v] of Object.entries(p ?? {})) s = s.replace(`{${k}}`, String(v));
  return s;
};

describe("unit:gutterWater — the gutter under an outlet (С24)", () => {
  it("С24: an outlet on the 2nd storey over a 1st-storey gutter (a line 2 ft out on the plan) drains into it — no hint", () => {
    const low = run("low", [0, 24], [480, 24], 1);
    const d: Drawing = { runs: [up, low], downspouts: [upDs, outlet("o1", "up", 120), ds("dL", "low", 0)] };
    expect(lowerGutter(d, d.downspouts[1]!)?.id).toBe("low");
    expect(nowhere(d)).toEqual([]);
  });
  it("С24: the storey right below first, though farther on the plan; on one storey — the nearest", () => {
    const s1 = run("s1", [0, 12], [360, 12], 1);
    const s2a = run("s2a", [0, 120], [360, 120], 2);
    const s2b = run("s2b", [0, 60], [360, 60], 2);
    const top = run("top", [0, 0], [360, 0], 3);
    const d: Drawing = { runs: [top, s1, s2a, s2b], downspouts: [] };
    expect(lowerGutter(d, outlet("o", "top", 100))?.id).toBe("s2b");
  });
  it("С24: the point by the TYPED length (`atIn` in its units); the gutter's storey, not the downspout's own", () => {
    // drawn 30 ft, typed 60 ft: atIn 360 is the drawn middle (x = 180) — over the short lower gutter at x 150…210
    const typed = run("up", [0, 0], [360, 0], 2, {}, { lengthIn: 720 });
    expect(pointOn(typed, 360)).toEqual([180, 0]);
    const low = run("low", [150, 24], [210, 24], 1);
    const d: Drawing = { runs: [typed, low], downspouts: [] };
    expect(lowerGutter(d, outlet("o", "up", 360, { story: 1 }))?.id).toBe("low");
  });
});

describe("unit:gutterWater — known gap, «не взято» (code review PR-2a)", () => {
  it("a 1st-storey gutter on the far side of the house (a back porch under a front outlet) still counts as under it", () => {
    // which side is «out» needs the house's side; its automatic guess is wrong on two lines one over the other — see water.ts
    const back = run("back", [0, 480], [360, 480], 1);
    expect(lowerGutter({ runs: [up, back] }, outlet("o", "up", 120))?.id).toBe("back");
  });
});

describe("unit:gutterWater — «Под outlet нет gutter» (С25)", () => {
  it("С25: a drawing with no storeys (no `story` at all — every gutter the 1st): the hint on every outlet", () => {
    const bare = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum" } }) as DrawnRun;
    const d: Drawing = { runs: [bare("g", [0, 0], [360, 0]), bare("h", [0, 24], [360, 24])], downspouts: [outlet("o1", "g", 100)] };
    expect(nowhere(d).map((h) => h.key)).toEqual(["outlet_nowhere:o1:g"]);
  });
  it("С25: an outlet on the 1st storey (a drawing with no storeys too) — the hint, its key on the outlet and its gutter", () => {
    const g = run("g", [0, 0], [360, 0], 1);
    const d: Drawing = { runs: [g, run("h", [0, 24], [360, 24], 1)], downspouts: [outlet("o1", "g", 100)] };
    expect(nowhere(d)).toEqual([{ code: "outlet_nowhere", key: "outlet_nowhere:o1:g", runIds: ["g"], downspoutId: "o1" }]);
  });
  it("С25: the gutter below only comes off; or lies aside (the outlet's point not over it); or nothing lower — the hint", () => {
    const off = run("low", [0, 24], [480, 24], 1, { install: false });
    const aside = run("low", [600, 24], [900, 24], 1);
    for (const low of [off, aside]) expect(nowhere({ runs: [up, low], downspouts: [upDs, outlet("o1", "up", 120)] })).toHaveLength(1);
    expect(nowhere({ runs: [up], downspouts: [outlet("o1", "up", 120)] })).toHaveLength(1);
  });
  it("С25: no hint for a downspout with a pipe, an outlet that only comes off, one on a gutter that only comes off, one off every gutter", () => {
    const offUp = run("up", [0, 0], [360, 0], 2, { install: false });
    expect(nowhere({ runs: [up], downspouts: [ds("d", "up", 120)] })).toEqual([]);
    expect(nowhere({ runs: [up], downspouts: [outlet("o", "up", 120, { install: false })] })).toEqual([]);
    expect(nowhere({ runs: [offUp], downspouts: [outlet("o", "up", 120)] })).toEqual([]);
    expect(nowhere({ runs: [up], downspouts: [outlet("o", "gone", 120)] })).toEqual([]);
  });
  it("С25: «Всё верно» (a barrel, a flat roof below) keeps it away on the outlet; «Показать снова» brings it back", () => {
    const d: Drawing = { runs: [up], downspouts: [outlet("o1", "up", 120)] };
    const h = nowhere(d)[0]!;
    const kept = markOk(d, h);
    expect(kept.downspouts[0]!.checkOk).toEqual(["outlet_nowhere:o1:up"]);
    expect(nowhere(kept)).toEqual([]);
    expect(drawingChecks(kept, 40, true).map((x) => x.code)).toContain("outlet_nowhere");
    expect(nowhere(unmarkOk(kept, h))).toHaveLength(1);
  });
  it("С25: the words — the finding, and where: the outlet's own number (O count) and its gutter", () => {
    const d: Drawing = { runs: [run("a", [600, 0], [720, 0], 1), up], downspouts: [ds("d1", "a", 0), outlet("o1", "up", 120)] };
    const h = nowhere(d)[0]!;
    // `hintText` (ChecksSheet): the outlet's number from the O count, the gutter's place in the drawing (e2e 4197 sees the row itself)
    expect(partNos(d).outlet.get(h.downspoutId!)).toBe(1);
    expect(tr("mod.gutters.check.outlet_nowhere")).toBe("Под outlet нет gutter — воде некуда уйти");
    expect(tr("mod.gutters.check.outlet_nowhereWhere", { n: 1, m: d.runs.findIndex((r) => r.id === h.runIds[0]) + 1 })).toBe("Outlet №\u00a01 · Gutter №\u00a02");
    for (const dict of [en, es] as Record<string, string>[]) {
      expect(dict["mod.gutters.check.outlet_nowhere"]).toBeTruthy();
      expect(dict["mod.gutters.check.outlet_nowhereWhere"]).toContain("{n}");
    }
  });
});
