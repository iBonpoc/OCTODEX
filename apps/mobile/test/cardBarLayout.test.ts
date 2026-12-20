import { describe, expect, it } from "vitest";
import { component, rhythm, space } from "@octo/design-tokens";
import { cardBarMainWidth } from "../src/ui/cardBarLayout";

// #4692 SPEC «Вёрстка шаблона»: three 52 buttons, 8 apart, the main takes the rest inside the 16 sides
describe("unit:cardBar — the main step takes the rest of the row", () => {
  it("390: 390 − 2·16 − 3·52 − 3·8 = 178 (icons alone; the main step in one line)", () => {
    expect(cardBarMainWidth(390, 3)).toBe(178);
    expect(cardBarMainWidth(390, 3)).toBe(390 - 2 * rhythm.screen - 3 * component.cardBar.side - 3 * space[2]);
  });
  it("Route missing on a card with no place: two side buttons — the main grows by one", () => {
    expect(cardBarMainWidth(390, 2)).toBe(178 + component.cardBar.side + space[2]);
  });
  it("not measured yet or no main step — no width (flex lays it out)", () => {
    expect(cardBarMainWidth(0, 3)).toBeUndefined();
    expect(cardBarMainWidth(undefined, 3)).toBeUndefined();
    expect(cardBarMainWidth(390, 3, false)).toBeUndefined();
  });
  it("never negative on a very narrow column", () => {
    expect(cardBarMainWidth(100, 3)).toBe(0);
  });
  it("the bar's sizes: 52 high, the side 52, a tap zone ≥ 44", () => {
    expect(component.cardBar.h).toBeGreaterThanOrEqual(44);
    expect(component.cardBar.side).toBeGreaterThanOrEqual(44);
  });
});
