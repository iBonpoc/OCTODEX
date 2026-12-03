/** unit:requiredFocus — #3779: «Сохранить» with a wrong field focuses the first wrong one a moment later — never over a field the person went into meanwhile. */
import { describe, expect, it } from "vitest";
import { mayFocusFirst } from "../src/ui/requiredLogic";

describe("unit:requiredFocus", () => {
  const street = { id: "street" };
  const zip = { id: "zip" };
  it("ДАНО «Сохранить» нажата, фокус ни в каком поле. КОГДА пришло время фокуса и фокус всё ещё нигде. ТОГДА фокус — в первое неверное поле", () => {
    expect(mayFocusFirst(null, null)).toBe(true);
  });
  it("ДАНО фокус был в поле, «Сохранить» нажата клавиатурой. КОГДА фокус там же. ТОГДА фокус — в первое неверное поле", () => {
    expect(mayFocusFirst(street, street)).toBe(true);
  });
  it("ДАНО «Сохранить» нажата. КОГДА человек уже ушёл в другое поле (индекс). ТОГДА фокус не уводится: набранное остаётся в индексе (#3779)", () => {
    expect(mayFocusFirst(null, zip)).toBe(false);
    expect(mayFocusFirst(street, zip)).toBe(false);
  });
});
