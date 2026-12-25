import { describe, expect, it } from "vitest";
import { component, radius, size } from "@octo/design-tokens";
import { flipsAnywhere, positionAt, toggleBox, toggleShape } from "../src/ui/modeToggleRules";
import { modeRowShape } from "../src/ui/modeRowLayout";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// #4416 (founder 15.12: «один сплошной хит бокс, а не только сама точка»): the whole toggle answers a press — no dead place
describe("ModeToggle press zone (DS §8.7а, #4416)", () => {
  const { cell } = component.modeToggle;
  it("the box is the zone: the track's width, 44 high — nothing outside it (iOS gives no touch outside a parent)", () => {
    expect(toggleBox(3)).toEqual({ w: cell * 3, h: size.hitMin });
    expect(toggleBox(2)).toEqual({ w: cell * 2, h: size.hitMin });
    expect(toggleBox(3).h).toBeGreaterThan(component.modeToggle.h);
  });
  it("three positions: left / middle / right part of the box — the edges, the middles and the seams between them", () => {
    expect(positionAt(0, 3)).toBe(0);
    expect(positionAt(cell / 2, 3)).toBe(0);
    expect(positionAt(cell - 0.5, 3)).toBe(0);
    expect(positionAt(cell, 3)).toBe(1);
    expect(positionAt(cell * 1.5, 3)).toBe(1);
    expect(positionAt(cell * 2, 3)).toBe(2);
    expect(positionAt(cell * 3 - 0.5, 3)).toBe(2);
    // a point just past an end (a finger's edge) is that end, never nothing
    expect(positionAt(-3, 3)).toBe(0);
    expect(positionAt(cell * 3 + 3, 3)).toBe(2);
  });
  it("no dead place: every point across the box picks a position", () => {
    for (let x = 0; x < toggleBox(3).w; x += 0.5) expect([0, 1, 2]).toContain(positionAt(x, 3));
  });
  it("two positions (the tax «%» · «Выкл.»): each half of the box is its position, the seam in the middle", () => {
    expect(positionAt(0, 2)).toBe(0);
    expect(positionAt(cell - 0.5, 2)).toBe(0);
    expect(positionAt(cell, 2)).toBe(1);
    expect(positionAt(cell * 2 + 3, 2)).toBe(1);
  });
  it("two positions (the tax) are a switch — a press anywhere flips it; three are segments (crm-review of #4416)", () => {
    expect(flipsAnywhere(2)).toBe(true);
    expect(flipsAnywhere(3)).toBe(false);
  });
  it("the totals row stays one line: the box is no wider than the track (the 820 column is 320 wide, 390 — 326)", () => {
    expect(modeRowShape(320, toggleBox(3).w)).toBe("line");
    expect(modeRowShape(326, toggleBox(3).w)).toBe("line");
  });
});

describe("ModeToggle is a rounded square (#5349, founder 25.12)", () => {
  const { h, knob } = component.modeToggle;
  it("the track has the segment's corner, the knob's is concentric with it", () => {
    expect(toggleShape.track).toBe(radius.segment);
    expect(toggleShape.knob).toBe(radius.segment - (h - knob) / 2);
  });
  it("neither is drawn as a circle", () => {
    const src = readFileSync(join(__dirname, "..", "src", "ui", "modeToggle.tsx"), "utf8");
    expect(src).not.toContain("radius.round.switch");
    expect(src).toContain("borderRadius: toggleShape.track");
    expect(src).toContain("borderRadius: toggleShape.knob");
  });
});
