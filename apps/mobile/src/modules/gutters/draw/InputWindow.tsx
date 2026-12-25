import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, motion, space } from "@octo/design-tokens";
import { useReducedFadeIn } from "@/ui/dissolve";
import { useDevice } from "@/theme/ThemeProvider";
import { ALL_ORIENTATIONS, Glass, Scrim, Sheet } from "@/ui/overlays";
import { NestRadius } from "@/ui/nestedRadius";
import { NEST_OUTERS } from "@/ui/nestedRadiusPairs";
import { inputRoom, keyboardEvents } from "./inputRoom";

/**
 * The input window (GORIX-DS Б1а, #924): a short input of one value with the keyboard. On a phone a small window
 * pinned near the top (space[6] below the safe area), narrower than the screen — and the keyboard never moves it: laid out from the top
 * of the window, with no keyboard avoidance (a sheet sitting on the keyboard jumped with it, founder 11.11). From 820 it
 * is the ordinary centred sheet window (Б1). A tap outside = «Отменить» (`onClose`).
 * `scroll={false}`: the body scrolls itself and keeps its buttons out of the scroll (QuickLength) — with a keyboard on a short
 * phone (375×667) the window's room is smaller than its body, and the buttons must stay in view, not scroll away under it.
 * `onExited` — once the window has gone (iOS: the Modal's onDismiss, a net after the fade if it is lost; elsewhere after the fade): the
 * next sheet opens THEN, never while this one leaves (#743: on iPhone a sheet opened under a leaving Modal never shows, its invisible
 * layer takes every touch).
 */
export function InputWindow({ visible, onClose, onExited, children, scroll = true, testID = "input-window", over, under, onBottom }: { visible: boolean; onClose: () => void; onExited?: () => void; children: ReactNode; scroll?: boolean; testID?: string; /** #3557: it asks about what lies under it — at the top on every width, nothing dimmed (`Scrim clear`) */ over?: boolean; /** #3557: what of it can be touched — over the scrim, under the window, in the screen's own points */ under?: ReactNode; /** where it ends on the screen, px */ onBottom?: (y: number) => void }) {
  const { wide } = useDevice();
  const reduce = useReducedMotion();
  const fadeIn = useReducedFadeIn(visible);
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // the keyboard's height only SHRINKS the window's room (the body scrolls, the buttons stay in view); it never moves it
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const ev = keyboardEvents(Platform.OS);
    const show = Keyboard.addListener(ev.show, (e) => setKb(e.endCoordinates?.height ?? 0));
    const hide = Keyboard.addListener(ev.hide, () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  // «gone» once per close: the first of onDismiss and the net
  const exited = useRef(onExited);
  exited.current = onExited;
  const was = useRef(visible);
  const pending = useRef(false);
  const gone = () => {
    if (!pending.current) return;
    pending.current = false;
    exited.current?.();
  };
  useEffect(() => {
    const closing = was.current && !visible;
    was.current = visible;
    if (!closing || (wide && !over)) return;
    pending.current = true;
    const id = setTimeout(gone, Platform.OS === "ios" ? motion.durSlow + motion.durFast : motion.durFast);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, wide]);
  if (wide && !over) return <Sheet visible={visible} onClose={onClose} onExited={onExited}>{children}</Sheet>;
  const side = Math.max(insets.left, insets.right, space[4]);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} onDismiss={gone} statusBarTranslucent supportedOrientations={ALL_ORIENTATIONS}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-start", paddingTop: insets.top + space[6] }}>
          {/* reduced motion: the window dissolves in and goes at once — a layer on its way out would take the next stroke (§14.4) */}
          <Animated.View entering={reduce ? undefined : FadeIn.duration(motion.durBase)} exiting={reduce ? undefined : FadeOut.duration(motion.durFast)} style={[StyleSheet.absoluteFill, fadeIn]}>
            <Scrim onPress={onClose} clear={over} />
          </Animated.View>
          {under ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{under}</View> : null}
          <Animated.View
            entering={reduce ? undefined : FadeIn.duration(motion.durBase)}
            exiting={reduce ? undefined : FadeOut.duration(motion.durFast)}
            style={[{ width: Math.min(component.modalW + space[8] * 2, winW - side * 2), maxWidth: "100%" }, fadeIn]}
            accessibilityViewIsModal
            onLayout={onBottom ? (e) => onBottom(Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height)) : undefined}
          >
            <Glass strong testID={testID} style={{ borderRadius: NEST_OUTERS.inputWindow.r, padding: NEST_OUTERS.inputWindow.pad, maxHeight: inputRoom(winH, insets.top, kb) }}>
              {/* DS §6.1а (#4045 п.46–49а): the fields, the fraction keys and the tape inside round by the window — 24 − 16 = 8 */}
              <NestRadius r={NEST_OUTERS.inputWindow.r} pad={NEST_OUTERS.inputWindow.pad}>
                {scroll ? (
                  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false}>
                    {children}
                  </ScrollView>
                ) : (
                  children
                )}
              </NestRadius>
            </Glass>
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
