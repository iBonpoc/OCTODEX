/**
 * ConfirmDialog (DS Б3, #2381; the lead's call 22.11: «необратимое → окно по центру, не шторка»): a question over the screen for the
 * irreversible and the rare — the window in the middle on every width, `Glass strong`, `min(screen − 2 × space[6], alertMaxW)`,
 * the title `heading` (a question), an optional text `body mut`, up to 3 buttons. Two short ones stand in a row — the way back on the
 * left (`ghost`), the step on the right; else a column, the step(s) first, the way back last. A dangerous step is `danger`, a chosen
 * one `primary`. The scrim does NOT close it; Esc and Android «Назад» are the way back. It scales from `alertScale` with the fade in
 * `durBase` (reduced motion: the fade only, in `durFast`). It goes out by a dissolve in `durFast`, reduced motion too: the window
 * dissolves first, then the answer is given (a Modal that is closed cuts its content at once). No vibration. Read out as an alert (web: `alertdialog`, labelled by its title).
 * `useConfirm` asks with a promise: `await ask({...})` → the key pressed, or null for the way back.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { confirmQueue } from "./confirmQueue";
import { NestRadius } from "./nestedRadius";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { Modal, Platform, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, Keyframe, ReduceMotion, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { component, motion, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { ALL_ORIENTATIONS, Glass } from "./overlays";
import { T } from "./primitives";

import { confirmLayout, type ConfirmAction, type ConfirmAsk } from "./confirmLayout";
export type { ConfirmAction, ConfirmAsk, ConfirmTone } from "./confirmLayout";

const pop = new Keyframe({
  0: { opacity: 0, transform: [{ scale: motion.alertScale }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(motion.durBase);

export function ConfirmDialog({ ask, onPick: answer }: { ask: ConfirmAsk | null; onPick: (key: string | null) => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const reduce = useReducedMotion();
  const w = Math.min(width - 2 * space[6], component.alertMaxW);
  const back = ask?.actions.find((a) => a.tone === "cancel");
  const layout = ask ? confirmLayout(ask.actions) : null;
  // the web: react-native-web's Modal closes on an Escape KEYUP — the keyup of the very Esc that asked (Screen's «up» on keydown)
  // closed the question it had just opened when the window mounted between the two (#2774). Esc is the way back only for a
  // press that went down while the question was up.
  const escDown = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "web" || !ask || typeof document === "undefined") return;
    escDown.current = false;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") escDown.current = true;
    };
    document.addEventListener("keydown", onDown, true);
    return () => document.removeEventListener("keydown", onDown, true);
  }, [ask]);
  // the way out: one dissolve of the scrim with the window, then the answer. `round` marks one question: the end of an earlier
  // one's way out answers nothing; a second press while it goes out is not heard
  const fade = useSharedValue(1);
  const fading = useAnimatedStyle(() => ({ opacity: fade.value }));
  const round = useRef(0);
  const leaving = useRef(false);
  useLayoutEffect(() => {
    if (!ask) return;
    leaving.current = false;
    fade.value = 1;
    return () => void round.current++;
  }, [ask, fade]);
  const onPick = (key: string | null) => {
    if (leaving.current) return;
    leaving.current = true;
    const id = round.current;
    let ran = false;
    const finish = () => {
      if (ran || id !== round.current) return;
      ran = true;
      answer(key);
    };
    fade.value = withTiming(0, { duration: motion.durFast, reduceMotion: ReduceMotion.Never }, (finished) => {
      "worklet";
      if (finished) runOnJS(finish)();
    });
    // the animation's end can fail to come (the frames stopped): the answer is given anyway, once the way out has had its time
    setTimeout(finish, motion.durFast + motion.durBase);
  };
  const titleId = "confirm-dialog-title";
  const textId = "confirm-dialog-text";
  return (
    <Modal transparent visible={!!ask} animationType="none" onRequestClose={() => (Platform.OS !== "web" || escDown.current ? onPick(back ? back.key : null) : undefined)} statusBarTranslucent supportedOrientations={ALL_ORIENTATIONS}>
      <Animated.View style={[{ flex: 1 }, fading]}>
      {/* the scrim: it does not close the question (DS Б3) */}
      <Animated.View entering={reduce ? undefined : FadeIn.duration(motion.durFast)} style={{ flex: 1, backgroundColor: c.scrim, alignItems: "center", justifyContent: "center" }}>
        {ask && layout ? (
          <Animated.View
            entering={reduce ? FadeIn.duration(motion.durFast).reduceMotion(ReduceMotion.Never) : pop}
            testID={ask.testID ?? "confirm-dialog"}
            accessibilityRole="alert"
            accessibilityViewIsModal
            {...(Platform.OS === "web" ? ({ role: "alertdialog", "aria-modal": true, "aria-labelledby": titleId, ...(ask.text ? { "aria-describedby": textId } : {}) } as object) : {})}
            style={{ width: w }}
          >
            <Glass strong style={{ borderRadius: NEST_OUTERS.dialog.r, padding: NEST_OUTERS.dialog.pad, gap: space[4] }}>
              <NestRadius r={NEST_OUTERS.dialog.r} pad={NEST_OUTERS.dialog.pad}>
              <View style={{ gap: space[2] }}>
                <T v="heading" {...({ nativeID: titleId } as object)}>
                  {ask.title}
                </T>
                {ask.text ? (
                  <T v="body" tone="mut" {...({ nativeID: textId } as object)}>
                    {ask.text}
                  </T>
                ) : null}
              </View>
              <View style={{ flexDirection: layout.how === "row" ? "row" : "column", gap: space[2] }}>
                {layout.order.map((a) => (
                  <View key={a.key} testID={a.testID} style={layout.how === "row" ? { flex: 1, minWidth: 0 } : undefined}>
                    <Button label={a.label} full variant={a.tone === "danger" ? "danger" : a.tone === "primary" ? "primary" : a.tone === "cancel" ? "ghost" : "secondary"} onPress={() => onPick(a.key)} />
                  </View>
                ))}
              </View>
              </NestRadius>
            </Glass>
          </Animated.View>
        ) : null}
      </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** ask a question and wait for the answer: `const [dialog, ask] = useConfirm(); … if ((await ask({...})) === "yes") …`
 *  (the queue — ui/confirmQueue.ts: one at a time, an unmount answers an open one null) */
export function useConfirm(): [ReactNode, (a: ConfirmAsk) => Promise<string | null>] {
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  const q = useRef(confirmQueue<ConfirmAsk>(setAsk)).current;
  useEffect(() => () => q.dispose(), [q]);
  const request = useCallback((a: ConfirmAsk) => q.ask(a), [q]);
  return [<ConfirmDialog key="confirm" ask={ask} onPick={(k) => q.answer(k)} />, request];
}
