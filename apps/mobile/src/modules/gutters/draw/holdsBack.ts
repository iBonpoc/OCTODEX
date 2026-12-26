/**
 * The canvas holds every «back» of a phone to write the drawing and its estimate first (#4472). The browser's «back» is not held: holding it there
 * asks «leave the page?» on every reload of a drawing — so a test of the phone's way out turns the hold on in the browser by a key (e2e 5511).
 */
import { Platform } from "react-native";

export const HOLD_BACK_KEY = "octo.e2e.holdBack.v1";
export const holdsBack = (): boolean => Platform.OS !== "web" || (typeof localStorage !== "undefined" && localStorage.getItem(HOLD_BACK_KEY) === "1");
