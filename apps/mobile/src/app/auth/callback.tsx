import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { useAuth } from "@/cloud/auth";
import { finishCallback, parseCallback, socialError } from "@/cloud/socialAuth";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Empty, Screen } from "@/ui/surfaces";

/** how long the page waits for the session before it says so (the exchange is one request) */
const WAIT_MS = 15000;

/**
 * Where «Продолжить с Google» comes back (#1822, spec 52 §15.2): the site — /auth/callback?code=… (the client exchanges
 * the code itself: PKCE + detectSessionInUrl); a phone — gorix://auth/callback when the window handed the address to
 * the app instead of returning it (the app was closed meanwhile). Then on to the company step; the consent is the session's
 * own check (the tick of THIS way in, made before this sign-in — else LegalGate asks). An error — words and «Назад ко входу».
 */
export default function AuthCallback() {
  const { t } = useI18n();
  const auth = useAuth();
  const url = Linking.useURL();
  const [err, setErr] = useState<string | null>(null);
  const started = useRef(false);

  // the address itself: an error from Google / Supabase, or (a phone) a code to exchange here
  useEffect(() => {
    // the site reads its own address; a phone — the link the app was opened with (location there is the bundle's, review №2)
    const web = Platform.OS === "web";
    const href = web && typeof location !== "undefined" ? location.href : url;
    const p = parseCallback(href);
    if (p && "error" in p) return setErr(t(socialError(p.error)));
    if (p && "code" in p && !web && !auth.session) {
      void finishCallback(href!).then((r) => {
        if (r && r !== "cancel") setErr(t(socialError(r)));
      });
    }
    // no code left in the address: the client has taken it already (the site) — the session comes; the timer below says
    // so if it never does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // signed in: never «agree» here (security-check #1822 №1) — the session's own check took the tick of the sign-in screen
  // only if it was made for THIS way in and before this sign-in (cloud/auth.tsx checkLegal); without it LegalGate asks
  // #5370: a company opened from this phone while the server is silent — on without waiting for the check (LegalGate asks once it answers)
  const inside = auth.legalChecked || auth.companyState === "company";
  useEffect(() => {
    if (!auth.session || !inside || started.current) return;
    started.current = true;
    setErr(null);
    router.replace("/auth/company");
  }, [auth.session, inside]);

  useEffect(() => {
    if (auth.session) return;
    const timer = setTimeout(() => setErr((e) => e ?? t("c1822.err.failed")), WAIT_MS);
    return () => clearTimeout(timer);
  }, [auth.session, t]);

  return (
    <Screen title={t("auth.title")}>
      <View testID="auth-callback">
        {err ? (
          <Empty
            icon="alert"
            title={err}
            action={<Button label={t("c1822.back")} variant="secondary" onPress={() => router.replace("/auth/sign-in")} testID="auth-callback-back" />}
          />
        ) : (
          <Empty icon="clock" title={t("c1822.signingIn")} />
        )}
      </View>
    </Screen>
  );
}
