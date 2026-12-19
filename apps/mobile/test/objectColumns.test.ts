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
  it("#4283: no summary (the client, the lead) on a desktop — one column as wide as the left one, the right 360 kept empty", () => {
    expect(objectColumns("desktop", { summary: false, framed: false })).toBe("room");
    expect(objectColumns("desktop", { summary: false, framed: true })).toBe("one");
  });
  it("the showcase frame / the list panel — one column (the panel is 360 itself)", () => {
    expect(objectColumns("desktop", { summary: true, framed: true })).toBe("one");
  });
  it("the column is the list panel's width (Н-16: layout.sidePanel = component.panelW)", () => {
    expect(layout.sidePanel).toBe(component.panelW);
  });
});

// #4114 п.1 (DS §12.12 «Десктоп»): in the two columns the right one holds the client's row over the summary; the left has no row then
describe("ObjectScreen: the client's row moves to the right column (#4114)", () => {
  it("the side node is the contact, then the summary; the left top drops the contact when aside", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../src/ui/templates/ObjectScreen.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/node: <>\{p\.contact \?\? null\}\{p\.summary\}<\/>/);
    expect(src).toMatch(/\{objectContactShown\(\{ aside, place \}\) \? p\.contact \?\? null : null\}/);
  });
});
