/**
 * #4221 (founder 12.12: «давай подсказку только»): the water an upper gutter pours onto a lower one through an outlet only (#4160) —
 * `water.ts` `inflowByChain` — and the hint «Воды больше — поставьте downspout» (`ds_load`) when the lower chain has fewer downspouts than
 * ⌈(its length + that water) ÷ spacing⌉. The estimate never changes by itself; «Поставить downspout» (`autoDs.ts` `loadChain`) puts them.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { drawingChecks as drawingChecksBy, markOk } from "../src/modules/gutters/canvas/checks";
import { inflowByChain } from "../src/modules/gutters/canvas/water";
import { autoDownspouts, chains, loadChain, type AutoDsOptions } from "../src/modules/gutters/canvas/autoDs";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
const outlet = (id: string, runId: string, atIn: number) => ds(id, runId, atIn, { outletOnly: true });
const load = (d: Drawing) => drawingChecks(d).filter((h) => h.code === "ds_load");
let n = 0;
const opts: AutoDsOptions = { spacingIn: 480, edgeIn: 36, attrs: DEFAULT_DS_ATTRS as AutoDsOptions["attrs"], newId: () => `n${++n}` };

/** upper: storey 2, 30 ft, a pipe at its start and an outlet at 20 ft over the lower gutter (storey 1, 35 ft, one downspout) */
const base = (lowOver: Partial<DrawnRun["attrs"]> = {}, lowDs: DrawnDownspout[] = [ds("p2", "low", 0)]): Drawing => ({
  runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 120], [420, 120], lowOver)],
  downspouts: [ds("p1", "up", 0), outlet("o1", "up", 240), ...lowDs],
});

describe("unit:gutterDsLoad — the water from above (water.ts inflowByChain)", () => {
  it("the outlet brings its share: the upper chain's length ÷ its drains (pipe + outlet) — 15 ft onto the lower chain", () => {
    const d = base();
    const cs = chains(d);
    const low = cs.findIndex((c) => c.includes("low"));
    const up = cs.findIndex((c) => c.includes("up"));
    const f = inflowByChain(d, cs);
    expect(f[low]).toBe(180);
    expect(f[up]).toBe(0);
  });
  it("a pipe (not an outlet), an outlet «Только снять», an outlet over nothing — no water from above", () => {
    const pipeOnly: Drawing = { ...base(), downspouts: [ds("p1", "up", 0), ds("o1", "up", 240), ds("p2", "low", 0)] };
    const off: Drawing = { ...base(), downspouts: [ds("p1", "up", 0), ds("o1", "up", 240, { outletOnly: true, install: false }), ds("p2", "low", 0)] };
    const nowhere: Drawing = { runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 1200], [420, 1200])], downspouts: base().downspouts };
    for (const d of [pipeOnly, off, nowhere]) expect(inflowByChain(d, chains(d)).every((x) => x === 0)).toBe(true);
  });
});

describe("unit:gutterDsLoad — «Воды больше — поставьте downspout» (ds_load)", () => {
  it("С42: 35 ft + 15 ft from above > 40 ft: the lower chain wants 2, has 1 — one hint, on the lower gutter, have/need, key with need", () => {
    const hs = load(base());
    expect(hs).toHaveLength(1);
    expect(hs[0]).toEqual(expect.objectContaining({ code: "ds_load", key: "ds_load:low:2", holder: "low", runIds: ["low"], have: 1, need: 2 }));
  });
  it("С43: no hint: enough downspouts; the water fits (25 ft + 15 ft = 40 ft); a company spacing that holds it", () => {
    expect(load(base({}, [ds("p2", "low", 0), ds("p3", "low", 420)]))).toEqual([]);
    expect(load({ ...base(), runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 120], [300, 120])] })).toEqual([]);
    expect(drawingChecks(base(), 60).filter((h) => h.code === "ds_load")).toEqual([]);
  });
  it("С44: one hint a chain: with no downspout it is «no_ds», not «Воды больше»; the program's chain short by its own length — the canvas says it", () => {
    const none = drawingChecks(base({}, []));
    expect(none.map((h) => h.code)).toContain("no_ds");
    expect(none.filter((h) => h.code === "ds_load")).toEqual([]);
    // 85 ft of the program's chain with one downspout: «Не хватает downspout» (shortChains) — not a second word here
    const shortOwn: Drawing = { ...base({ dsAuto: true }), runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 120], [1020, 120], { dsAuto: true })] };
    expect(load(shortOwn)).toEqual([]);
  });
  it("С45: «Оставить так» keeps it; more water (a need that grew) — a new place, said again", () => {
    const d = base();
    const kept = markOk(d, load(d)[0]!);
    expect(load(kept)).toEqual([]);
    // 70 ft with a downspout at each end (no «far_ds»): 70 + 15 ft wants 3
    const longer: Drawing = { ...kept, runs: kept.runs.map((r) => (r.id === "low" ? { ...r, b: [840, 120] as P } : r)), downspouts: [...kept.downspouts, ds("p3", "low", 840)] };
    expect(load(longer).map((h) => h.key)).toEqual(["ds_load:low:3"]);
  });
  it("the words: «Воды больше — поставьте downspout» · «Gutter № 2 · downspout 1 из 2»; the button in every language", () => {
    const t = (key: string, p?: Record<string, string | number>) => ((ru as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, x) => String(p?.[x] ?? ""));
    const said = hintText(t as never, load(base())[0]!, base(), "ftin");
    expect(said.title).toBe("Воды больше — поставьте downspout");
    expect(said.where).toBe("Gutter № 2 · downspout 1 из 2");
    for (const dict of [ru, en, es] as unknown as Record<string, string>[]) {
      expect(dict["mod.gutters.check.ds_load"]).toBeTruthy();
      expect(dict["mod.gutters.check.ds_loadWhere"]).toMatch(/\{m\}.*\{have\}.*\{need\}/);
      expect(dict["mod.gutters.check.ds_loadPut"]).toMatch(/downspout/);
      // the part's name is English in every language (rule 7), as the hints next to it — never «bajantes»
      expect(dict["mod.gutters.check.ds_loadWhere"]).toMatch(/downspout/);
    }
  });
});

describe("unit:gutterDsLoad — «Поставить downspout» (autoDs.ts loadChain); the estimate never by itself", () => {
  it("С46: a chain of the contractor's own: the lacking downspout is put as his (no `auto`), nothing marked; the hint is gone", () => {
    const d = base();
    const next = loadChain(d, ["low"], opts);
    const low = next.downspouts.filter((x) => x.runId === "low");
    expect(low).toHaveLength(2);
    expect(low.some((x) => x.auto)).toBe(false);
    expect(next.runs.some((r) => r.attrs.dsLoad || r.attrs.dsAuto)).toBe(false);
    expect(load(next)).toEqual([]);
    expect(loadChain(next, ["low"], opts)).toBe(next);
  });
  it("С46: the program's chain: marked `dsLoad`, its automatic downspouts count the water — the next pass keeps two, not one", () => {
    const d = autoDownspouts(base({ dsAuto: true }, []), opts, undefined, true, new Set(["low"]));
    expect(d.downspouts.filter((x) => x.runId === "low")).toHaveLength(1);
    expect(load(d)).toHaveLength(1);
    const next = loadChain(d, ["low"], opts);
    expect(next.runs.find((r) => r.id === "low")!.attrs.dsLoad).toBe(true);
    expect(next.downspouts.filter((x) => x.runId === "low" && x.auto)).toHaveLength(2);
    expect(load(next)).toEqual([]);
    // a later edit of the chain (its length typed again) keeps both: the mark counts the water
    const touchedLow: Drawing = { ...next, runs: next.runs.map((r) => (r.id === "low" ? { ...r, lengthIn: 421 } : r)) };
    expect(autoDownspouts(touchedLow, opts, next).downspouts.filter((x) => x.runId === "low")).toHaveLength(2);
  });
  it("without the press the program's pass counts its own length only (founder: a hint only — the estimate is not changed)", () => {
    const d = autoDownspouts(base({ dsAuto: true }, []), opts, undefined, true);
    expect(d.downspouts.filter((x) => x.runId === "low")).toHaveLength(1);
    expect(d.runs.some((r) => r.attrs.dsLoad)).toBe(false);
  });
  it("only the chain asked for: the upper chain is not put again", () => {
    const d = base({ dsAuto: true });
    const next = loadChain(d, ["low"], opts);
    expect(next.downspouts.filter((x) => x.runId === "up")).toEqual(d.downspouts.filter((x) => x.runId === "up"));
  });
});
