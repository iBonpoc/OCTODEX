/** #5124: the one card of «Требует действия» — paging without a loop; a new urgent item never swaps the card under the finger */
import { describe, expect, it } from "vitest";
import { pagerAt } from "../src/ui/queuePagerRules";

describe("pagerAt", () => {
  it("nothing pinned yet — the first (most urgent)", () => {
    expect(pagerAt(["a", "b"], undefined, 0)).toBe(0);
  });
  it("the pinned card stays, whatever arrives above it", () => {
    expect(pagerAt(["new", "a", "b"], "b", 1)).toBe(2);
    expect(pagerAt(["new", "a", "b"], "a", 0)).toBe(1);
  });
  it("the pinned one is gone (answered) — the one that took its place, never past the end", () => {
    expect(pagerAt(["a", "c"], "b", 1)).toBe(1);
    expect(pagerAt(["a"], "c", 2)).toBe(0);
    expect(pagerAt([], "c", 2)).toBe(0);
  });
});
