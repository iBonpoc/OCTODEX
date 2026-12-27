/**
 * #3583 п.2 (audit #3565): a client's place picked for a measurement wore the address's pin (FACT_ICON.addr). DS «Смыслы не делят
 * значок»: a client's property — `property`, an address — `pin` (only a mark on a map). Both places the module picks a property —
 * «Начать замер» and the drawing's link sheet — show `property`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { icons } from "@octo/design-tokens/src/icons";
import { FACT_ICON } from "@/ui/listCardLayout";

const src = readFileSync(join(__dirname, "../src/modules/gutters/list/StartScreen.tsx"), "utf8");
const link = readFileSync(join(__dirname, "../src/modules/gutters/draw/LinkSheet.tsx"), "utf8");
const rows = readFileSync(join(__dirname, "../src/features/client/AddressRows.tsx"), "utf8"); // its places (#5511)

describe("unit:gutterStartIcons — a place's row on «Начать замер»", () => {
  it("its icon is the property's, not the address's pin, nor the same drawing", () => {
    const lead = /start-place-[^\n]*lead=\{\{\s*icon:\s*"(\w+)"\s*\}\}/.exec(src)?.[1];
    expect(lead).toBe("property");
    expect(lead).not.toBe(FACT_ICON.addr);
    const draw = icons as Record<string, string>;
    expect(draw[lead!]).toBeTruthy();
    expect(draw[lead!]).not.toBe(draw[FACT_ICON.addr]);
  });
  it("the drawing's link sheet picks a place with the same icon", () => {
    expect(link).toMatch(/<AddressRows [^>]*testID="link"/);
    const icon = /-place-\$\{p\.id\}[\s\S]*?<Icon name="(\w+)"/.exec(rows)?.[1];
    expect(icon).toBe("property");
  });
});
