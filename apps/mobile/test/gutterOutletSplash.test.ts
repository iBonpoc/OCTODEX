/**
 * #4197 PR-2b (spec 79 §5.7, С28–С30): «Splash guard на нижнем gutter» on an outlet only. The drawing keeps the switch
 * (`DrawnDownspout.splashGuard`); `toMeasurement` gives the engine the gutter the water falls on (`splashGuardOn`, `runBelow`): the part
 * `splashguard.<profile>.<size>` of that gutter, rule `splash_guard_outlet`. Off, a pipe, no gutter below — nothing; a drawing without
 * the switch counts as before (not a part more). «Новые — так же» never carries it.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
import { computeGutterParts } from "@octo/estimating-engine";
import { MODULE_CHOICES as ch, newDsAttrs } from "../src/modules/gutters/settings";
import { dsFor, likeElement } from "../src/modules/gutters/canvas/toolDefaults";
import { splashBelow } from "../src/modules/gutters/canvas/water";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
/** Gutter № 1 on the 2nd storey with Outlet № 1 at 20 ft, over Gutter № 2 (1st storey, 6″) */
const drawing = (outlet: Partial<DrawnDownspout> = {}, lower: Partial<DrawnRun["attrs"]> = {}): Drawing => ({
  runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [0, 120], [480, 120], { size: "6", ...lower })],
  downspouts: [ds("p1", "up", 0), ds("o1", "up", 240, { outletOnly: true, ...outlet }), ds("p2", "low", 0)],
});
const guards = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.filter((p) => p.attrs.part === "splash_guard");

describe("unit:gutterOutletSplash — the switch to the estimate (С28–С30)", () => {
  it("С28: the switch on — the engine gets the gutter below; one splash guard of its profile and size (6″, not the outlet's 5″)", () => {
    const d = drawing({ splashGuard: true });
    const m = toMeasurement(d);
    expect(m.downspouts.find((x) => x.id === "o1")).toMatchObject({ splashGuardOn: "low" });
    expect(m.downspouts.find((x) => x.id === "o1")).not.toHaveProperty("splashGuard");
    expect(guards(d)).toEqual([expect.objectContaining({ key: "splashguard.k.6", qty: "1", why: { rule: "splash_guard_outlet", params: { outlets: 1 } } })]);
  });
  it("С29: off, a drawing before the switch — the measurement and the parts are exactly as before (not one estimate changes)", () => {
    const before = drawing();
    const m = toMeasurement(before);
    expect(m.downspouts.some((x) => "splashGuardOn" in x || "splashGuard" in x)).toBe(false);
    expect(guards(before)).toEqual([]);
  });
  it("С29: the switch left on a pipe (turned back into a downspout) — nothing", () => {
    expect(guards(drawing({ outletOnly: undefined, splashGuard: true }))).toEqual([]);
  });
  it("С30: no gutter below (moved away or «Только снять») — the switch stays in the drawing, the estimate has no part", () => {
    expect(guards(drawing({ splashGuard: true }, { install: false }))).toEqual([]);
    const away: Drawing = { ...drawing({ splashGuard: true }), runs: [run("up", [0, 0], [360, 0], { story: 2 }), run("low", [600, 120], [900, 120], { size: "6" })] };
    expect(toMeasurement(away).downspouts.find((x) => x.id === "o1")).not.toHaveProperty("splashGuardOn");
    expect(guards(away)).toEqual([]);
  });
  it("С30: the window's row — the gutter below's number; a pipe, no gutter below, or one with no size — no row", () => {
    const o = (d: Drawing) => d.downspouts.find((x) => x.id === "o1")!;
    const d = drawing();
    expect(splashBelow(d, o(d), partNos(d).run)).toBe(2);
    const pipe = drawing({ outletOnly: undefined });
    expect(splashBelow(pipe, o(pipe), partNos(pipe).run)).toBeUndefined();
    const noSize = drawing({}, { size: "" });
    expect(splashBelow(noSize, o(noSize), partNos(noSize).run)).toBeUndefined();
    expect(guards(drawing({ splashGuard: true }, { size: "" }))).toEqual([]);
  });
  it("«Новые — так же» on an outlet with a splash guard — the next downspouts never get it", () => {
    const a = { ...newDsAttrs(ch), outletOnly: true, splashGuard: true } as ReturnType<typeof dsFor>;
    expect(dsFor(ch, likeElement(ch, {}, { kind: "ds", attrs: a })).splashGuard).toBeUndefined();
  });
});
