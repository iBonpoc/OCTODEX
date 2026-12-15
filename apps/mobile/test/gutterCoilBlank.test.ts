/**
 * #4406 (rule 33, DS §13.2): a coil of a profile × size with no blank width is said on the measurement, never a guessed number (#4411).
 * The rule of the warning: which pairs, the stored widths, the typed width; the settings reach the engine.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { blankMissing, blankOf, pairsText, readBlank, readBlanks } from "@/modules/gutters/coilBlank";
import { readRules, toRulesOverride } from "@/modules/gutters/settings";

const run = (id: string, profile: string, size: string) => ({
  id, lengthIn: 240, story: 1, profile, size, material: "aluminum", color: "white", hanger: "hidden", ends: [{ kind: "cap" as const }, { kind: "cap" as const }],
});
const calc = (runs: ReturnType<typeof run>[], settings: unknown = {}) =>
  computeGutterParts({ runs: runs as never, corners: [], downspouts: [] }, toRulesOverride(settings));

describe("unit:gutterCoilBlank — no blank width is said, not guessed (#4406)", () => {
  it("K 4″ and half round 6″ without a width: both pairs, once each, in the engine's order", () => {
    const r = calc([run("1", "k", "4"), run("2", "k", "4"), run("3", "half_round", "6"), run("4", "k", "6")]);
    expect(blankMissing(r.advice)).toEqual([{ profile: "k", size: "4" }, { profile: "half_round", size: "6" }]);
    expect(pairsText(blankMissing(r.advice), (p) => ({ k: "K-Style", half_round: "Half Round" })[p] ?? p)).toBe("K-Style 4″, Half Round 6″");
  });
  it("K 5″ and 6″ have the engine's width — no warning", () => {
    expect(blankMissing(calc([run("1", "k", "5"), run("2", "k", "6")]).advice)).toEqual([]);
  });
  it("the company's width in the settings reaches the engine: the warning goes, the coil line carries it", () => {
    const r = calc([run("1", "k", "4")], { rules: { coilBlankIn: { "k.4": "9.5" } } });
    expect(blankMissing(r.advice)).toEqual([]);
    expect(r.parts.find((p) => p.key.startsWith("coil."))!.attrs.blankIn).toBe("9.5");
  });
  it("sections, not a coil — no width needed, no warning", () => {
    expect(blankMissing(calc([run("1", "k", "4")], { rules: { seamless: false } }).advice)).toEqual([]);
  });
  it("a typed width: inches as a positive decimal (a comma too); anything else is not a width", () => {
    expect(readBlank("11.875")).toBe("11.875");
    expect(readBlank(" 11,875 ")).toBe("11.875");
    expect(readBlank("15")).toBe("15");
    for (const bad of ["", "0", "-1", "abc", "11 7/8", "1e3", "100"]) expect(readBlank(bad)).toBeNull();
  });
  it("stored widths: broken ones are no width; the engine's own K 5″ / 6″ stand unless written", () => {
    expect(readBlanks({ "k.4": "9.5", "k.8": "abc", "bad key": "3", "half_round.6": 7 })).toEqual({ "k.4": "9.5" });
    expect(readRules({ rules: { coilBlankIn: { "k.4": "9.5" } } }).coilBlankIn).toEqual({ "k.4": "9.5" });
    expect(blankOf({}, { profile: "k", size: "5" })).toBe("11.875");
    expect(blankOf({ "k.5": "12" }, { profile: "k", size: "5" })).toBe("12");
    expect(blankOf({}, { profile: "k", size: "4" })).toBeUndefined();
  });
});
