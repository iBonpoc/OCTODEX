/** unit:listSelection — DS Б14 (#5432): the marks of a list */
import { describe, expect, it } from "vitest";
import { allMarked, keepShown, toggleMark } from "../src/ui/listSelection";

describe("unit:listSelection — DS Б14", () => {
  it("a press marks and takes the mark off", () => {
    expect(toggleMark([], "a")).toEqual(["a"]);
    expect(toggleMark(["a", "b"], "a")).toEqual(["b"]);
  });
  it("what left the filter, or cannot take the action any more, loses its mark; nothing left — the same array (no render in a circle)", () => {
    const ids = ["a", "b", "c"];
    expect(keepShown(ids, ["c", "a", "x"])).toEqual(["a", "c"]);
    expect(keepShown(ids, ["a", "b", "c", "d"])).toBe(ids);
  });
  it("«Выбрать все» — only what can be marked; an empty list is never «all»", () => {
    expect(allMarked(["a"], ["a", "b"])).toBe(false);
    expect(allMarked(["a", "b", "gone"], ["a", "b"])).toBe(true);
    expect(allMarked([], [])).toBe(false);
  });
});
