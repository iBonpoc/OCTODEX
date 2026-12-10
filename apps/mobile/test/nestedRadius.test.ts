/**
 * Nested corners (DS §6.1а, founder 10.12.2026 #4044, #4045): the inner radius = the outer one − the gap between their edges
 * (padding + the outer frame), not under `radius.nestMin` 4; capsules and circles are not under the rule (no corner).
 * (1) the formula and every «outer → nested» pair of DS §6.1а; (2) each outer surface hands its nested radius on through
 * `NestRadius` with its own numbers; (3) a nested surface in `src/ui` takes `useNestedRadius(…)`, not a fixed `radius.inner` /
 * `radius.field` (the old fixed ones — `FIXED_LEFT`, the list only shrinks).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { component, nestedRadius, radius, rhythm, space } from "@octo/design-tokens";
import { NEST_OUTERS } from "../src/ui/nestedRadiusPairs";

const SRC = join(__dirname, "..", "src");
const read = (f: string) => readFileSync(join(SRC, f), "utf8");

describe("nested corners: the formula (DS §6.1а)", () => {
  it("outer − padding − frame, not under 4", () => {
    expect(nestedRadius(22, 16)).toBe(6);
    expect(nestedRadius(24, 16)).toBe(8);
    expect(nestedRadius(14, 12)).toBe(4); // 2 → the floor
    expect(nestedRadius(22, 12)).toBe(10);
    expect(nestedRadius(22, 20)).toBe(4);
    expect(nestedRadius(22, 0)).toBe(22);
    expect(nestedRadius(22, 16, 1)).toBe(5);
    expect(radius.nestMin).toBe(4);
  });
  it("the pairs of DS §6.1а", () => {
    const want: Record<string, number> = { card: 6, cardInner: 4, sheet: 8, inputWindow: 8, dialog: 4, listCard: 4, listCardCompact: 4 };
    for (const [k, v] of Object.entries(want)) expect([k, nestedRadius(NEST_OUTERS[k as keyof typeof NEST_OUTERS].r, NEST_OUTERS[k as keyof typeof NEST_OUTERS].pad)]).toEqual([k, v]);
  });
  it("the outers' numbers are the surfaces' own tokens", () => {
    expect(NEST_OUTERS.card).toEqual({ r: radius.card, pad: rhythm.cardPad });
    expect(NEST_OUTERS.sheet).toEqual({ r: component.sheetRadius, pad: space[4] });
    expect(NEST_OUTERS.inputWindow).toEqual({ r: component.sheetRadius, pad: space[4] });
    expect(NEST_OUTERS.dialog).toEqual({ r: radius.card, pad: space[5] });
    expect(NEST_OUTERS.listCard).toEqual({ r: radius.inner, pad: space[3] });
  });
  it("FigureRow: the icon square in the 22 card 12 from its edges", () => {
    expect(component.figureRow.iconRadius).toBe(nestedRadius(radius.card, space[3]));
  });
});

describe("nested corners: outers hand the radius on", () => {
  const OUTER_FILES: [string, string][] = [
    ["ui/surfaces.tsx", "card"],
    ["ui/surfaces.tsx", "cardInner"],
    ["ui/overlays.tsx", "sheet"],
    ["modules/gutters/draw/InputWindow.tsx", "inputWindow"],
    ["ui/confirmDialog.tsx", "dialog"],
    ["ui/listCard.tsx", "listCard"],
  ];
  for (const [f, k] of OUTER_FILES)
    it(`${f} provides «${k}»`, () => {
      expect(read(f)).toMatch(new RegExp(`<NestRadius[^>]*NEST_OUTERS\\.${k}\\b`));
    });
});

describe("nested corners: nested surfaces take the outer's radius", () => {
  // a fixed radius left on a surface that can lie in a card or a sheet; the list only shrinks
  const FIXED_LEFT: Record<string, number> = {};
  const CONSUMERS = [
    "ui/controls.tsx", "ui/selectField.tsx", "ui/figures.tsx", "ui/accessNote.tsx", "ui/banner.tsx", "ui/optionTile.tsx", "ui/requiredForm.tsx", "ui/fracKeys.tsx",
    // PR Б (#4045): photos, the signature pad, the lead's photos, the company logo — they lie in a card or a sheet
    "features/PhotoStrip.tsx", "features/SignaturePad.tsx", "features/lead/LeadCard.tsx", "app/company/[section].tsx",
    // PR В (#4045 п.49а): the tape of the Gutters input window
    "modules/gutters/draw/Tape.tsx",
  ];
  for (const f of CONSUMERS)
    it(`${f}: no fixed inner / field radius`, () => {
      const lines = read(f).split("\n").filter((l) => /borderRadius:\s*(radius\.(inner|field)|inner \? radius\.inner)/.test(l) && !/useNestedRadius|nest\b|ds-allow/.test(l));
      expect(lines.length, lines.join("\n")).toBeLessThanOrEqual(FIXED_LEFT[f] ?? 0);
    });
  // a surface that draws its own outer (the row lies in the FabSheet's own Sheet; the showcase sample in its own Card) takes the pair directly
  for (const [f, k] of [["nav/Fab.tsx", "sheet"], ["features/showcase/Rows.tsx", "card"], ["modules/gutters/view/ViewScreen.tsx", "card"]] as const)
    it(`${f}: rounds by the ${k}'s pair`, () => {
      expect(read(f)).toMatch(new RegExp(`nestedRadius\\(NEST_OUTERS\\.${k}\\.r, NEST_OUTERS\\.${k}\\.pad\\)`));
    });
  it("each consumer reads useNestedRadius", () => {
    for (const f of CONSUMERS) expect([f, /useNestedRadius\(/.test(read(f))]).toEqual([f, true]);
  });
});
