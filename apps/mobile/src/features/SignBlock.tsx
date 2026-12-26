import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { motion, space } from "@octo/design-tokens";
import { ESIGN_VERSION, type ConsentShown } from "@/data/esign";
import { useI18n } from "@/i18n";
import { SignaturePad } from "./SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { ToggleRow } from "@/ui/toggleRow";

/** #5330: the consent this block shows — for the record of the signature: the words' version and the language around the block, not the app's */
export function useConsentShown(): ConsentShown {
  return { version: ESIGN_VERSION, lang: useI18n().lang };
}

/** E-SIGN consent, then the client's name and finger signature (client page and on-site signing). */
export function SignBlock({ company, onSign, defaultName = "", busy, onActive, noHint }: { company: string | null | undefined; /** #5146: the office's «as the client sees it» — without the «turn on the consent» line */ noHint?: boolean; onSign: (name: string, svg: string, shown: ConsentShown) => void; defaultName?: string; busy?: boolean; /** #4822 п.Б: the client ticked the consent — they are signing now (the screen hides its office bar) */ onActive?: (on: boolean) => void }) {
  const { t } = useI18n();
  const shown = useConsentShown();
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
    <SignConsent company={company} value={consent} busy={busy} onChange={setConsent} noHint={noHint}>
      <TextField type="name" value={name} onChangeText={setName} label={t("portal.name")} placeholder={t("portal.name")} icon="user" required />
      {/* stays while the form is open: the field does not jump under the finger as the name is typed */}
      <Next text={t("portal.needName")} />
      <StackBackGestureOff />
      <SignaturePad consent="est.signConsent" confirmLabel={t("portal.approve")} disabled={!ready} onConfirm={(svg) => onSign(name.trim(), svg, shown)} />
    </SignConsent>
  );
}

/**
 * The client's E-SIGN consent and, only once it is on, what they sign with (#5146, founder 23.12) — the estimate and the change order
 * (#5161). The consent taken back takes the form away with its stroke.
 */
export function SignConsent({ company, value, onChange, busy, testID = "sign-consent", noHint, children }: { /** whose paper copy the client may ask for (#5330) — the name from the data */ company: string | null | undefined; value: boolean; onChange: (on: boolean) => void; busy?: boolean; testID?: string; noHint?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const name = company?.trim();
  return (
    // polite: the screen reader says the form that comes with the consent
    <View accessibilityLiveRegion="polite" style={{ gap: space[3] }}>
      {/* a row with its switch, off by default, the full text as its label (spec 56 §3 row 1); while the signature is being sent it
          stays as given */}
      <ToggleRow testID={testID} label={t("portal.consent")} caption={name ? t("portal.consentNote", { company: name }) : t("portal.consentNoteUs")} value={value} disabled={busy} onChange={onChange} />
      {value ? (
        <Animated.View testID="sign-form" entering={FadeIn.duration(motion.durBase).reduceMotion(ReduceMotion.System)} style={{ gap: space[3] }}>
          {children}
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
