/**
 * #4790 (founder 19.12: «тут ошибки о чертеже, а не о деньгах»; spec 79 §5.4 снят): the canvas's «Проверить N» and «Проверка чертежа» say nothing of
 * prices — the number is the drawing's hints, there is no price item and no group of it. What is left of prices on the canvas is the mark of
 * «Сделать одинаковыми» (#4541): a kind with no price in the list says so before it is picked, for those who see prices.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { variantNoPrice } from "../src/modules/gutters/draw/checksPrice";
import * as checksPrice from "../src/modules/gutters/draw/checksPrice";

const src = (f: string) => readFileSync(join(__dirname, "../src/modules/gutters/draw", f), "utf8");

describe("unit:gutterChecksPrice — no price in «Проверить» (spec 79 §5.4, снято 19.12)", () => {
  it("the number on the plate is the drawing's hints only", () => {
    expect(src("DrawScreen.tsx")).toMatch(/const checksN = hints\.length;/);
    expect("checksCount" in checksPrice).toBe(false);
    expect("canvasNoPrice" in checksPrice).toBe(false);
  });
  it("«Проверка чертежа» has no price item, no «Цены» group and no way to the prices", () => {
    const s = src("ChecksSheet.tsx");
    expect(s).not.toMatch(/draw-check-price"|onPrices|noPriceTitle/);
    expect(src("DrawScreen.tsx")).not.toMatch(/onPrices|\/module\/gutters\/prices/);
  });
  it("the mark of «Сделать одинаковыми» keeps its role rule: who does not see prices gets none", () => {
    expect(variantNoPrice("tech", [], [], "mixed_gutter", "k:5")).toBe(false);
  });
});
