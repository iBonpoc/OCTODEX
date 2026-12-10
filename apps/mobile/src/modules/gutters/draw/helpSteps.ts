/** «Как рисовать» (#2186): the steps and their words — apart from the card, so a unit test reads them without React Native */
import type { DictKey } from "@/i18n";
import type { IconKey } from "@/ui/primitives";

export const k = (s: string) => `mod.gutters.draw.help.${s}` as DictKey;
/** the steps, in the order of the work; a gutter's and a downspout's picture is the toolbar's own (design review #2186:
 *  the person looks for the same picture below — DS §19а, the tool's icon is the chosen profile / kind) */
export const HELP_STEPS: { key: string; icon: IconKey | "tool:line" | "tool:ds" }[] = [
  { key: "line", icon: "tool:line" },
  { key: "ds", icon: "tool:ds" },
  { key: "len", icon: "pencil" },
  { key: "zoom", icon: "pinch" }, // #2195 п.6: not the magnifier (read as «search»); `pinch` — two fingertips spread apart, one icon for a finger and a mouse (design review)
];

/**
 * a step's words for the pointer (#2195 п.3, design review of #2186: on 1280 and the web «пальцем», «двумя пальцами» are wrong
 * words for a mouse). A mouse draws the gutter the same way; it cannot zoom or move the drawing (no wheel on the canvas yet, #4058),
 * so its 4th step says where the whole drawing is shown — «⋯ → Весь рисунок». A finger (a phone, a tablet app) — as it was.
 */
export const MOUSE_STEPS = new Set(["line", "zoom"]);
export const stepKey = (key: string, fine: boolean) => k(fine && MOUSE_STEPS.has(key) ? `${key}Mouse` : key);

/** the steps as one text — the «?» sheet's (HelpButton takes a text) */
export const helpText = (t: (k: DictKey) => string, fine = false) => HELP_STEPS.map((s, i) => `${i + 1}. ${t(stepKey(s.key, fine))}`).join("\n");
