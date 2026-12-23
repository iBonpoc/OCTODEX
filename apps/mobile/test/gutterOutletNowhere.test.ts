/**
 * #4197 PR-2a (spec 79 §5.7, С24–С27): an outlet only (#4160: no pipe) drops its water onto the gutter below — `water.ts` `runBelow`
 * finds it (a gutter a storey lower that the perpendicular from the outlet's point falls on; first s − 1, then the next down; the
 * nearest on one storey), `drawingChecks` says «Под outlet нет gutter — воде некуда уйти» (`outlet_nowhere`) when there is none.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { drawingChecks, markOk, unmarkOk } from "../src/modules/gutters/canvas/checks";
import { outletNowhere, overRun, pointOn, runBelow } from "../src/modules/gutters/canvas/water";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}, extra: Partial<DrawnRun> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over }, ...extra });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
const outlet = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}) => ds(id, runId, atIn, { outletOnly: true, ...extra });
const codes = (d: Drawing) => drawingChecks(d).map((h) => h.code);
/** the upper gutter (storey 2, 30 ft) with a pipe at its start — its own water drains; the outlet stands at 20 ft */
const upper = (over: Partial<DrawnRun["attrs"]> = {}) => run("up", [0, 0], [360, 0], { story: 2, ...over });
const pipe = ds("p1", "up", 0);

describe("unit:gutterOutletNowhere — the gutter below (water.ts)", () => {
  it("the outlet's point: along its gutter by the typed length", () => {
    expect(pointOn(run("r", [0, 0], [360, 0]), 240)).toEqual([240, 0]);
    // typed 60 ft on a line drawn 30 ft: 20 ft along is a third of the line
    expect(pointOn(run("r", [0, 0], [360, 0], {}, { lengthIn: 720 }), 240)).toEqual([120, 0]);
  });
  it("the perpendicular: its foot between the ends counts (the ends too), outside — none, a gutter with no length — none", () => {
    expect(overRun([100, 50], { a: [0, 0], b: [200, 0] })).toBe(50);
    expect(overRun([200, 50], { a: [0, 0], b: [200, 0] })).toBe(50);
    expect(overRun([201, 50], { a: [0, 0], b: [200, 0] })).toBeNull();
    expect(overRun([0, 0], { a: [5, 5], b: [5, 5] })).toBeNull();
  });
  it("С24: storey s − 1 first, even when a lower one is nearer on the plan; on one storey — the nearest", () => {
    const d: Drawing = {
      runs: [run("up", [0, 0], [360, 0], { story: 3 }), run("s1", [0, 10], [360, 10], { story: 1 }), run("s2far", [0, 200], [360, 200], { story: 2 }), run("s2near", [0, 100], [360, 100], { story: 2 })],
      downspouts: [outlet("o1", "up", 240)],
    };
    expect(runBelow(d, d.downspouts[0]!)?.id).toBe("s2near");
  });
  it("С24: no gutter on s − 1 under it — the next storey down", () => {
    const d: Drawing = { runs: [run("up", [0, 0], [360, 0], { story: 3 }), run("s2", [400, 100], [800, 100], { story: 2 }), run("s1", [0, 100], [360, 100], { story: 1 })], downspouts: [outlet("o1", "up", 240)] };
    expect(runBelow(d, d.downspouts[0]!)?.id).toBe("s1");
  });
  it("the storey is its gutter's, not the downspout's own; a gutter on the same storey or above takes no water", () => {
    const d: Drawing = { runs: [run("up", [0, 0], [360, 0], { story: 1 }), run("same", [0, 100], [360, 100], { story: 1 }), run("above", [0, 50], [360, 50], { story: 2 })], downspouts: [outlet("o1", "up", 240, { story: 3 } as Partial<DrawnDownspout>)] };
    expect(runBelow(d, d.downspouts[0]!)).toBeUndefined();
  });
});

describe("unit:gutterOutletNowhere — the drawing's check (С25–С27)", () => {
  it("С25: an outlet over a gutter a storey lower — no hint", () => {
    // #4221: the lower gutter 25 ft + the upper's water 15 ft (30 ft ÷ two drains) — one downspout is enough, no «Воды больше» either
    const d: Drawing = { runs: [upper(), run("low", [0, 120], [300, 120]), ], downspouts: [pipe, outlet("o1", "up", 240), ds("p2", "low", 0)] };
    expect(codes(d)).toEqual([]);
  });
  it("С25: an outlet on the first storey (or a drawing with no storeys) — «Под outlet нет gutter»", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [360, 0])], downspouts: [ds("p", "r1", 0), outlet("o1", "r1", 240)] };
    expect(drawingChecks(d)).toEqual([{ code: "outlet_nowhere", key: "outlet_nowhere:o1:r1", runIds: ["r1"], downspoutId: "o1" }]);
  });
  it("С25: the gutter below is beside the outlet, not under it (the perpendicular misses its ends) — the hint", () => {
    const d: Drawing = { runs: [upper(), run("low", [300, 120], [600, 120])], downspouts: [pipe, outlet("o1", "up", 240), ds("p2", "low", 300)] };
    expect(codes(d)).toEqual(["outlet_nowhere"]);
  });
  it("С25: the gutter below only comes off («Только снять») — the hint", () => {
    const d: Drawing = { runs: [upper(), run("low", [0, 120], [480, 120], { install: false })], downspouts: [pipe, outlet("o1", "up", 240)] };
    expect(codes(d)).toEqual(["outlet_nowhere"]);
  });
  it("С25: a pipe (not an outlet), an outlet that only comes off, an outlet on a gutter that only comes off — no hint of this kind", () => {
    const pipeOnly: Drawing = { runs: [run("r1", [0, 0], [360, 0])], downspouts: [ds("p", "r1", 0), ds("p2", "r1", 240)] };
    const offOutlet: Drawing = { runs: [run("r1", [0, 0], [360, 0])], downspouts: [ds("p", "r1", 0), outlet("o1", "r1", 240, { install: false })] };
    const offRun: Drawing = { runs: [run("r1", [0, 0], [360, 0], { install: false })], downspouts: [outlet("o1", "r1", 240)] };
    for (const d of [pipeOnly, offOutlet, offRun]) expect(codes(d)).not.toContain("outlet_nowhere");
    // the outlet's window says the same as the sheet (one rule — code review PR-2a)
    for (const d of [pipeOnly, offOutlet, offRun]) expect(d.downspouts.some((x) => outletNowhere(d, x))).toBe(false);
  });
  it("С26: the typed length moves the outlet's point — off the end of the gutter below", () => {
    // drawn 30 ft, typed 15 ft: 12 ft along is 4/5 of the line (288″); the gutter below covers 0…200″ — beside it
    const d: Drawing = { runs: [upper({}), run("low", [0, 120], [200, 120])], downspouts: [pipe, outlet("o1", "up", 144), ds("p2", "low", 0)] };
    expect(codes(d)).toEqual([]);
    const typed: Drawing = { ...d, runs: [{ ...d.runs[0]!, lengthIn: 180 }, d.runs[1]!] };
    expect(codes(typed)).toEqual(["outlet_nowhere"]);
  });
  it("С27: «Оставить так» keeps it on the outlet; moved to another gutter — a new place, the hint is back; «Вернуть» — back", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [360, 0]), run("r2", [0, 200], [360, 200])], downspouts: [ds("p", "r1", 0), ds("q", "r2", 0), outlet("o1", "r1", 240)] };
    const h = drawingChecks(d)[0]!;
    const kept = markOk(d, h);
    expect(kept.downspouts.find((x) => x.id === "o1")?.checkOk).toEqual(["outlet_nowhere:o1:r1"]);
    expect(kept.runs.every((r) => !r.attrs.checkOk)).toBe(true);
    expect(drawingChecks(kept)).toEqual([]);
    expect(drawingChecks(kept, 40, true).map((x) => x.key)).toEqual(["outlet_nowhere:o1:r1"]);
    const moved: Drawing = { ...kept, downspouts: kept.downspouts.map((x) => (x.id === "o1" ? { ...x, runId: "r2" } : x)) };
    expect(drawingChecks(moved).map((x) => x.key)).toEqual(["outlet_nowhere:o1:r2"]);
    expect(drawingChecks(unmarkOk(kept, h)).map((x) => x.key)).toEqual(["outlet_nowhere:o1:r1"]);
  });
  it("the words in every language (the sheet's finding and «где», the outlet window's line)", () => {
    for (const dict of [ru, en, es] as Record<string, string>[]) {
      for (const k of ["outlet_nowhere", "outlet_nowhereWhere", "outlet_nowhereWin"]) expect(dict[`mod.gutters.check.${k}`]).toBeTruthy();
      expect(dict["mod.gutters.check.outlet_nowhereWhere"]).toContain("{n}");
    }
  });
});
