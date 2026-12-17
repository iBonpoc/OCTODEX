/**
 * #2331 (the length window's «Далее / Отменить / Применить» cut by the keyboard): the room of the input window (GORIX-DS Б1а). The window is
 * pinned `space[6]` below the safe area and never moves; the keyboard (with its «Далее» bar — iOS counts the input accessory in the
 * keyboard's frame) only SHRINKS it, so the body scrolls and the buttons stay in view. Pure: unit-tested (rule 27).
 */
import { space } from "@octo/design-tokens";

/** the window's max height, px: the screen less the safe area above, the gap above it, the keyboard and a gap over the keyboard; never < 0 */
export const inputRoom = (winH: number, insetTop: number, kb: number): number => Math.max(winH - insetTop - space[6] - kb - space[4], 0);

/**
 * the keyboard event that sets the room: iOS tells it BEFORE the keyboard slides in (`keyboardWillShow`) — the window is short before the
 * keys cover its buttons; Android (and the web) only tell it after (`keyboardDidShow`)
 */
export const keyboardEvents = (os: string): { show: "keyboardWillShow" | "keyboardDidShow"; hide: "keyboardWillHide" | "keyboardDidHide" } =>
  os === "ios" ? { show: "keyboardWillShow", hide: "keyboardWillHide" } : { show: "keyboardDidShow", hide: "keyboardDidHide" };
