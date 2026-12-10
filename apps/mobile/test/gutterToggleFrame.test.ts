import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * DS §11 п.17а (#3970, #4006): in a form a `ToggleRow` is a field among fields — in the field's frame. The Gutters part windows
 * (gutter, downspout, corner) are forms of framed fields: their switches carry no `variant="row"` (that is for a row in a group card).
 */
const read = (p: string) => readFileSync(new URL(`../src/modules/gutters/draw/${p}`, import.meta.url), "utf8");
describe("Gutters part windows: switches in the field's frame (DS §11 п.17а)", () => {
  for (const f of ["AttrPanel.tsx", "CornerSheet.tsx", "DrawScreen.tsx"]) {
    it(`${f}: no ToggleRow variant="row"`, () => {
      expect(read(f)).not.toMatch(/<ToggleRow[^>]*variant="row"/);
    });
  }
});
