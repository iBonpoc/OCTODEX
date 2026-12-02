import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, size, space } from "@octo/design-tokens";
import {
  choiceAccessory,
  choiceHairlineInset,
  choiceHints,
  choiceLeadSlot,
  choiceLeadWidth,
  choiceRole,
  choiceRowHeight,
  choiceSaid,
  choiceShowsValue,
  choiceMarkKind,
  choiceMarkLook,
} from "../src/ui/choiceRowRule";
import { fitMenuMaxW } from "../src/ui/menuLayout";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", "ui", f), "utf8");

/** DS §9в (#3388, founder «да» 02.12.2026 — #3429): one row of a choice window */
describe("ChoiceRow: the circle on the left (founder 02.12.2026, #2527: «Кружок слева»)", () => {
  it("a choice has nothing on the right, chosen or not, even if «›» is asked", () => {
    expect(choiceAccessory({ kind: "choice", selected: true })).toBe("none");
    expect(choiceAccessory({ kind: "choice", selected: false })).toBe("none");
    expect(choiceAccessory({ kind: "choice", next: true })).toBe("none");
    expect(choiceAccessory({ kind: "choice", selected: true, next: true })).toBe("none");
  });
  it("one of many — the radio circle; several — the circle with a check; an action — no mark", () => {
    expect(choiceMarkKind("choice")).toBe("one");
    expect(choiceMarkKind("choice", false)).toBe("one");
    expect(choiceMarkKind("choice", true)).toBe("several");
    expect(choiceMarkKind("action")).toBeNull();
    expect(choiceMarkKind("action", true)).toBeNull();
  });
  it("not chosen — an empty ring `mut`, the same for one and several (the row does not jump when chosen)", () => {
    expect(choiceMarkLook("one", false)).toEqual({ ring: "mut", fill: "none", inner: "none" });
    expect(choiceMarkLook("several", false)).toEqual({ ring: "mut", fill: "none", inner: "none" });
  });
  it("chosen of one — the ring `ink` with a dot; chosen of several — filled `ink` with a check", () => {
    expect(choiceMarkLook("one", true)).toEqual({ ring: "ink", fill: "none", inner: "dot" });
    expect(choiceMarkLook("several", true)).toEqual({ ring: "ink", fill: "ink", inner: "check" });
  });
  it("the mark's sizes are tokens: 22, ring 1.5, dot 10, check 14", () => {
    expect(component.choiceRow).toMatchObject({ mark: 22, ring: 1.5, dot: 10, glyph: 14 });
    expect(component.choiceRow.dot).toBeLessThan(component.choiceRow.mark - 2 * component.choiceRow.ring);
  });
  it("an action done at once has NO «›» (it closes and gives a toast «Вернуть»)", () => {
    expect(choiceAccessory({ kind: "action" })).toBe("none");
    expect(choiceAccessory({ kind: "action", value: "Sarah" })).toBe("none");
    expect(choiceAccessory({ kind: "action", next: false })).not.toBe("next");
  });
  it("only an action that opens the next step has «›»", () => {
    expect(choiceAccessory({ kind: "action", next: true })).toBe("next");
  });
  it("an action never carries the check, even when called selected", () => {
    expect(choiceAccessory({ kind: "action", selected: true })).toBe("none");
  });
  it("the value `mut` is shown on an action row only", () => {
    expect(choiceShowsValue({ kind: "action", value: "Sarah Mitchell", next: true })).toBe(true);
    expect(choiceShowsValue({ kind: "choice", value: "Sarah Mitchell" })).toBe(false);
    expect(choiceShowsValue({ kind: "action" })).toBe(false);
  });
});

describe("ChoiceRow: sizes by tokens", () => {
  it("48 on a phone, 44 on 820 / 1280, 56 with a subtitle everywhere", () => {
    expect(choiceRowHeight({})).toBe(component.rowOption);
    expect(component.rowOption).toBe(48);
    expect(choiceRowHeight({ wide: true })).toBe(size.hitMin);
    expect(choiceRowHeight({ subtitle: true })).toBe(component.choiceRow.sub);
    expect(choiceRowHeight({ subtitle: true, wide: true })).toBe(56);
  });
  it("the lead: an icon 24, an avatar 32; a group keeps the widest", () => {
    expect(choiceLeadWidth({ icon: "send" })).toBe(size.iconMd);
    expect(choiceLeadWidth({ avatar: "IS" })).toBe(component.choiceRow.avatar);
    expect(choiceLeadWidth(undefined)).toBe(0);
    expect(choiceLeadSlot([undefined, { icon: "x" }, { avatar: "EP" }])).toBe(32);
    expect(choiceLeadSlot([undefined, undefined])).toBe(0);
  });
  it("the hairline starts from the text, not from the card's edge", () => {
    expect(choiceHairlineInset(0)).toBe(space[4]);
    expect(choiceHairlineInset(32)).toBe(space[4] + 32 + space[3]);
    // a choice: the circle stands first, the line starts after the circle and the avatar
    expect(choiceHairlineInset(32, true)).toBe(space[4] + component.choiceRow.mark + space[3] + 32 + space[3]);
    expect(choiceHairlineInset(0, true)).toBe(space[4] + component.choiceRow.mark + space[3]);
  });
});

describe("ChoiceRow: roles and what the screen reader hears", () => {
  it("one — radio, several — option, action — button", () => {
    expect(choiceRole("choice")).toBe("radio");
    expect(choiceRole("choice", true)).toBe("option");
    expect(choiceRole("action")).toBe("button");
    expect(choiceRole("action", true)).toBe("button");
  });
  it("the title, the subtitle and the value, in that order", () => {
    expect(choiceSaid("Кто", undefined, "Sarah Mitchell")).toBe("Кто, Sarah Mitchell");
    expect(choiceSaid("Ivan", "Выездов: 2")).toBe("Ivan, Выездов: 2");
  });
});

describe("ChoiceRow: the screen reader's hint (DS §9в.1, review of PR #3492)", () => {
  it("a step says it opens the next step; a separate screen says so", () => {
    expect(choiceHints({ kind: "action", next: true })).toEqual(["next"]);
    expect(choiceHints({ kind: "action", next: true, screen: true })).toEqual(["screen"]);
  });
  it("a dangerous row says it is dangerous, after the step", () => {
    expect(choiceHints({ kind: "action", danger: true })).toEqual(["danger"]);
    expect(choiceHints({ kind: "action", danger: true, next: true })).toEqual(["next", "danger"]);
  });
  it("an action done at once and a choice have no hint", () => {
    expect(choiceHints({ kind: "action" })).toEqual([]);
    expect(choiceHints({ kind: "choice", next: true, danger: true })).toEqual([]);
  });
  it("an icon at the avatar's size takes the avatar's place («Не назначать»)", () => {
    expect(choiceLeadWidth({ icon: "minusCircle", large: true })).toBe(component.choiceRow.avatar);
  });
});

describe("ChoiceRow: the look is only tokens and the shared mark (rule 1, 29)", () => {
  it("no fill and no `acc` on a chosen row; the mark is the shared ChoiceMark on the left, no check on the right", () => {
    for (const f of ["choiceRow.tsx", "choiceList.tsx", "actionList.tsx", "choiceMark.tsx"]) {
      const s = src(f);
      expect(s, f).not.toMatch(/\bc\.acc\b|accFill|fillStyle\(/);
      expect(s, f).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}\b/);
      expect(s, f).not.toMatch(/SelectedCheck/);
    }
    const row = src("choiceRow.tsx");
    expect(row).toMatch(/<ChoiceMark/);
    expect(row).not.toMatch(/<CheckMark/);
    // the circle comes before the lead (avatar / icon) in the row
    expect(row.indexOf("<ChoiceMark")).toBeLessThan(row.indexOf("<Avatar"));
  });
  it("CheckMark has no «row» placement — a chosen row is the circle on the left (review #3710)", () => {
    const s = src("checkMark.tsx");
    expect(s).not.toMatch(/placement\?: "row"|"row" \|/);
    expect(s).toMatch(/position: "absolute"/);
  });
  it("no check on the right of a choice row: `name=\"check\"` only in the files named here (DS §9в.1 «Исключения»; the list only shrinks)", () => {
    const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
    const root = join(__dirname, "..", "src");
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
      });
    const found = walk(root)
      .filter((p) => /name="check"/.test(readFileSync(p, "utf8")))
      .map((p) => p.slice(root.length + 1).replace(/\\/g, "/"))
      .sort();
    /** a check that is NOT the mark of a chosen value in a row — each with its reason (DS §9в.1 «Исключения») */
    const ALLOWED: Record<string, string> = {
      "ui/choiceMark.tsx": "the circle of several draws its check inside",
      "ui/checkMark.tsx": "a tile's corner (OptionTile, ArcColorPicker)",
      "ui/selectedCheck.tsx": "old tile / open-card mark, leaves by the waves of spec 56",
      "ui/doneCircle.tsx": "a deed done (checkbox), not a choice",
      "ui/checklistProgress.tsx": "«all done» of a checklist",
      "ui/stepLine.tsx": "a step passed",
      "ui/viewTabs.tsx": "a step passed in the steps tabs",
      "ui/controls.tsx": "the path of steps; MultiChips (forbidden, leaves with spec 56)",
      "ui/filterBar.tsx": "a filter chip's own checkbox",
      "ui/listCard.tsx": "a task's done box in an old ListCard (LISTCARD_LEFT)",
      "app/(tabs)/more.tsx": "«all synced» status",
      "app/visit/[id].tsx": "«paid / done» status card",
      "features/LegalAgree.tsx": "the consent checkbox",
      "features/LocationParts.tsx": "«on site» status",
      "features/lead/LeadSheets.tsx": "the icon of the action «Сделать клиентом»",
      "features/payments/PaySheet.tsx": "the receipt's «paid» status",
      "modules/gutters/settings/SettingsScreen.tsx": "Gutters settings chips (checkbox chips; wave G)",
    };
    const extra = found.filter((f) => !(f in ALLOWED));
    expect(extra, `a check outside the named files — a chosen row takes ChoiceMark (the circle on the left)`).toEqual([]);
    const stale = Object.keys(ALLOWED).filter((f) => !found.includes(f));
    expect(stale, "the list only shrinks: remove a file that no longer draws a check").toEqual([]);
  });
  it("the menu of people at a field grows to the field (review #3710): a value menu — up to 280; people — up to the field", () => {
    expect(fitMenuMaxW({ fieldW: 600, people: false })).toBe(component.select.menuMaxW);
    expect(fitMenuMaxW({ fieldW: 600, people: true })).toBe(600);
    expect(fitMenuMaxW({ fieldW: 358, people: true })).toBe(358);
    expect(fitMenuMaxW({ fieldW: 200, people: true })).toBe(component.select.menuMaxW);
  });
  // Gutters end (EndSheet) left this list: the founder chose two tiles with a picture for it (01.12, #3300, spec 72 §4.4) — OptionTiles
  // (choiceControls.test.ts places), not rows with the circle
  it("own choice sheets moved to the circle: Source, lead assignee, default owner, advance, company, status picker", () => {
    for (const f of ["features/lead/SourcePicker.tsx", "features/lead/LeadParts.tsx", "app/company/leads.tsx", "features/payments/AdvanceSheet.tsx", "features/CompanySwitcher.tsx"]) {
      const s = readFileSync(join(__dirname, "..", "src", f), "utf8");
      expect(s, f).toMatch(/<ChoiceLead/);
      expect(s, f).not.toMatch(/<CheckMark|SelectedCheck/);
    }
    expect(src("listCard.tsx")).toMatch(/<ChoiceMark on=\{!!o\.current\}/);
  });
  it("one look of the mark in the app: OptionRow, PickerSheet and the value menu draw the same ChoiceMark", () => {
    for (const f of ["optionRow.tsx", "pickerSheet.tsx", "overlays.tsx"]) {
      const s = src(f);
      expect(s, f).toMatch(/<ChoiceMark/);
      expect(s, f).not.toMatch(/<CheckMark/);
      expect(s, f).not.toMatch(/name="check"/);
    }
  });
});
