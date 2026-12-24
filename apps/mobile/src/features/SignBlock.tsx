import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { motion, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { SignaturePad } from "./SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { ToggleRow } from "@/ui/toggleRow";

/** E-SIGN consent, then the client's name and finger signature (client page and on-site signing). */
export function SignBlock({ onSign, defaultName = "", busy, onActive, noHint }: { /** #5146: the office's «as the client sees it» — without the «turn on the consent» line */ noHint?: boolean; onSign: (name: string, svg: string) => void; defaultName?: string; busy?: boolean; /** #4822 п.Б: the client ticked the consent — they are signing now (the screen hides its office bar) */ onActive?: (on: boolean) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(defaultName);
  const [consent, setConsent] = useState(false);
  const ready = name.trim().length > 1 && consent && !busy;
  // #4822 п.Б (code review): the screen hides its office bar while the client signs — told on every change of the consent, and
  // «not signing» when the block goes away (a check took its place, the status changed)
  const active = useRef(onActive);
  active.current = onActive;
  useEffect(() => {
    active.current?.(consent);
  }, [consent]);
  useEffect(() => () => active.current?.(false), []);
  return (
    // polite: the screen reader says the form that comes with the consent
    <View accessibilityLiveRegion="polite" style={{ gap: space[3] }}>
      {/* E-SIGN consent: a row with its switch, off by default, the full text as its label (spec 56 §3 row 1); while the signature is
          being sent it stays as given */}
      <ToggleRow testID="sign-consent" label={t("portal.consent")} value={consent} disabled={busy} onChange={setConsent} />
      {/* #5146 (founder 23.12): the name, the field and the button come only after «I agree»; the consent taken back — the stroke goes, the name stays */}
      {consent ? (
        <Animated.View testID="sign-form" entering={FadeIn.duration(motion.durBase).reduceMotion(ReduceMotion.System)} style={{ gap: space[3] }}>
          <TextField type="name" value={name} onChangeText={setName} placeholder={t("portal.name")} icon="user" required />
          {/* stays while the form is open: the field does not jump under the finger as the name is typed */}
          <Next text={t("portal.needName")} />
          <StackBackGestureOff />
          <SignaturePad consent="est.signConsent" confirmLabel={t("portal.approve")} disabled={!ready} onConfirm={(svg) => onSign(name.trim(), svg)} />
        </Animated.View>
      ) : noHint ? null : (
        <Next text={t("portal.needConsent")} />
      )}
    </View>
  );
}

/** what is left to do before the signature */
const Next = ({ text }: { text: string }) => (
  <View testID="sign-next">
    <T v="caption" tone="mut">
      {text}
    </T>
  </View>
);
