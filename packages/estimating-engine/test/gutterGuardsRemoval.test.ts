import { describe, it, expect } from "vitest";
import { computeGutterParts, computeGutterParts as count, GUTTER_PARTS_VERSION, RULES_BEFORE_18, type GutterRulesOverride, type MeasuredRun, type MeasuredDownspout, type MeasurementInput, type PartQty } from "../src/gutterParts.js";
import { DEFAULT_GUARD_KITS, GUARD_CHOICES } from "../src/gutterKits.js";

/** docs/specs/73-gutters-guards-removal.md (PR-A) and 33-gutters-consumption.md З1–З5, С1–С6 — guards and tear-off on every gutter. */

const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], ...o,
});
const q = (parts: PartQty[], key: string) => parts.find((p) => p.key === key)?.qty;
const keys = (parts: PartQty[]) => parts.map((p) => p.key);
const parts = (i: Partial<MeasurementInput> & Pick<MeasurementInput, "runs">) => computeGutterParts({ corners: [], downspouts: [], ...i }).parts;

describe("version", () => {
  it("the parts rule is version 9 (8 — spec 73): estimates made by 7 say «расчёт изменился», their lines are not recounted", () => {
    expect(GUTTER_PARTS_VERSION).toBe("18"); // 14 — #4704 defaults (5 rivets a corner, no waste, strap anchors and coloured #8); 13 — #4191 flex by the piece; 12 — #4197 splash guard under an outlet; 11 — #4190 extension in the sticks; 10 — #4160 outlet only
  });
});

describe("guards (З1–З5)", () => {
  it("З1: seven professional kinds to choose, «screen» and «lock_screen» keep their ids; a brush is 3 ft pieces with no screws", () => {
    expect(GUARD_CHOICES).toEqual(["micromesh", "screen", "lock_screen", "hinged", "mesh_frame", "reverse_curve", "brush"]);
    for (const g of GUARD_CHOICES) expect(DEFAULT_GUARD_KITS[g], g).toBeDefined();
    const p = parts({ runs: [run({ id: "1", lengthIn: 84, guardsIn: 84, guardType: "brush" })] });
    expect(q(p, "guardpiece.brush.k.6")).toBe("3"); // 7 ft ÷ 3 ft → 3
    expect(keys(p).some((k) => k.startsWith("screw.") && p.find((x) => x.key === k)!.section === "guards")).toBe(false);
    expect(q(p, "screw.8x05")).toBeUndefined();
  });
  it("С1/З2–З5: 30 ft of micro-mesh — 30 ft in the estimate, 8 pieces of 4 ft and 24 screws to buy, 30 ft of guard installation", () => {
    const p = parts({ runs: [run({ id: "1", lengthIn: 360, guardsIn: 360, guardType: "micromesh" })] });
    expect(q(p, "guard.micromesh.k.6")).toBe("30");
    expect(q(p, "guardpiece.micromesh.k.6")).toBe("8");
    expect(q(p, "screw.8x05")).toBe("24");
    expect(q(p, "labor.guard_install")).toBe("30");
    expect(p.find((x) => x.key === "labor.guard_install")!.attrs).toEqual({ work: "guard_install" });
  });
  it("З5: guards on a part of two runs — the installation is the covered feet, one line", () => {
    const p = parts({ runs: [run({ id: "1", lengthIn: 480, guardsIn: 120 }), run({ id: "2", lengthIn: 240, guardsIn: 240 })] });
    expect(q(p, "labor.guard_install")).toBe("30");
  });
  it("no guards — no installation line", () => {
    expect(keys(parts({ runs: [run({ id: "1", lengthIn: 480 })] }))).not.toContain("labor.guard_install");
  });
});

describe("tear-off (С1–С6) and «Только снять»: by the foot, versions 8–17 (`RULES_BEFORE_18`; since 18 one service — gutterRemoval5457)", () => {
  const computeGutterParts = (i: MeasurementInput, over: GutterRulesOverride = {}) => count(i, { ...RULES_BEFORE_18, ...over });
  const parts = (i: Partial<MeasurementInput> & Pick<MeasurementInput, "runs">) => computeGutterParts({ corners: [], downspouts: [], ...i }).parts;
  it("С1: a 2nd-storey run of 30 ft being replaced — «Снять старый желоб · этаж 2» 30 ft; the old storeyless line is gone", () => {
    const p = parts({ runs: [run({ id: "1", lengthIn: 360, story: 2, tearOff: true })] });
    expect(q(p, "labor.tearoff.story2")).toBe("30");
    expect(p.find((x) => x.key === "labor.tearoff.story2")!.attrs).toEqual({ work: "tearoff", story: "2" });
    expect(keys(p)).not.toContain("labor.tearoff");
  });
  it("С2 (spec 73): four new sides, one of them replaced — tear-off only of that one, materials of all four, one haul", () => {
    const p = parts({ runs: [run({ id: "1", lengthIn: 480, tearOff: true }), run({ id: "2", lengthIn: 240 }), run({ id: "3", lengthIn: 480 }), run({ id: "4", lengthIn: 240 })] });
    expect(q(p, "labor.tearoff.story1")).toBe("40");
    expect(q(p, "gutter.k.6.alu_032.white")).toBe("120");
    expect(q(p, "labor.install.story1")).toBe("120");
    expect(q(p, "labor.haul")).toBe("1");
    expect(p.find((x) => x.key === "labor.haul")!).toMatchObject({ unit: "ea", kind: "labor", section: "labor", use: "estimate", attrs: { work: "haul" } });
  });
  it("С4: «Только снять» — tear-off by its storey and nothing new: no gutter, hangers, caps, guards, corner or its downspout's parts", () => {
    const input: MeasurementInput = {
      runs: [
        run({ id: "new", lengthIn: 240, ends: [{ kind: "cap" }, { kind: "corner", cornerId: "c1" }] }),
        run({ id: "old", lengthIn: 240, story: 2, install: false, guardsIn: 240, ends: [{ kind: "corner", cornerId: "c1" }, { kind: "cap" }] }),
      ],
      corners: [{ id: "c1", kind: "out", method: "cut", story: 1, profile: "k", size: "6", material: "alu_032", color: "white" }],
      downspouts: [ds({ id: "d1", runId: "old" })],
    };
    const { parts: p, advice } = computeGutterParts(input);
    expect(q(p, "labor.tearoff.story2")).toBe("20");
    expect(q(p, "gutter.k.6.alu_032.white")).toBe("20"); // only the new one
    expect(q(p, "labor.install.story1")).toBe("20");
    expect(keys(p)).not.toContain("labor.install.story2");
    expect(keys(p)).not.toContain("labor.corner_cut"); // a corner with a removed run is no corner
    expect(keys(p).filter((k) => k.startsWith("guard"))).toEqual([]);
    expect(keys(p)).not.toContain("labor.guard_install");
    expect(keys(p).filter((k) => k.startsWith("ds.") || k.startsWith("elbow.") || k.startsWith("outlet."))).toEqual([]);
    expect(q(p, "labor.tearoff_ds.story2")).toBe("20"); // the downspout of a removed run is removed too (10 ft × storey 2)
    expect(keys(p)).not.toContain("labor.downspout.story2");
    expect(q(p, "labor.haul")).toBe("1");
    // the new run ends with caps at both ends now (the removed one took its corner): a left and a right cap, and the advice of a run with no downspout
    expect(q(p, "endcap.L.k.6.alu_032.white")).toBe("1");
    expect(q(p, "endcap.R.k.6.alu_032.white")).toBe("1");
    expect(advice).toEqual([{ code: "run_without_downspout", runId: "new" }]);
  });
  it("С5: «Была сетка — снять» on a replaced run — «Снять старую защиту» its feet; without tear-off it means nothing", () => {
    expect(q(parts({ runs: [run({ id: "1", lengthIn: 240, tearOff: true, tearOffGuard: true })] }), "labor.guard_remove")).toBe("20");
    expect(q(parts({ runs: [run({ id: "1", lengthIn: 240, install: false, tearOffGuard: true })] }), "labor.guard_remove")).toBe("20");
    expect(keys(parts({ runs: [run({ id: "1", lengthIn: 240, tearOffGuard: true })] }))).not.toContain("labor.guard_remove");
  });
  it("С6: a replaced downspout of 22 ft with the 10 ft step — «Снять старый водосток» 30 ft (Д1), by its own storey; the new one is still there", () => {
    const p = computeGutterParts({ runs: [run({ id: "1", lengthIn: 240, story: 2 })], corners: [], downspouts: [ds({ id: "d1", runId: "1", heightIn: 264, tearOff: true })] }).parts;
    expect(q(p, "labor.tearoff_ds.story2")).toBe("30");
    // the line says why: rounded up as the new downspout is (§2.3)
    expect(p.find((x) => x.key === "labor.tearoff_ds.story2")!.why).toMatchObject({ rule: "ds_round_up", params: { lengthIn: 264, stepFt: 10, ft: 30 } });
    expect(q(p, "labor.downspout.story2")).toBe("1");
    expect(q(p, "labor.haul")).toBe("1");
  });
  it("С6: a downspout «Только снять» on a new run — its tear-off, no parts of it, the run's outlet neither", () => {
    const p = computeGutterParts({ runs: [run({ id: "1", lengthIn: 240 })], corners: [], downspouts: [ds({ id: "d1", runId: "1", install: false })] }).parts;
    expect(q(p, "labor.tearoff_ds.story1")).toBe("10");
    expect(keys(p).filter((k) => k.startsWith("ds") || k.startsWith("outlet.") || k.startsWith("elbow."))).toEqual([]);
    expect(keys(p)).not.toContain("labor.downspout.story1");
  });
  it("С4 (spec 33 §2.15 п.7): the haul is one a job, only with a tear-off; the measurement or the company may turn it off", () => {
    expect(keys(parts({ runs: [run({ id: "1", lengthIn: 240 })] }))).not.toContain("labor.haul");
    expect(keys(parts({ runs: [run({ id: "1", lengthIn: 240, tearOff: true })], haul: false }))).not.toContain("labor.haul");
    const off = computeGutterParts({ runs: [run({ id: "1", lengthIn: 240, tearOff: true })], corners: [], downspouts: [] }, { haulLine: false }).parts;
    expect(keys(off)).not.toContain("labor.haul");
    expect(q(parts({ runs: [run({ id: "1", lengthIn: 240, tearOff: true }), run({ id: "2", lengthIn: 240, tearOff: true })] }), "labor.haul")).toBe("1");
  });
  it("С7 (spec 73): a measurement without the new fields counts as before, but for the storey of its tear-off and the guard installation", () => {
    const p = parts({ runs: [run({ id: "1", lengthIn: 480, guardsIn: 480, guardType: "micromesh" })], downspouts: [ds({ id: "d1", runId: "1" })] });
    expect(keys(p).filter((k) => k.startsWith("labor.")).sort()).toEqual(["labor.downspout.story1", "labor.fabricate", "labor.guard_install", "labor.install.story1"]);
    expect(q(p, "gutter.k.6.alu_032.white")).toBe("40");
    expect(q(p, "guardpiece.micromesh.k.6")).toBe("10");
  });
  it("a replaced downspout without its run is said once", () => {
    const { advice } = computeGutterParts({ runs: [], corners: [], downspouts: [ds({ id: "d1", runId: "x", tearOff: true })] });
    expect(advice.filter((a) => a.code === "downspout_without_run")).toHaveLength(1);
  });
});
