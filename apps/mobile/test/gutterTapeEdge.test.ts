import { describe, expect, it } from "vitest";
import { clampIn, fitsIn, textWidth } from "../src/modules/gutters/draw/tapeMath";

/** #4909 п.5: a division's label at the tape's edge — whole or not at all («9/16» cut to «9/» never shows). */
describe("the tape's labels at its edges", () => {
  const w = 300;
  const tw = textWidth("9/16", 13);
  it("a label wholly inside is drawn", () => {
    expect(fitsIn(w / 2, tw, w)).toBe(true);
    expect(fitsIn(tw / 2, tw, w)).toBe(true);
    expect(fitsIn(w - tw / 2, tw, w)).toBe(true);
  });
  it("a label the right edge would cut is not drawn", () => {
    expect(fitsIn(w - tw / 4, tw, w)).toBe(false);
    expect(fitsIn(w, tw, w)).toBe(false);
  });
  it("a label the left edge would cut is not drawn", () => {
    expect(fitsIn(tw / 4, tw, w)).toBe(false);
    expect(fitsIn(0, tw, w)).toBe(false);
  });
});

/** #4909 п.10: a whole length at the edge moves inside to stand whole (both ends of the inch stay said, #1562). */
describe("the tape's whole lengths at its edges", () => {
  const w = 300;
  const tw = textWidth("25′ 7″", 15);
  it("inside: stays where its mark is", () => expect(clampIn(150, tw, w)).toBe(150));
  it("its mark near or just past the right edge: moved in, the label stands whole", () => {
    for (const x of [w - 2, w + 5]) expect(fitsIn(clampIn(x, tw, w), tw, w)).toBe(true);
  });
  it("its mark near or just past the left edge: moved in", () => {
    expect(clampIn(1, tw, w)).toBe(tw / 2);
    expect(clampIn(-5, tw, w)).toBe(tw / 2);
  });
});
