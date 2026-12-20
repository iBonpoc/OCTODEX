import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { tipShows } from "../src/ui/tooltipRules";

const off = { hovered: false, focusedByKey: false, touched: false };

describe("Tooltip rules (DS Б6, Н-51; #4864)", () => {
  it("the delay is the token: 500 ms", () => {
    expect(motion.tipDelayMs).toBe(500);
  });
  it("a mouse hover or a key focus shows it on a tablet and a desktop", () => {
    for (const d of ["tablet", "desktop"] as const) {
      expect(tipShows(d, off)).toBe(false);
      expect(tipShows(d, { ...off, hovered: true })).toBe(true);
      expect(tipShows(d, { ...off, focusedByKey: true })).toBe(true);
    }
  });
  it("a phone shows none by hover or focus", () => {
    expect(tipShows("phone", { ...off, hovered: true })).toBe(false);
    expect(tipShows("phone", { ...off, focusedByKey: true })).toBe(false);
  });
  it("a long press (the touch way) shows it everywhere", () => {
    for (const d of ["phone", "tablet", "desktop"] as const) expect(tipShows(d, { ...off, touched: true })).toBe(true);
  });
});
