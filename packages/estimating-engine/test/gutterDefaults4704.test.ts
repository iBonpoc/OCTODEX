/**
 * #4704 (the founder 19.12): the engine's new DEFAULTS, version 14 — formulas unchanged (the goldens prove it with `V13_DEFAULTS`).
 *  - «На угол у нас идет пусть будет 5 заклепок»: every corner, cut, strip or ready-made, 5 rivets (was 6 / 8 / 8);
 *  - «стандартно давай будет запас… 0»: no waste on the gutter stock (was a fixed 10 ft); the company's number still adds it;
 *  - «2 окрашенных винта для крепежа хомута к даунспоту номер 8 и 2 дюбеля к стене»: a downspout strap on any wall — 2 wall screws,
 *    2 anchors and 2 #8 screws (since version 17, #5457 — one wall screw and one anchor); on a painted downspout the #8 screws are its colour (the same item as a coloured joint screw).
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_JOINTS } from "../src/gutterKits.js";
import { computeGutterParts, DEFAULT_GUTTER_RULES, GUTTER_PARTS_VERSION, type MeasuredDownspout, type MeasuredRun, type MeasurementInput, type PartQty } from "../src/gutterParts.js";

const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], ...o,
});
const line = (parts: PartQty[], key: string) => parts.find((p) => p.key === key);
const q = (parts: PartQty[], key: string) => line(parts, key)?.qty;

/** two runs of 22 ft and 20 ft meeting at an outside corner; no downspout (the rivets are the caps' and the corner's) */
const cornered = (method: "cut" | "strip" | "prefab"): MeasurementInput => ({
  runs: [
    run({ id: "1", lengthIn: 264, ends: [{ kind: "cap" }, { kind: "corner", cornerId: "c" }] }),
    run({ id: "2", lengthIn: 240, ends: [{ kind: "corner", cornerId: "c" }, { kind: "cap" }] }),
  ],
  corners: [{ id: "c", kind: "out", method, profile: "k", size: "6", material: "alu_032", color: "white", story: 1 }],
  downspouts: [],
});

describe("#4704: the defaults of version 14", () => {
  it("the parts rule is version 14 or later (15 — #5149)", () => {
    expect(Number(GUTTER_PARTS_VERSION)).toBeGreaterThanOrEqual(14);
  });

  it("(a) a cut, a strip and a ready-made corner each take 5 rivets (was 6 / 8 / 8)", () => {
    expect([DEFAULT_JOINTS.corner_cut.rivets, DEFAULT_JOINTS.corner_strip.rivets, DEFAULT_JOINTS.corner_prefab.rivets]).toEqual([5, 5, 5]);
    for (const method of ["cut", "strip", "prefab"] as const) {
      const rivets = line(computeGutterParts(cornered(method)).parts, "rivet.42.aluminum.painted.white")!;
      expect(rivets.qty).toBe("5"); // the corner 5; the end caps none (#5149, was 2 × 2)
      expect(rivets.why!.params).toMatchObject({ rivets: 5 });
    }
  });

  it("(b) no waste by default: the coil line is drawn + corners, rounded up; the company's 10 ft still adds 10 ft", () => {
    expect(DEFAULT_GUTTER_RULES.wasteFt).toBe(0);
    const coil = line(computeGutterParts(cornered("cut")).parts, "coil.k.6.alu_032.white")!;
    expect(coil.coilBreakdown).toEqual({ drawnIn: 504, cornersIn: 14, wasteIn: 0 });
    expect(coil.qty).toBe("44"); // (504 + 14) / 12 = 43.17 → 44
    const ten = line(computeGutterParts(cornered("cut"), { wasteFt: 10 }).parts, "coil.k.6.alu_032.white")!;
    expect(ten.coilBreakdown).toEqual({ drawnIn: 504, cornersIn: 14, wasteIn: 120 });
    expect(ten.qty).toBe("54"); // (504 + 14 + 120) / 12 = 53.17 → 54
    // a ready-made corner takes no allowance: exactly the drawn length
    expect(q(computeGutterParts(cornered("prefab")).parts, "coil.k.6.alu_032.white")).toBe("42");
  });

  describe("(c) a rect downspout on a wood wall (ds_strap): per strap a wood screw + an anchor (#5457: were 2 and 2) + 2 #8 screws, a joint of the downspout as an elbow is (#5445)", () => {
    const one = (d: Partial<MeasuredDownspout> = {}) =>
      computeGutterParts({ runs: [run({ id: "1", lengthIn: 480 })], corners: [], downspouts: [ds({ id: "d", runId: "1", wall: "wood", ...d })] }, { dsJoin: "screw", joinColored: true }).parts;

    it("a painted (white) downspout: 2 straps, 2 wood screws, 2 anchors, #8 screws of its colour", () => {
      const parts = one();
      expect(q(parts, "ds_strap_made.aluminum.rect.3x4")).toBe("2");
      expect(q(parts, "screw.10x15")).toBe("2");
      expect(q(parts, "anchor.masonry")).toBe("2");
      const s8 = line(parts, "screw.8x05.white")!;
      expect(s8.qty).toBe("12"); // 3 elbows + the extension + 2 straps, 2 each
      expect(s8.attrs).toMatchObject({ part: "screw", screw: "8x0.5", finish: "painted", color: "white" });
      expect(s8.why).toMatchObject({ rule: "ds_joint_screws", params: { joints: 6, perJoint: 2, screws: 12, elbows: 3, bottoms: 1, straps: 2 } });
      expect(line(parts, "screw.8x05")).toBeUndefined();
    });

    it("a mill downspout: the #8 screws are the plain «screw.8x05», no colour", () => {
      const parts = one({ color: undefined, finish: "mill" });
      expect(q(parts, "anchor.masonry")).toBe("2");
      const s8 = line(parts, "screw.8x05")!;
      expect(s8.qty).toBe("12"); // 3 elbows + the extension + 2 straps, 2 each
      expect(s8.attrs.color).toBeUndefined();
      expect(s8.attrs.finish).toBeUndefined();
      expect(parts.some((p) => p.key.startsWith("screw.8x05."))).toBe(false);
    });

    it("a coil strap on a wood wall takes its 2 anchors a strap too", () => {
      const parts = one({ wall: "coil_strap" });
      expect(q(parts, "flat_coil")).toBe("3");
      expect(q(parts, "anchor.masonry")).toBe("4");
      expect(q(parts, "screw.8x05.white")).toBe("12");
    });
  });

  it("(d) a painted downspout's strap screws and its coloured joint screws are ONE line", () => {
    const i: MeasurementInput = { runs: [run({ id: "1", lengthIn: 480 })], corners: [], downspouts: [ds({ id: "d", runId: "1" })] };
    const parts = computeGutterParts(i, { dsJoin: "screw", joinColored: true }).parts;
    const white = parts.filter((p) => p.attrs.part === "screw" && p.attrs.screw === "8x0.5");
    expect(white.map((p) => p.key)).toEqual(["screw.8x05.white"]);
    const s = white[0]!;
    expect(s.qty).toBe("12"); // 3 elbows, the extension and 2 straps, 2 each (#5445: one stick has no joint of its own; was 14)
    expect(s.attrs).toMatchObject({ finish: "painted", color: "white" });
    const reasons = [s.why!, ...(s.why!.also ?? [])];
    expect(reasons.map((w) => w.rule)).toEqual(["ds_joint_screws"]);
    expect(reasons.reduce((n, w) => n + Number(w.params.screws ?? 0), 0)).toBe(12);
  });
  it("(d2) review №2: the merged line's use is the joints' (`joinInEstimate`) whichever came first — the downspout's or the gutter's joints", () => {
    const i: MeasurementInput = { runs: [run({ id: "1", lengthIn: 480 })], corners: [], downspouts: [ds({ id: "d", runId: "1" })] };
    const line = (o: Parameters<typeof computeGutterParts>[1]) =>
      computeGutterParts(i, o).parts.find((p) => p.key === "screw.8x05.white")!;
    // the wall kit first, then the downspout's joints
    expect(line({ dsJoin: "screw", joinColored: true, joinInEstimate: true }).use).toBe("both");
    expect(line({ dsJoin: "screw", joinColored: true, joinInEstimate: false }).use).toBe("purchase");
    // the gutter's joints first (a screwed painted gutter), then the wall kit
    expect(line({ gutterJoin: "screw", joinColored: true, joinInEstimate: true }).use).toBe("both");
    expect(line({ gutterJoin: "screw", joinColored: true, joinInEstimate: false }).use).toBe("purchase");
    // on rivets the strap is on rivets too (#5445): no #8 screw is left
    expect(line({ joinInEstimate: true })).toBeUndefined();
  });
});
