import { describe, expect, it } from "vitest";
import { objectStepPlace } from "../src/ui/templates/templateRules";

// #4692 (SPEC 18.12): one main step on an object — in the card's bottom bar on a phone, in the content on 820/1280
describe("unit:objectStepPlace — where an object's main step stands", () => {
  it("a phone with the card bar: the bar holds the step (never also under the header)", () => {
    expect(objectStepPlace({ cardBar: true, footerOn: true, sectioned: false, main: true })).toBe("cardBar");
    expect(objectStepPlace({ cardBar: true, footerOn: true, sectioned: true, main: true })).toBe("cardBar");
    // the bar stands even with no step (a lost lead): Call · Text · Route stay
    expect(objectStepPlace({ cardBar: true, footerOn: true, sectioned: false, main: false })).toBe("cardBar");
  });
  it("820/1280 (no footer): the bar is not drawn — the step stays in the content", () => {
    expect(objectStepPlace({ cardBar: true, footerOn: false, sectioned: false, main: true })).toBe("top");
    expect(objectStepPlace({ cardBar: true, footerOn: false, sectioned: true, main: true })).toBe("underStrip");
  });
  it("without a card bar — as before: top, or pinned / under the strip for a one-section step", () => {
    expect(objectStepPlace({ cardBar: false, footerOn: false, sectioned: false, main: true })).toBe("top");
    expect(objectStepPlace({ cardBar: false, footerOn: true, sectioned: false, main: true })).toBe("top");
    expect(objectStepPlace({ cardBar: false, footerOn: true, sectioned: true, main: true })).toBe("bar");
    expect(objectStepPlace({ cardBar: false, footerOn: false, sectioned: true, main: true })).toBe("underStrip");
    expect(objectStepPlace({ cardBar: false, footerOn: true, sectioned: false, main: false })).toBe("none");
  });
});
