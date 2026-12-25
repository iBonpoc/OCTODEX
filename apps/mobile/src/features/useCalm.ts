/**
 * Is the screen still (§15.3а, #5358): no finger or button down, no scroll just now. The app's top strip appears only then — it moves
 * the page, and a tap aimed at a button would land on another. The web listens to the window; the phone — to the frame's touches.
 */
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { calmWatch } from "./updateRules";

const LOOK_MS = 100;

export function useCalm(wanted: boolean): { calm: boolean; touch: { onTouchStart: () => void; onTouchEnd: () => void; onTouchCancel: () => void } } {
  const [calm, setCalm] = useState(false);
  const [watch] = useState(() => calmWatch(setCalm));
  const [touch] = useState(() => ({ onTouchStart: () => watch.mark(true), onTouchEnd: () => watch.mark(false), onTouchCancel: () => watch.mark(false) }));
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const seen: [string, () => void][] = [
      ["pointerdown", touch.onTouchStart],
      ["pointerup", touch.onTouchEnd],
      // a finger that starts a scroll cancels its pointer, not the touch
      ["touchstart", touch.onTouchStart],
      ["touchend", touch.onTouchEnd],
      ["touchcancel", touch.onTouchCancel],
      ["scroll", watch.move],
      ["wheel", watch.move],
    ];
    seen.forEach(([k, f]) => window.addEventListener(k, f, { capture: true, passive: true }));
    return () => seen.forEach(([k, f]) => window.removeEventListener(k, f, { capture: true }));
  }, [touch, watch]);
  useEffect(() => {
    if (!wanted) return setCalm(false);
    watch.look();
    const timer = setInterval(watch.look, LOOK_MS);
    return () => clearInterval(timer);
  }, [wanted, watch]);
  return { calm, touch };
}
