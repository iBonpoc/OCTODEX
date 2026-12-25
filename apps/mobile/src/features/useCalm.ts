/**
 * Is the screen still (§15.3а, #5358): no finger or button down, no scroll just now. The app's top strip appears only then — it moves
 * the page, and a tap aimed at a button would land on another. The web listens to the window; the phone — to the frame's touches.
 */
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { quiet } from "./updateRules";

const LOOK_MS = 100;

export function useCalm(wanted: boolean): { calm: boolean; touch: { onTouchStart: () => void; onTouchEnd: () => void; onTouchCancel: () => void } } {
  const at = useRef({ down: false, lastAt: 0 });
  const [calm, setCalm] = useState(false);
  const [touch] = useState(() => {
    const mark = (down: boolean) => () => void (at.current = { down, lastAt: Date.now() });
    return { onTouchStart: mark(true), onTouchEnd: mark(false), onTouchCancel: mark(false) };
  });
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const move = () => void (at.current.lastAt = Date.now());
    const seen: [string, () => void][] = [
      ["pointerdown", touch.onTouchStart],
      ["pointerup", touch.onTouchEnd],
      // a finger that starts a scroll cancels its pointer, not the touch
      ["touchstart", touch.onTouchStart],
      ["touchend", touch.onTouchEnd],
      ["touchcancel", touch.onTouchCancel],
      ["scroll", move],
      ["wheel", move],
    ];
    seen.forEach(([k, f]) => window.addEventListener(k, f, { capture: true, passive: true }));
    return () => seen.forEach(([k, f]) => window.removeEventListener(k, f, { capture: true }));
  }, [touch]);
  useEffect(() => {
    if (!wanted) return setCalm(false);
    const look = () => quiet({ ...at.current, now: Date.now() }) && setCalm(true);
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [wanted]);
  return { calm, touch };
}
