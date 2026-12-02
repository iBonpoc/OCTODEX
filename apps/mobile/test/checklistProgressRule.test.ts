import { describe, expect, it } from "vitest";
import { checklistProgress } from "../src/ui/checklistProgressRule";

describe("checklist progress (DS §9 А4, #3480 «Сделано 3 из 7. Полоса прогресса.»)", () => {
  it("nothing done — idle, the bar empty", () => {
    expect(checklistProgress(0, 4)).toEqual({ state: "idle", ratio: 0, done: 0, total: 4 });
  });
  it("some — the share of the bar", () => {
    const p = checklistProgress(3, 7);
    expect(p.state).toBe("some");
    expect(p.ratio).toBeCloseTo(3 / 7);
  });
  it("all done — «Всё сделано», a full bar", () => {
    expect(checklistProgress(7, 7)).toMatchObject({ state: "all", ratio: 1 });
  });
  it("no items — empty (the group is not drawn); counts kept inside 0…total", () => {
    expect(checklistProgress(0, 0).state).toBe("empty");
    expect(checklistProgress(9, 7)).toMatchObject({ state: "all", done: 7 });
    expect(checklistProgress(-2, 7)).toMatchObject({ state: "idle", done: 0 });
  });
});
