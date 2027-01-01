/**
 * #5562 (founder 31.12, question 73): «where I am» is a yellow frame — the field with the cursor and the field opened by a press —
 * in the theme colour `focus` (light theme: the dark yellow), never `ink`. An error or an attention frame wins.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, themes } from "@octo/design-tokens";
import { fieldFrame } from "../src/ui/floatLabelRule";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");

describe("unit:focus-frame", () => {
  for (const c of [themes.dark, themes.light]) {
    it("at rest the field's own frame, with the cursor the `focus` one, wider", () => {
      expect(fieldFrame(c, false)).toEqual({ color: c.bdField, width: component.hairline });
      expect(fieldFrame(c, true)).toEqual({ color: c.focus, width: component.floatField.focusW });
    });
    it("an error stays red with the cursor in the field", () => {
      expect(fieldFrame(c, true, c.status.bad.text)).toEqual({ color: c.status.bad.text, width: component.hairline });
    });
  }
  it("the text field, the choice field and the chosen colour take it; no `ink` frame of a focus", () => {
    expect(src("ui/controls.tsx")).toMatch(/fieldFrame\(c, focused, toned\)/);
    expect(src("ui/controls.tsx")).not.toMatch(/focusFrame \? c\.ink/);
    expect(src("ui/selectField.tsx")).toMatch(/fieldFrame\(c, opened, /);
    expect(src("ui/arcColorPicker.tsx")).toMatch(/chosen \? c\.focus/);
  });
});
