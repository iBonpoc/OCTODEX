/**
 * A gutter's kind as the app says it — «K-Style 5″» (#4155: the gutter window's title). One function for the window and the drawing's
 * checks (#4177: «Угол K‑Style 5″ ↔ Half Round 6″»), so the two never say a kind two ways. Pure — no react-native (vitest reads it).
 */
import type { GutterProfile } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { dsKindOfDs } from "../canvas/attrs";
import { dsOpen, runOpen } from "../canvas/undecided";
import type { DrawnDownspout, DrawnRun } from "../geometry";
import { sizeText } from "../sizeText";

type T = (key: DictKey, p?: Record<string, string | number>) => string;

export function runKindText(t: T, attrs: Pick<DrawnRun["attrs"], "profile" | "size" | "tbd">): string {
  const open = runOpen(attrs); // #5314: a working value is never said as the choice
  if (open.includes("profile")) return t("mod.gutters.draw.ask.run" as DictKey);
  const p = t(`mod.gutters.attr.p.${attrs.profile as GutterProfile}` as DictKey);
  return attrs.size && !open.includes("size") ? t("mod.gutters.win.runKind" as DictKey, { p, s: attrs.size }) : p;
}

/** the kind kept whole on one line where it is part of a sentence (design-review #4177: «K-Style / 5″» broke at the space) */
export const unbroken = (s: string): string => s.replace(/ /g, " ").replace(/-/g, "‑");

/** a downspout's kind and its size apart; #5314 — what is not chosen is said so, never its working value (no kind — its size has nothing to be of) */
export function dsKindWords(t: T, x: Pick<DrawnDownspout, "shape" | "dsStyle" | "size" | "chain" | "tbd">): { kind: string; size: string } {
  const kind = t(`mod.gutters.attr.kind.${dsKindOfDs(x).key}` as DictKey).replace("\n", " ");
  if (x.chain) return { kind, size: "" };
  const open = dsOpen(x);
  const none = (k: string) => t("mod.gutters.open.title" as DictKey, { what: t(`mod.gutters.open.w.${k}` as DictKey) }).toLowerCase();
  if (open.includes("kind")) return { kind: none("kind"), size: "" };
  return { kind, size: open.includes("size") ? none("size") : sizeText(x.size) };
}
/** both in one: «Smooth Square · 2×3» */
export const dsKindText = (t: T, x: Parameters<typeof dsKindWords>[1]): string => Object.values(dsKindWords(t, x)).filter(Boolean).join(" · ");
