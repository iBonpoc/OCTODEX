import { describe, expect, it } from "vitest";
import { a11yPosition, arcSpacing, cardPose, clampIndex, dragPos, indexAfterChange, snapIndex } from "../src/ui/arcPickerRule";

const G = { radius: 600, stepDeg: 14 };
const S = arcSpacing(G);

describe("arc colour picker — the math a finger depends on (rule 27а)", () => {
  it("the card under the finger: at the centre, a small drag moves the centre card by the same points", () => {
    const dx = 3;
    const pos = dragPos(2, -dx, S, 10); // drag left by 3 pt
    const moved = cardPose(2 - pos, G).x; // the card that was centred
    expect(moved).toBeCloseTo(-dx, 1);
  });

  it("bounds: inside the row the drag is linear; past the ends it gives way by a third, at most one step", () => {
    expect(dragPos(0, -S, S, 5)).toBeCloseTo(1);
    expect(dragPos(0, S * 0.3, S, 5)).toBeCloseTo(-0.1);
    expect(dragPos(0, S * 30, S, 5)).toBe(-1);
    expect(dragPos(4, -S * 30, S, 5)).toBe(5);
    expect(dragPos(0, 100, S, 1)).toBe(0);
  });

  it("no jump on release: a slow release settles on the nearest card", () => {
    expect(snapIndex(2.4, 0, S, 10)).toBe(2);
    expect(snapIndex(2.6, 0, S, 10)).toBe(3);
  });

  it("a flick carries forward, at most 3 cards, never past the ends", () => {
    expect(snapIndex(2, -3000, S, 10)).toBe(5);
    expect(snapIndex(8.2, -3000, S, 10)).toBe(9);
    expect(snapIndex(1, 3000, S, 10)).toBe(0);
  });

  it("never settles behind the finger's direction", () => {
    // moving forward (velocity < 0 → carry > 0) from 2.45: does not go back to 1
    expect(snapIndex(2.45, -10, S, 10)).toBeGreaterThanOrEqual(2);
    expect(snapIndex(2.55, 10, S, 10)).toBeLessThanOrEqual(3);
  });

  it("reduced motion: no inertia — the nearest card whatever the velocity", () => {
    expect(snapIndex(2.2, -5000, S, 10, { reduceMotion: true })).toBe(2);
  });

  it("pose: the centre card is straight, full size; neighbours turn by the step and sit lower, symmetric", () => {
    const c = cardPose(0, G);
    expect(c).toMatchObject({ x: 0, y: 0, rotateDeg: 0, scale: 1, opacity: 1 });
    const l = cardPose(-1, G);
    const r = cardPose(1, G);
    expect(r.rotateDeg).toBe(14);
    expect(r.x).toBeCloseTo(-l.x);
    expect(r.y).toBeCloseTo(l.y);
    expect(r.y).toBeGreaterThan(0);
    expect(r.scale).toBeLessThan(1);
    expect(cardPose(3, G).opacity).toBe(0);
    expect(cardPose(2, G).opacity).toBe(1);
  });

  it("no reset on re-render: the same colour by key, else the nearest valid index", () => {
    expect(indexAfterChange(["a", "b", "c"], "c", 0)).toBe(2);
    expect(indexAfterChange(["x", "a", "b", "c"], "c", 2)).toBe(3);
    expect(indexAfterChange(["a", "b"], "gone", 5)).toBe(1);
    expect(indexAfterChange([], null, 3)).toBe(0);
  });

  it("screen reader position is 1-based and inside the list", () => {
    expect(a11yPosition(0, 12)).toEqual({ n: 1, of: 12 });
    expect(a11yPosition(40, 12)).toEqual({ n: 12, of: 12 });
    expect(clampIndex(-3, 4)).toBe(0);
  });
});
