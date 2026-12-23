/** unit:totalFold — #2363 q72 (founder 21.11.2026, вариант А): when the estimate's «Итого» folds into the capsule and opens again */
import { describe, expect, it } from "vitest";
import { foldByTap, foldStart, foldStep, type FoldState } from "../src/ui/totalFold";

const run = (ys: number[], s: FoldState = foldStart) => ys.reduce((a, y) => foldStep(a, y), s);

describe("unit:totalFold", () => {
  it("stays open for a small scroll down, folds past 24 pt", () => {
    expect(run([10, 20, 24]).folded).toBe(false);
    expect(run([10, 20, 25]).folded).toBe(true);
  });
  it("folded, a jitter up of a few points keeps it folded; 8 pt up opens it", () => {
    const f = run([50, 300]);
    expect(f.folded).toBe(true);
    expect(run([295], f).folded).toBe(true);
    expect(run([292], f).folded).toBe(false);
  });
  it("the anchor follows the finger: down again after opening needs 24 pt more, not from the top", () => {
    const open = run([50, 300, 290]);
    expect(open.folded).toBe(false);
    expect(run([310], open).folded).toBe(false);
    expect(run([315], open).folded).toBe(true);
  });
  it("at the end of the list it opens (the last lines are read with their total)", () => {
    const f = [50, 300].reduce((a, y) => foldStep(a, y), foldStart);
    expect(f.folded).toBe(true);
    expect(foldStep(f, 600, undefined, 604).folded).toBe(false);
    expect(foldStep(f, 590, undefined, 604).folded).toBe(true);
  });
  it("at the top it is always open", () => {
    expect(run([400, 0]).folded).toBe(false);
  });
  it("#4959: opened by a tap during a scroll — stays open while that scroll runs, a new scroll folds it", () => {
    const at = (s: FoldState, y: number, t: number) => foldStep(s, y, undefined, undefined, t);
    let s = foldByTap(1000);
    for (let i = 1; i <= 20; i++) s = at(s, 100 + i * 20, 1000 + i * 100);
    expect(s.folded).toBe(false);
    s = at(s, 510, 4000);
    expect(s.folded).toBe(false);
    s = at(s, 535, 4016);
    expect(s.folded).toBe(true);
  });
  it("#4959: a tap on a page that stands — the next scroll folds as before", () => {
    let s = foldStep(foldByTap(1000), 300, undefined, undefined, 2000);
    expect(s.folded).toBe(false);
    s = foldStep(s, 330, undefined, undefined, 2016);
    expect(s.folded).toBe(true);
  });
});
