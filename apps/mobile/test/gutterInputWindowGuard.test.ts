import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** GORIX-DS Б1а (#924): the input window never avoids the keyboard and holds at most two fields. */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
describe("InputWindow guard", () => {
  it("no KeyboardAvoidingView in the input window (it would move with the keyboard)", () => {
    const src = read("../src/modules/gutters/draw/InputWindow.tsx");
    expect(src).not.toMatch(/KeyboardAvoidingView|avoidBehavior/);
  });
  it("the length input has one field per part of the unit — never a second set (#3913: one body for the window and the column)", () => {
    const src = read("../src/modules/gutters/draw/LengthBody.tsx");
    // the fields come from FIELDS_OF one by one: one TextField in the body, none elsewhere in the file
    expect((src.match(/<TextField/g) ?? []).length).toBe(1);
    const attr = read("../src/modules/gutters/draw/AttrPanel.tsx");
    expect(attr).not.toMatch(/function (Tape|Pull|QuickLength)\b/);
  });
  it("the length input goes through the window, not a sheet", () => {
    const src = read("../src/modules/gutters/draw/DrawScreen.tsx");
    expect(src).not.toMatch(/<Sheet[^>]*>\s*\{(editRun|quick) \? <QuickLength/);
    expect((src.match(/<InputWindow/g) ?? []).length).toBe(2);
  });
});
