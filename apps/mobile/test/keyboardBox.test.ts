import { describe, expect, it } from "vitest";
import { keyboardBox, keyboardCover, keyboardHeight } from "../src/ui/keyboardRule";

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

/** #5484: «is the keyboard up» must not depend on where Safari has panned the view — the pinned bar and the tab bar stood over the keys. */
describe("keyboardHeight", () => {
  it("panned down to the field by the keyboard's own height — the keyboard is still up", () => {
    expect(keyboardHeight(844, vv(508, 336))).toBe(336);
  });
  it("not panned, or panned part of the way — the same height", () => {
    expect(keyboardHeight(844, vv(508))).toBe(336);
    expect(keyboardHeight(844, vv(508, 250))).toBe(336);
  });
  it("closed: 0, even where Safari left the view panned", () => {
    expect(keyboardHeight(844, vv(844))).toBe(0);
    expect(keyboardHeight(844, vv(844, 200))).toBe(0);
  });
  it("pinch-zoomed: 0", () => {
    expect(keyboardHeight(844, vv(400, 0, 2))).toBe(0);
    expect(keyboardHeight(844, vv(400, 200, 2))).toBe(0);
  });
  it("Safari's address bar folding and unfolding is not a keyboard", () => {
    expect(keyboardHeight(844, vv(764))).toBe(0);
    expect(keyboardHeight(764, vv(844))).toBe(0);
  });
  it("the phone turned: the window and the view change together — 0 without a keyboard, its height with one", () => {
    expect(keyboardHeight(390, vv(390))).toBe(0);
    expect(keyboardHeight(390, vv(190, 120))).toBe(200);
  });
});

describe("keyboardCover (the plan ruler's free band)", () => {
  it("not panned: the keyboard's height", () => {
    expect(keyboardCover(844, vv(508))).toBe(336);
  });
  it("panned: only what is still under the window's bottom, never below 0", () => {
    expect(keyboardCover(844, vv(508, 250))).toBe(86);
    expect(keyboardCover(844, vv(508, 400))).toBe(0);
  });
  it("no keyboard: 0", () => {
    expect(keyboardCover(844, vv(844))).toBe(0);
  });
});
