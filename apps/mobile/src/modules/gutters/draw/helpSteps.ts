/** «Как рисовать» (#2186): the steps and their words — apart from the card, so a unit test reads them without React Native */
import type { DictKey } from "@/i18n";
import type { IconKey } from "@/ui/primitives";

export const k = (s: string) => `mod.gutters.draw.help.${s}` as DictKey;
/** the steps, in the order of the work; the pictures are the toolbar's own (design review #2186:
 *  the person looks for the same picture below — DS §19а, the tool's icon is the chosen profile / kind) */
export const HELP_STEPS: { key: string; icon: IconKey | "tool:ds" }[] = [
  { key: "aim", icon: "aim" }, // #5523: points under the aim come first — the way the canvas opens with
  { key: "line", icon: "pencil" },
  { key: "ds", icon: "tool:ds" },
  { key: "len", icon: "ruler" },
  { key: "zoom", icon: "pinch" }, // #2195 п.6: not the magnifier (read as «search»); `pinch` — two fingertips spread apart, one icon for a finger and a mouse (design review)
];

/**
 * The device the steps speak to (#4097, founder #4092: «когда телефонная версия, я не думаю, что там нужно писать Ctrl плюс колесо…
 * для десктопной, планшетной версии… разные надписи должны быть»):
 * - `touch` — a phone (an app, or the site with a coarse pointer): fingers only, never a mouse, a wheel or a trackpad;
 * - `tablet` — the tablet app (an iPad — `Platform.isPad`; Android — its short side from 600 dp, the platform's own tablet line `sw600dp`): fingers, and a 5th step
 *   for a trackpad or a mouse (spec 33 П42: two fingers or the wheel move, a trackpad pinch zooms) — it may have one or not;
 * - `mouse` — the site with a fine pointer (a computer): the mouse's words, «Ctrl/⌘ + колесо» (#2195 п.3, #4058).
 */
/** Android's own line between a phone and a tablet: the smallest width 600 dp (`sw600dp`) — the platform's, not a size of ours */
const ANDROID_TABLET_SW = 600;
export type HelpDevice = "touch" | "tablet" | "mouse";
export function helpDevice(d: { os: string; isPad?: boolean; w: number; h: number; fine: boolean }): HelpDevice {
  if (d.os === "web") return d.fine ? "mouse" : "touch";
  const tablet = d.os === "ios" ? !!d.isPad : Math.min(d.w, d.h) >= ANDROID_TABLET_SW;
  return tablet ? "tablet" : "touch";
}

/**
 * a step's words for the pointer (#2195 п.3, design review of #2186: on 1280 and the web «пальцем», «двумя пальцами» are wrong
 * words for a mouse). A mouse draws the gutter the same way and zooms with Ctrl/⌘ + the wheel (#4058). A finger (a phone, a tablet
 * app) — as it was; the tablet has one step more — its trackpad or mouse (#4097).
 */
export const MOUSE_STEPS = new Set(["line", "zoom"]);
const asDevice = (d: HelpDevice | boolean): HelpDevice => (d === true ? "mouse" : d === false ? "touch" : d);
export const stepKey = (key: string, d: HelpDevice | boolean) => k(asDevice(d) === "mouse" && MOUSE_STEPS.has(key) ? `${key}Mouse` : key);
/** the steps of this device: the tablet's 5th — the trackpad or the mouse (spec 33 П44) */
export const stepsFor = (d: HelpDevice | boolean) => (asDevice(d) === "tablet" ? [...HELP_STEPS, PAD_STEP] : asDevice(d) === "touch" ? [...HELP_STEPS, MOVE_STEP] : HELP_STEPS);
/** a phone has no button for it (#5523): the view turns by two fingers, the toolbar has no grip and is held */
export const MOVE_STEP: { key: string; icon: IconKey } = { key: "move", icon: "refresh" };
export const PAD_STEP: { key: string; icon: IconKey } = { key: "zoomPad", icon: "cursor" }; // the pointer on the screen: a trackpad or a mouse — not `pinch` (step 4 has it; one picture per item, rule 32)

/** the steps as one text — the «?» sheet's (HelpButton takes a text) */
export const helpText = (t: (k: DictKey) => string, d: HelpDevice | boolean = "touch") => stepsFor(d).map((s, i) => `${i + 1}. ${t(stepKey(s.key, d))}`).join("\n");
