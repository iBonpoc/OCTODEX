/**
 * A gutter's kind as the app says it — «K-Style 5″» (#4155: the gutter window's title). One function for the window and the drawing's
 * checks (#4177: «Угол K‑Style 5″ ↔ Half Round 6″»), so the two never say a kind two ways. Pure — no react-native (vitest reads it).
 */
import type { GutterProfile } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { dsKindOfDs } from "../canvas/attrs";
import type { DrawnDownspout, DrawnRun } from "../geometry";
import { sizeText } from "../sizeText";

type T = (key: DictKey, p?: Record<string, string | number>) => string;

export function runKindText(t: T, attrs: Pick<DrawnRun["attrs"], "profile" | "size">): string {
  const p = t(`mod.gutters.attr.p.${attrs.profile as GutterProfile}` as DictKey);
  return attrs.size ? t("mod.gutters.win.runKind" as DictKey, { p, s: attrs.size }) : p;
}

/** the kind kept whole on one line where it is part of a sentence (design-review #4177: «K-Style / 5″» broke at the space) */
export const unbroken = (s: string): string => s.replace(/ /g, " ").replace(/-/g, "‑");

/** a downspout's kind and its size apart, for the canvas's plate */
export function dsKindWords(t: T, x: Pick<DrawnDownspout, "shape" | "dsStyle" | "size" | "chain">): { kind: string; size: string } {
  return { kind: t(`mod.gutters.attr.kind.${dsKindOfDs(x).key}` as DictKey).replace("\n", " "), size: x.chain ? "" : sizeText(x.size) };
}
