import { describe, it, expect } from "vitest";
import { gutterPreview } from "../src/gutterPreview.js";
import { computeGutterParts, RULES_BEFORE_17, RULES_BEFORE_18, type MeasuredRun, type MeasuredDownspout, type MeasurementInput, type PartQty } from "../src/gutterParts.js";

/**
 * #4160 (founder 10.12: «как мне удалить даунспот, а аутлет оставить?… 2 гаттерса один над другим. Я делаю просто аутлет, и через аутлет
 * вода перетекает в нижний гаттерс»; spec 33-gutters-windows «Outlet без downspout» С1–С6): a downspout with `outletOnly` is only the
 * outlet cut in the gutter — the outlet (or the end outlet), its joint kit, its screen, the old one's tear-off (the work of cutting it — «Outlet cut» — until version 17: #5457, the client is not shown it);
 * nothing of a pipe. Old drawings (no field) — as before.
 */
const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "5", material: "alu_032", color: "white", story: 2, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "2x3", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }],
  offsets: [{ lengthIn: 2, qty: 1 }], wall: "wood", ...o,
});
const calc = (i: Partial<MeasurementInput> & Pick<MeasurementInput, "runs">) => computeGutterParts({ corners: [], downspouts: [], ...i });
const q = (parts: PartQty[], key: string) => parts.find((p) => p.key === key)?.qty;
const sections = (parts: PartQty[]) => new Set(parts.map((p) => p.section));
const has = (parts: PartQty[], re: RegExp) => parts.some((p) => re.test(p.key));
/** what a pipe brings: the pipe itself, sticks, elbows, offsets, reducers, heads, bottom, bend and downspout labor */
const PIPE = /^(ds\.|dsstick|elbow\.|offset\.|reducer\.|funnel\.|conductorhead\.|yfunnel\.|leaderhead\.|diverter\.|eavebox\.|bottom\.|labor\.downspout|labor\.bend)/;

describe("unit:gutterOutletOnly — an outlet with no downspout (#4160)", () => {
  const upper = run({ id: "u", lengthIn: 240 });
  const full = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u", reducers: [{ to: "2x3", qty: 1 }], head: "funnel", diverter: true, bottom: { kind: "flex", lengthIn: 48 } })] });
  const only = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u", outletOnly: true, reducers: [{ to: "2x3", qty: 1 }], head: "funnel", diverter: true, bottom: { kind: "flex", lengthIn: 48 } })] });

  it("С1: the outlet only (no «Outlet cut», #5457) — no pipe, sticks, straps, elbows, offsets, reducer, head, diverter, bottom, downspout labor", () => {
    expect(has(full.parts, PIPE)).toBe(true); // the same downspout, a pipe: all of it is there
    expect(q(only.parts, "outlet.k.5.alu_032.white.rect.2x3") ?? only.parts.find((p) => p.attrs.part === "outlet")?.qty).toBe("1");
    expect(q(only.parts, "labor.outlet_cut")).toBeUndefined();
    // an estimate of an older version has it as it had
    expect(computeGutterParts({ corners: [], runs: [upper], downspouts: [ds({ id: "d", runId: "u", outletOnly: true })] }, RULES_BEFORE_17).parts.find((p) => p.key === "labor.outlet_cut")).toMatchObject({ qty: "1", attrs: { work: "outlet_cut" } });
    expect(only.parts.filter((p) => PIPE.test(p.key)).map((p) => p.key)).toEqual([]);
    expect(sections(only.parts).has("downspouts")).toBe(false);
    expect(sections(only.parts).has("ds_bottom")).toBe(false);
    // no wall straps / fasteners of a pipe: nothing in «fasteners» comes from the downspout (the gutter's own hangers stay)
    const wallKit = (x: PartQty[]) => x.filter((p) => p.section === "fasteners" && /strap|band|bracket|hook|cleat/.test(p.attrs.part ?? "") && !/hanger/.test(p.attrs.part ?? ""));
    expect(wallKit(only.parts).length).toBeLessThan(wallKit(full.parts).length || 1);
    expect(only.parts.some((p) => p.key === "labor.downspout.story2")).toBe(false);
    expect(full.parts.some((p) => p.key === "labor.downspout.story2")).toBe(true);
  });

  it("С1: the outlet's joint kit stays; the pipe's joints (rivets, sealant of the pipe) go — less than with a pipe, more than a gutter alone", () => {
    const none = calc({ runs: [upper] });
    const consumables = (x: PartQty[]) => x.filter((p) => p.section === "consumables").reduce((s, p) => s + Number(p.qty), 0);
    expect(consumables(only.parts)).toBeGreaterThan(consumables(none.parts));
    expect(consumables(only.parts)).toBeLessThan(consumables(full.parts));
  });

  it("С2: its screen is counted", () => {
    const p = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u", outletOnly: true, outletScreen: true })] }).parts;
    expect(q(p, "outletscreen.rect.2x3")).toBe("1");
  });

  it("С2: an end outlet replaces the end cap as with a pipe", () => {
    const half = run({ id: "h", lengthIn: 240, profile: "half_round", size: "6" });
    const a = calc({ runs: [half], downspouts: [ds({ id: "d", runId: "h", shape: "round", size: "3", endOutlet: "end", outletOnly: true })] }).parts;
    const b = calc({ runs: [half], downspouts: [ds({ id: "d", runId: "h", shape: "round", size: "3", endOutlet: "end" })] }).parts;
    const part = (x: PartQty[], name: string) => x.filter((p) => p.attrs.part === name).reduce((s, p) => s + Number(p.qty), 0);
    expect(part(a, "end_outlet")).toBe(part(b, "end_outlet"));
    expect(part(a, "end_outlet")).toBe(1);
    expect(part(a, "outlet")).toBe(0);
    expect(part(a, "end_cap")).toBe(part(b, "end_cap"));
  });

  // the sample rates under the drawing (apps/mobile canvas/testRates.ts): cents per unit by section and unit
  const RATES = { "gutter.ft": 1000, "corners_caps.ea": 1500, "downspouts.ft": 900, "downspouts.ea": 600, "adapters.ea": 500, "guards.ea": 0, "ds_bottom.ea": 800, "ds_bottom.ft": 500, "fasteners.ea": 0, "fasteners.ft": 0, "consumables.ea": 0, "consumables.lb": 0, "labor.ft": 300, "labor.ea": 2500 };
  it("С3: an old drawing (no field) counts as before — the same parts, the same cents", () => {
    const old = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u" })] });
    const same = calc({ runs: [upper], downspouts: [{ ...ds({ id: "d", runId: "u" }), outletOnly: undefined }] });
    expect(same.parts).toEqual(old.parts);
    expect(gutterPreview(same.parts, RATES).totalCents).toBe(gutterPreview(old.parts, RATES).totalCents);
  });

  it("С1: the same gutter with a downspout and with an outlet only — the cents (sample rates): the pipe's money goes", () => {
    const withPipe = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u" })] }).parts;
    const outletOnly = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u", outletOnly: true })] }).parts;
    const gutterOnly = calc({ runs: [upper] }).parts;
    const c = (x: PartQty[]) => gutterPreview(x, RATES).totalCents;
    // a gutter with an outlet only = the gutter + the outlet ($5); the gutter's own lines are the same
    expect(c(outletOnly)).toBe(c(gutterOnly) + 500);
    expect(c(withPipe)).toBeGreaterThan(c(outletOnly));
  });

  it("С4: the gutter is drained — no «run_without_downspout»; no false advice of a pipe (wall kit, lower roof, copper on aluminium)", () => {
    const a = calc({ runs: [run({ id: "u", lengthIn: 240, material: "copper_16oz" })], downspouts: [ds({ id: "d", runId: "u", outletOnly: true, material: "aluminum", wall: "no_such_wall", bottom: { kind: "lower_roof" } })] });
    const codes = a.advice.map((x) => x.code);
    expect(codes).not.toContain("run_without_downspout");
    expect(codes).not.toContain("wall_kit_unknown");
    expect(codes).not.toContain("lower_roof_from_first_story");
    expect(codes).not.toContain("galvanic_pair");
    expect(has(a.parts, /^bottom\.splash_pan/)).toBe(false);
  });

  it("С5: «Только снять» wins — nothing goes up; the old downspout's tear-off is counted by its height", () => {
    const gone = calc({ runs: [upper], downspouts: [ds({ id: "d", runId: "u", outletOnly: true, install: false })] }).parts;
    expect(gone.some((p) => p.attrs.part === "outlet" || p.key === "labor.outlet_cut")).toBe(false);
    const torn = computeGutterParts({ runs: [upper], corners: [], downspouts: [ds({ id: "d", runId: "u", outletOnly: true, tearOff: true })] }, RULES_BEFORE_18).parts;
    const tornFull = computeGutterParts({ runs: [upper], corners: [], downspouts: [ds({ id: "d", runId: "u", tearOff: true })] }, RULES_BEFORE_18).parts;
    expect(q(torn, "labor.tearoff_ds.story2")).toBeDefined();
    expect(q(torn, "labor.tearoff_ds.story2")).toBe(q(tornFull, "labor.tearoff_ds.story2"));
      });

  it("С6: two downspouts and one outlet only — the pipe and its sticks count the two; a wye onto the outlet only is advice, not a part", () => {
    const three = calc({
      runs: [upper, run({ id: "l", lengthIn: 240, story: 1 })],
      downspouts: [ds({ id: "a", runId: "u" }), ds({ id: "b", runId: "l" }), ds({ id: "o", runId: "u", outletOnly: true })],
      wyes: [{ id: "w", dsIds: ["a", "o"] } as never],
    });
    const two = calc({ runs: [upper, run({ id: "l", lengthIn: 240, story: 1 })], downspouts: [ds({ id: "a", runId: "u" }), ds({ id: "b", runId: "l" })] });
    const pipe = (x: PartQty[]) => x.filter((p) => PIPE.test(p.key)).map((p) => `${p.key}=${p.qty}`).sort();
    expect(pipe(three.parts)).toEqual(pipe(two.parts));
    expect(three.parts.filter((p) => p.attrs.part === "outlet").reduce((n, p) => n + Number(p.qty), 0)).toBe(3);
    expect(three.parts.some((p) => p.attrs.part === "wye")).toBe(false);
    expect(three.advice.map((x) => x.code)).toContain("wye_downspout_missing");
  });
});

/**
 * #4197 PR-2b (spec 79 §5.7): an outlet only drops its water onto the gutter below — «Splash guard на нижнем gutter» (`splashGuardOn`,
 * the run's id) is the same part as an inside corner's, of that run's profile and size, rule `splash_guard_outlet`. Money: one more
 * splash guard per outlet that has the switch on; a drawing without it — not a part more.
 */
describe("unit:gutterOutletOnly — a splash guard on the gutter below (#4197 PR-2b)", () => {
  const upper = run({ id: "u", lengthIn: 240, story: 2 });
  const lower = run({ id: "l", lengthIn: 360, story: 1, profile: "k", size: "6" });
  const key = "splashguard.k.6";
  const guards = (parts: PartQty[]) => parts.filter((p) => p.attrs.part === "splash_guard");
  it("the switch on: one splash guard of the lower gutter's profile and size, its reason «splash_guard_outlet»", () => {
    const r = calc({ runs: [upper, lower], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, splashGuardOn: "l" })] });
    expect(q(r.parts, key)).toBe("1");
    expect(r.parts.find((p) => p.key === key)!.why).toEqual({ rule: "splash_guard_outlet", params: { outlets: 1 } });
    expect(r.parts.find((p) => p.key === key)!.attrs).toEqual({ part: "splash_guard", profile: "k", size: "6" });
  });
  it("the switch off, or a drawing before it — no splash guard (not a part more than before)", () => {
    const off = calc({ runs: [upper, lower], downspouts: [ds({ id: "o", runId: "u", outletOnly: true })] });
    expect(guards(off.parts)).toEqual([]);
  });
  it("a pipe (not an outlet only) with the field — nothing: the engine counts it only with `outletOnly`", () => {
    const r = calc({ runs: [upper, lower], downspouts: [ds({ id: "o", runId: "u", splashGuardOn: "l" })] });
    expect(guards(r.parts)).toEqual([]);
  });
  it("the gutter below only comes off, is not in the drawing, or has no size — nothing", () => {
    const gone = calc({ runs: [upper, { ...lower, install: false }], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, splashGuardOn: "l" })] });
    const missing = calc({ runs: [upper], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, splashGuardOn: "l" })] });
    const noSize = calc({ runs: [upper, { ...lower, size: "" }], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, splashGuardOn: "l" })] });
    for (const r of [gone, missing, noSize]) expect(guards(r.parts)).toEqual([]);
  });
  it("the outlet only comes off («Только снять») — nothing goes up, no splash guard", () => {
    const r = calc({ runs: [upper, lower], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, install: false, splashGuardOn: "l" })] });
    expect(guards(r.parts)).toEqual([]);
  });
  it("an inside corner's splash guard and an outlet's on the same kind — one line, qty 2, both reasons", () => {
    const a = run({ id: "a", lengthIn: 240, story: 1, size: "6", ends: [{ kind: "cap" }, { kind: "corner", cornerId: "c" }] });
    const b = run({ id: "b", lengthIn: 240, story: 1, size: "6", ends: [{ kind: "corner", cornerId: "c" }, { kind: "cap" }] });
    const corner = { id: "c", kind: "in" as const, method: "prefab" as const, splashGuard: true, profile: "k" as const, size: "6", material: "alu_032", color: "white", story: 1 };
    const r = calc({ runs: [upper, a, b], corners: [corner as never], downspouts: [ds({ id: "o", runId: "u", outletOnly: true, splashGuardOn: "a" })] });
    expect(q(r.parts, key)).toBe("2");
    const w = r.parts.find((p) => p.key === key)!.why!;
    expect([w.rule, ...(w.also ?? []).map((x) => x.rule)].sort()).toEqual(["splash_guard_inside", "splash_guard_outlet"]);
  });
});
