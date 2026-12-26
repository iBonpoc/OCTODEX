import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { keyboardBox, keyboardCover, keyboardHeight, type KeyboardBox } from "./keyboardRule";

export type { KeyboardBox };

/** Height of the on-screen keyboard (0 when hidden). iOS reports before the animation, Android after. */
export function useKeyboardHeight(): number {
  return useKeyboard(keyboardHeight);
}

/** What the keyboard covers at the window's bottom (`keyboardCover`); natively — its height. */
export function useKeyboardCover(): number {
  return useKeyboard(keyboardCover);
}

/** `web` — how a phone browser's visual viewport is read; a module-level function (the listeners are set once). */
function useKeyboard(web: typeof keyboardHeight): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (Platform.OS === "web") {
      // a phone's browser: the keyboard shrinks the VISUAL viewport, not the window
      const vv = typeof window !== "undefined" ? window.visualViewport : null;
      if (!vv) return;
      const on = () => setH(web(window.innerHeight, vv));
      vv.addEventListener("resize", on);
      vv.addEventListener("scroll", on);
      on();
      return () => {
        vv.removeEventListener("resize", on);
        vv.removeEventListener("scroll", on);
      };
    }
    const show = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hide = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(show, (e) => setH(e.endCoordinates.height));
    const b = Keyboard.addListener(hide, () => setH(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, [web]);
  return h;
}

export function useWebKeyboardBox(active = true): KeyboardBox | null {
  const [box, setBox] = useState<KeyboardBox | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !active) return;
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return;
    const on = () => {
      const b = keyboardBox(window.innerHeight, vv);
      setBox((o) => (o?.top === b?.top && o?.height === b?.height ? o : b));
    };
    vv.addEventListener("resize", on);
    vv.addEventListener("scroll", on);
    on();
    return () => {
      vv.removeEventListener("resize", on);
      vv.removeEventListener("scroll", on);
      setBox(null);
    };
  }, [active]);
  return box;
}

/** KeyboardAvoidingView behaviour per platform (iOS pads, Android shrinks). */
export const avoidBehavior = Platform.OS === "ios" ? "padding" : "height";
