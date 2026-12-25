import { describe, expect, it } from "vitest";
import { legendRows } from "../src/modules/gutters/draw/legendRows";
import type { Drawing } from "../src/modules/gutters/geometry";
import { demoHouseOf } from "./fixtures/gutterHouses";

/** the canvas's plate (#5149): «всего 223′ · эт 1 · 156′ · эт 2 · 67′» */
const run = (id: string, ft: number, story: number, work?: string) => ({ id, a: [0, 0], b: [ft * 12, 0], attrs: { story, ...(work ? { work } : {}) } }) as unknown as Drawing["runs"][number];
const said = (rows: ReturnType<typeof legendRows>) => rows.map((x) => `${x.key}${x.story ?? ""} ${x.ft}`);

describe("the plate's figures", () => {
  it("one storey — its gutters, no total", () => expect(said(legendRows([run("a", 40, 1), run("b", 20, 1)], 20))).toEqual(["gutter1 60", "downspout 20"]));
  it("the total is of the exact lengths, not of the rounded ones: 10.4 + 10.4 = 21", () => expect(said(legendRows([run("a", 10.4, 1), run("b", 10.4, 2)]))).toEqual(["total 21", "story1 10", "story2 10"]));
  it("what only comes off is named on its own and is in the total", () => {
    const d = demoHouseOf("h12"), rows = legendRows(d.runs, 20);
    expect(rows.map((x) => x.key)).toEqual(["total", "gutter", "remove", "downspout"]);
    expect(said(rows)).toEqual(["total 132", "gutter1 80", "remove 52", "downspout 20"]);
  });
});
