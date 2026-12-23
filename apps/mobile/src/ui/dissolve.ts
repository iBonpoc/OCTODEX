/**
 * The dissolves reduced motion keeps (DS §14.5, #5132): Reanimated skips every animation to its end when the system asks for less
 * motion, so a dissolve is asked for with `ReduceMotion.Never` (opacity only, `durFast`).
 * The way in is a shared value, not a layout animation: on the web an entering layout animation keeps its layer hidden for the first
 * frame, and what has just opened must be there at once.
 */
import { useLayoutEffect } from "react";
import { FadeOut, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { motion } from "@octo/design-tokens";

/** the style of a layer that dissolves in with reduced motion each time it is `shown`; without reduced motion — none */
export function useReducedFadeIn(shown: boolean) {
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useLayoutEffect(() => {
    if (!reduce || !shown) return;
    o.value = 0;
    o.value = withTiming(1, { duration: motion.durFast, reduceMotion: ReduceMotion.Never });
  }, [reduce, shown, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return reduce ? style : undefined;
}
/** goes out over `durFast` */
export const dissolveOut = () => FadeOut.duration(motion.durFast).reduceMotion(ReduceMotion.Never);
