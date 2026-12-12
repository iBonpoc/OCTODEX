/**
 * #3995 (DS §7.5): the words under an action row are the row's own `hint` — under the words, on their edge, read aloud as the button's
 * hint; a screen sets no inset of its own for them (the outlet's window had `paddingLeft: component.valueIcon + space[2]`).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("unit:actionRowHint — ActionRow `hint` (#3995)", () => {
  const ui = read("../src/ui/multiValueField.tsx");
  it("the row: the hint is a caption `mut` under the words (inside the press), said to the screen reader", () => {
    expect(ui).toMatch(/hint\?: string;/);
    expect(ui).toContain("accessibilityHint={hint}");
    expect(ui).toContain('{hint ? <View testID={hintTestID}><T v="caption" tone="mut">{hint}</T></View> : null}');
  });
  it("the outlet's window uses it — no inset of its own under the row", () => {
    const panel = read("../src/modules/gutters/draw/AttrPanel.tsx");
    expect(panel).toMatch(/<ActionRow testID="attr-outlet-unmake"[\s\S]{0,300}hint=\{t\(nowhere \? "mod\.gutters\.check\.outlet_nowhereWin" : "mod\.gutters\.outlet\.unmakeHint"\)\}/);
    expect(panel).not.toContain("paddingLeft: component.valueIcon + space[2]");
  });
  it("the showcase has a sample, its words in three languages", () => {
    expect(read("../src/features/showcase/Choice.tsx")).toContain('testID="showcase-action-row-hint"');
    for (const d of [ru, en, es] as unknown as Record<string, string>[]) {
      expect(d["ds.ch.actionHint.label"]).toBeTruthy();
      expect(d["ds.ch.actionHint.hint"]).toBeTruthy();
    }
  });
});
