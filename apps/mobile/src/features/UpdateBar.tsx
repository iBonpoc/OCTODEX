/**
 * «Обновить» (#1912, DS §15.3а): the app's one row above every screen — «Доступна новая версия · Обновить» — and the driver that looks for
 * updates (the phone — over the air; the web — `/version.json` of the site, #3227). The strip is a state of the app, not a result of an action (so not a toast): one at a time, closable, comes back at the next launch.
 */
import { useEffect, useState, type ReactNode } from "react";
import { AppState, Platform, View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname } from "expo-router";
import * as Updates from "expo-updates";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Banner } from "@/ui/banner";
import { useStripHeld } from "@/ui/stripHold";
import { WindowInsetsContext } from "@/ui/windowInsets";
import { checkForUpdate, hideStrip, noteDownloaded, updatesSupported, useUpdateState } from "./appUpdate";
import { useApplyUpdate } from "./useApplyUpdate";
import { useCalm } from "./useCalm";
import { CHECK_EVERY_MS, stripView, updateView, WEB_CHECK_EVERY_MS } from "./updateRules";

/** mounted once in the shell: the first look, a look at every return to the app and one every `CHECK_EVERY_MS` while it is open */
export function UpdateDriver() {
  if (Platform.OS === "web") return <WebDriver />;
  if (!updatesSupported()) return null;
  return <NativeDriver />;
}

/** the web (#3227): the same looks — at the start, when the tab comes back into view, every `WEB_CHECK_EVERY_MS` while it is seen */
function WebDriver() {
  useEffect(() => {
    void checkForUpdate("foreground");
    const seen = () => document.visibilityState === "visible";
    const onVisible = () => seen() && void checkForUpdate("foreground");
    document.addEventListener("visibilitychange", onVisible);
    // #5358: a tab brought back from the browser's cache keeps the old code and no event but this one is sure to come
    const onShow = (e: PageTransitionEvent) => e.persisted && void checkForUpdate("restored");
    window.addEventListener("pageshow", onShow);
    const timer = setInterval(() => {
      if (seen()) void checkForUpdate("timer");
    }, WEB_CHECK_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
      clearInterval(timer);
    };
  }, []);
  return null;
}

function NativeDriver() {
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => noteDownloaded(isUpdatePending), [isUpdatePending]);
  useEffect(() => {
    void checkForUpdate("foreground");
    const sub = AppState.addEventListener("change", (s) => s === "active" && void checkForUpdate("foreground"));
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void checkForUpdate("timer");
    }, CHECK_EVERY_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  return null;
}

/**
 * The shell's frame (#5358, founder: «полоску обновить давай закрепим»): the strip once per app, in the first row above everything,
 * outside every scroll — the screens start under it, so nothing is covered. While it stands, the top safe area is its own: the screens
 * are told there is none (the tree is the same with and without it, so no screen mounts anew).
 */
export function UpdateFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const st = useUpdateState();
  const hide = useStripHeld("hide");
  const wait = useStripHeld("wait");
  const [was, setWas] = useState<ReturnType<typeof updateView>>("none");
  const apply = useApplyUpdate();
  const asked = updateView({ supported: updatesSupported(), downloaded: st.downloaded, needsBuild: st.needsBuild });
  const { calm, touch } = useCalm(asked !== "none");
  const view = stripView({
    view: asked,
    calm,
    hidden: st.hidden,
    hide,
    wait,
    was,
    path,
  });
  if (view !== was) setWas(view);
  return (
    <WindowInsetsContext.Provider value={insets}>
    <View style={{ flex: 1 }} {...touch}>
      {view === "none" ? null : (
        // the notch: on top upright, at a side on a phone laid flat
        <View style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, backgroundColor: c.surf }}>
          {view === "needsBuild" ? (
            // a build too old for the published code: a button would never work — the words say where to get the new build
            <Banner strip tone="warn" testID="update-bar" title={t("upd.needsBuild.title")} hint={t("upd.needsBuild.hint")} />
          ) : (
            <Banner
              strip
              tone="info"
              testID="update-bar"
              title={t(st.applying ? "upd.applying" : "upd.ready.title")}
              hint={st.applying ? undefined : t("upd.ready.hint")}
              action={st.applying ? undefined : { label: t("upd.apply"), onPress: apply }}
              onClose={st.applying ? undefined : hideStrip}
            />
          )}
        </View>
      )}
      <SafeAreaInsetsContext.Provider value={view === "none" ? insets : { ...insets, top: 0 }}>{children}</SafeAreaInsetsContext.Provider>
    </View>
    </WindowInsetsContext.Provider>
  );
}
