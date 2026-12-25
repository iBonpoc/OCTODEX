/**
 * #5146 п.А3 (founder 23.12: the bar «сворачивается очень резко… чтобы оно было плавно»; макет стр.1 §8): the buttons stay, only the
 * total shrinks — the card's top comes down by what the total gave up, the two-line total fades out, the one-line one fades in.
 * transform / opacity only, `durBase` easeOut; reduced motion — no movement. Math only; the screen — e2e 5385.
 */
import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { totalFoldFrame, totalFoldTiming } from "../src/ui/mainStepRules";

describe("unit:totalFoldFrame (#5146 А3)", () => {
  it("open: nothing moved, the two-line total alone", () => {
    expect(totalFoldFrame(0, 20)).toEqual({ shift: 0, openOpacity: 1, foldedOpacity: 0 });
  });
  it("folded: the card's top down by what the total gave up, the one line alone", () => {
    expect(totalFoldFrame(1, 20)).toEqual({ shift: 20, openOpacity: 0, foldedOpacity: 1 });
  });
  it("on the way: the shift goes evenly; the two totals are never read over each other", () => {
    expect(totalFoldFrame(0.25, 20)).toEqual({ shift: 5, openOpacity: 0.5, foldedOpacity: 0 });
    expect(totalFoldFrame(0.5, 20)).toEqual({ shift: 10, openOpacity: 0, foldedOpacity: 0 });
    expect(totalFoldFrame(0.75, 20)).toEqual({ shift: 15, openOpacity: 0, foldedOpacity: 0.5 });
  });
  it("nothing measured yet, or a one-line total not lower: no shift down below zero", () => {
    expect(totalFoldFrame(1, -4).shift).toBe(0);
  });
  it("durBase easeOut; reduced motion — at once", () => {
    expect(totalFoldTiming(false)).toEqual({ ms: motion.durBase, bezier: motion.easeOut });
    expect(totalFoldTiming(true).ms).toBe(0);
  });
});
