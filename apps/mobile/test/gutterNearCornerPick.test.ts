/**
 * #4776 (rule 33): «Концы почти сходятся» says what to do — «Выбрать конец»: the row's press picks the end of the first gutter of the
 * pair (the person pulls it to the other); another kind of hint, or one with no ends, picks nothing.
 */
import { describe, expect, it } from "vitest";
import { nearCornerPick } from "../src/modules/gutters/draw/hintText";
import { ru } from "../src/i18n/ru";

describe("nearCornerPick", () => {
  it("near_corner: the first gutter and its end of the pair", () => {
    expect(nearCornerPick({ code: "near_corner", runIds: ["a", "b"], ends: [1, 0] })).toEqual({ id: "a", end: 1 });
    expect(nearCornerPick({ code: "near_corner", runIds: ["a", "b"], ends: [0, 1] })).toEqual({ id: "a", end: 0 });
  });
  it("another kind, or no ends — nothing", () => {
    expect(nearCornerPick({ code: "no_ds", runIds: ["a"] })).toBeNull();
    expect(nearCornerPick({ code: "near_corner", runIds: ["a", "b"] })).toBeNull();
  });
  it("the row says it in words", () => {
    expect((ru as Record<string, string>)["mod.gutters.check.pickEnd"]).toMatch(/Выбрать конец/);
  });
});
