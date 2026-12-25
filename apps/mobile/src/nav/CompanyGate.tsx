/**
 * #5370: stands between the sign-in and the app; what it shows is decided in one place (cloud/companyState.ts, companyGateRule.ts). While the
 * server is asked the app is covered. Signed in, but the server has not said which companies the person has and this phone has not opened one yet. Neither the demo nor
 * «create a company» is true then: «Нет связи» stands instead of the app — the store is not mounted, so nothing can be written into the
 * demo. «Повторить» asks again (the app asks by itself too: back in the app, the network is back, every minute); «Выйти» — nobody is locked
 * in. What waits to be sent is named: it stays on the phone. The pages that need no company (the client's page, the lead form, the sign-in,
 * the texts, an invitation) stay open.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { layout, space } from "@octo/design-tokens";
import { useAuth } from "@/cloud/auth";
import { OUTBOX_KEY, unsentKept } from "@/data/outboxOwner";
import { reload, useBootDone } from "@/features/boot";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Skeleton, useSkeleton } from "@/ui/skeleton";
import { Empty } from "@/ui/surfaces";
import { gate } from "./companyGateRule";

export function CompanyGate({ children }: { children: ReactNode }) {
  const { ready, companyState } = useAuth();
  const path = usePathname();
  // once it stands, the pages under it are gone and the address may read as another one: it stays until the answer
  const stands = useRef(false);
  const now = gate(companyState, path);
  stands.current = companyState === "noAnswer" && (stands.current || now === "noConnection");
  if (stands.current) return <NoConnection />;
  const wait = ready && now === "wait"; // before `ready` the boot layer stands (features/boot)
  return (
    <View style={{ flex: 1 }}>
      {/* a sign-in is on its way through these pages: covered, not taken away */}
      <View style={{ flex: 1, display: wait ? "none" : "flex" }}>{children}</View>
      {wait ? <Waiting /> : null}
    </View>
  );
}

function Waiting() {
  const { t } = useI18n();
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const phase = useSkeleton(true);
  return (
    <View testID="company-wait" style={{ flex: 1, backgroundColor: c.page, padding: space[4], paddingTop: top + space[4] }}>
      {phase === "skeleton" ? <Skeleton shape="page" label={t("brand.boot.loading")} testID="company-wait-skeleton" /> : null}
    </View>
  );
}

function NoConnection() {
  const auth = useAuth();
  const { t } = useI18n();
  const { c, name } = useTheme();
  useBootDone();
  const [unsent, setUnsent] = useState(0);
  useEffect(() => {
    AsyncStorage.getItem(OUTBOX_KEY)
      .then((v) => setUnsent(unsentKept(v, auth.userId)))
      .catch(() => {});
  }, [auth.userId]);
  const retry = async () => {
    // the sign-in could not be renewed: supabase-js asks for it again only a minute later — a restart asks now. Not without the network on the
    // web: the page itself would not load
    if ((await auth.askAgain()) === "expired" && globalThis.navigator?.onLine !== false) reload();
  };
  return (
    <View testID="no-connection" style={{ flex: 1, backgroundColor: c.page, justifyContent: "center", alignItems: "center", padding: space[4] }}>
      <StatusBar style={name === "dark" ? "light" : "dark"} />
      <View style={{ width: "100%", maxWidth: layout.formMax }}>
        <Empty
          icon="alert"
          title={t("off5370.title")}
          hint={t("off5370.hint")}
          action={
            <View style={{ width: "100%", gap: space[3] }}>
              {unsent > 0 ? (
                <View testID="no-connection-unsent">
                  <T v="body" center>
                    {t("off5370.unsent", { n: unsent })}
                  </T>
                </View>
              ) : null}
              <ButtonPair
                fill
                main={{ label: t("brand.boot.retry"), onPress: retry, waits: true }}
                second={{ label: t("account.signOut"), variant: "secondary", onPress: () => auth.signOut(), waits: true }}
                ids={{ main: "no-connection-retry", second: "no-connection-sign-out" }}
              />
            </View>
          }
        />
      </View>
    </View>
  );
}
