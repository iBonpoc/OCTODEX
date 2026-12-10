/**
 * #1974, #2664 (debts of the drawing screen, #3995): the downspout window, the word over its mark on the canvas and the work drawing
 * say the company's own defaults of the fittings — its bends on site, its round elbow and offset — as the estimate counts them
 * (`resolveGutterRules(toRulesOverride(settings))`), not the engine's. A company with no own settings sees the engine's, as before.
 */
import { describe, expect, it } from "vitest";
import { resolveGutterRules } from "@octo/estimating-engine";
import { dsCode, elbowCounts, boughtElbowPatch } from "../src/modules/gutters/canvas/attrs";
import { offsetRow, offsetsPatch, roundElbow, roundElbowPatch } from "../src/modules/gutters/canvas/fittingRows";

const company = resolveGutterRules({ fieldBends: 2, defaultElbowsRound: [{ style: "90", qty: 2 }], defaultOffsetsRound: [{ lengthIn: 4, qty: 1 }] });
const plain = { shape: "rect", dsStyle: "plain" } as const;
const round = { shape: "round", dsStyle: "plain" } as const;

describe("the company's own defaults of the fittings (#1974, #2664)", () => {
  it("a plain one bent on site: the company's 2 bends — the mark «AA», not the engine's «AAA»", () => {
    expect(elbowCounts(plain, company).A).toBe(2);
    expect(dsCode(plain, company)).toBe("AA");
    expect(dsCode(plain)).toBe("AAA"); // no own settings: the engine's 3, as before
  });
  it("a round one: the company's elbow (2 × 90°) and offset (1 × 4″) in the window's rows and in the mark", () => {
    expect(roundElbow(round, company)).toEqual({ style: "90", qty: 2 });
    expect(offsetRow(round, "A", company)).toEqual({ lengthIn: 4, qty: 1 });
    expect(dsCode(round, company)).toBe("90°²O⁴");
  });
  it("the first «+» in the window writes from the company's default, not the engine's (#2664)", () => {
    expect(roundElbowPatch(round, { qty: 3 }, company)).toEqual({ elbows: [{ style: "90", qty: 3 }] });
    expect(offsetsPatch(round, "A", { qty: 2 }, company)).toEqual({ offsets: [{ lengthIn: 4, qty: 2 }] });
  });
  it("a bought elbow on a plain one makes it ready-made: the company's bends are not bought", () => {
    expect(boughtElbowPatch(plain, "A", 1, company)).toEqual({ elbows: [{ style: "A", qty: 1 }], elbowBend: "ready" });
  });
  it("the canvas and the window are given the company's rules (DrawScreen → buildScene, DsAttrsView → rows)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const draw = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
    const panel = readFileSync(join(__dirname, "../src/modules/gutters/draw/AttrPanel.tsx"), "utf8");
    const scene = readFileSync(join(__dirname, "../src/modules/gutters/canvas/scene.ts"), "utf8");
    expect(draw).toMatch(/elbowRules = useMemo\(\(\) => resolveGutterRules\(rules\.over\)/);
    expect(draw).toMatch(/buildScene\(drawing, \{[^}]*elbowRules,/);
    expect(scene).toMatch(/dsCode\(dsById\.get\(s\.id\)!, o\.elbowRules\)/);
    expect(panel).toMatch(/<Elbows ds=\{ds\} onAttrs=\{onAttrs\} rules=\{elbowRules\} \/>/);
    expect(panel).toMatch(/<Offsets ds=\{ds\} onAttrs=\{onAttrs\} rules=\{elbowRules\} \/>/);
  });
});
