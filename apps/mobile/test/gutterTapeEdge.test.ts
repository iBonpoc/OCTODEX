import { describe, expect, it } from "vitest";
import { fitsIn, textWidth } from "../src/modules/gutters/draw/tapeMath";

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
