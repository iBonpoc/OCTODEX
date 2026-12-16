/** #4497 (DS §8.2а «Группа», §8.3а): the estimate editor — each line its own card, a gap only between two lines. */
import { describe, expect, it } from "vitest";
import { rowCardGap, rowCardLook } from "../src/features/estimate/rowCards";

const edge = (first: boolean, last: boolean) => ({ backgroundColor: "surf", first, last }) as never;
const view = [{ type: "section" }, { type: "line" }, { type: "line" }, { type: "line" }, { type: "section" }, { type: "line" }, { type: "unsectioned" }, { type: "line" }];

describe("rowCards: each line a card of its own", () => {
  it("С1: every line takes the card's edge with ALL its corners — never a middle line of one shared card", () => {
    for (const [i, r] of view.entries()) if (r.type === "line") expect(rowCardLook(r, i, edge, 12)).toMatchObject({ first: true, last: true });
  });
  it("С2: a section's title (not the first row) keeps its own top margin; the first row and «Без раздела» — none", () => {
    expect(rowCardLook(view[0]!, 0, edge, 12)).toBeUndefined();
    expect(rowCardLook(view[4]!, 4, edge, 12)).toEqual({ marginTop: 12 });
    expect(rowCardLook(view[6]!, 6, edge, 12)).toBeUndefined();
  });
  it("С3: the gap stands only between two lines in a row — not under a title, not over a title", () => {
    expect(view.map((r, i) => rowCardGap(view, r, i, 8))).toEqual([0, 0, 8, 8, 0, 0, 0, 0]);
  });
});
