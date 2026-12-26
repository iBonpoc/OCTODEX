/**
 * #5445, #5457 (the founder 25–26.12), version 17: what a downspout, a strap, a corner and a colour take. A document of an older version keeps
 * its own (`RULES_BEFORE_17`; the app's golden `gutterV16AsMain5457.test.ts` proves it on whole estimates and orders).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, fieldBendOf, resolveGutterRules, RULES_BEFORE_17, type GutterRulesOverride, type MeasuredDownspout, type MeasuredRun, type PartQty } from "../src/gutterParts.js";

const run = (o: Partial<MeasuredRun> = {}): MeasuredRun => ({ id: "1", profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden", lengthIn: 480, ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o });
const ds = (o: Partial<MeasuredDownspout> = {}): MeasuredDownspout => ({ id: "d", runId: "1", shape: "rect", size: "2x3", dsStyle: "corrugated", material: "aluminum", color: "white", bottom: { kind: "none" }, ...o });
const parts = (d: Partial<MeasuredDownspout>[], over?: GutterRulesOverride, r: Partial<MeasuredRun> = {}) => computeGutterParts({ runs: [run(r)], corners: [], downspouts: d.map((x, i) => ds({ id: `d${i}`, ...x })) }, over).parts;
const fittings = (ps: PartQty[]) => Object.fromEntries(ps.filter((p) => ["elbow", "offset", "drain", "drain_adapter"].includes(p.attrs.part ?? "")).map((p) => [`${p.attrs.part} ${p.attrs.style ?? p.attrs.lengthIn ?? ""}`.trim(), p.qty]));
const drain = { kind: "drain" as const, lengthIn: 48 };
const round = { shape: "round" as const, size: "3", dsStyle: "plain" as const };

describe("#5457: a downspout into a drain", () => {
  it("corrugated and round: 2 elbows, 1 offset of 1″ and the adapter; no feet of the drain", () => {
    expect(fittings(parts([{ bottom: drain }]))).toEqual({ "elbow A": "2", "offset 1": "1", drain_adapter: "1" });
    expect(fittings(parts([{ ...round, bottom: drain }]))).toEqual({ "elbow 75": "2", "offset 1": "1", drain_adapter: "1" });
  });
  it("smooth: the same by bends — 2 and the offset's 2", () => {
    const ps = parts([{ dsStyle: "plain", bottom: drain }]);
    expect(fittings(ps)).toEqual({ drain_adapter: "1" });
    expect(ps.find((p) => p.key === "labor.bend")!.qty).toBe("4");
    expect(fieldBendOf(ds({ dsStyle: "plain", bottom: drain }))).toMatchObject({ bends: 4, offsetIn: 1, addedIn: 25 });
  });
  it("the offset of the person: another size, or none — a 0 never turns into the default", () => {
    for (const lengthIn of [2, 4]) expect(fittings(parts([{ bottom: drain, offsets: [{ lengthIn, qty: 1 }] }]))).toEqual({ "elbow A": "2", [`offset ${lengthIn}`]: "1", drain_adapter: "1" });
    for (const offsets of [[], [{ lengthIn: 1, qty: 0 }]]) {
      expect(fittings(parts([{ bottom: drain, offsets }]))).toEqual({ "elbow A": "2", drain_adapter: "1" });
      expect(parts([{ dsStyle: "plain", bottom: drain, offsets }]).find((p) => p.key === "labor.bend")!.qty).toBe("2");
    }
  });
  it("the person's elbows win; no drain — 3 elbows and no offset", () => {
    expect(fittings(parts([{ bottom: drain, elbows: [{ style: "B", qty: 1 }] }]))).toEqual({ "elbow B": "1", "offset 1": "1", drain_adapter: "1" });
    expect(fittings(parts([{}]))).toEqual({ "elbow A": "3" });
    expect(fittings(parts([round]))).toEqual({ "elbow 75": "3" });
  });
  it("before version 17: 3 elbows, no offset, the drain by the foot", () => {
    expect(fittings(parts([{ bottom: drain }], RULES_BEFORE_17))).toEqual({ "elbow A": "3", drain: "4", drain_adapter: "1" });
  });
});

describe("#5445 (the founder 25.12: «на каждое соединение будем считать»): the screws of a downspout", () => {
  const S: GutterRulesOverride = { dsJoin: "screw", gutterJoin: "screw", joinColored: true, joinInEstimate: true, dsScrewsPerDs: 20 };
  const s8 = (d: Partial<MeasuredDownspout>, over: GutterRulesOverride = {}, r: Partial<MeasuredRun> = {}) => {
    const p = parts([d], { ...S, ...over }, r).find((x) => x.attrs.part === "screw" && x.attrs.screw === "8x0.5");
    return [p?.qty, [p?.why, ...(p?.why?.also ?? [])].find((w) => w?.rule === "ds_joint_screws")?.params];
  };
  it("2 an outlet, an elbow, an offset, a strap and where two sticks meet — whatever the old «20 a downspout» says", () => {
    expect(s8({})).toEqual(["12", { joints: 5, perJoint: 2, screws: 10, elbows: 3, straps: 2 }]);
    expect(s8({}, {}, { story: 2 })).toEqual(["18", { joints: 8, perJoint: 2, screws: 16, elbows: 3, straps: 4, sticks: 1 }]);
    expect(s8({ bottom: drain })).toEqual(["14", { joints: 6, perJoint: 2, screws: 12, elbows: 2, offsets: 1, bottoms: 1, straps: 2 }]);
    expect(s8(round)[0]).toBe("12");
  });
  it("bent on site: no elbow, no joint — the outlet and the straps", () => {
    expect(s8({ dsStyle: "plain" })).toEqual(["6", { joints: 2, perJoint: 2, screws: 4, straps: 2 }]);
  });
  it("a strap that takes no screw into the downspout takes none; the company's own number of a joint acts on every one", () => {
    expect(s8({ wall: "brick_hook" })[0]).toBe("8");
    expect(s8({}, { joints: { ds: { rivets: 3 } } })[0]).toBe("17");
  });
  it("rivets are counted the same", () => {
    const ps = parts([{}], { joinColored: true });
    expect(ps.find((p) => p.attrs.part === "rivet")!.qty).toBe("12");
    expect(ps.some((p) => p.attrs.screw === "8x0.5")).toBe(false);
  });
  it("copper is soldered by its pieces as before, a strap is not soldered", () => {
    const copper = { material: "copper", color: undefined };
    // 2 caps + the outlet + the stick and the 3 elbows
    for (const over of [undefined, RULES_BEFORE_17]) expect(parts([copper], over, copper).find((p) => p.key === "labor.solder")!.qty).toBe("7");
  });
});

describe("#5445: an extension", () => {
  const ext = { kind: "extension" as const, lengthIn: 48 };
  it("no elbow or bend of its own; the piece is the client's, its length is in the sticks; its kind is the downspout's", () => {
    for (const dsStyle of ["corrugated", "plain"] as const) {
      const a = parts([{ dsStyle }]), b = parts([{ dsStyle, bottom: ext }]);
      expect(fittings(b)).toEqual(fittings(a));
      expect(b.find((p) => p.key === "labor.bend")?.qty).toBe(a.find((p) => p.key === "labor.bend")?.qty);
      const e = b.find((p) => p.attrs.part === "extension")!;
      expect([e.qty, e.unit, e.use, e.orderAttrs]).toEqual(["1", "ea", "estimate", { dsStyle }]);
      expect(e.attrs.dsStyle, "the kind never picks the price").toBeUndefined();
      expect([a, b].map((ps) => ps.find((p) => p.key.startsWith("dsstick."))!.qty)).toEqual(["1", "2"]);
    }
  });
  it("two kinds are two parts of one price", () => {
    const e = parts([{ bottom: ext }, { dsStyle: "plain", bottom: ext }]).filter((p) => p.attrs.part === "extension");
    expect(e.map((p) => [p.qty, p.orderAttrs!.dsStyle])).toEqual([["1", "corrugated"], ["1", "plain"]]);
    expect(e[0]!.attrs).toEqual(e[1]!.attrs);
  });
});

describe("#5445: paint, sealant, solder", () => {
  const paint = (ps: PartQty[]) => ps.filter((p) => p.attrs.part === "touch_up_paint").map((p) => [p.attrs.color, p.qty]);
  it("a can for every colour of the job, the gutter's and the downspout's; a mill one takes none; switched off — none", () => {
    expect(paint(parts([{}]))).toEqual([["white", "1"]]);
    expect(paint(parts([{ color: "black" }, { color: "black" }]))).toEqual([["black", "1"], ["white", "1"]]);
    expect(paint(parts([{ color: undefined }], undefined, { color: undefined }))).toEqual([]);
    expect(paint(parts([{ color: "black" }], { touchUpPaint: false }))).toEqual([]);
    expect(paint(parts([{ color: "black" }], RULES_BEFORE_17))).toEqual([]);
  });
  it("the soldering of a corner and of a section is as before: 1 and 2 points; a number a company set drives both", () => {
    const r = resolveGutterRules();
    expect([r.joints.corner_cut, r.joints.section].map((j) => [j.sealant, j.solder])).toEqual([[2, 1], [1, 2]]);
    const copper = { material: "copper", color: undefined };
    const solder = (over?: GutterRulesOverride) => parts([], { seamless: false, ...over }, copper).find((p) => p.key === "labor.solder")!.qty;
    expect(solder()).toBe("8"); // 2 caps + 3 joints × 2
    expect(solder({ ...RULES_BEFORE_17, seamless: false })).toBe("8");
  });
});

describe("#5457: «Gutter fabrication on site»", () => {
  const fab = (over?: GutterRulesOverride, r?: Partial<MeasuredRun>) => parts([], over, r).find((p) => p.key === "labor.fabricate");
  it("the feet of the gutter from the coil; sections, switched off, only taken down, an older version — none", () => {
    expect(fab()).toMatchObject({ qty: "40", unit: "ft", kind: "labor", use: "estimate", attrs: { work: "fabricate" } });
    expect(fab({ seamless: false })).toBeUndefined();
    expect(fab({ fabricationLine: false })).toBeUndefined();
    expect(fab(undefined, { install: false })).toBeUndefined();
    expect(fab(RULES_BEFORE_17)).toBeUndefined();
  });
});
