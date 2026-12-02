import { describe, expect, it } from "vitest";
import { arcFor, cardSize, isLight, pageStep, a11yPosition, arcSpacing, cardPose, carouselColors, chosenIndex, clampIndex, drawWindow, dragPos, flickCards, indexAfterChange, rowHeight, snapIndex, stepsThatFit } from "../src/ui/arcPickerRule";

const G = { radius: 900, stepDeg: 14 };
const CARD = { w: 208, h: 280 };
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
    expect(snapIndex(2, -6000, S, 10)).toBe(5);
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

  it("a long palette (13+) flicks further — up to 8 cards", () => {
    expect(flickCards(9)).toBe(3);
    expect(flickCards(24)).toBe(8);
    expect(snapIndex(2, -12000, S, 24)).toBe(10);
  });

  it("how many fit: a phone ±1, a wide screen ±2; the row is as tall as the lowest shown card, no empty band", () => {
    expect(stepsThatFit(195, G, CARD.w)).toBe(1);
    expect(stepsThatFit(560, G, CARD.w)).toBe(2);
    const phone = rowHeight(G, CARD, 1, 8);
    const wide = rowHeight(G, CARD, 2, 8);
    expect(phone).toBeGreaterThan(CARD.h + cardPose(1, G).y);
    expect(phone).toBeLessThan(CARD.h + 70);
    expect(wide).toBeGreaterThan(phone);
  });

  it("a long drag draws the cards around where the row is now, not where it started", () => {
    expect(drawWindow(0, 24)).toEqual([0, 4]);
    expect(drawWindow(6.6, 24)).toEqual([3, 11]);
    expect(drawWindow(23, 24)).toEqual([19, 23]);
  });

  it("the carousel is the palette only; «Без покраски» and the special group stay in the list", () => {
    const all = [{ key: "same", top: true }, { key: "none", none: true }, { key: "white" }, { key: "own" }];
    expect(carouselColors(all).map((x) => x.key)).toEqual(["white", "own"]);
  });

  it("nothing chosen — no card is marked, even with the first one in the centre", () => {
    expect(chosenIndex(["a", "b"], null)).toBe(-1);
    expect(chosenIndex(["a", "b"], "b")).toBe(1);
    expect(chosenIndex(["a", "b"], "gone")).toBe(-1);
  });
});

describe("arc colour picker — big cards and the full-screen sample (#3555, #3611)", () => {
  const C = { maxW: 300, maxH: 375, share: 0.72 };
  it("card: 72 % of a phone's row, never wider than 300, proportion kept", () => {
    expect(cardSize(390, C)).toEqual({ w: 281, h: 351 });
    expect(cardSize(1200, C)).toEqual({ w: 300, h: 375 });
    expect(cardSize(0, C).w).toBe(0);
  });
  it("arc: one step's arc length is the card's width (side cards do not overlap the centre one)", () => {
    const g = arcFor(281, 7);
    expect(arcSpacing(g)).toBeCloseTo(281);
  });
  it("light colours get dark status-bar icons; dark and missing — light", () => {
    expect(isLight("#F7F7F4")).toBe(true);
    expect(isLight("#E9DCC3")).toBe(true);
    expect(isLight("#1B1B1B")).toBe(false);
    expect(isLight("#6E5A45")).toBe(false);
    expect(isLight(undefined)).toBe(false);
    expect(isLight("nope")).toBe(false);
  });
  it("full screen: a swipe past 60 pt or a flick pages, inside the list; a small move stays", () => {
    expect(pageStep(-80, 0, 2, 5)).toBe(3);
    expect(pageStep(80, 0, 2, 5)).toBe(1);
    expect(pageStep(-20, 0, 2, 5)).toBe(2);
    expect(pageStep(-10, -1200, 2, 5)).toBe(3);
    expect(pageStep(-80, 0, 4, 5)).toBe(4);
    expect(pageStep(80, 0, 0, 5)).toBe(0);
  });
});
