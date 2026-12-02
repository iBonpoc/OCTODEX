/**
 * #3583 п.2 (audit #3565, rule 32 «у каждого пункта свой значок»): on «Начать замер» a place's card had the pin twice — its own
 * icon on the left and the pin of its address. The card's icon is another drawing than the address's.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { icons } from "@octo/design-tokens/src/icons";

const src = readFileSync(join(__dirname, "../src/modules/gutters/list/StartScreen.tsx"), "utf8");

describe("unit:gutterStartIcons — a place's card on «Начать замер»", () => {
  it("its icon is not the address's pin, nor the same drawing", () => {
    const lead = /start-place-[^\n]*lead=\{\{ kind: "icon", icon: "(\w+)" \}\}/.exec(src)?.[1];
    expect(lead).toBeTruthy();
    expect(lead).not.toBe("pin");
    expect((icons as Record<string, string>)[lead!]).not.toBe((icons as Record<string, string>).pin);
  });
});
