/** #3430: the floating label — when it goes up, when the example shows, where it stands (DS §11 п.5). */
import { describe, expect, it } from "vitest";
import { component, font } from "@octo/design-tokens";
import { floatHeight, labelPose, labelUp, restTop, showExample, textTop } from "../src/ui/floatLabelRule";

const line = Math.round(font.size.input * font.lineHeight.body);

describe("floatLabelRule", () => {
  it("the label is inside at rest, up on focus, with a value, or with a unit", () => {
    expect(labelUp({ focused: false, hasValue: false })).toBe(false);
    expect(labelUp({ focused: true, hasValue: false })).toBe(true);
    expect(labelUp({ focused: false, hasValue: true })).toBe(true);
    expect(labelUp({ focused: false, hasValue: false, hasAffix: true })).toBe(true);
  });

  it("the example shows only in a focused empty field (#3429: at rest it never looks like a value)", () => {
    expect(showExample({ focused: false, hasValue: false })).toBe(false);
    expect(showExample({ focused: true, hasValue: false })).toBe(true);
    expect(showExample({ focused: true, hasValue: true })).toBe(false);
  });

  it("the field is 52 on a phone and 48 wide — room for the label and the text", () => {
    expect(floatHeight(false)).toBe(52);
    expect(floatHeight(true)).toBe(48);
    for (const wide of [false, true]) {
      const h = floatHeight(wide);
      // the raised label and the text line fit inside with air under the text
      expect(textTop(line) + line).toBeLessThanOrEqual(h);
    }
  });

  it("up: the label lands at labelTop, scaled; at rest it does not move", () => {
    const rt = restTop(52, line, false, 0);
    expect(labelPose(false, rt)).toEqual({ y: 0, scale: 1 });
    const up = labelPose(true, rt);
    expect(rt + up.y).toBe(component.floatField.labelTop);
    expect(up.scale).toBe(component.floatField.labelScale);
  });

  it("the raised label never overlaps the text", () => {
    const f = component.floatField;
    expect(f.labelTop + line * f.labelScale).toBeLessThanOrEqual(textTop(line));
  });
});
