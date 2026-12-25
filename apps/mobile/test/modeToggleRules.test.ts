import { describe, expect, it } from "vitest";
import { component, radius, size } from "@octo/design-tokens";
import { flipsAnywhere, positionAt, toggleBox } from "../src/ui/modeToggleRules";
import { toggleShape } from "../src/ui/toggleShape";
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

describe("both switches are rounded squares with one shape (#5349, founder 25.12)", () => {
  it("the track has the segment's corner, the knob's is concentric with it", () => {
    for (const s of [component.modeToggle, component.switch]) {
      expect(toggleShape(s)).toEqual({ track: radius.segment, knob: radius.segment - (s.h - s.knob) / 2 });
    }
  });
  it("Toggle and ModeToggle take it from the one place", () => {
    for (const f of ["controls.tsx", "modeToggle.tsx"]) {
      const src = readFileSync(join(__dirname, "..", "src", "ui", f), "utf8");
      expect(src).toContain("borderRadius: shape.track");
      expect(src).toContain("borderRadius: shape.knob");
    }
  });
});
