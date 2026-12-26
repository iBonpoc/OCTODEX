/**
 * #5149, the last round of #5159: a downspout the program added to a line that was there is said («Downspout стало N · Вернуть»); the places are
 * tried a bounded number of steps; «Вернуть» on a move never puts one past its gutter; what was sent before 10 ft a storey is not asked about
 * by today's rule; both screens count by the estimate's version.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { AUTO_DS_EDGE_IN, chains, commitAuto, fixHint, shortChains } from "../src/modules/gutters/canvas/autoDs";
import { drawingChecks as drawingChecksBy, dsNeed, shownHints as shownHintsBy, waterPath } from "../src/modules/gutters/canvas/checks";
import { dsLengthLine } from "../src/modules/gutters/canvas/dsLength";
import { MAX_STEPS, moveDownspouts, newMeter, placesFor } from "../src/modules/gutters/canvas/dsPlaces";
import { dsStep, takeBackDs } from "../src/modules/gutters/canvas/dsUndo";
import { removeElement, setLength } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { withSeq } from "../src/modules/gutters/canvas/seq";
import { estimateRules } from "../src/modules/gutters/estimateVersion";
import { runLengthIn, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { rulesOfVersion, toRulesOverride } from "../src/modules/gutters/settings";
import { partGroups } from "../src/modules/gutters/view/spec";
import { tFor } from "../src/i18n/translate";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const AUTO_DS_SPACING_IN = 40 * 12;
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);
const shownHints = (d: Parameters<typeof shownHintsBy>[0], ft = 40, ...rest: [over?: Parameters<typeof shownHintsBy>[2]]) => shownHintsBy(d, ft, ...rest);

const ft = (n: number) => n * 12;
const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, story = 1, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, story, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
let n = 0;
const O = { spacingIn: AUTO_DS_SPACING_IN, edgeIn: AUTO_DS_EDGE_IN, attrs: DEFAULT_DS_ATTRS, newId: () => `ds${++n}` };
const none: Drawing = { runs: [], downspouts: [] };
/** one edit as the canvas finishes it — numbered too (`withSeq`: new objects): what the person made, what it became, is it said */
const edit = (prev: Drawing, made: Drawing) => { const next = commitAuto(made, prev, false, O); return { made, next: withSeq(next, prev), said: dsStep(prev, made, next)?.kind === "put" }; };
const takeBackPut = (now: Drawing, was: Drawing, next: Drawing) => takeBackDs(now, { was, next }, O.spacingIn);
const add = (d: Drawing, r: DrawnRun) => edit(d, { ...d, runs: [...d.runs, r] });
const box = (w: number, h: number, story: number): DrawnRun[] => {
  const c: P[] = [[0, 0], [ft(w), 0], [ft(w), ft(h)], [0, ft(h)]];
  return c.map((p, i) => run(`s${story}w${i}`, p, c[(i + 1) % 4]!, story, { dsAuto: true }));
};
/** the house saved before #5149: both storeys drawn, storey 2 with none of its own */
const old: Drawing = { runs: [...box(36, 26, 1), ...box(36, 26, 2)], downspouts: [0, 1, 2, 3].map((i) => ds(`o${i}`, `s1w${i}`, 120, { auto: true })) };

describe("unit:gutterMoreDs5149 — more downspouts are never put in silence", () => {
  it("the saved house of 124′ × 2 storeys: a wall of storey 2 typed anew — 4 became 8, said; «Вернуть» — 4, the typed length stays", () => {
    const { made, next, said } = edit(old, setLength(old, "s2w0", ft(35)));
    expect([made.downspouts.length, next.downspouts.length, said]).toEqual([4, 8, true]);
    const back = takeBackPut(next, made, next);
    expect(back.downspouts.map(({ seq: _s, ...x }) => x)).toEqual(old.downspouts);
    expect(runLengthIn(back.runs.find((r) => r.id === "s2w0")!)).toBe(ft(35));
  });
  it("a line made longer (36′ → 60′) or gone on round a corner: 1 → 2, said", () => {
    const one = add(none, run("a", [0, 0], [ft(36), 0])).next;
    expect(edit(one, setLength(one, "a", ft(60))).said).toBe(true);
    const two = add(one, run("b", [ft(36), 0], [ft(36), ft(20)]));
    expect([two.next.downspouts.length, two.said]).toEqual([2, true]);
  });
  it("not said: a line just drawn, two lines joined with enough on them, one shorter, one taken off by hand", () => {
    const one = add(none, run("a", [0, 0], [ft(36), 0]));
    expect([one.next.downspouts.length, one.said]).toEqual([1, false]);
    const apart = add(one.next, run("b", [0, 900], [ft(60), 900]));
    expect([apart.next.downspouts.length, apart.said]).toEqual([3, false]);
    expect(edit(apart.next, setLength(apart.next, "b", ft(30))).said).toBe(false);
    expect(edit(apart.next, removeElement(apart.next, apart.next.downspouts[0]!.id)).said).toBe(false);
  });
  it("«Вернуть» after another change: only the ones put then come off; already gone — nothing", () => {
    const { made, next } = edit(old, setLength(old, "s2w0", ft(35)));
    const later = add(next, run("shed", [ft(80), 0], [ft(90), 0])).next;
    const back = takeBackPut(later, made, next);
    expect(back.runs.map((x) => [x.id, x.a, x.b])).toEqual(later.runs.map((x) => [x.id, x.a, x.b]));
    expect(back.downspouts).toHaveLength(5);
    expect(takeBackPut(back, made, next)).toBe(back);
  });
});

describe("unit:gutterMoreDs5149 — «Вернуть» on a move keeps the downspout on its gutter", () => {
  const was: Drawing = { runs: [run("a", [0, 0], [ft(60), 0])], downspouts: [ds("x", "a", ft(57)), ds("y", "a", ft(50))] };
  it("the gutter made shorter in the meantime (60′ → 30′): at its end, not 57′ along it", () => {
    const next = fixHint(was, drawingChecks(was)[0]!, O);
    expect(takeBackPut(next, was, next)).toEqual(was);
    const back = takeBackPut(setLength(next, "a", ft(30)), was, next);
    const moved = next.downspouts.filter((s, i) => s !== was.downspouts[i]).map((s) => s.id);
    expect(moved).toHaveLength(1);
    expect(back.downspouts.find((s) => s.id === moved[0])!.atIn).toBe(ft(30));
  });
});

describe("unit:gutterMoreDs5149 — the places are tried a bounded number of steps", () => {
  /** a line that branches at every other gutter — the worst for the trying; lengths of its own generator, the same every run */
  const branching = (count: number): DrawnRun[] => {
    let seed = 7, x = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, i) => {
      if (i % 2) return run(`g${i}`, [x, 0], [x, 100 + Math.round(rnd() * 400)]);
      const w = 100 + Math.round(rnd() * 300);
      return run(`g${i}`, [x, 0], [(x += w), 0]);
    });
  };
  const zigzag = (count: number): DrawnRun[] => { let p: P = [0, 0]; return Array.from({ length: count }, (_, i) => { const q: P = i % 2 ? [p[0], p[1] + 264] : [p[0] + 264, p[1]]; const r = run(`g${i}`, p, q); p = q; return r; }); };
  const wantOf = (runs: DrawnRun[]) => dsNeed(runs.reduce((s, r) => s + runLengthIn(r), 0), O.spacingIn);
  for (const [name, make] of [["branching", branching], ["zigzag", zigzag]] as const) {
    it(`${name}, 15 / 30 / 60 gutters: within the limit, and the number is the rule's`, () => {
      for (const count of [15, 30, 60]) {
        const runs = make(count), meter = newMeter();
        expect(chains({ runs })).toHaveLength(1);
        const list = placesFor({ runs, downspouts: [] }, runs, wantOf(runs), O, [], meter);
        expect(list, `${count}`).toHaveLength(wantOf(runs));
        // one more measuring may start under the limit
        expect(meter.steps, `${count}`).toBeLessThanOrEqual(MAX_STEPS + (3 * count) ** 2);
        const bad: Drawing = { runs, downspouts: list.map((_, i) => ds(`d${i}`, "g0", 5 + i)) };
        const move = newMeter();
        expect(moveDownspouts(bad, runs.map((r) => r.id), O, move).downspouts).toHaveLength(list.length);
        expect(move.steps, `move ${count}`).toBeLessThanOrEqual(MAX_STEPS + (3 * count) ** 2);
      }
    });
  }
  it("a real drawing never meets the limit: 15 branching gutters stand right, with nothing to find", () => {
    const runs = branching(15), meter = newMeter();
    const list = placesFor({ runs, downspouts: [] }, runs, wantOf(runs), O, [], meter);
    expect(meter.steps).toBeLessThan(MAX_STEPS / 2);
    expect(drawingChecks({ runs, downspouts: list.map((s, i) => ds(`d${i}`, s.runId, s.atIn)) })).toEqual([]);
  });
  it("a closed house of 14–82 walls, with and without one by hand: right within the same limit (was: 38–42 walls — the water ran 71–247′)", () => {
    const comb = (teeth: number, w: number, dep: number): DrawnRun[] => {
      const c: P[] = [];
      for (let i = 0; i < teeth; i++) c.push([i * 2 * w, 0], [(2 * i + 1) * w, 0], [(2 * i + 1) * w, dep], [(2 * i + 2) * w, dep]);
      c.push([teeth * 2 * w, 1200], [0, 1200]);
      return c.map((p, i) => run(`w${i}`, p, c[(i + 1) % c.length]!));
    };
    for (const teeth of [3, 6, 9, 10, 20]) for (const [w, dep] of [[180, 180], [240, 120], [300, 240], [120, 400]] as const) for (const hand of [0, 1]) {
      const runs = comb(teeth, w, dep), meter = newMeter(), standing = hand ? [{ runId: "w0", atIn: 36 }] : [];
      const list = placesFor({ runs, downspouts: [] }, runs, wantOf(runs) - hand, O, standing, meter);
      const say = `${runs.length} walls ${w}×${dep}, by hand ${hand}`;
      expect(list, say).toHaveLength(wantOf(runs) - hand);
      expect(waterPath(runs, [...standing, ...list])!.pathIn, say).toBeLessThanOrEqual(O.spacingIn);
      expect(meter.steps, say).toBeLessThanOrEqual(MAX_STEPS + (3 * runs.length) ** 2);
    }
  });
  it("no tries at all: still as many as the rule wants, on gutters of the line", () => {
    for (const runs of [branching(15), zigzag(15), box(36, 26, 1)]) {
      const list = placesFor({ runs, downspouts: [] }, runs, wantOf(runs), O, [], newMeter(0));
      expect(list).toHaveLength(wantOf(runs));
      for (const s of list) { const r = runs.find((x) => x.id === s.runId)!; expect(s.atIn >= 0 && s.atIn <= runLengthIn(r)).toBe(true); }
    }
  });
});

describe("unit:gutterMoreDs5149 — an estimate sent before 10 ft a storey", () => {
  const d: Drawing = { runs: [run("a", [0, 0], [ft(20), 0])], downspouts: [ds("x", "a", 60, { bottom: { kind: "lower_roof" } })] };
  it("«onto the lower roof» from the 1st storey: said for version 16 and a new drawing, not for 14, 15 and no version — the finding and the window", () => {
    const codes = (over?: ReturnType<typeof rulesOfVersion>) => shownHints(d, 40, over).map((h) => h.code);
    for (const over of [undefined, rulesOfVersion({}, "16")]) {
      expect(codes(over)).toEqual(["ds_roof_first"]);
      expect(dsLengthLine(d.downspouts[0]!, 1, over).noRoof).toBe(true);
    }
    for (const v of ["14", "15", undefined]) {
      expect(codes(rulesOfVersion({}, v)), String(v)).toEqual([]);
      expect(dsLengthLine(d.downspouts[0]!, 1, rulesOfVersion({}, v)).noRoof, String(v)).toBe(false);
    }
  });
  it("the whole way from a signed estimate: version 15 — nothing on the screen of its measurement; 16, a draft, another measurement — said", () => {
    const src = (f: string) => readFileSync(new URL(`../src/modules/gutters/${f}`, import.meta.url), "utf8");
    // both screens ask exactly this (the wiring — the tests below; what the person sees — e2e 5209-gutters-more-ds)
    for (const f of ["view/ViewScreen.tsx", "draw/DrawScreen.tsx"]) expect(src(f)).toContain("estimateRules({ estimates");
    const db = (status: string, engineVersion: string) => ({ company: { modules: { gutters: { settings: {} } } }, estimates: [{ id: "e", status, doc: { options: [{ id: "o", lines: [{ source: { module: "gutters", measurementId: "m", engineVersion } }] }] } }] }) as never;
    const shown = (status: string, v: string, mid = "m") => shownHints(d, 40, estimateRules(db(status, v), mid) ?? toRulesOverride({})).map((h) => h.code);
    for (const s of ["approved", "sent"]) expect(shown(s, "15"), s).toEqual([]);
    expect([shown("approved", "16"), shown("draft", "15"), shown("approved", "15", "other")]).toEqual([["ds_roof_first"], ["ds_roof_first"], ["ds_roof_first"]]);
  });
  it("«N × 20′ lengths» in the parts only when they make the row's feet: four of 10 ft from 20-ft sticks say nothing; 10-ft ones do; version 15 as it said", () => {
    const four: Drawing = { runs: box(40, 30, 1), downspouts: [0, 1, 2, 3].map((i) => ds(`d${i}`, `s1w${i}`, 60, { bottom: { kind: "none" } })) };
    const row = (stickFt: number, version: string, x: Drawing = four) => {
      const over = { ...rulesOfVersion({}, version), dsStickIn: ft(stickFt) };
      const g = partGroups(tFor("en"), computeGutterParts(toMeasurement(x, { method: "cut" }), over).parts).find((y) => y.key === "ds")!;
      return g.rows.flatMap((r) => r.props).filter((p) => /lengths$/.test(p));
    };
    expect(row(20, "16")).toEqual([]);
    expect(row(10, "16")).toEqual(["4 × 10′ lengths"]);
    expect(row(20, "15")).toHaveLength(1);
  });
});

describe("unit:gutterMoreDs5149 — both screens count by the estimate's version (`estimateRules`)", () => {
  const src = (f: string) => readFileSync(new URL(`../src/modules/gutters/${f}`, import.meta.url), "utf8");
  it("the review: the parts, the sheet and the findings", () => {
    const s = src("view/ViewScreen.tsx");
    expect(s).toMatch(/const rules = useMemo\(\s*\(\) => \(\{ over: \(mid \? estimateRules\(\{ estimates: allEstimates, company: ownCompany \}, mid\) : undefined\) \?\? toRulesOverride\(settings\)/);
    expect(s).toContain("computeGutterParts(measured, rules.over)");
    expect(s).toContain("measureSpec(drawing, parts, { rules: rules.over");
    expect(s).toContain("shownHints(drawing, readRules(settings).runPerDsFt, rules.over)");
  });
  it("the canvas: the parts, the findings and the downspout's window", () => {
    const s = src("draw/DrawScreen.tsx");
    expect(s).toMatch(/const rules = useMemo\(\s*\(\) => \(\{ over: \(params\.m \? estimateRules\(\{ estimates, company \}, params\.m\) : undefined\) \?\? toRulesOverride\(settings\)/);
    expect(s).not.toMatch(/computeGutterParts\((?![^;]*rules\.over)/);
    expect(s).toContain("shownHints(settled, runPerDsFt, rules.over)");
    const windows = s.match(/<DsAttrsView [^\n]*/g) ?? [];
    expect(windows.length).toBeGreaterThan(0);
    // «Новые downspout» stands on no storey yet — its height line says none
    for (const w of windows.filter((x) => !x.includes("forNew"))) expect(w).toContain("rulesOver={rules.over}");
  });
  it("a gone-short line after «Вернуть» is said by the banner", () => {
    const { made } = edit(old, setLength(old, "s2w0", ft(35)));
    expect(shortChains(made, O.spacingIn).map((c) => [c.have, c.need])).toEqual([[0, 4]]);
  });
});
