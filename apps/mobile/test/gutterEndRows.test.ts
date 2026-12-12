import { describe, expect, it } from "vitest";
import { endRows } from "../src/modules/gutters/draw/endRows";
import type { Drawing } from "../src/modules/gutters/geometry";

// #4100 (founder 10.12: «в троеточии не всё нужно»): «Gutter end · L/R» rows of the picked gutter — now in its «Свойства» window,
// not in «⋯» of the canvas. Only free ends with a cap to talk about: a cap, or one taken off; a corner has none
const run = (id: string, a: [number, number], b: [number, number], extra: object = {}) => ({ id, a, b, attrs: {}, ...extra });
const d = (runs: ReturnType<typeof run>[]) => ({ runs, downspouts: [] }) as unknown as Drawing;

describe("#4100: the gutter's end rows", () => {
  it("a lone gutter — both ends, L and R", () => {
    const dr = d([run("r1", [0, 0], [240, 0])]);
    const rows = endRows(dr, dr.runs[0]);
    expect(rows.map((r) => r.end)).toEqual([0, 1]);
    expect(new Set(rows.map((r) => r.side))).toEqual(new Set(["L", "R"]));
  });
  it("a corner end has no row: an L of two gutters — one free end each", () => {
    const dr = d([run("r1", [0, 0], [240, 0]), run("r2", [240, 0], [240, 240])]);
    expect(endRows(dr, dr.runs[0]).map((r) => r.end)).toEqual([0]);
    expect(endRows(dr, dr.runs[1]).map((r) => r.end)).toEqual([1]);
  });
  it("an end whose cap was taken off stays a row («без заглушки»)", () => {
    const dr = d([run("r1", [0, 0], [240, 0], { noCap: [false, true] })]);
    expect(endRows(dr, dr.runs[0]).map((r) => r.end)).toEqual([0, 1]);
  });
  it("nothing picked — no rows", () => expect(endRows(d([]), undefined)).toEqual([]));
});
