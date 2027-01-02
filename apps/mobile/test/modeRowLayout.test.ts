import { describe, expect, it } from "vitest";
import { component, size, space } from "@octo/design-tokens";
import { modeFieldScale, modeRowShape } from "../src/ui/modeRowLayout";

// #2954 (founder 26.11: «Депозит, маленький переключатель… Текстовое поле 10% и итоговая сумма»): a totals row is ONE line on a
// phone; two lines only when even the narrow parts do not fit (a large font)
describe("modeRowShape — the totals row's layout (DS §8.7а, #2954)", () => {
  const tog = 2 * size.hitMin + space[1];
  const g = 3 * space[2];
  const lineNeed = component.modeRow.titleMinW + tog + component.modeRow.fieldNarrowW + component.modeRow.sumMinW + g;
  const wideNeed = component.modeRow.titleW + tog + component.modeRow.fieldW + component.modeRow.sumW + g;
  it("a phone (390: the row is 326 wide): one line", () => {
    expect(lineNeed).toBeLessThanOrEqual(326);
    expect(modeRowShape(326, tog)).toBe("line");
  });
  it("the 820 totals column (the row is 320 wide — narrower than a phone's): one line too", () => {
    expect(modeRowShape(320, tog)).toBe("line");
  });
  it("a wide row: one line with the word as a column", () => {
    expect(modeRowShape(wideNeed, tog)).toBe("wide");
    expect(modeRowShape(wideNeed - 1, tog)).toBe("line");
  });
  it("too narrow even for the narrow parts (a large font): two lines", () => {
    expect(modeRowShape(lineNeed - 1, tog)).toBe("two");
  });
  it("the phone's bigger text (#5154): the field grows with it; a step up still one line, then «word · sum» and the field under them", () => {
    expect([0.8, 1, 1.25, 3].map(modeFieldScale)).toEqual([1, 1, 1.25, 2]);
    expect(modeRowShape(326, tog, 1.1)).toBe("line");
    expect(modeRowShape(326, tog, 1.25)).toBe("two");
    // the widest field with its squares stays inside a 390 row
    expect(tog + space[2] + component.modeRow.fieldNarrowW * modeFieldScale(3)).toBeLessThanOrEqual(326);
  });
  it("a long sum is never cut (#5571): the field gives way to it, a longer one takes the word's line", () => {
    expect(modeRowShape(326, tog, 1, 82)).toBe("line"); // $12,345.67
    expect(modeRowShape(326, tog, 1, 100)).toBe("two"); // −$123,456.78
  });
  it("not measured yet: one line (no jump on a phone)", () => {
    expect(modeRowShape(0, tog)).toBe("line");
    expect(modeRowShape(326, 0)).toBe("line");
  });
});
