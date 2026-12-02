import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, font, motion } from "@octo/design-tokens";
import { floatDuration, floatGeometry, floatState, labelLine, labelSize, labelledHeight, valueLine } from "../src/ui/floatLabel";

/** DS §11 п.5 (founder 02.12.2026, #3478): the label inside the field moves up; the example only in the focus, pale */
describe("floatState — where the label stands", () => {
  it("empty, no focus: the label rests on the value's place, no example, no unit sign", () => {
    expect(floatState({ label: true, focused: false, value: false })).toEqual({ up: false, example: false, affixes: false });
  });
  it("focus on an empty field: the label up, the example seen, «$» seen", () => {
    expect(floatState({ label: true, focused: true, value: false })).toEqual({ up: true, example: true, affixes: true });
  });
  it("a value, with or without the focus: the label up, no example (the value is there)", () => {
    expect(floatState({ label: true, focused: false, value: true })).toEqual({ up: true, example: false, affixes: true });
    expect(floatState({ label: true, focused: true, value: true })).toEqual({ up: true, example: false, affixes: true });
  });
  it("a placeholder that only repeats the label is not shown in the focus (the same words twice)", () => {
    expect(floatState({ label: true, focused: true, value: false, exampleIsLabel: true })).toEqual({ up: true, example: false, affixes: true });
  });
  it("the browser's autofill before any event: the label up", () => {
    expect(floatState({ label: true, focused: false, value: false, autofilled: true }).up).toBe(true);
  });
  it("read only: an empty field keeps the label at rest, a filled one up", () => {
    expect(floatState({ label: true, focused: true, value: false, readOnly: true }).up).toBe(false);
    expect(floatState({ label: true, focused: false, value: true, readOnly: true }).up).toBe(true);
  });
  it("no label: as before — the placeholder while empty, the unit always", () => {
    expect(floatState({ label: false, focused: false, value: false })).toEqual({ up: false, example: true, affixes: true });
    expect(floatState({ label: false, focused: true, value: true })).toEqual({ up: false, example: false, affixes: true });
  });
});

describe("floatGeometry — the frame of a field with a label", () => {
  it("52 on every width (review of #3589: 48 wide was cramped); without a label the field keeps 44 / 40", () => {
    expect(labelledHeight(false)).toBe(52);
    expect(labelledHeight(true)).toBe(52);
    expect(component.field.phone).toBe(44);
    expect(component.field.h).toBe(40);
  });
  for (const h of [52]) {
    it(`${h}: the label's line and the value's line fit and stand in the middle`, () => {
      const g = floatGeometry({ h });
      expect(g.pad).toBeGreaterThanOrEqual(0);
      expect(g.padTop + g.valueLine + g.padBottom).toBeLessThanOrEqual(h);
      expect(h - (g.padTop + g.valueLine + g.padBottom)).toBeLessThanOrEqual(1);
      // up: over the value; at rest: the value's own place in the middle of the frame
      expect(g.upTop + labelLine).toBeLessThanOrEqual(g.padTop);
      expect(Math.abs(g.restTop + g.valueLine / 2 - h / 2)).toBeLessThanOrEqual(1);
    });
  }
  it("several lines: the label rests on the first line of the text", () => {
    const g = floatGeometry({ h: 52, multi: true });
    expect(g.restTop).toBe(g.padTop);
  });
  it("the sum (big): its line is the title's, it still fits", () => {
    const g = floatGeometry({ h: 52, big: true });
    expect(g.valueLine).toBe(valueLine(true));
    expect(g.padTop + g.valueLine).toBeLessThanOrEqual(52);
  });
});

describe("the label's size and move", () => {
  it("up: `micro` (the smallest readable, 12); at rest: the value's size", () => {
    expect(labelSize(true)).toBe(font.size.micro);
    expect(font.size.micro).toBeGreaterThanOrEqual(font.minSize);
    expect(labelSize(false)).toBe(font.size.input);
    expect(labelSize(false, true)).toBe(font.size.title);
  });
  it("the move takes `durFast`; reduced motion — at once", () => {
    expect(floatDuration(false)).toBe(motion.durFast);
    expect(floatDuration(true)).toBe(0);
  });
});

describe("TextField wires the label (guards the guard)", () => {
  const src = readFileSync(join(__dirname, "../src/ui/controls.tsx"), "utf8");
  it("the label is hidden from the screen reader (the field speaks it as its name) and lets taps through", () => {
    expect(src).toMatch(/accessibilityLabel=\{a11yLabel \?\? label \?\? seen \?\? placeholder\}/);
    expect(src).toMatch(/importantForAccessibility="no-hide-descendants"/);
    expect(src).toMatch(/pointerEvents: "none"/);
  });
  it("the focus frame is the `focusRing` token, the example the `placeholder` token", () => {
    expect(src).toMatch(/c\.focusRing/);
    expect(src).toMatch(/c\.placeholder/);
  });
  it("`Labeled` and the forms' own captions hand a lone field its label", () => {
    expect(readFileSync(join(__dirname, "../src/features/fields.tsx"), "utf8")).toMatch(/floatsLabel\(children\)/);
    for (const f of ["EventForm.tsx", "tasks/TaskSheet.tsx", "comms/CallSheet.tsx", "comms/MessageSheet.tsx", "VisitForm.tsx"])
      expect(readFileSync(join(__dirname, "../src/features", f), "utf8"), f).toMatch(/floatsLabel\(children\)/);
  });
});
