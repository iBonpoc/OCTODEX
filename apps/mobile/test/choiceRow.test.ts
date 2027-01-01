import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, size, space } from "@octo/design-tokens";
import {
  choiceAccessory,
  choiceHairlineInset,
  choiceHints,
  choiceKeepsMarkPlace,
  choiceLeadSlot,
  choiceLeadWidth,
  choiceRole,
  choiceRowHeight,
  choiceSaid,
  choiceShowsValue,
} from "../src/ui/choiceRowRule";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", "ui", f), "utf8");

/** DS §9в (#3388, founder «да» 02.12.2026 — #3429): one row of a choice window */
describe("ChoiceRow: what stands on the right", () => {
  it("a chosen value — the check; not chosen — nothing, but the place is kept", () => {
    expect(choiceAccessory({ kind: "choice", selected: true })).toBe("check");
    expect(choiceAccessory({ kind: "choice", selected: false })).toBe("none");
    expect(choiceKeepsMarkPlace({ kind: "choice" })).toBe(true);
  });
  it("a choice never has «›», even if asked", () => {
    expect(choiceAccessory({ kind: "choice", next: true })).toBe("none");
    expect(choiceAccessory({ kind: "choice", selected: true, next: true })).toBe("check");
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
    expect(choiceKeepsMarkPlace({ kind: "action" })).toBe(false);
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
  it("no fill and no own yellow on a chosen row; the frame is `chosenRow`, the mark is the shared CheckMark `ink`", () => {
    for (const f of ["choiceRow.tsx", "choiceList.tsx", "actionList.tsx"]) {
      const s = src(f);
      expect(s, f).not.toMatch(/\bc\.acc\b|accFill|fillStyle\(/);
      expect(s, f).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}\b/);
      expect(s, f).not.toMatch(/SelectedCheck/);
    }
    expect(src("choiceRow.tsx")).toMatch(/<CheckMark/);
    expect(src("choiceRow.tsx")).toMatch(/chosenRow\(/);
  });
});
