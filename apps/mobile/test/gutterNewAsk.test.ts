import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asksNew } from "../src/modules/gutters/draw/newAsk";
import { readRules } from "../src/modules/gutters/settings";

// #4153 (founder 10.12; crm-review 11.12): a NEW drawing asks which gutter and downspout first — never one opened again
describe("asksNew — when a drawing asks its questions (#4153)", () => {
  it("С1. a new drawing (no measurement in the address), someone who may draw, the rule on — asks", () => {
    expect(asksNew({ m: undefined, canSave: true, askNew: true })).toBe(true);
    expect(asksNew({ m: "", canSave: true, askNew: true })).toBe(true);
  });
  it("С2. a drawing opened again (`?m=`, even an empty draft) — never", () => {
    expect(asksNew({ m: "m-1", canSave: true, askNew: true })).toBe(false);
  });
  it("С3. who may not draw (canSave = false) — never; the company's rule off — never", () => {
    expect(asksNew({ m: undefined, canSave: false, askNew: true })).toBe(false);
    expect(asksNew({ m: undefined, canSave: true, askNew: false })).toBe(false);
  });
  it("the rule is on by default; off when the company says so", () => {
    expect(readRules({}).askNew).toBe(true);
    expect(readRules({ rules: { askNew: false } }).askNew).toBe(false);
  });
  it("С4. asked once, when the screen opens: a drawing emptied later («Назад», deleting) is not asked again", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
    // decided once (a ref), by the address the screen OPENED with, and only while no line is there; nothing else sets it
    expect(src).toContain("const newAtOpen = useRef(params.m).current;");
    expect(src).toMatch(/if \(askDecided\.current \|\| !canSave\) return;\s*askDecided\.current = true;/);
    expect(src).toContain("asksNew({ m: newAtOpen, canSave, askNew: readRules(settings).askNew }) && cur.current.drawing.runs.length === 0) setAsking(true)");
    expect(src.match(/setAsking\(true\)/g)).toHaveLength(1);
    // the answers are this drawing's «для новых» (the same store as the «Для новых» windows)
    expect(src).toMatch(/onStart=\{\(\) => \{ if \(askDraft\) setNewDef\(askDraft\)/);
  });
});

// #4402 (founder 14.12: «Да, давай дадим 4, 5, 6, 7, 8»): the first question — «Какой размер, дюймов?», no default
import { askSizes, keptAnswer } from "../src/modules/gutters/draw/newAsk";
describe("the size question of a new drawing (#4402)", () => {
  it("askSizes: what the company installs, in the module's order; nothing left — the module's whole list", () => {
    const known = ["4", "5", "6", "7", "8"];
    expect(askSizes(["7", "5"], known)).toEqual(["5", "7"]);
    expect(askSizes(undefined, known)).toEqual(known);
    expect(askSizes([], known)).toEqual(known);
    expect(askSizes(["9"], known)).toEqual(known);
  });
  it("keptAnswer: the answer lives only while the draft's gutter has that size; never a default", () => {
    expect(keptAnswer(null, "5")).toBeNull();
    expect(keptAnswer("5", "5")).toBe("5");
    expect(keptAnswer("5", "6")).toBeNull();
  });
  it("the sheet: the question first with nothing picked, «Начать» and closing wait for it, the field is not asked twice", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/NewDrawingAsk.tsx"), "utf8");
    expect(src).toContain('useState<string | null>(null)');
    expect(src).not.toContain("canClose");
    expect(src).toContain("onClose={() => onClose(asked !== null)}");
    expect(src).toContain("disabled={asked === null}");
    expect(src).toContain("noSize");
    expect(src.indexOf("draw-ask-size")).toBeLessThan(src.indexOf("draw-ask-run"));
  });
});
