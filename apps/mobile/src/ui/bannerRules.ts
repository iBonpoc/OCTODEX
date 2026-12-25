/**
 * The rules of `Banner` (DS Б9, §15.3; #957) as pure functions, so a unit test holds them (review of #1436).
 * - How a change of the banner's title is said: iOS has no live regions in React Native, so the banner announces it
 *   (`AccessibilityInfo.announceForAccessibility`); Android and the web read the live region by themselves — announcing there
 *   too said it twice (review of #1436).
 * - When it is said: only when the title changed, never on the first show (the screen reader reads the screen itself then).
 * - The «✕»: only an info banner may be closed (§15.3) — the props' type forbids it on the others, this says it at run time.
 */
import type { StatusName } from "@octo/design-tokens";

export type BannerTone = Exclude<StatusName, "neutral">;

/** "announce": call announceForAccessibility; "live": the live region reads it (nothing to call) */
export function sayChangeBy(os: string): "announce" | "live" {
  return os === "ios" ? "announce" : "live";
}

/** the title changed since it was last said (the first show is not a change) */
export function titleChanged(said: string, now: string): boolean {
  return said !== now;
}

/** the «✕» is drawn: an info banner that has somewhere to close to */
export function closable(tone: BannerTone, onClose: unknown): boolean {
  return tone === "info" && typeof onClose === "function";
}

/** what the screen reader hears on a change: the tone's word, then the title (rule 2: the tone is said, not only drawn) */
export function spoken(toneWord: string, title: string): string {
  return `${toneWord}. ${title}`;
}

/**
 * «Убрать» by a decision (§15.3, #4028): a warn that the user may judge «так задумано» (a module's drawing that is so on purpose) is put away
 * by the words of that decision, remembered by the caller on the object — not hidden by a «✕». Only info and warn: ok goes by
 * itself, bad must be fixed (it stays until the cause is gone).
 */
export function dismissible(tone: BannerTone): boolean {
  return tone === "info" || tone === "warn";
}

export type BannerSlot = "action" | "dismiss";
/**
 * Where the banner's words go (§15.3, Б9). The full banner: the action and the decision side by side — on the phone under the
 * text, from 820 at the right. The compact one (one line 44): from 820 the words stand right after the title; on the phone a word
 * next to the title cuts it to «Нет фото до н…» (design review of #4028), so the title keeps the line: every word goes into «⋯»,
 * and a press on the line itself is the action (`rowAction`), as a press on an iOS banner.
 */
export function bannerLayout(o: {
  compact: boolean;
  side: boolean;
  action: boolean;
  dismiss: boolean;
  /** #4403: a compact banner whose words go into «⋯» at any width (its title keeps the line — a count in it is never cut) */
  wordsInMenu?: boolean;
  /** #5314: a short title with one short word: the word stands in the line on the phone too, no «⋯» */
  wordBeside?: boolean;
}): {
  inline: BannerSlot[];
  menu: BannerSlot[];
  under: boolean;
  rowAction: boolean;
  /** «›» at the line's end instead of «⋯»: the line leads to the fix (one word only — the menu would repeat the line, rule 34) */
  chevron: boolean;
} {
  const has: BannerSlot[] = [
    ...(o.action ? (["action"] as const) : []),
    ...(o.dismiss ? (["dismiss"] as const) : []),
  ];
  if (!o.compact)
    return {
      inline: has,
      menu: [],
      under: !o.side && has.length > 0,
      rowAction: false,
      chevron: false,
    };
  if (o.wordBeside && o.action && !o.dismiss) return { inline: ["action"], menu: [], under: false, rowAction: false, chevron: false };
  // #4403 (design review): `wordsInMenu` with the action alone — no «⋯» holding the very press of the line (one action, one place,
  // rule 34; «⋯» means «more», HIG) — «›» says the line leads to the fix, a visible way there in one press (rule 33)
  if (o.wordsInMenu && o.action && !o.dismiss)
    return { inline: [], menu: [], under: false, rowAction: true, chevron: true };
  if (!o.side || o.wordsInMenu)
    return { inline: [], menu: has, under: false, rowAction: o.action, chevron: false };
  return { inline: has, menu: [], under: false, rowAction: false, chevron: false };
}

/**
 * Does the title take the whole line? Yes, except a compact banner from 820 with words in its line: those stand right after the title
 * (design review of #4028). With no words in the line (`wordsInMenu`, #4403) the title takes it and «⋯» stands at the right end at
 * every width — two banners one under another keep their «⋯» in one column (design review of #4403).
 */
export function titleGrows(o: { compact: boolean; side: boolean; inline: number }): boolean {
  return !(o.compact && o.side && o.inline > 0);
}
