/**
 * «Единый вид» (#5151, founder 01.01.2027): the words of a second button are the usual ones, not yellow (question 129); a quiet
 * button stands in a thin light frame (131); the yellow main one is seen 44 everywhere (rule 3, #4669).
 */
import { describe, expect, it } from "vitest";
import { component, themes } from "@octo/design-tokens";
import { buttonHeight, buttonLook } from "../src/ui/buttonLook";

describe.each(["dark", "light"] as const)("button look · %s", (theme) => {
  const c = themes[theme];

  it("a second button: the cell surf2 with ink words; «bad» keeps its red ones", () => {
    expect(buttonLook(c, "secondary")).toMatchObject({ bg: c.surf2, fg: c.ink, frame: null });
    expect(buttonLook(c, "secondary", { tone: "bad" }).fg).toBe(c.status.bad.text);
  });

  it("a quiet button: no fill, ink words, a hairline frame of one token", () => {
    expect(buttonLook(c, "ghost")).toEqual({ bg: "transparent", fg: c.ink, frame: c.dash });
    expect(buttonLook(c, "outline").frame).toBe(c.dash);
  });

  it("only the main one has yellow in it", () => {
    for (const v of ["secondary", "ghost", "outline", "over", "danger"] as const) {
      const look = buttonLook(c, v);
      expect([look.bg, look.fg]).not.toContain(c.acc);
    }
    expect(buttonLook(c, "primary")).toMatchObject({ bg: c.acc, fg: c.onAcc });
  });

  it("a main one with nothing to do yet is grey", () => {
    expect(buttonLook(c, "primary", { idle: true })).toEqual({ bg: c.surf2, fg: c.mut, frame: null });
  });
});

describe("button height", () => {
  it("the main one is 44 at any size and width", () => {
    for (const size of [undefined, "sm", "md", "phone", "bar"] as const)
      for (const wide of [false, true]) expect(buttonHeight("primary", size, wide)).toBe(component.mainBar);
  });
  it("the others keep their sizes", () => {
    expect(buttonHeight("secondary", undefined, false)).toBe(component.button.phone);
    expect(buttonHeight("secondary", undefined, true)).toBe(component.button.md);
    expect(buttonHeight("ghost", "sm", false)).toBe(component.button.sm);
    expect(buttonHeight("secondary", "bar", true)).toBe(component.mainBar);
  });
});
