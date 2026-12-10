/**
 * #4096 (founder #4092: «я соединил 3 желоба… у меня получился такой как бы Y… я не могу двигать угол… разъединить эти гаттерсы я не
 * могу»; spec 33 П35, variant А of the lead): a joint of three ends moves WHOLE — every end at the point follows the finger, every far
 * end stays, lengths whole inches, at most two sides held by the corner's magnets; «Отсоединить Gutter N» takes one end off the joint.
 * Rule 27 (a gesture): the point under the finger, no jump at the touch, the same frame again for the same finger (no reset on a re-render).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { cornerMovable, detachFromJoint, jointEnds, moveJoint } from "../src/modules/gutters/canvas/edit";
import { findCorners, isOpenEnd, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, extra: Partial<DrawnRun> = {}): DrawnRun => ({ id, a, b, attrs, ...extra });
const J: P = [300, 300];
/** a Y: three gutters meet at (300, 300) from (0, 0), (600, 0) and (300, 700) */
const Y = (): Drawing => ({ runs: [run("A", [0, 0], J), run("B", J, [600, 0]), run("C", [300, 700], J)], downspouts: [] });
const end = (d: Drawing, id: string, e: 0 | 1) => { const r = d.runs.find((x) => x.id === id)!; return e ? r.b : r.a; };

describe("the joint of three", () => {
  it("the fixture: three ends at the point, no corner of it can be moved as a pair (it was «стык из трёх концов не двигается»)", () => {
    expect(jointEnds(Y(), J)).toEqual([{ id: "A", end: 1 }, { id: "B", end: 0 }, { id: "C", end: 1 }]);
    expect(findCorners(Y()).every((c) => !cornerMovable(Y(), c.id))).toBe(true);
  });
  it("moves whole: every end at the new point, every far end stays, lengths are whole inches", () => {
    const mv = moveJoint(Y(), J, [340, 250], [], 1)!; // a narrow window: free
    expect(mv).not.toBeNull();
    const d = mv.drawing;
    for (const [id, e] of [["A", 1], ["B", 0], ["C", 1]] as const) expect(end(d, id, e)).toEqual([340, 250]);
    expect(end(d, "A", 0)).toEqual([0, 0]);
    expect(end(d, "B", 1)).toEqual([600, 0]);
    expect(end(d, "C", 0)).toEqual([300, 700]);
    expect(d.runs.find((r) => r.id === "A")!.lengthIn).toBe(Math.round(Math.hypot(340, 250)));
    expect(d.runs.every((r) => Number.isInteger(r.lengthIn))).toBe(true);
    // still one joint of three at the new point
    expect(jointEnds(d, [340, 250])).toHaveLength(3);
  });
  it("no jump at the touch: the joint where it was — the same drawing", () => {
    const d = Y();
    expect(moveJoint(d, J, J, [], 1)!.drawing).toBe(d);
  });
  it("the same finger, the same frame (a re-render never resets it): moved from the drawing as it was before the drag", () => {
    const a = moveJoint(Y(), J, [330, 280], [], 1)!.drawing;
    const b = moveJoint(Y(), J, [330, 280], [], 1)!.drawing;
    expect(a).toEqual(b);
  });
  it("magnets: near a side's own direction the joint stays on it (C — straight up and down)", () => {
    const mv = moveJoint(Y(), J, [303, 260], [], 50)!;
    // C runs from (300, 700) straight up: the joint stays on x = 300
    expect(end(mv.drawing, "C", 1)[0]).toBe(300);
    expect(mv.keys.some((k) => k !== false)).toBe(true);
    expect(mv.keys.filter((k) => k !== false).length).toBeLessThanOrEqual(2);
  });
  it("refused: a side too short, a side turned inside out, onto another gutter's end — the caller keeps the last frame", () => {
    expect(moveJoint(Y(), J, [5, 5], [], 1)).toBeNull(); // A would be 7″
    const d: Drawing = { ...Y(), runs: [...Y().runs, run("D", [380, 380], [500, 500])] };
    expect(moveJoint(d, J, [380, 380], [], 1)).toBeNull();
  });
  it("downspouts stay on their gutters, inside them", () => {
    const d: Drawing = { ...Y(), downspouts: [{ id: "s1", runId: "B", atIn: 100, shape: "rect", size: "2x3", story: 1 } as never] };
    const mv = moveJoint(d, J, [340, 250], [], 1)!;
    const s = mv.drawing.downspouts[0]!;
    const B = mv.drawing.runs.find((r) => r.id === "B")!;
    expect(s.runId).toBe("B");
    expect(s.atIn).toBeGreaterThanOrEqual(0);
    expect(s.atIn).toBeLessThanOrEqual(Math.round(Math.hypot(B.b[0] - B.a[0], B.b[1] - B.a[1])));
  });
  it("only a joint of three or more: a corner of two or a free end — null (the corner has its own move)", () => {
    const two: Drawing = { runs: [run("A", [0, 0], J), run("B", J, [600, 0])], downspouts: [] };
    expect(moveJoint(two, J, [320, 280])).toBeNull();
  });
  it("another storey at the point is not of the joint", () => {
    const d: Drawing = { ...Y(), runs: [...Y().runs, run("U", J, [0, 600], { attrs: { ...attrs, story: 2 } })] };
    expect(jointEnds(d, J, d.runs[0])).toHaveLength(3);
    const mv = moveJoint(d, J, [340, 250], [], 1)!;
    expect(end(mv.drawing, "U", 0)).toEqual(J);
  });
});

describe("«Отсоединить Gutter N»", () => {
  it("one end leaves the joint and is set back along its own gutter; the other two stay a corner; the length stays", () => {
    const d = detachFromJoint(Y(), "C", 1, 20);
    const C = d.runs.find((r) => r.id === "C")!;
    expect(isOpenEnd(C, 1)).toBe(true);
    expect(C.b).not.toEqual(J);
    expect(C.b[0]).toBe(300); // along its own line
    expect(jointEnds(d, J)).toEqual([{ id: "A", end: 1 }, { id: "B", end: 0 }]);
    expect(findCorners(d).map((c) => c.id)).toEqual(["c:A:B"]);
    expect(cornerMovable(d, "c:A:B")).toBe(true); // now an ordinary corner: it moves as before
  });
});
