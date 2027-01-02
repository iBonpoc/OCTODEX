import { component, type ThemeColors } from "@octo/design-tokens";

export type BtnVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "over";
export type BtnSize = "sm" | "md" | "phone" | "bar";

/**
 * The colours of a `Button` (DS §7.4; «Единый вид», #5151): the ground, the words (and the icon), the hairline frame — null where
 * there is none. Yellow is the main one's alone: a second button's words are the usual `ink` (founder 01.01.2027, question 129).
 * A quiet one (`ghost`, `outline`) has no fill and stands in one thin light frame, `dash` (question 131; ≥ 3:1, contrast.test.ts).
 * `idle` — a main one with nothing to do yet (#4120): the grey cell, not a dimmed yellow.
 */
export function buttonLook(c: ThemeColors, variant: BtnVariant, { idle, tone }: { idle?: boolean; tone?: "bad" } = {}): { bg: string; fg: string; frame: string | null } {
  switch (variant) {
    case "primary":
      return idle ? { bg: c.surf2, fg: c.mut, frame: null } : { bg: c.acc, fg: c.onAcc, frame: null };
    case "secondary":
      return { bg: c.surf2, fg: tone === "bad" ? c.status.bad.text : c.ink, frame: null };
    case "danger":
      return { bg: c.status.bad.fill, fg: c.status.bad.on, frame: null };
    case "over":
      return { bg: c.ov, fg: c.ink, frame: c.bd };
    case "ghost":
    case "outline":
      return { bg: "transparent", fg: c.ink, frame: c.dash };
  }
}

/** rule 3 (#4669): the yellow main one is seen 44 whatever size is asked; so is a button of the pinned bar */
export function buttonHeight(variant: BtnVariant, size: BtnSize | undefined, wide: boolean): number {
  if (variant === "primary" || size === "bar") return component.mainBar;
  return component.button[size ?? (wide ? "md" : "phone")];
}
