/**
 * #1306 «Заливка» in the Gutters module (DS «Выделение выбранного»): the chosen option of the attribute panel and of the settings is a
 * raised fill + `check` — not an ink frame (`selectedBorder`) and not a «✓ » written as text. The module's two places were left on the old look.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(join(__dirname, "..", "src", "modules", "gutters", rel), "utf8");

describe("the module's chosen options use «Заливка»", () => {
  // #2412 G1: the attribute panel has no options of its own any more — every value is a SelectField (DS §9б: ⌄ a menu, › a list)
  it("the attribute panel picks every value through SelectField: no chips, no tiles of its own", () => {
    const s = read("draw/AttrPanel.tsx");
    expect(s).toMatch(/<SelectField/);
    expect(s).not.toMatch(/ChoiceChips|<SelectedCheck|fillStyle|selectedBorder/);
  });
  // #4463: the settings pick through SelectField (one) and OptionRows multiple (several, the CheckMark) — no chips of their own
  it("the settings have no chips or fills of their own", () => {
    for (const f of ["settings/SettingsScreen.tsx", "settings/GutterPage.tsx", "settings/DownspoutPage.tsx", "settings/HangersPage.tsx"]) {
      expect(read(f), f).not.toMatch(/ChoiceChips|MultiChips|fillStyle|selectedBorder|"✓ "/);
    }
  });
});

