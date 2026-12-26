/**
 * #4197 п.3 (spec 79 §5.7): what only comes off («Только снять», spec 73: `install: false` on a downspout or a gutter) is no way out
 * for the water and no gutter to drain — the drawing's checks, the canvas's «Не хватает downspout» and the automatic downspouts count
 * only what is put up, as the engine does (`gutterParts` `goneRuns` / `goneDs`). A downspout that only comes off stays in the drawing
 * (its tear-off is money) — never moved, never taken off.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { drawingChecks as drawingChecksBy } from "../src/modules/gutters/canvas/checks";
import { autoDownspouts, shortChains, AUTO_DS_EDGE_IN } from "../src/modules/gutters/canvas/autoDs";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const AUTO_DS_SPACING_IN = 40 * 12;
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
let n = 0;
const O = { spacingIn: AUTO_DS_SPACING_IN, edgeIn: AUTO_DS_EDGE_IN, attrs: DEFAULT_DS_ATTRS, newId: () => `new${++n}` };
const force = (d: Drawing) => autoDownspouts(d, O, undefined, true);
const off = { install: false } as const;
/** the downspouts the engine puts up (one downspout part per one) */
const putUp = (d: Drawing) => d.downspouts.filter((x) => x.install !== false && d.runs.find((r) => r.id === x.runId)?.attrs.install !== false).length;

describe("unit:gutterWaterRemoved — the drawing's checks (С21, С22)", () => {
  it("С21: a gutter whose only downspout only comes off — «Нет downspout»", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [360, 0])], downspouts: [ds("d1", "r1", 300, off)] };
    expect(drawingChecks(d).map((h) => h.code)).toEqual(["no_ds"]);
  });
  it("С21: the water's path is to the downspout put up, not to the one that only comes off", () => {
    // 50 ft: a new downspout at the start, the old one (only off) at the far end — the water runs 50 ft
    const d: Drawing = { runs: [run("r1", [0, 0], [600, 0])], downspouts: [ds("d1", "r1", 0), ds("d2", "r1", 600, off)] };
    expect(drawingChecks(d)).toEqual([expect.objectContaining({ code: "ds_short", lengthIn: 600 })]);
  });
  it("С21: the same with the old one put up — no hint (the path is 25 ft)", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [600, 0])], downspouts: [ds("d1", "r1", 0), ds("d2", "r1", 600)] };
    expect(drawingChecks(d)).toEqual([]);
  });
});

describe("unit:gutterWaterRemoved — «Не хватает downspout» (С21, С22)", () => {
  it("С22: a chain the program manages, its one downspout only comes off — short by one", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [360, 0], { dsAuto: true })], downspouts: [ds("d1", "r1", 300, off)] };
    expect(shortChains(d, AUTO_DS_SPACING_IN)).toEqual([expect.objectContaining({ runIds: ["r1"], need: 1, have: 0 })]);
  });
  it("С22: a gutter that only comes off adds no length to its neighbour's chain (30 ft + 30 ft off → needs 1, not 2)", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [360, 0], { dsAuto: true }), run("r2", [360, 0], [720, 0], { dsAuto: true, ...off })], downspouts: [ds("d1", "r1", 36)] };
    expect(shortChains(d, AUTO_DS_SPACING_IN)).toEqual([]);
  });
});

describe("unit:gutterWaterRemoved — the automatic downspouts and the estimate (С21, С22)", () => {
  it("С22: a downspout by hand that only comes off — the chain still gets its own; the old one stays where it is", () => {
    const d = force({ runs: [run("r1", [0, 0], [240, 0])], downspouts: [ds("old", "r1", 200, off)] });
    expect(d.downspouts.find((x) => x.id === "old")).toMatchObject({ atIn: 200, install: false });
    expect(d.downspouts.filter((x) => x.install !== false)).toHaveLength(1);
    // the estimate: one downspout put up, the old one torn off — never «no downspout at all»
    const parts = computeGutterParts(toMeasurement(d)).parts;
    const q = (pre: string) => parts.filter((p) => p.key.startsWith(pre)).reduce((s, p) => s + Number(p.qty), 0);
    expect(q("outlet.")).toBe(1);
    expect(q("labor.tearoff_ds")).toBeGreaterThan(0);
  });
  it("С22: an automatic downspout that only comes off is never taken off the drawing (its tear-off) and a new one is put", () => {
    const d = force({ runs: [run("r1", [0, 0], [240, 0], { dsAuto: true })], downspouts: [ds("a1", "r1", 204, { auto: true, ...off })] });
    // never moved: where it was; the new one is put by the rule (3 ft from the free end) — the same place, two marks there on purpose:
    // the old one comes off, the new one goes up
    expect(d.downspouts.find((x) => x.id === "a1")).toMatchObject({ install: false, atIn: 204, auto: true });
    expect(d.downspouts.filter((x) => x.id !== "a1")).toEqual([expect.objectContaining({ auto: true, atIn: 240 - AUTO_DS_EDGE_IN })]);
    expect(putUp(d)).toBe(1);
  });
  it("С22: by an edit (not forced) — a downspout switched to «Только снять» gets its chain a new one; switched back, the extra goes", () => {
    const before = force({ runs: [run("r1", [0, 0], [240, 0])], downspouts: [] });
    const one = before.downspouts[0]!;
    const offNow: Drawing = { ...before, downspouts: [{ ...one, auto: undefined, install: false }] };
    const after = autoDownspouts(offNow, O, before);
    expect(putUp(after)).toBe(1);
    expect(after.downspouts.find((x) => x.id === one.id)).toMatchObject({ install: false, atIn: one.atIn });
    // back up: the chain has two put up, its automatic one goes (one by hand stays)
    const back: Drawing = { ...after, downspouts: after.downspouts.map((x) => (x.id === one.id ? { ...x, install: undefined } : x)) };
    const again = autoDownspouts(back, O, after);
    expect(putUp(again)).toBe(1);
    expect(again.downspouts.map((x) => x.id)).toEqual([one.id]);
  });
  it("С22: by an edit — a neighbour switched to «Только снять» is no length of the chain any more", () => {
    const before = force({ runs: [run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [720, 0])], downspouts: [] });
    expect(putUp(before)).toBe(2);
    const offNow: Drawing = { ...before, runs: before.runs.map((r) => (r.id === "r2" ? { ...r, attrs: { ...r.attrs, install: false } } : r)) };
    const after = autoDownspouts(offNow, O, before);
    expect(putUp(after)).toBe(1);
  });
  it("С22: no automatic downspout on a gutter that only comes off; its neighbour counts its own length only", () => {
    const d = force({ runs: [run("r1", [0, 0], [360, 0]), run("r2", [360, 0], [720, 0], off)], downspouts: [] });
    expect(d.downspouts.every((x) => x.runId === "r1")).toBe(true);
    expect(d.downspouts).toHaveLength(1);
    // the end that met the gutter only coming off is a free end now (an end cap in the estimate): the downspout stands 3 ft from it
    expect(d.downspouts[0]!.atIn).toBe(360 - AUTO_DS_EDGE_IN);
  });
  it("С23: a drawing with nothing taken off — the same as before", () => {
    const d = force({ runs: [run("r1", [0, 0], [240, 0])], downspouts: [ds("d1", "r1", 200)] });
    expect(d.downspouts).toHaveLength(1);
    expect(drawingChecks(d)).toEqual([]);
  });
});
