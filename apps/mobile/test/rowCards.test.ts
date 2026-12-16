/** #4497 (DS §8.2а «Группа», §8.3а): the estimate editor — each line its own card, a gap only between two lines. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

// the gap is the row's, the card's look is not: the SortableList row puts the gap OVER a card that holds the ground, the lift's shadow
// and the frames (a gap is never painted, shadowed or framed); the bar stands in the middle of the next row's gap
describe("SortableList: the gap over the card (source guard, #4497)", () => {
  const src = readFileSync(join(__dirname, "../src/features/SortableList.tsx"), "utf8");
  it("С4: the gap view comes first, then the card with the shadow and the ground; the frames are inside the card", () => {
    const item = src.slice(src.indexOf("function Item("));
    const gapAt = item.indexOf("height: gap");
    const cardAt = item.indexOf('[{ position: "relative" }, card]');
    expect(gapAt).toBeGreaterThan(0);
    expect(cardAt).toBeGreaterThan(gapAt);
    for (const frame of ["<DashedFrame", "sort-flash-", "<GroupHairline"]) expect(item.indexOf(frame), frame).toBeGreaterThan(cardAt);
    const card = item.slice(item.indexOf("const card = useAnimatedStyle"), item.indexOf("const frameStyle"));
    expect(card).toMatch(/shadowOpacity[\s\S]*backgroundColor/);
    const outer = item.slice(item.indexOf("const a = useAnimatedStyle"), item.indexOf("const card = useAnimatedStyle"));
    expect(outer).not.toMatch(/shadowOpacity|backgroundColor/);
  });
  it("С5: the bar over a row with a gap stands in the middle of that gap", () => {
    expect(src).toMatch(/rowGap\?\.\(after, rows\.indexOf\(after\)\) \?\? 0\) \/ 2/);
  });
});
