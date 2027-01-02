/** #5693: what of a long list is drawn (ui/templates/listPortion; the screen itself — e2e 56931) */
import { describe, expect, it } from "vitest";
import { drawnBefore, keepDrawn, portion, upTo } from "../src/ui/templates/listPortion";

const g = (key: string, n: number) => ({ key, count: n, rows: Array.from({ length: n }, (_, i) => `${key}${i}`) });

describe("a list's portion", () => {
  it("a short list — whole, the same groups", () => {
    const groups = [g("a", 3), g("b", 5)];
    const v = portion(groups, 50);
    expect(v.more).toBe(false);
    expect(v.groups[0]).toBe(groups[0]);
    expect(v.groups.length).toBe(2);
  });
  it("cut inside a group: its count stays the whole number, the next group waits", () => {
    const v = portion([g("a", 60), g("b", 5)], 50);
    expect([v.groups.length, v.groups[0]!.rows.length, v.groups[0]!.count, v.more]).toEqual([1, 50, 60, true]);
  });
  it("cut at a group's end: more is there while a later group has rows", () => {
    expect(portion([g("a", 50), g("b", 1)], 50).more).toBe(true);
    expect(portion([g("a", 50), g("b", 0)], 50).more).toBe(false);
    expect(portion([g("a", 50), g("b", 1)], 100).groups.map((x) => x.rows.length)).toEqual([50, 1]);
  });
});

describe("what must be drawn", () => {
  it("up to a row: whole portions; no such row — nothing", () => {
    expect([upTo(-1), upTo(0), upTo(49), upTo(50)]).toEqual([0, 50, 50, 100]);
  });
  it("the way back to a list: as far as it was drawn, in the same chip and search only", () => {
    expect(drawnBefore("x", "open|")).toBe(50);
    keepDrawn("x", "open|", 150);
    expect([drawnBefore("x", "open|"), drawnBefore("x", "new|"), drawnBefore("y", "open|")]).toEqual([150, 50, 50]);
  });
});
