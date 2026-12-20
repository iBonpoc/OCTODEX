/**
 * «Заливка» — the one look of a chosen item (DS «Выделение выбранного», #1306): a neutral raised fill + the small shadow, never
 * the accent (rule 2) and never an ink frame. The guards read the sources of the controls that show a choice.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, themes } from "@octo/design-tokens";
import { fillStyle, fillStyleFlat, selectedFrame } from "../src/ui/fill";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");

describe("«Выбранное» of the chosen (#1306 → #4890, variant «Е»)", () => {
  it("a 2 acc frame, no fill, no shadow; the light theme adds the outer 1 accEdge edge", () => {
    const dark = selectedFrame(themes.dark) as Record<string, unknown>;
    const light = selectedFrame(themes.light) as Record<string, unknown>;
    expect(dark).toEqual({ borderWidth: component.selectedBorder, borderColor: themes.dark.acc });
    expect(light.borderWidth).toBe(component.selectedBorder);
    expect(light.borderColor).toBe(themes.light.acc);
    expect(light.boxShadow).toBe(`0 0 0 ${component.hairline}px ${themes.light.accEdge}`);
    expect(dark.backgroundColor).toBeUndefined();
    expect(light.backgroundColor).toBeUndefined();
    expect(fillStyleFlat(themes.dark)).toEqual(fillStyle(themes.dark));
  });
  it("ChoiceChips, MultiChips and the filter bar take it", () => {
    for (const f of ["ui/controls.tsx", "ui/filterBar.tsx"]) expect(src(f), f).toMatch(/fillStyle\(c\)/);
  });
  // DS §12.12 (design/gorix-ds/GORIX-DS.md §12.12, founder 21.11) changed two of these: the tab bar's active tab is the yellow icon and
  // word with NO fill under it; the segment's chosen one is the chosen cell `surf3` — or, with `accent`, the screen's one yellow
  it("the tab bar has no frame under the active tab; the segment's pill is framed, no fill", () => {
    const bar = src("nav/TabBar.tsx");
    expect(bar).not.toMatch(/fillStyle|backgroundColor: c\.acc/);
    expect(bar).toMatch(/sel \? c\.accText : c\.mut/);
    const ctl = src("ui/controls.tsx");
    expect(ctl).toMatch(/const chosenBg = "transparent"/);
    expect(ctl).toMatch(/\.\.\.selectedFrame\(c\) \}, pill\]/);
  });
  it("the chosen is never an ink frame and never a filled yellow", () => {
    const c = src("ui/controls.tsx");
    expect(c).not.toMatch(/sel \? c\.acc/);
    expect(c).not.toMatch(/sel \? c\.ink : c\.bd/);
    expect(src("ui/filterBar.tsx")).not.toMatch(/sel \? c\.ink : c\.bd|active \? c\.ink : c\.bd/);
    expect(src("nav/TabBar.tsx")).not.toMatch(/borderColor: c\.ink/);
  });
  it("cards: no ink frame, a check; days and tiles: the frame, no check (#4890)", () => {
    expect(src("ui/listCard.tsx")).not.toMatch(/selected \? c\.ink : c\.bd/);
    expect(src("ui/listCard.tsx")).toMatch(/SelectedCheck/);
    expect(src("ui/dayStrip.tsx")).not.toMatch(/SelectedCheck/);
    expect(src("ui/optionTile.tsx").replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/CheckMark/);
  });
  it("DateField's calendar: the states by shape (DS А7 table, review of wave 5б) — chosen an ink circle, today a ring; no corner check", () => {
    const t = src("features/DatePick.tsx");
    expect(t).toMatch(/backgroundColor: s\.selected \? c\.ink : "transparent"/);
    expect(t).toMatch(/borderWidth: s\.today && !s\.selected \? component\.selectedBorder : 0/);
    expect(t).not.toMatch(/SelectedCheck/);
    expect(t).not.toMatch(/selected \? c\.ink : c\.bd/);
  });
  it("a chosen chip of several carries a check icon, not «✓ » as text", () => {
    const c = src("ui/controls.tsx");
    expect(c).not.toMatch(/"✓ "/);
  });
});

