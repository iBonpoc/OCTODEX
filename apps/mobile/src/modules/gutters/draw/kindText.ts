/**
 * A gutter's kind as the app says it — «K-Style 5″» (#4155: the gutter window's title). One function for the window and the drawing's
 * checks (#4177: «Угол K‑Style 5″ ↔ Half Round 6″»), so the two never say a kind two ways. Pure — no react-native (vitest reads it).
 */
import type { GutterProfile } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { runOpen } from "../canvas/undecided";
import type { DrawnRun } from "../geometry";

type T = (key: DictKey, p?: Record<string, string | number>) => string;

export function runKindText(t: T, attrs: Pick<DrawnRun["attrs"], "profile" | "size" | "tbd">): string {
  const open = runOpen(attrs); // #5314: a working value is never said as the choice
  if (open.includes("profile")) return t("mod.gutters.draw.ask.run" as DictKey);
  const p = t(`mod.gutters.attr.p.${attrs.profile as GutterProfile}` as DictKey);
  return attrs.size && !open.includes("size") ? t("mod.gutters.win.runKind" as DictKey, { p, s: attrs.size }) : p;
}

/** the kind kept whole on one line where it is part of a sentence (design-review #4177: «K-Style / 5″» broke at the space) */
export const unbroken = (s: string): string => s.replace(/ /g, " ").replace(/-/g, "‑");
