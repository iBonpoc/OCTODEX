import { describe, expect, it } from "vitest";
import { component, layout } from "@octo/design-tokens";
import { objectColumns } from "../src/ui/templates/templateRules";

// DS §12.13.0 «Ширины» (#4015): 1280 — the summary in the right column 360; 390 / 820 — one column
describe("objectColumns (#4015)", () => {
  it("a desktop with a summary — the right column", () => {
    expect(objectColumns("desktop", { summary: true, framed: false })).toBe("aside");
  });
  it("phone and tablet — one column, whatever is given", () => {
    for (const device of ["phone", "tablet"] as const)
      for (const summary of [true, false]) for (const framed of [true, false]) expect(objectColumns(device, { summary, framed })).toBe("one");
  });
  it("no summary (a screen not moved to the slot yet) — one column on a desktop too", () => {
    expect(objectColumns("desktop", { summary: false, framed: false })).toBe("one");
  });
  it("the showcase frame / the list panel — one column (the panel is 360 itself)", () => {
    expect(objectColumns("desktop", { summary: true, framed: true })).toBe("one");
  });
  it("the column is the list panel's width (Н-16: layout.sidePanel = component.panelW)", () => {
    expect(layout.sidePanel).toBe(component.panelW);
  });
});
