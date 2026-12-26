/** #3430: the floating label — when it goes up, when the example shows, where it lands, the cut frame (DS §11 п.5). */
import { describe, expect, it } from "vitest";
import { component, font } from "@octo/design-tokens";
import { framePath, labelPose, labelUp, notch, restTop, showExample } from "../src/ui/floatLabelRule";

const line = Math.round(font.size.input * font.lineHeight.body);

describe("floatLabelRule", () => {
  it("the label is inside at rest, up on focus, with a value, or with a unit", () => {
    expect(labelUp({ focused: false, hasValue: false })).toBe(false);
    expect(labelUp({ focused: true, hasValue: false })).toBe(true);
    expect(labelUp({ focused: false, hasValue: true })).toBe(true);
    expect(labelUp({ focused: false, hasValue: false, hasAffix: true })).toBe(true);
  });

  it("the example shows only in a focused empty field — at rest the label alone (founder 26.12, #5481; #3429)", () => {
    const at = (focused: boolean, hasValue: boolean, hasAffix = false) => showExample({ focused, hasValue, hasAffix }, "(555) 555-0100", "Телефон");
    expect(at(true, false)).toBe(true);
    expect(at(true, false, true)).toBe(true);
    expect(at(false, false)).toBe(false);
    expect(at(false, false, true)).toBe(false); // «$»: the label is up, the example still waits for the focus
    expect(at(true, true)).toBe(false);
    expect(at(false, true)).toBe(false);
  });

  it("an example that only repeats the label, or none, is not shown", () => {
    const s = { focused: true, hasValue: false };
    expect(showExample(s, "Название", "название ")).toBe(false);
    expect(showExample(s, undefined, "Название")).toBe(false);
    expect(showExample(s, "", "Название")).toBe(false);
  });

  it("the field keeps its height (founder: «делаем 44»): the raised label sits on the frame's top line, centred on it", () => {
    for (const h of [component.field.phone, component.field.h]) {
      const rest = restTop(h, line, false, 0);
      const p = labelPose(true, rest, line);
      const centre = rest + p.y + (line * p.scale) / 2;
      expect(centre).toBeCloseTo(0, 5);
      expect(p.scale).toBe(component.floatField.labelScale);
    }
    expect(labelPose(false, 10, line)).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it("with an icon the raised label moves back to the frame's left padding", () => {
    expect(labelPose(true, 10, line, 24).x).toBe(-24);
  });

  it("the cut is as wide as the scaled label plus air each side", () => {
    const n = notch(12, 100);
    expect(n.from).toBe(12 - component.floatField.notchPad);
    expect(n.to).toBe(12 + 100 * component.floatField.labelScale + component.floatField.notchPad);
  });

  it("the frame path: closed without a cut, open from the cut's end to its start with one", () => {
    const closed = framePath(300, 44, 12, 1);
    expect(closed.endsWith("Z")).toBe(true);
    const open = framePath(300, 44, 12, 2, { from: 8, to: 90 });
    expect(open.startsWith("M90 1")).toBe(true);
    // the cut never eats a rounded corner
    expect(open.endsWith("H12")).toBe(true);
    expect(open.includes("Z")).toBe(false);
  });
});
