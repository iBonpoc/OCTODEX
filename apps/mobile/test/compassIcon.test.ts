/**
 * #3995 (#4101; design-review 12.12, variant B′): the compass of the Gutters canvas is a needle with no circle — the round 44 button is the
 * circle, as in Maps; with a circle in the drawing a turn with east or west on top read as an «eye» (a level diamond in a circle).
 */
import { describe, expect, it } from "vitest";
import { iconLayers, icons } from "@octo/design-tokens";

describe("unit:compassIcon — the needle, no circle (#3995)", () => {
  const d = (icons as Record<string, string>).compass!;
  it("no arc in the drawing (the circle is the button's), the needle 2.75–21.25 and two side ticks", () => {
    expect(d).not.toMatch(/[aA]/);
    expect(d).toBe("M2.5 12h2M19.5 12h2M12 2.75 14.75 12 12 21.25 9.25 12Z");
  });
  it("the north half filled always (`dots`), the same tip as the needle", () => {
    expect((iconLayers as Record<string, { dots?: string }>).compass?.dots).toBe("M12 2.75 14.75 12H9.25Z");
  });
});
