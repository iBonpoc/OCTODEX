/**
 * A dissolve that reduced motion keeps (DS §14.5, #5132): Reanimated skips every animation to its end when the system asks for less
 * motion — a dissolve is what stays then, so it is asked for with `ReduceMotion.Never` (opacity only, `durFast`).
 */
import { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { motion } from "@octo/design-tokens";

/** comes in over `ms`; reduced motion — over `durFast` */
export const dissolveIn = (reduce: boolean, ms: number = motion.durFast) => FadeIn.duration(reduce ? motion.durFast : ms).reduceMotion(ReduceMotion.Never);
/** goes out over `durFast` */
export const dissolveOut = () => FadeOut.duration(motion.durFast).reduceMotion(ReduceMotion.Never);
