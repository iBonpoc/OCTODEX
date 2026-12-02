/**
 * #3583 п.2 (audit #3565, rule 32 «у каждого пункта свой значок»): on «Начать замер» a place's row wore the address's pin — the
 * icon every address fact has (FACT_ICON.addr). A place is a property: its row has the property's icon, another drawing than the pin.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { icons } from "@octo/design-tokens/src/icons";
import { FACT_ICON } from "@/ui/listCardLayout";

const src = readFileSync(join(__dirname, "../src/modules/gutters/list/StartScreen.tsx"), "utf8");

describe("unit:gutterStartIcons — a place's row on «Начать замер»", () => {
  it("its icon is the property's, not the address's pin, nor the same drawing", () => {
    const lead = /start-place-[^\n]*lead=\{\{\s*icon:\s*"(\w+)"\s*\}\}/.exec(src)?.[1];
    expect(lead).toBe("property");
    expect(lead).not.toBe(FACT_ICON.addr);
    const draw = icons as Record<string, string>;
    expect(draw[lead!]).toBeTruthy();
    expect(draw[lead!]).not.toBe(draw[FACT_ICON.addr]);
  });
});
