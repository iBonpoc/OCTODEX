/** #5132: how a menu opens (DS А2, §14.2) — from 820 it grows from `menuScale` out of the element it belongs to; the phone and reduced motion keep the dissolve. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { menuGrows, menuOrigin, menuScaleAt } from "../src/ui/menuEnter";

describe("unit:menuEnter — the menu's way in", () => {
  it("scales from `menuScale` to 1", () => {
    expect(menuScaleAt(0)).toBe(motion.menuScale);
    expect(menuScaleAt(1)).toBe(1);
  });
  it("only from 820 and only without reduced motion (the phone does not change)", () => {
    expect(menuGrows(true, false)).toBe(true);
    expect(menuGrows(false, false)).toBe(false);
    expect(menuGrows(true, true)).toBe(false);
  });
  it("grows out of its element: the side and the edge that are by it", () => {
    expect(menuOrigin({ rightAligned: false, anchorMid: 120, menuMid: 220, above: false })).toBe("left top");
    expect(menuOrigin({ rightAligned: false, anchorMid: 1240, menuMid: 1140, above: false })).toBe("right top");
    expect(menuOrigin({ rightAligned: true, anchorMid: 600, menuMid: 700, above: true })).toBe("right bottom");
  });
  it("the Menu uses it", () => {
    const s = fs.readFileSync(path.join(__dirname, "..", "src", "ui", "overlays.tsx"), "utf8");
    expect(s).toMatch(/menuGrows\(wide, reduce\)/);
    expect(s).toMatch(/menuScaleAt\(grow\.value\)/);
  });
});
