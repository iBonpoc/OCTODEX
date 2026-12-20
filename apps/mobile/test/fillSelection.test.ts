/**
 * «Заливка» — the one look of a chosen item (DS «Выделение выбранного», #1306): a neutral raised fill + the small shadow, never
 * the accent (rule 2) and never an ink frame. The guards read the sources of the controls that show a choice.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { themes } from "@octo/design-tokens";
import { fillStyleFlat } from "../src/ui/fill";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");
/** the code without comments (a comment may name what is gone) */
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("«Выбранное» of the chosen (#1306 → #4890)", () => {
  it("the chosen is the solid accent: acc fill, onAcc ink, accEdge frame — one role, no shadow", () => {
    const f = code("ui/fill.ts");
    expect(f).toMatch(/fill: c\.acc, on: c\.onAcc, edge: c\.accEdge/);
    expect(f).not.toMatch(/shadow|elevation|surf2/);
  });
  it("ChoiceChips, MultiChips and the filter bar take it", () => {
    for (const f of ["ui/controls.tsx", "ui/filterBar.tsx"]) expect(src(f), f).toMatch(/fillStyle\(c\)/);
  });
  it("a moving slider is the same fill without any shadow (#1354)", () => {
    const flat = code("ui/fill.ts").match(/export function fillStyleFlat[\s\S]*?\n}/)?.[0] ?? "";
    expect(flat).toMatch(/fillStyle\(c\)/);
    expect(flat).not.toMatch(/shadow|elevation/);
  });
  // DS §12.12 (design/gorix-ds/GORIX-DS.md §12.12, founder 21.11) changed two of these: the tab bar's active tab is the yellow icon and
  // word with NO fill under it; the segment's chosen one is the chosen cell `surf3` — or, with `accent`, the screen's one yellow
  it("the tab bar has no fill under the active tab; the segment's slider is the solid accent, no shadow", () => {
    const bar = src("nav/TabBar.tsx");
    expect(bar).not.toMatch(/fillStyle|backgroundColor: c\.acc/);
    expect(bar).toMatch(/sel \? c\.accText : c\.mut/);
    const ctl = src("ui/controls.tsx");
    expect(ctl).toMatch(/const chosenBg = c\.acc;/);
    expect(ctl).toMatch(/const chosenFg = c\.onAcc;/);
  });
  it("the chosen is never an ink frame", () => {
    const c = src("ui/controls.tsx");
    expect(c).not.toMatch(/sel \? c\.ink : c\.bd/);
    expect(src("ui/filterBar.tsx")).not.toMatch(/sel \? c\.ink : c\.bd|active \? c\.ink : c\.bd/);
    expect(src("nav/TabBar.tsx")).not.toMatch(/borderColor: c\.ink/);
  });
  it("cards: no ink frame, a check; days and tiles: the solid accent, no check (#4890)", () => {
    expect(src("ui/listCard.tsx")).not.toMatch(/selected \? c\.ink : c\.bd/);
    expect(src("ui/listCard.tsx")).toMatch(/SelectedCheck/);
    expect(src("ui/dayStrip.tsx")).not.toMatch(/SelectedCheck/);
    expect(code("ui/optionTile.tsx")).not.toMatch(/CheckMark/);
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

/** the fill must be seen: «surf2» over the track of a segment / the ground of a chip, measured per theme (WCAG relative luminance) */
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (s: string) => {
  const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([.\d]+))?\)/)!;
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) };
};
const over = (top: string, base: number[]) => {
  const t = top.startsWith("#") ? { rgb: hex(top), a: 1 } : rgba(top);
  return base.map((b, i) => Math.round(b + (t.rgb[i]! - b) * t.a));
};
const lum = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
describe("the chosen is seen in both themes", () => {
  for (const t of ["dark", "light"] as const) {
    it(`${t}: the onAcc ink on the acc fill reads ≥ 4.5 : 1 (the frame accEdge carries the shape)`, () => {
      const c = themes[t];
      const track = over(c.track, hex(c.bg));
      const fill = over(fillStyleFlat(c).backgroundColor as string, track);
      const ink = hex(c.onAcc);
      const r = (x: number[], y: number[]) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
      expect(r(fill, ink)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
