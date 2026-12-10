import { useRef } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import { languages, useI18n, type Lang } from "@/i18n";
import { useTheme, type ThemePref } from "@/theme/ThemeProvider";
import { Button, Segmented, Toggle } from "@/ui/controls";
import { ToggleRow } from "@/ui/toggleRow";
import { Press, T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { useHints } from "@/ui/hints";
import { canSeeShowcase } from "@/features/showcase/access";
import { useDevMode } from "@/features/devMode";
import { NO_TAPS, tapBuild } from "@/features/devModeCore";
import { localUndo } from "@/data/undo";
import { useHapticsEnabled } from "@/ui/haptics";
import { usePlanShowDone } from "@/features/prefs";
import { LocationSetting } from "@/features/LocationParts";
import { PushSettingsSection } from "@/features/PushSettings";
import { UpdateRow } from "@/features/UpdateRow";
import { Card, Divider, ListRow, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { editionLabel, LEGAL_VERSIONS, legalHref } from "@/features/legal";
import Constants from "expo-constants";
import { component, space } from "@octo/design-tokens";
import { BUILD } from "@/config/version";
import { VersionLine } from "@/features/version";
import { BrandLogo } from "@/ui/brand";

/**
 * «Настройки приложения» (spec 26; was «Мои настройки», docs/specs/05 §4.1): how the app looks and behaves for me —
 * theme, language, the Plan, location, tips, about, «Для проверки» in the demo. The account, my signature, the role and
 * deleting the account are in «Профиль и аккаунт» (/settings/profile). Company-wide settings live in /company.
 */
export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const { online, setOnline, resetDemo, mode } = useStore();
  const { pref, setPref } = useTheme();
  const toast = useToast();
  const hints = useHints();
  const [showDone, setShowDone] = usePlanShowDone();
  const [hapticsOn, setHapticsOn] = useHapticsEnabled();
  // «Режим разработчика» (#3379): 7 taps on the build number in «О приложении» switch it, as on iOS / Android; it opens the showcase
  const dev = useDevMode();
  const taps = useRef(NO_TAPS);
  const tapBuildNumber = () => {
    const r = tapBuild(taps.current, Date.now(), dev.available);
    taps.current = r.count;
    if (!r.fire) return;
    const was = dev.on;
    dev.set(!was);
    toast.show(t(was ? "devmode.off" : "devmode.on"), localUndo(() => dev.set(was)));
  };
  // «Для проверки» (offline, reset) — demo only (docs/specs/13 §2.3)
  return (
    <Screen title={t("nav.mySettings")}>
      <SectionTitle title={t("settings.look")} />
      <Card>
        <T v="heading">{t("more.theme")}</T>
        <Segmented<ThemePref>
          full
          value={pref}
          onChange={setPref}
          items={[
            { key: "system", label: t("more.themeSystem") },
            { key: "dark", label: t("more.dark") },
            { key: "light", label: t("more.light") },
          ]}
        />
      </Card>
      <Card>
        <T v="heading">{t("more.language")}</T>
        <Segmented<Lang> full value={lang} onChange={setLang} items={languages.map((l) => ({ key: l.id, label: l.label }))} />
      </Card>
      {/* «Вибрация» (DS §15.6, В-20): a setting of this device, on by default; the web has no vibration, so no switch there */}
      {Platform.OS !== "web" ? (
        <Card>
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading" style={{ flex: 1 }}>
              {t("haptics.title")}
            </T>
            <Toggle label={t("haptics.title")} on={hapticsOn} onChange={setHapticsOn} />
          </RowView>
          <T v="caption" tone="mut">{t("haptics.hint")}</T>
        </Card>
      ) : null}
      {/* wave 7б-1: personal, the same on every device (docs/specs/03 §12) */}
      <SectionTitle title={t("pref7b.plan")} />
      <Card>
        {/* #3576 (DS А5): on / off is one switch, applied at once — not two buttons «Скрыть / Показывать» */}
        <ToggleRow variant="row" testID="settings-show-done" label={t("plan5.showDone")} caption={t("pref7b.showDoneHint")} value={showDone} onChange={setShowDone} />
      </Card>
      {/* wave 7б-2: location during visits — only when the company allows it (docs/specs/03 §12) */}
      <LocationSetting />
      <Card>
        <T v="heading">{t("settings.hints")}</T>
        <T v="caption" tone="mut">
          {t("settings.hintsText")}
        </T>
        <Button label={t("more.showHints")} icon="help" variant="secondary" onPress={hints.reset} />
      </Card>

      {/* «Уведомления» (spec 27 §5, push №1): its own group, shown only where the switch works */}
      <PushSettingsSection />
      {/* 7а-1 (legal/01 §3.5 «О приложении»): the documents with their editions, help */}
      <SectionTitle title={t("settings.about")} />
      <Card>
        <View testID="settings-about">
          {/* GoRix «О приложении» (DS §18.2): the logo, the version and the build — still, no move */}
          <View testID="about-brand" style={{ alignItems: "center", gap: space[2], paddingVertical: space[4] }}>
            <BrandLogo width={component.brand.about} />
            {/* 7 taps — «Режим разработчика» (#3379; not in the App Store build); the line stays text-looking and reads as itself
                (no hint that tells the secret); the touch zone is the 44 of rule 3 (component.button.hit) */}
            <Press testID="about-build" onPress={tapBuildNumber} style={{ minHeight: component.button.hit, justifyContent: "center" }}>
              <T v="caption" tone="mut" tabular>
                {t("brand.about.version", { v: Constants.expoConfig?.version ?? "1.0.0", b: BUILD || "dev" })}
              </T>
            </Press>
            {/* the full version line (with the moment it was published) — it left the headers (design/gorix-ds/GORIX-DS.md §12.12, rule 11) */}
            <VersionLine testID="about-version" />
          </View>
          <UpdateRow />
          <Divider />
          <ListRow title={t("legal.terms.title")} subtitle={t("legal.edition", { date: editionLabel(LEGAL_VERSIONS.terms) })} onPress={() => router.push(legalHref("terms"))} />
          <Divider />
          <ListRow title={t("legal.privacy.title")} subtitle={t("legal.edition", { date: editionLabel(LEGAL_VERSIONS.privacy) })} onPress={() => router.push(legalHref("privacy"))} />
          <Divider />
          <ListRow title={t("support.title")} subtitle={t("support.subtitle")} onPress={() => router.push("/help")} />
        </View>
      </Card>

      {mode === "demo" ? (
        <>
          <SectionTitle title={t("settings.testing")} />
          <T v="caption" tone="mut">
            {t("settings.testingHint")}
          </T>
          <Card>
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="body" style={{ flex: 1 }}>
                {t("offline.toggle")}
              </T>
              <Toggle
                label={t("offline.toggle")}
                on={!online}
                onChange={(off) => {
                  const sent = setOnline(!off);
                  if (!off) toast.show(t("offline.synced", { n: sent }));
                }}
              />
            </RowView>
            <Button label={t("more.resetDemo")} icon="sync" variant="secondary" onPress={() => toast.show(t("more.resetDone"), resetDemo())} />
          </Card>
        </>
      ) : null}

      {/* «Разработчику» (#3707, crm-ревью; DS §12): in the developer mode — its own group at the very bottom: the mode itself as a
          visible switch (off — the group goes; 7 taps on the build bring it back) and «Дизайн-система» (#1093, founder 02.12, #3379) */}
      {canSeeShowcase(dev.on) ? (
        <>
          <SectionTitle title={t("devmode.section")} />
          <Card>
            <ToggleRow variant="row" testID="settings-dev-mode" label={t("devmode.title")} caption={t("devmode.hint")} value={dev.on} onChange={(on) => {
              dev.set(on);
              toast.show(t(on ? "devmode.on" : "devmode.off"), localUndo(() => dev.set(!on)));
            }} />
            <Divider />
            <View testID="settings-design-system">
              <ListRow title={t("ds.title")} subtitle={t("ds.rowHint")} lines={0} onPress={() => router.push("/settings/design-system")} />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
