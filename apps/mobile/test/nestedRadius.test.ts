/**
 * Nested corners (DS §6.1а, founder 10.12.2026 #4044, #4045): the inner radius = the outer one − the gap between their edges
 * (padding + the outer frame), not under `radius.nestMin` 4. #4694 (founder 18.12, «одна форма»): it holds for SURFACES only — a
 * control (button, field, chip, tab, segment, icon button) takes its role's radius wherever it sits (`radiusRoles.test.ts`).
 * (1) the formula and every «outer → nested» pair of DS §6.1а; (2) each outer surface hands its nested radius on through
 * `NestRadius` with its own numbers; (3) a nested surface in `src/ui` takes `useNestedRadius(…)`, not a fixed `radius.inner`
 * (the old fixed ones — `FIXED_LEFT`, the list only shrinks); (4) a control never reads the nested radius.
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
    const want: Record<string, number> = { card: 4, cardInner: 4, record: 4, sheet: 8, inputWindow: 8, dialog: 4, listCard: 4, listCardCompact: 4 };
    for (const [k, v] of Object.entries(want)) expect([k, nestedRadius(NEST_OUTERS[k as keyof typeof NEST_OUTERS].r, NEST_OUTERS[k as keyof typeof NEST_OUTERS].pad)]).toEqual([k, v]);
  });
  it("the outers' numbers are the surfaces' own tokens", () => {
    expect(NEST_OUTERS.card).toEqual({ r: radius.card, pad: rhythm.cardPad });
    expect(NEST_OUTERS.sheet).toEqual({ r: component.sheetRadius, pad: space[4] });
    expect(NEST_OUTERS.inputWindow).toEqual({ r: component.sheetRadius, pad: space[4] });
    expect(NEST_OUTERS.dialog).toEqual({ r: radius.card, pad: space[5] });
    expect(NEST_OUTERS.listCard).toEqual({ r: radius.inner, pad: space[3] });
    expect(NEST_OUTERS.record).toEqual({ r: radius.inner, pad: space[3] });
  });
  it("FigureRow: the icon square is a surface inside the card — `radius.inner` (#4694)", () => {
    expect(component.figureRow.iconRadius).toBe(radius.inner);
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
  // #4661: `Card` picks its pair once (`own` — the block 22, the inner cell, the list's record 14) and hands `own.pad` on
  it("ui/surfaces.tsx: Card's own pair is card / cardInner / record, handed on by NestRadius", () => {
    const s = read("ui/surfaces.tsx");
    expect(s).toMatch(/const own = inner \? NEST_OUTERS\.cardInner : record \? NEST_OUTERS\.record : NEST_OUTERS\.card;/);
    expect(s.match(/<NestRadius r=\{r\} pad=\{own\.pad\}/g)?.length).toBe(2);
  });
  for (const [f, k] of OUTER_FILES.filter(([f]) => f !== "ui/surfaces.tsx"))
    it(`${f} provides «${k}»`, () => {
      expect(read(f)).toMatch(new RegExp(`<NestRadius[^>]*NEST_OUTERS\\.${k}\\b`));
    });
});

describe("nested corners: nested surfaces take the outer's radius", () => {
  // a fixed radius left on a surface that can lie in a card or a sheet; the list only shrinks
  const FIXED_LEFT: Record<string, number> = {};
  const CONSUMERS = [
    "ui/figures.tsx", "ui/accessNote.tsx", "ui/banner.tsx", "ui/optionTile.tsx",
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
  for (const [f, k] of [["nav/Fab.tsx", "sheet"]] as const) // #4331: the Gutters overview's parts band is gone; #4694: the showcase's Rows takes `radius.inner`
    it(`${f}: rounds by the ${k}'s pair`, () => {
      expect(read(f)).toMatch(new RegExp(`nestedRadius\\(NEST_OUTERS\\.${k}\\.r, NEST_OUTERS\\.${k}\\.pad\\)`));
    });
  it("each consumer reads useNestedRadius", () => {
    for (const f of CONSUMERS) expect([f, /useNestedRadius\(/.test(read(f))]).toEqual([f, true]);
  });
  // #4694 (founder 18.12, «одна форма»): a field, a key, a switch row's frame is a control — its role's radius in a card or a sheet alike
  const CONTROLS = ["ui/controls.tsx", "ui/selectField.tsx", "ui/requiredForm.tsx", "ui/fracKeys.tsx", "ui/toggleRow.tsx", "features/StripeCheckout.tsx"];
  it("a control never reads the nested radius (#4694)", () => {
    for (const f of CONTROLS) expect([f, /useNestedRadius\(|useOuterNest\(|nestedRadius\(/.test(read(f))]).toEqual([f, false]);
  });
});

// #4098 (founder #4092: «глобально во всей DS с формулой»): the whole app, not a list of files — a fixed corner anywhere in src is
// either an outer surface, a flush one (gap 0 — the outer's R), a capsule, or an exception of DS §6.1а by name; the list only shrinks
describe("nested corners: the whole app (#4098)", () => {
  const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
  const walk = (d: string): string[] => readdirSync(join(SRC, d)).flatMap((n) => (statSync(join(SRC, d, n)).isDirectory() ? walk(`${d}/${n}`) : /\.tsx?$/.test(n) ? [`${d}/${n}`] : []));
  // #4045 п.24: a corner in a string too (`${radius.field}px` — the look handed to Stripe's fields)
  // #4694: `radius.inner` is the role of a surface inside a card, `radius.field` a control's — neither is a fixed outer corner now
  const FIXED = /borderRadius:\s*(`\$\{)?(radius\.(card|tip)|\d+)/;
  const fixedIn = (f: string) => read(f).split("\n").filter((l) => FIXED.test(l) && !/useNestedRadius|nest\b|ds-allow/.test(l)).length;
  // #4694: a corner by `radius.inner` (a surface in a card) or a control's role is no longer counted here — only `radius.card` / `tip` / a number
  // file → the fixed corners left (#4098, checked one by one 10.12.2026): «outer» — the surface itself (its nested ones take its pair),
  // «flush» — gap 0, the outer's R; «exception N» — DS §6.1а «Исключения». The list only shrinks.
  const ALLOWED: Record<string, number> = {
    // #4694 (roles): CardBar, the hint, the menu, the toast and the record now take their role's token — off the list
    "ui/surfaces.tsx": 1, // exception 3: the «Esc» key plate in the head's row
    "ui/pickerSheet.tsx": 1, // exception 2: a part's picture, not at the sheet's corner
    "ui/figures.tsx": 2, // outer: the FigureRow card (114) and the TimeSlot card (290)
    "ui/templates/parts.tsx": 1, // outer: the template's framed preview
    "ui/statTile.tsx": 1, // outer: the tile
    "ui/summaryPlate.tsx": 1, // the «＋» cell's tooltip bubble (`radius.tip`, #4819) — a tip of its own, over the cell
    "ui/toolbar.tsx": 2, // outer: the toolbar plate (`radius.card`) and its long-press tip (`radius.tip`) (#4750)
    "ui/mainStep.tsx": 1, // outer: the step's card
    "ui/collapsible.tsx": 1, // exception 2: the small preview at the row's end
    "ui/arcColorPicker.tsx": 1, // exception 2: the fan's colour cards, free over the window
    "nav/SearchEntry.tsx": 1, // exception 2: «⌘K» in the search entry
    "features/dnd.tsx": 2, // outer: the carried card
    "features/showcase/Tokens.tsx": 1, // exception 3: a colour sample of the showcase
    "features/showcase/Rows.tsx": 1, // outer: the showcase's own card
    "app/estimate/new.tsx": 1, // flush: the «bad» frame round the lines' group, the group's R
  };
  // the module's own list (DS §6.1а; the Gutters chat takes them, #4098): only shrinks
  const MODULE_LEFT: Record<string, number> = { "modules/gutters/draw/DrawScreen.tsx": 4 };
  const files = ["app", "features", "ui", "nav", "modules"].flatMap(walk);
  it("no fixed corner outside the named places", () => {
    const over = files.map((f) => [f, fixedIn(f), ALLOWED[f] ?? MODULE_LEFT[f] ?? 0] as const).filter(([, n, max]) => n > max);
    expect(over).toEqual([]);
  });
  it("the lists only shrink: a named place that has none left is taken off", () => {
    const stale = Object.entries({ ...ALLOWED, ...MODULE_LEFT }).filter(([f, max]) => fixedIn(f) < max).map(([f]) => f);
    expect(stale).toEqual([]);
  });
  it("#4098 step 2: the time column of a record, the toggle row's frame, the document's paper take the outer's radius", () => {
    expect(read("ui/listCard.tsx")).toMatch(/const timeR = useNestedRadius\(radius\.field\)/);
    expect(read("ui/toggleRow.tsx")).toMatch(/borderRadius: radius\.field/); // #4694: a control — the field's role, not the nested radius
    expect(read("features/DocPagesView.tsx")).toMatch(/useNestedRadius\(radius\.tip\)/);
  });
  it("#4045 п.9: the «⌄» panel of ObjectHeader is an outer — it hands its nested ones the card's pair (22 − 16 = 6)", () => {
    expect(read("ui/objectHeader.tsx")).toMatch(/<NestRadius r=\{NEST_OUTERS\.card\.r\} pad=\{NEST_OUTERS\.card\.pad\}>\s*\{p\.details\}/);
  });
  it("#4694: Stripe's fields on /p/ are fields — `radius.field`, handed to Stripe as px", () => {
    expect(read("features/StripeCheckout.tsx")).toMatch(/const fieldR = radius\.field;/);
    expect(read("features/StripeCheckout.tsx")).toMatch(/borderRadius: `\$\{fieldR\}px`/);
  });
  it("the portal's company logo rounds by the card's pair (in a Card, 22 − 16 = 6)", () => {
    expect(read("app/p/[token].tsx")).toMatch(/nestedRadius\(NEST_OUTERS\.card\.r, NEST_OUTERS\.card\.pad\)/);
  });
});
