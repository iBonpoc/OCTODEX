/**
 * Spec 79 §5.4 (#3459 PR2b): «нет цены» on the canvas — an item of «Проверить: N» for those who change prices; the count is the
 * card's (`measurementTotal().noPrice`), the role rule is the card's (`noPriceBanner`).
 */
import { describe, expect, it } from "vitest";
import { canvasNoPrice, checksCount } from "../src/modules/gutters/draw/checksPrice";

describe("unit:gutterChecksPrice — the price item of «Проверить» (spec 79 §5.4)", () => {
  it("С8: the director with 10 lines without a price — the item says 10, «Проверить» counts it once beside a drawing hint", () => {
    expect(canvasNoPrice("director", 10)).toBe(10);
    expect(checksCount(1, canvasNoPrice("director", 10))).toBe(2);
    // the price item alone still shows «Проверить: 1»
    expect(checksCount(0, canvasNoPrice("director", 10))).toBe(1);
  });
  it("С9: the technician — no price item, «Проверить» counts only the drawing's hints", () => {
    expect(canvasNoPrice("tech", 10)).toBe(0);
    expect(checksCount(1, canvasNoPrice("tech", 10))).toBe(1);
    expect(checksCount(0, canvasNoPrice("tech", 10))).toBe(0);
  });
  it("С10: every line priced — no item for anybody", () => {
    for (const r of ["director", "dispatcher", "sales", "tech"] as const) expect(canvasNoPrice(r, 0)).toBe(0);
    expect(checksCount(0, 0)).toBe(0);
  });
});
