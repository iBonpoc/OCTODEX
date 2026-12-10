import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { panelTopInWindow } from "../src/ui/sheetPanelTop";

const sheet = readFileSync(join(__dirname, "..", "src", "ui", "overlays.tsx"), "utf8");

/** #1989: a screen under a sheet learns where the panel's top stands (a drawing keeps what is picked above the window) */
describe("Sheet onPanelTop (#1989)", () => {
  it("the panel's top in the window: its layout y, plus the layer's top when the keyboard moved the layer (web)", () => {
    expect(panelTopInWindow(101, null)).toBe(101);
    expect(panelTopInWindow(101, undefined)).toBe(101);
    expect(panelTopInWindow(40, { top: 60 })).toBe(100);
  });
  it("the panel says it on every layout of its own (not on a transform of the slide-in or the drag)", () => {
    expect(sheet).toMatch(/onPanelTop\?: \(y: number\) => void;/);
    expect(sheet).toMatch(/testID="sheet-panel"\s*onLayout=\{\(e\) => \{\s*sheetH\.value = e\.nativeEvent\.layout\.height;\s*onPanelTop\?\.\(panelTopInWindow\(e\.nativeEvent\.layout\.y, kb\)\);/);
  });
});
