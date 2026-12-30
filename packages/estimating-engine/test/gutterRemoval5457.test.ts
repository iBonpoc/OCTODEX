/**
 * #5457, #5445 (the founder 26.12): the old system comes off as ONE service — «Old gutter system removal», 1 for the job, of no storey — not the gutter,
 * the downspout and the guards by the foot. Version 19; in version 18 it was by the highest storey anything comes off at (`RULES_BEFORE_19`), before it by
 * the foot (`RULES_BEFORE_18`): a document of an older version keeps its lines.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, RULES_BEFORE_17, RULES_BEFORE_18, RULES_BEFORE_19, type MeasuredDownspout, type MeasuredRun, type MeasurementInput } from "../src/gutterParts.js";

const run = (id: string, o: Partial<MeasuredRun> = {}): MeasuredRun => ({
  id, profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden", lengthIn: 240,
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (id: string, runId: string, o: Partial<MeasuredDownspout> = {}): MeasuredDownspout => ({
  id, runId, shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "extension" }, ...o,
});
const OFF = ["system_removal", "tearoff", "tearoff_ds", "guard_remove", "haul"];
const off = (i: Partial<MeasurementInput> & Pick<MeasurementInput, "runs">, over = {}) =>
  computeGutterParts({ corners: [], downspouts: [], ...i }, over).parts.filter((p) => OFF.includes(p.attrs.work ?? "")).map((p) => [p.key, p.qty, p.unit]);
const one = [["labor.haul", "1", "ea"], ["labor.system_removal", "1", "ea"]];
const byStory = (story: number) => [["labor.haul", "1", "ea"], [`labor.system_removal.story${story}`, "1", "ea"]];
const sorted = (x: unknown[][]) => [...x].sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));

const house = { runs: [run("a", { tearOff: true, tearOffGuard: true }), run("b", { story: 2, install: false }), run("c", { story: 3 })], downspouts: [ds("d", "a", { tearOff: true })] };

describe("#5457: «Old gutter system removal» — one service a job", () => {
  it("a house of storeys: one line, 1, of no storey", () => {
    expect(sorted(off(house))).toEqual(one);
    const line = computeGutterParts({ corners: [], ...house }).parts.find((p) => p.attrs.work === "system_removal")!;
    expect(line).toMatchObject({ section: "labor", kind: "labor", use: "estimate", unit: "ea" });
    expect(line.attrs).toEqual({ work: "system_removal" });
  });
  it("more of the old gutter, downspouts and guards — still 1", () => {
    const runs = Array.from({ length: 6 }, (_, i) => run(`${i}`, { tearOff: true, tearOffGuard: true, lengthIn: 1200 }));
    expect(sorted(off({ runs, downspouts: runs.map((r) => ds(`d${r.id}`, r.id, { tearOff: true })) }))).toEqual(one);
  });
  it("only a downspout comes off, on any storey; only a Rain Chain", () => {
    expect(sorted(off({ runs: [run("a", { story: 2 })], downspouts: [ds("d", "a", { install: false })] }))).toEqual(one);
    expect(sorted(off({ runs: [run("a")], downspouts: [ds("d", "a", { tearOff: true, story: 3 } as Partial<MeasuredDownspout>)] }))).toEqual(one);
    expect(sorted(off({ runs: [run("a")], chains: [{ id: "c", runId: "a", story: 2, install: false }] }))).toEqual(one);
  });
  it("version 18: by the highest storey where something comes off, one of the four; everything else is the same", () => {
    expect(sorted(off(house, RULES_BEFORE_19))).toEqual(byStory(2));
    expect(sorted(off({ runs: [run("a", { story: 6, tearOff: true })] }, RULES_BEFORE_19))).toEqual(byStory(4));
    const rest = (over = {}) => computeGutterParts({ corners: [], ...house }, over).parts.filter((p) => p.attrs.work !== "system_removal");
    expect(rest()).toEqual(rest(RULES_BEFORE_19));
  });
  it("nothing comes off — no line; a downspout without its gutter — none; the haul turned off — the removal stays", () => {
    expect(off({ runs: [run("a", { tearOffGuard: true })], downspouts: [ds("d", "a")] })).toEqual([]);
    expect(off({ runs: [run("a")], downspouts: [ds("d", "gone", { tearOff: true })] }).filter((x) => x[0] !== "labor.haul")).toEqual([]);
    expect(off({ ...house, haul: false })).toEqual([["labor.system_removal", "1", "ea"]]);
  });
  it("versions 17 and older: the three works by the foot, as they were; everything but the removal is the same", () => {
    const was = [["labor.guard_remove", "20", "ft"], ["labor.haul", "1", "ea"], ["labor.tearoff.story1", "20", "ft"], ["labor.tearoff.story2", "20", "ft"], ["labor.tearoff_ds.story1", "10", "ft"]];
    expect(sorted(off(house, RULES_BEFORE_18))).toEqual(was);
    expect(sorted(off(house, RULES_BEFORE_17))).toEqual(was);
    const rest = (over = {}) => computeGutterParts({ corners: [], ...house }, over).parts.filter((p) => !OFF.includes(p.attrs.work ?? ""));
    expect(rest()).toEqual(rest(RULES_BEFORE_18));
  });
});
