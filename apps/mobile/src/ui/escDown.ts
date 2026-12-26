/**
 * The web: react-native-web's `Modal` closes on an Escape KEYUP — the keyup of the very Esc that opened the window (a screen's «up»
 * on keydown) closed it again when the window mounted between the two (#2774, #5358). Esc is the way back only for a press that went
 * down while the window was up. Native: always true (`onRequestClose` there is the system «back»).
 */
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

export function useEscWentDown(open: unknown): () => boolean {
  const down = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "web" || !open || typeof document === "undefined") return;
    down.current = false;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") down.current = true;
    };
    document.addEventListener("keydown", onDown, true);
    return () => document.removeEventListener("keydown", onDown, true);
  }, [open]);
  return () => Platform.OS !== "web" || down.current;
}
