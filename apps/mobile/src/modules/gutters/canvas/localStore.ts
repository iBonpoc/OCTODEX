/**
 * What the canvas keeps on the phone itself: the toolbar's place (a per-phone convenience). The one draft M4b kept here
 * (device-wide, no owner) is only forgotten: moved in, it would go to whoever is signed in (spec 33 П21, review M5a №6).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DRAFT_KEY } from "./draftStore";

const TOOLBAR = "octo.mod.gutters.toolbar.v1";

export type ToolbarPlace = "bottom" | "right" | "left" | "top";
export const TOOLBAR_PLACES: ToolbarPlace[] = ["bottom", "right", "left", "top"];

export const forgetOldDraft = () => AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});

export async function loadToolbarPlace(): Promise<ToolbarPlace> {
  try {
    const v = await AsyncStorage.getItem(TOOLBAR);
    return TOOLBAR_PLACES.includes(v as ToolbarPlace) ? (v as ToolbarPlace) : "bottom";
  } catch {
    return "bottom";
  }
}
export const saveToolbarPlace = (p: ToolbarPlace) => AsyncStorage.setItem(TOOLBAR, p).catch(() => {});

/** «Нажмите ещё раз — виды» was said for this company on this phone (#5559 CRM review: once, not at each drawing) */
const foldTipKey = (company: string) => `octo.mod.gutters.foldTip.v1.${company}`;
export const foldTipSeen = async (company: string): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(foldTipKey(company))) !== null;
  } catch {
    return true;
  }
};
export const keepFoldTip = (company: string) => AsyncStorage.setItem(foldTipKey(company), "1").catch(() => {});

/** the toolbar dropped by its grip (founder 08.11, 09.11): it sticks to the nearest edge — bottom, left, right or top */
export function placeAt(x: number, y: number, w: number, h: number): ToolbarPlace {
  const d = { left: x, right: w - x, bottom: h - y, top: y };
  return (Object.entries(d) as [ToolbarPlace, number][]).sort((a, b) => a[1] - b[1])[0]![0];
}

/** the haptic when the toolbar is let go (DS §15.6, #1159): «set down» only when it landed on another edge; at its own edge — nothing */
export const dropHaptic = (prev: ToolbarPlace, next: ToolbarPlace): "medium" | null => (prev === next ? null : "medium");
