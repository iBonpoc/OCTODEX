/**
 * #3895 (#3830 п.10): on the canvas a toast takes the summary chips' row — the lane is the bottom column less the chips' block and its gap.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toastLane } from "../src/modules/gutters/draw/toastLane";

describe("the toast on the canvas stands where the chips stand", () => {
  it("the column less the chips and the gap: right over the toolbar", () => {
    expect(toastLane(160, 92, 8)).toBe(60);
  });
  it("no chips — the lane stays the whole column", () => {
    expect(toastLane(60, 0, 8)).toBe(60);
  });
  it("never below the bottom", () => {
    expect(toastLane(20, 92, 8)).toBe(0);
  });
  it("the canvas reads the shared «a toast is on» (ui/overlays), hides the chips without moving them (opacity, their place kept)", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
    expect(src).toMatch(/useToastShown\(\)/);
    expect(src).toMatch(/chipsAside \? \{ opacity: 0 \} : null/);
    const ui = readFileSync(join(__dirname, "../src/ui/overlays.tsx"), "utf8");
    expect(ui).toMatch(/export function useToastShown\(\): boolean/);
  });
});
