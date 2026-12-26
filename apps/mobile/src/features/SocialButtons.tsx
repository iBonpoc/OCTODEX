import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { FieldError } from "@/ui/requiredForm";

/**
 * «Продолжить с Apple» / «Продолжить с Google» over the email on the sign-in screen (#1822, spec 52 §15.4).
 * Apple's button is Apple's own (`AppleAuthenticationButton`: HIG — its look is Apple's, black on light, white on dark;
 * DS §8.0 exception); the size and the corner are ours (the Button's height and its pill). Google — our Button.
 * Then «или» and the email: one tap for those who have an account there, the code for everyone else.
 */
export function SocialButtons({ apple, google, busy, error, onPress }: {
  apple: boolean;
  google: boolean;
  busy: boolean;
  /** why the tap did nothing: right under the buttons, where the eyes are (#5455) */
  error?: string;
  onPress: (via: "apple" | "google") => void;
}) {
  const { t } = useI18n();
  const { name } = useTheme();
  if (!apple && !google) return null;
  // DS §8.0 (ДС №3, 02.12): both sign-in buttons are 44 visible = the touch zone (Apple's system button takes no hitSlop)
  const h = component.button.hit;
  return (
    <View testID="auth-social" style={{ gap: space[3], marginBottom: space[3] }}>
      {apple ? <AppleButton dark={name === "dark"} height={h} busy={busy} onPress={() => onPress("apple")} /> : null}
      {google ? <Button label={t("c1822.google")} variant="secondary" mark="google" size="bar" oneLine disabled={busy} full onPress={() => onPress("google")} testID="auth-google" /> : null}
      <FieldError text={error} testID="auth-social-error" />
      <T v="caption" tone="mut" center>
        {t("c1822.or")}
      </T>
    </View>
  );
}

function AppleButton({ dark, height, busy, onPress }: { dark: boolean; height: number; busy: boolean; onPress: () => void }) {
  // the module is in the iPhone build only; this component is drawn only there (socialButtons: os ios + available)
  const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
  return (
    <View testID="auth-apple" pointerEvents={busy ? "none" : "auto"} style={{ opacity: busy ? component.dimOpacity : 1 }}>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={radius.button}
        style={{ height, width: "100%" }}
        onPress={onPress}
      />
    </View>
  );
}
