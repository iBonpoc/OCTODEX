/** MainStep rules: layout variants and loading phases (BUILD-SPEC §1 MainStepBar). */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { component, font, motion, space } from "@octo/design-tokens";
import { barReasonShown, loadPhase, mainStepLayout, shrinkFloor, stackedBar, totalNeed } from "../src/ui/mainStepRules";

describe("mainStepLayout", () => {
  it("one main button", () => expect(mainStepLayout({})).toEqual({ layout: "single", secondInMore: false }));
  it("second + main in a row when the second label fits", () => {
    expect(mainStepLayout({ second: { label: "x".repeat(component.pair.labelMax) } })).toEqual({ layout: "pair", secondInMore: false });
  });
  it("a long second label goes into «⋯»", () => {
    expect(mainStepLayout({ second: { label: "x".repeat(component.pair.labelMax + 1) } })).toEqual({ layout: "single", secondInMore: true });
  });
  it("total + button; a second then goes into «⋯»", () => {
    expect(mainStepLayout({ total: { label: "Итого", value: "$1" } })).toEqual({ layout: "total", secondInMore: false });
    expect(mainStepLayout({ total: {}, second: { label: "Черновик" } })).toEqual({ layout: "total", secondInMore: true });
  });
  it("#3348: the hint stands over the buttons — it no longer pushes the second one into «⋯» (red before: single + secondInMore)", () => {
    expect(mainStepLayout({ second: { label: "Черновик" }, reason: "Нет подписи" })).toEqual({ layout: "pair", secondInMore: false });
    expect(mainStepLayout({ reason: "Нет подписи" })).toEqual({ layout: "single", secondInMore: false });
    expect(mainStepLayout({ total: {}, reason: "Нет подписи" }).layout).toBe("total");
  });
  it("#3348 (founder 02.12 «на всю длину и подсказку над ней»): the bar without a total — the hint first, then the button 44 across the bar", () => {
    const s = readFileSync(join(__dirname, "..", "src", "ui", "mainStep.tsx"), "utf8");
    expect(s).toMatch(/const wholeBar = placement === "bar" && layout !== "total"/);
    expect(s).toMatch(/size=\{wholeBar \|\| !\(outline \|\| main\.outline\) \? "bar" : undefined\}/);   // #4804: the object's main one is 44 too, the editor's with its sum as well
    expect(s).toMatch(/full=\{!byWords\}/);
    expect(s).toMatch(/const byWords = \(placement === "bar" && !wholeBar\) \|\| fit/);
    // the hint is drawn BEFORE the row of buttons in the whole bar
    const bar = s.slice(s.indexOf("if (wholeBar) {"), s.indexOf("let left: ReactNode"));
    expect(bar.indexOf("{reason}")).toBeGreaterThan(-1);
    expect(bar.indexOf("{reason}")).toBeLessThan(bar.indexOf("{button}"));
    // 2 : 3 with a second one on the left
    expect(bar).toMatch(/flex: 2/);
    expect(bar).toMatch(/flex: 3/);
    expect(component.button.hit).toBe(44);
  });
  it("#3348: the editor's `save` cannot be disabled (DS §11 п.3 — the main button of a form is always active)", () => {
    const s = readFileSync(join(__dirname, "..", "src", "ui", "templates", "EditorScreen.tsx"), "utf8");
    // #5318: a screen may have no step at all (`save?`), but a step it has is never disabled
    expect(s).toMatch(/save\??: Omit<MainAction, "disabled">/);
  });
});

describe("loadPhase", () => {
  it("idle when not loading", () => expect(loadPhase(false, 99999)).toBe("idle"));
  it("no spinner before spinnerDelayMs (a fast step does not flash)", () => {
    expect(loadPhase(true, 0)).toBe("wait");
    expect(loadPhase(true, motion.spinnerDelayMs - 1)).toBe("wait");
  });
  it("spinner until actionTimeoutMs, then failed", () => {
    expect(loadPhase(true, motion.spinnerDelayMs)).toBe("spinner");
    expect(loadPhase(true, motion.actionTimeoutMs - 1)).toBe("spinner");
    expect(loadPhase(true, motion.actionTimeoutMs)).toBe("failed");
  });
});

/** review 27.11 (#2935 п.1): «Итого · налог» and the sum are never cut — the sum shrinks to the next size down, then the total takes its own line */
describe("the bar's total never cut", () => {
  it("the sum shrinks at most to the next size of the scale below `title` (22 → `figureSm` 18)", () => {
    expect(shrinkFloor()).toBeCloseTo(font.size.figureSm / font.size.title, 6);
    expect(shrinkFloor(font.size.caption)).toBeCloseTo(font.size.micro / font.size.caption, 6);
  });
  it("the width it needs: the caption line whole, the sum at the floor", () => {
    expect(totalNeed(150, 100)).toBe(150);
    expect(totalNeed(60, 140)).toBe(Math.ceil(140 * shrinkFloor()));
  });
  it("one row while it stands beside the buttons; else stacked (red before: one row always — «налог ˎ» cut on 390)", () => {
    // 390: the bar's inner row 330; «Готово» 84 + «Отправить» 112 + gap → right 208
    expect(stackedBar({ row: 330, right: 208, need: 100 })).toBe(false);
    expect(stackedBar({ row: 330, right: 208, need: 330 - 208 - space[3] + 1 })).toBe(true);
    // «Готово · Отправить изменения» (~294) leaves no room for any total
    expect(stackedBar({ row: 330, right: 294, need: 80 })).toBe(true);
  });
  it("nothing measured yet — one row (no jump at the first frame)", () => {
    expect(stackedBar({ row: 0, right: 208, need: 100 })).toBe(false);
    expect(stackedBar({ row: 330, right: 0, need: 100 })).toBe(false);
    expect(stackedBar({ row: 330, right: 208, need: 0 })).toBe(false);
  });
});

/** round 2 Ж2: once two lines, two lines until the editor closes — no jump while typing (red before: back to one line at once) */
describe("the two-line bar holds (hysteresis)", () => {
  it("a shorter sum after two lines keeps two lines; a fresh bar with the same numbers is one line", () => {
    const short = { row: 330, right: 208, need: 100 };
    expect(stackedBar(short, true)).toBe(true);
    expect(stackedBar(short, false)).toBe(false);
    expect(stackedBar({ row: 0, right: 0, need: 0 }, true)).toBe(true);
  });
});

describe("barReasonShown (#3878, DS Б1 «Клавиатура»)", () => {
  it("with the keyboard up the bar keeps «why early» (default) and drops only «what will happen» (`note`); loading and `top` — always", () => {
    // «why early» — kept, keyboard or not
    expect(barReasonShown({ placement: "bar", keyboard: false })).toBe(true);
    expect(barReasonShown({ placement: "bar", keyboard: true })).toBe(true);
    // «what will happen» — only without the keyboard
    expect(barReasonShown({ placement: "bar", keyboard: false, note: true })).toBe(true);
    expect(barReasonShown({ placement: "bar", keyboard: true, note: true })).toBe(false);
    expect(barReasonShown({ placement: "bar", keyboard: true, note: true, busy: true })).toBe(true);
    expect(barReasonShown({ placement: "top", keyboard: true, note: true })).toBe(true);
  });
});
