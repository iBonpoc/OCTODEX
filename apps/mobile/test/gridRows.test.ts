/** #4476: the Grid's rows — equal cells from the first frame (no width guessed until onLayout) */
import { describe, expect, it } from "vitest";
import { gridRows } from "../src/ui/gridRules";

describe("#4476: gridRows", () => {
  it("cols to a row, the last row filled with empty cells", () => {
    expect(gridRows(2, 3)).toEqual([[0, 1, null]]);
    expect(gridRows(4, 2)).toEqual([[0, 1], [2, 3]]);
    expect(gridRows(5, 2)).toEqual([[0, 1], [2, 3], [4, null]]);
    expect(gridRows(0, 3)).toEqual([]);
  });
});
