/**
 * #5562 (founder 31.12, question 69): a chosen row is a yellow frame and a «✓» — the same for one of many and for several, no
 * squares, no circles. One look, one place: `chosenRow` of `ui/fill.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, themes } from "@octo/design-tokens";
import { chosenRow, selectedFrame } from "../src/ui/fill";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");

describe("unit:chosen-row", () => {
  it("chosen: the «Выбранное» frame; not chosen: the same width, unseen — the row does not jump", () => {
    for (const theme of [themes.dark, themes.light]) {
      expect(chosenRow(theme, true, 8)).toEqual({ ...selectedFrame(theme), borderRadius: 8 });
      expect(chosenRow(theme, false, 8)).toEqual({ borderWidth: component.selectedBorder, borderColor: "transparent", borderRadius: 8 });
    }
  });
  it("every list of a choice takes it", () => {
    for (const f of ["ui/choiceRow.tsx", "ui/optionRow.tsx", "ui/overlays.tsx", "ui/pickerSheet.tsx", "ui/groupedList.tsx", "features/lead/SourcePicker.tsx"])
      expect(src(f), f).toMatch(/chosenRow\(|chosenBleed\(|selectedFrame\(/);
  });
});
