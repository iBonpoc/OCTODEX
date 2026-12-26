/**
 * #5149 — the founder's numbers of 16.11 (docs/specs/33-gutters-consumption.md §2.14 п.1, 2, 5, 8; §2.15 п.13), version 15: an end cap goes
 * on with a clip (no fasteners), an outlet 2, a section joint none (its screws are in the kit), a corner 5 and ONE sealant point, 20 points a
 * tube, a downspout bent on site one point. #4622 — an old Rain Chain's tear-off.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, GUTTER_PARTS_VERSION, RULES_BEFORE_18, type MeasuredChain, type MeasuredCorner, type MeasuredDownspout, type MeasuredRun, type MeasurementInput, type PartQty } from "../src/gutterParts.js";

const run = (o: Partial<MeasuredRun> & { id: string }): MeasuredRun => ({
  profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden", lengthIn: 240,
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string }): MeasuredDownspout => ({
  runId: "1", shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "none" } as unknown as MeasuredDownspout["bottom"], elbows: [], ...o,
});
const job = (o: Partial<MeasurementInput> = {}): MeasurementInput => ({ runs: [run({ id: "1" })], corners: [], downspouts: [], ...o });
const find = (parts: PartQty[], key: string) => parts.find((p) => p.key === key);
const q = (parts: PartQty[], key: string) => find(parts, key)?.qty;
const RIVET = "rivet.42.aluminum.painted.white";
/** the sealant points behind the tubes */
const points = (parts: PartQty[]) => find(parts, "sealant")?.why?.params.points;
const cornered = (n: number, method: MeasuredCorner["method"]): MeasurementInput => ({
  runs: Array.from({ length: n + 1 }, (_, i) => run({ id: `${i}`, ends: [i ? { kind: "corner", cornerId: `c${i}` } : { kind: "join" }, i < n ? { kind: "corner", cornerId: `c${i + 1}` } : { kind: "join" }] as MeasuredRun["ends"] })),
  corners: Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, kind: "out" as const, method, profile: "k" as const, size: "6", material: "alu_032", color: "white", story: 1 })),
  downspouts: [],
});

describe("#5149: fasteners and sealant by joint", () => {
  it("version 18", () => expect(GUTTER_PARTS_VERSION).toBe("18"));
  it("2 end caps → no fasteners, 2 points; with screws on the joints — none too, no line of 0", () => {
    const a = computeGutterParts(job()).parts;
    expect([q(a, RIVET), points(a), q(a, "sealant")]).toEqual([undefined, 2, "1"]);
    const b = computeGutterParts(job(), { gutterJoin: "screw", dsJoin: "screw" }).parts;
    expect(b.some((p) => p.attrs.part === "screw" && p.attrs.screw === "8x0.5")).toBe(false);
  });
  it("an outlet → 2 fasteners, 1 point", () => {
    const p = computeGutterParts(job({ downspouts: [ds({ id: "d", outletOnly: true })] })).parts;
    expect([q(p, RIVET), points(p)]).toEqual(["2", 3]); // 2 caps + the outlet
  });
  it("a corner — cut, strip or ready-made → 5 fasteners, 2 points (#5445; was 1)", () => {
    for (const m of ["cut", "strip", "prefab"] as const) {
      const p = computeGutterParts(cornered(1, m)).parts;
      expect([q(p, RIVET), points(p)], m).toEqual(["5", 2]);
    }
  });
  it("20 points — one tube, 22 — two", () => {
    expect(q(computeGutterParts(cornered(10, "prefab")).parts, "sealant")).toBe("1");
    expect(q(computeGutterParts(cornered(11, "prefab")).parts, "sealant")).toBe("2");
  });
  it("section joints: no fasteners (they come with the slip joint), 1 point each (#5445; was 2)", () => {
    const p = computeGutterParts(job({ runs: [run({ id: "1", lengthIn: 300 })] }), { seamless: false }).parts;
    expect([q(p, "slipjoint.k.6.alu_032.white"), q(p, RIVET), points(p)]).toEqual(["2", undefined, 4]); // 2 caps + 2 joints
  });
  it("a plain downspout bent on site → 1 point more, said in the reason; a ready-made or a corrugated one — none", () => {
    const of = (o: Partial<MeasuredDownspout>) => computeGutterParts(job({ downspouts: [ds({ id: "d", ...o })] })).parts;
    const bent = of({ dsStyle: "plain", elbows: undefined });
    expect(q(bent, "labor.bend")).toBe("3");
    expect(points(bent)).toBe(4); // 2 caps + the outlet + the bent downspout
    expect(find(bent, "sealant")!.why!.params).toMatchObject({ bentDownspouts: 1, perBentDownspout: 1 });
    expect(points(of({ dsStyle: "plain", elbowBend: "ready" }))).toBe(3);
    expect(points(of({ dsStyle: "corrugated", elbows: undefined }))).toBe(3);
  });
  it("a copper downspout bent on site takes no sealant (a soldered metal)", () => {
    const c = { material: "copper", color: undefined } as const;
    const p = computeGutterParts(job({ runs: [run({ id: "1", ...c })], downspouts: [ds({ id: "d", ...c, dsStyle: "plain", elbows: undefined })] })).parts;
    expect(q(p, "labor.bend")).toBe("3");
    expect(p.some((x) => x.attrs.part === "sealant")).toBe(false);
  });
  it("a copper corner is soldered at one point too (§2.15 п.14; was 2)", () => {
    const j = cornered(4, "cut");
    const copper = <T extends object>(x: T) => ({ ...x, material: "copper", color: undefined });
    const p = computeGutterParts({ ...j, runs: j.runs.map(copper), corners: j.corners.map(copper) }).parts;
    expect(q(p, "labor.solder")).toBe("4");
  });
  it("a company's own numbers stay as it saved them", () => {
    const own = { joints: { endcap: { rivets: 2 }, outlet: { rivets: 4 }, section: { rivets: 4 }, corner_prefab: { sealant: 2 } }, jointsPerSealantTube: 8 };
    expect(q(computeGutterParts(job({ downspouts: [ds({ id: "d", outletOnly: true })] }), own).parts, RIVET)).toBe("8");
    expect(q(computeGutterParts(cornered(5, "prefab"), own).parts, "sealant")).toBe("2"); // 10 points
  });
});

describe("#4622: an old Rain Chain comes off: by the foot, versions 15–17", () => {
  const chain = (o: Partial<MeasuredChain> = {}): MeasuredChain => ({ id: "c", runId: "1", story: 2, ...o });
  const of = (c: MeasuredChain, o: Partial<MeasurementInput> = {}) => computeGutterParts(job({ chains: [c], ...o }), RULES_BEFORE_18);
  const chainKeys = (parts: PartQty[]) => parts.filter((p) => p.key.startsWith("rainchain")).map((p) => p.key);
  it("«Только снять»: no chain, no adapter; 20 ft of the tear-off work of storey 2 and the haul", () => {
    const { parts } = of(chain({ install: false }));
    expect(chainKeys(parts)).toEqual([]);
    expect([q(parts, "labor.tearoff_ds.story2"), q(parts, "labor.haul")]).toEqual(["20", "1"]);
  });
  it("«Замена»: the new chain and the old one's tear-off; its own length, up to 10 ft as a downspout's", () => {
    const { parts } = of(chain({ tearOff: true, story: 1, lengthIn: 100 }));
    expect(chainKeys(parts).length).toBe(2);
    expect(q(parts, "labor.tearoff_ds.story1")).toBe("10");
  });
  it("a new chain — no tear-off, as before; a chain of a removed gutter comes off with it", () => {
    expect(of(chain()).parts.some((p) => p.attrs.work === "tearoff_ds" || p.attrs.work === "haul")).toBe(false);
    const { parts } = of(chain(), { runs: [run({ id: "1", install: false })] });
    expect(chainKeys(parts)).toEqual([]);
    expect([q(parts, "labor.tearoff_ds.story2"), q(parts, "labor.haul")]).toEqual(["20", "1"]);
  });
  it("a broken storey is the first, said; a chain with no gutter — nothing, no haul either", () => {
    for (const story of [-3, 0, NaN, "abc"] as number[]) {
      const { parts, advice } = of(chain({ install: false, story }));
      expect(q(parts, "labor.tearoff_ds.story1"), String(story)).toBe("10");
      expect(advice).toContainEqual({ code: "input_fixed", id: "c", field: "story" });
    }
    const broken = computeGutterParts(job({ runs: [run({ id: "1", story: -3 })], downspouts: [ds({ id: "d", install: false })] }), RULES_BEFORE_18);
    expect(q(broken.parts, "labor.tearoff_ds.story1")).toBe("10");
    expect(of(chain({ install: false, runId: "gone" })).parts.some((p) => p.kind === "labor" && !["install", "fabricate"].includes(p.attrs.work!))).toBe(false);
  });
  it("no work line for putting a chain up (no price for it yet — the orchestrator's decision 23.12)", () => {
    const { parts } = of(chain());
    expect(parts.filter((p) => p.kind === "labor").map((p) => p.attrs.work)).toEqual(["fabricate", "install"]);
  });
});
