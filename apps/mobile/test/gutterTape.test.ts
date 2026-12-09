/**
 * The tape to pull (founder 09.11, his sample «tape pager»): the scales and the flick (spec 33 П20.19); #1315 (founder 13.11:
 * «шаг между метками больше, потому что тяжело попадать»): the marks are stretched (`component.tapeTick`), the tape settles on the nearest
 * mark, every mark crossed gives a tick in the hand (not a buzz on a flick).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { component } from "@octo/design-tokens";
import { settleAt, tickDue, TICK_GAP_MS } from "../src/modules/gutters/draw/tapeMath";

vi.mock("react-native", () => ({ PanResponder: { create: () => ({ panHandlers: {} }) }, View: () => null }));
vi.mock("react-native-svg", () => ({ default: () => null, Line: () => null, Path: () => null, Text: () => null }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: {} }) }));
vi.mock("@/ui/controls", () => ({ IconButton: () => null }));
vi.mock("@/ui/primitives", () => ({ T: () => null }));
vi.mock("@/ui/surfaces", () => ({ RowView: () => null }));
vi.mock("@/ui/overlays", () => ({ useSheetHold: () => ({ current: false }) }));
vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));
vi.mock("@/ui/haptics", () => ({ haptics: { selection: () => {} } }));

describe("the tape", () => {
  it("1/16″ scale: every inch with the whole length «25′ 6″», the feet bold, the fractions shorter, the eighths in digits only (#3918)", async () => {
    const { SIXTEENTHS_SCALE: S } = await import("../src/modules/gutters/draw/Tape");
    expect(S(192)).toMatchObject({ text: "1′", bold: true });
    expect(S(192 + 80)).toMatchObject({ text: "1′ 5″" });
    expect(S(25 * 192 + 6 * 16)).toMatchObject({ text: "25′ 6″" });
    expect(S(8).h).toBeGreaterThan(S(4).h);
    expect(S(4).h).toBeGreaterThan(S(2).h);
    expect(S(2).h).toBeGreaterThan(S(1).h);
    expect(S(8)).toMatchObject({ frac: "1/2", big: true });
    expect(S(6).frac).toBe("3/8");
    // #1562: every division labelled, the sixteenths in their own row under the eighths
    expect(S(3)).toMatchObject({ frac: "3/16", row: 1 });
    expect(S(6)).toMatchObject({ row: 0 });
    expect(S(3).text).toBeUndefined();
  });
  it("inches alone: every inch numbered", async () => {
    const { SIXTEENTHS_SCALE_IN: S } = await import("../src/modules/gutters/draw/Tape");
    expect(S(16 * 21)).toMatchObject({ text: "21″" });
    expect(S(192)).toMatchObject({ bold: true });
    expect(S(5).h).toBeLessThan(S(8).h);
  });
  it("mm scale: every centimetre with the whole length, every 10 cm bold in metres", async () => {
    const { MM_SCALE } = await import("../src/modules/gutters/draw/Tape");
    expect(MM_SCALE(1020)).toMatchObject({ text: "102 cm" });
    expect(MM_SCALE(1100)).toMatchObject({ text: "1.1 m", bold: true });
    expect(MM_SCALE(5).h).toBeGreaterThan(MM_SCALE(3).h);
    // #1562: the millimetres inside a centimetre numbered 1 … 9
    for (let k = 1021; k <= 1029; k++) expect(MM_SCALE(k).frac).toBe(String(k - 1020));
  });
});

describe("no red line: the number under the centre is red and bold (founder 01.12.2026, #3319)", () => {
  it("every mark has something to say under the centre: the length at an inch, the eighth in digits (#3918), «3/16» at a sixteenth", async () => {
    const { SIXTEENTHS_SCALE: S, centreLabel } = await import("../src/modules/gutters/draw/Tape");
    expect(centreLabel(S(25 * 192 + 6 * 16))).toEqual({ label: "25′ 6″", at: "text" });
    expect(centreLabel(S(6))).toEqual({ label: "3/8", at: "frac" });
    expect(centreLabel(S(3))).toEqual({ label: "3/16", at: "frac" });
    expect(centreLabel(S(16 * 10 + 15))).toEqual({ label: "15/16", at: "frac" });
    for (let k = 1; k < 192 * 3; k++) expect(centreLabel(S(k)), `mark ${k}`).not.toBeNull();
  });
  it("inches alone and millimetres too: no mark between labels goes silent", async () => {
    const { SIXTEENTHS_SCALE_IN, MM_SCALE, centreLabel } = await import("../src/modules/gutters/draw/Tape");
    for (let k = 1; k < 400; k++) expect(centreLabel(SIXTEENTHS_SCALE_IN(k)), `in ${k}`).not.toBeNull();
    for (let k = 1; k < 3000; k++) expect(centreLabel(MM_SCALE(k)), `mm ${k}`).not.toBeNull();
    expect(centreLabel(MM_SCALE(1023))).toEqual({ label: "3", at: "frac" });
    expect(centreLabel(MM_SCALE(1020))).toEqual({ label: "102 cm", at: "text" });
  });
  it("zero says nothing (the tape never settles below the first mark)", async () => {
    const { SIXTEENTHS_SCALE, centreLabel } = await import("../src/modules/gutters/draw/Tape");
    expect(centreLabel(SIXTEENTHS_SCALE(0))).toBeNull();
  });
  it("Tape.tsx draws no red line: the token `tape.needle` is gone, the number is `tape.value`", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/Tape.tsx"), "utf8");
    expect(src).not.toMatch(/tape\.needle/);
    expect(src).toMatch(/fill=\{c\.tape\.value\}/);
  });
  it("#1562: the division under the centre is its own mark drawn red (a thin line, founder 09.12), nothing laid over the tape", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/Tape.tsx"), "utf8");
    expect(src).toMatch(/stroke=\{on \? c\.tape\.value : c\.ink\}/);
    expect(src).not.toMatch(/IconButton|chevron/); // no arrows: the tape alone (#3917)
  });
});

describe("the tape's marks are farther apart than a real tape's (#1315)", () => {
  it("a mark is 16 px (it was 8): twice the room for a finger", () => {
    expect(component.tapeTick).toBe(16);
  });
});

describe("the tape settles on the nearest mark (#1315)", () => {
  it("between two marks: the nearer one; halves go up", () => {
    expect(settleAt(100.4, 1000)).toBe(100);
    expect(settleAt(100.6, 1000)).toBe(101);
    expect(settleAt(100.5, 1000)).toBe(101);
    expect(settleAt(-7.2, 1000)).toBe(1); // never below the first mark
    expect(settleAt(5000.2, 1000)).toBe(1000); // nor past the last
  });
  it("a value that is a mark stays that mark", () => {
    expect(settleAt(192, 99999)).toBe(192);
  });
});

describe("a tick for every mark crossed, not a buzz (#1315)", () => {
  it("another mark and enough time since the last tick → a tick", () => {
    expect(tickDue(10, 11, 0, TICK_GAP_MS)).toBe(true);
    expect(tickDue(10, 9, 100, 200)).toBe(true);
  });
  it("the same mark → none (the finger moved inside it)", () => {
    expect(tickDue(10, 10, 0, 1000)).toBe(false);
  });
  it("another mark too soon after the last tick → none", () => {
    expect(tickDue(10, 11, 1000, 1000 + TICK_GAP_MS - 1)).toBe(false);
  });
  it("a flick over 20 marks in 80 ms gives some ticks, fewer than one per mark", () => {
    let last = 0, ticks = 0;
    for (let k = 1, t = 1000; k <= 20; k++, t += 4) if (tickDue(k - 1, k, last, t)) (ticks++, (last = t));
    expect(ticks).toBeGreaterThan(1);
    expect(ticks).toBeLessThan(20);
  });
});

// #3916: the red whole length under the centre in ft+in; the whole lengths at their inches («25′ 6″», founder 09.11) stay beside it
// only where they do not touch it
import { sideClear, textWidth } from "../src/modules/gutters/draw/tapeMath";
describe("a side label beside the red whole length (#3916)", () => {
  const red = textWidth("25′ 6 3/8″", 20);
  const side = textWidth("25′ 6″", 20);
  it("a longer text is wider", () => expect(textWidth("25′ 6 3/8″", 20)).toBeGreaterThan(textWidth("25′ 6″", 20)));
  it("the inch next to the centre (6 px off, at 3/8 short of it) is left out", () => expect(sideClear(6 * 16, red, side, 8)).toBe(false));
  it("a far inch stays, on either side", () => {
    expect(sideClear(300, red, side, 8)).toBe(true);
    expect(sideClear(-300, red, side, 8)).toBe(true);
  });
  it("exactly touching (no gap) is left out; the gap counts", () => {
    const touch = (red + side) / 2;
    expect(sideClear(touch, red, side, 8)).toBe(false);
    expect(sideClear(touch + 8, red, side, 8)).toBe(true);
  });
});
