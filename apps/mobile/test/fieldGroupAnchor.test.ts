import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { space } from "@octo/design-tokens";
import { scrollToGroup } from "@/ui/fieldGroupAnchor";

/** #3772 п.2: a wrong first field of a titled group is scrolled to with the title in sight («Кто» was cut by the header) */
describe("scrollToGroup", () => {
  it("the first field right under the group's title → the group", () => {
    expect(scrollToGroup(140, 100, 40)).toBe(true);
    expect(scrollToGroup(149, 100, 40)).toBe(true); // a floating label's room above the frame (~9)
  });
  it("a field further down the group → the field itself (the title may scroll away)", () => {
    expect(scrollToGroup(140 + space[3] + 1, 100, 40)).toBe(false);
    expect(scrollToGroup(220, 100, 40)).toBe(false);
  });
  it("a group with no title → the field", () => {
    expect(scrollToGroup(100, 100, 0)).toBe(false);
  });
  it("the three places that register a required field also register its group (guards the guard)", () => {
    for (const f of ["../src/ui/controls.tsx", "../src/ui/selectField.tsx", "../src/ui/requiredForm.tsx"]) {
      const s = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(s, f).toMatch(/useFieldScroll\(field\);\s*useFieldGroup\(field\);/);
    }
    const g = readFileSync(new URL("../src/ui/surfaces.tsx", import.meta.url), "utf8");
    expect(g).toMatch(/<FieldGroupAnchorCtx\.Provider value=\{anchor\}>/);
  });
});
