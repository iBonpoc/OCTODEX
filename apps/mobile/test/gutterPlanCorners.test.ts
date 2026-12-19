/** Spec 83 §5.1 п.2, §7 С7–С8 (#3557, 83-1б-2 B): the corners of the sheet on the photo — drag, limits, order, the paper offered. */
import { describe, expect, it } from "vitest";
import { cornersError, defaultCorners, dragCorner, moveCorner, nudgeCorner, offered, PAPER_LIST, type Corners } from "../src/modules/gutters/canvas/planCorners";
import { PAPERS, type Pt } from "../src/modules/gutters/canvas/underlay";

const BOX = { w: 400, h: 300 };

describe("unit:gutterPlanCorners — dragging a handle", () => {
  it("no jump: the handle keeps its distance to the finger (the finger took it off-centre)", () => {
    const c = defaultCorners(); // corner 0 at (0.1, 0.1) = (40, 30) px
    const start: Pt = [40, 30];
    const grab: Pt = [48, 38]; // the finger is 8 px off the centre
    expect(dragCorner(c, 0, start, grab, grab, BOX)[0]).toEqual(c[0]); // the finger has not moved: the handle has not either
    const moved = dragCorner(c, 0, start, grab, [88, 78], BOX); // the finger moved by (40, 40)
    expect(moved[0][0]).toBeCloseTo(80 / 400, 9);
    expect(moved[0][1]).toBeCloseTo(70 / 300, 9);
  });
  it("held inside the photo, a bad number moves nothing, the others stay", () => {
    const c = defaultCorners();
    expect(moveCorner(c, 1, [3, -2])[1]).toEqual([1, 0]);
    expect(moveCorner(c, 1, [Number.NaN, 0.5])).toBe(c);
    expect(moveCorner(c, 7, [0.5, 0.5])).toBe(c);
    expect(moveCorner(c, 2, [0.5, 0.5]).filter((_, i) => i !== 2)).toEqual(c.filter((_, i) => i !== 2));
    expect(dragCorner(c, 0, [0, 0], [0, 0], [10, 10], { w: 0, h: 300 })).toBe(c);
  });
  it("the keys: 1 % a step, 5 % with Shift, still inside the photo", () => {
    const c = defaultCorners();
    expect(nudgeCorner(c, 0, 1, 0)[0][0]).toBeCloseTo(0.11, 9);
    expect(nudgeCorner(c, 0, 0, -1, true)[0][1]).toBeCloseTo(0.05, 9);
    expect(nudgeCorner(moveCorner(c, 0, [0, 0]), 0, -1, -1, true)[0]).toEqual([0, 0]);
  });
});

describe("unit:gutterPlanCorners — the order (С8)", () => {
  it("round the sheet — fine; «figure eight» or mirrored — «order»", () => {
    expect(cornersError(defaultCorners())).toBeNull();
    const eight: Corners = [[0.1, 0.1], [0.9, 0.9], [0.9, 0.1], [0.1, 0.9]];
    expect(cornersError(eight)).toBe("order");
    const mirrored: Corners = [[0.9, 0.1], [0.1, 0.1], [0.1, 0.9], [0.9, 0.9]];
    expect(cornersError(mirrored)).toBe("order");
  });
});

describe("unit:gutterPlanCorners — the paper offered", () => {
  it("a tall sheet on a landscape photo is offered as it looks (the person can turn it, С7)", () => {
    const c: Corners = [[0.3, 0.05], [0.7, 0.05], [0.7, 0.95], [0.3, 0.95]];
    const o = offered(c, 4 / 3)!;
    expect(o.landscape).toBe(false);
    expect(PAPER_LIST).toContain(o.paper);
    expect(offered([[0.1, 0.1], [0.1, 0.1], [0.5, 0.5], [0.1, 0.1]], 1)).toBeNull();
  });
  it("the list is every paper of the maths (nothing offered that cannot be straightened to)", () => {
    expect(PAPER_LIST.slice().sort()).toEqual(Object.keys(PAPERS).sort());
  });
});
