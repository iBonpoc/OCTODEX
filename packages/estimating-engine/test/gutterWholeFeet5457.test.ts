/** #5457 (the founder 26.12): feet are bought whole — the coil is rounded up once, after the corners and the trimming are added; an older document as it was. */
import { describe, expect, it } from "vitest";
import { computeGutterParts, RULES_BEFORE_18, wholeFt, type MeasuredRun } from "../src/gutterParts.js";

const run = (id: string, lengthIn: number, o: Partial<MeasuredRun> = {}): MeasuredRun => ({
  id, lengthIn, profile: "k", size: "5", material: "alu_027", color: "white", story: 1, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const coil = (runs: MeasuredRun[], over = {}) => computeGutterParts({ runs, corners: [], downspouts: [] }, over).parts.filter((p) => p.key.startsWith("coil.")).map((p) => p.qty);

describe("#5457: whole feet", () => {
  it("wholeFt: up; a whole number stays; what is left of adding fractions is no foot; 1/16″ is", () => {
    expect([1000 / 12, 80, 80.0001, 79.9999, 80 + 1 / 192, 1 / 3, 0].map((x) => wholeFt(x).toString())).toEqual(["84", "80", "80", "80", "81", "1", "0"]);
    expect(wholeFt("26.6667").add(0).toString()).toBe("27");
  });
  it("the coil: 83′ 4″ + 3′ of trimming = 86′ 4″ → 87, not 84 + 3 rounded apart; without the trimming 84; 80 → 83", () => {
    expect(coil([run("a", 1000)], { wasteFt: 3 })).toEqual(["87"]);
    expect(coil([run("a", 1000)], { wasteFt: 0 })).toEqual(["84"]);
    expect(coil([run("a", 320), run("b", 320), run("c", 320)], { wasteFt: 3 })).toEqual(["83"]);
  });
  it("two colours — two coils, each rounded once; the parts of the drawing keep their inches", () => {
    expect(coil([run("a", 484), run("b", 520, { color: "brown" })], { wasteFt: 0 }).sort()).toEqual(["41", "44"]);
    const p = computeGutterParts({ runs: [run("a", 1000)], corners: [], downspouts: [] }).parts.find((x) => x.attrs.work === "install")!;
    expect(Number(p.qty)).toBeCloseTo(83.3333, 3);
  });
});
