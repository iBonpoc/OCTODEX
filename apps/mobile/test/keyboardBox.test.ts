import { describe, expect, it } from "vitest";
import { keyboardBox, keyboardHeight } from "../src/ui/keyboardRule";

/** #3847: the part of the window a phone browser's keyboard leaves — the sheet stands in it (rule 27 (а): the math, not the browser). */
const vv = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });
describe("keyboardBox", () => {
  it("no keyboard: null (the sheet stands on the window's bottom)", () => {
    expect(keyboardBox(844, vv(844))).toBeNull();
  });
  it("the browser's own bars (a small difference) are not a keyboard", () => {
    expect(keyboardBox(844, vv(844 - 80))).toBeNull();
  });
  it("the keyboard up: the box is what the keys leave, from the top", () => {
    expect(keyboardBox(844, vv(544))).toEqual({ top: 0, height: 544 });
  });
  it("Safari panned the view down: the box follows it (no jump under the keys)", () => {
    expect(keyboardBox(844, vv(544, 120))).toEqual({ top: 120, height: 544 });
  });
  it("pinch-zoomed: null — the viewport shrinks by the zoom, not by a keyboard", () => {
    expect(keyboardBox(844, vv(400, 0, 2))).toBeNull();
  });
  it("fractions are rounded (no half-pixel sheet)", () => {
    expect(keyboardBox(844, vv(543.6, 119.7))).toEqual({ top: 120, height: 544 });
  });
});

/** #5484: the pinned bar and «＋» stay away while the keys are up, wherever Safari has panned the view. */
describe("keyboardHeight", () => {
  it("panned down to the field by the keyboard's height — the keyboard is still up", () => {
    expect(keyboardHeight(844, vv(508, 336))).toBe(336);
  });
  it("not panned — the same height", () => {
    expect(keyboardHeight(844, vv(508))).toBe(336);
  });
  it("no keyboard and pinch-zoomed: 0", () => {
    expect(keyboardHeight(844, vv(844))).toBe(0);
    expect(keyboardHeight(844, vv(400, 0, 2))).toBe(0);
  });
});
