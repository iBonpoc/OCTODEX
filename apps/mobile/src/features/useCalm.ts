/**
 * Is the screen still (§15.3а, #5358): no finger or button down, no scroll or key just now, no field with the focus. The app's top strip appears only then — it moves
 * the page, and a tap aimed at a button would land on another. The web listens to the window; the phone — to the frame's touches.
 */
import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { CALM_MOVES, calmWatch } from "./updateRules";

const LOOK_MS = 100;

/** a field has the focus — on the web also an editable block */
const typing = (): boolean => {
  if (Platform.OS !== "web") return !!Keyboard.isVisible?.();
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};

export function useCalm(wanted: boolean): { calm: boolean; touch: { onTouchStart: () => void; onTouchEnd: () => void; onTouchCancel: () => void } } {
  const [calm, setCalm] = useState(false);
  const [watch] = useState(() => calmWatch(setCalm, Date.now, typing));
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
      ...CALM_MOVES.map((k): [string, () => void] => [k, watch.move]),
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
