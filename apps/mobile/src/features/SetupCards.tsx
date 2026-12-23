/**
 * The setup of a new company on the owner's «Главная» (#5124, DS §12.12 «Настройка»): ONE block «Настройка · осталось N» instead of
 * «Настройка компании» and «Первые шаги» — a row per step still to do (the company's wizard is one row), «Скрыть» on the head with
 * the toast «Вернуть». N — the rows shown. Gone when all is done or hidden (the steps stay in «Настройки»).
 */
import { useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { rhythm, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { usePersistentState } from "@/data/persist";
import { localUndo } from "@/data/undo";
import { useDevice } from "@/theme/ThemeProvider";
import { setupProgress, stepTitle } from "./companySetup";
import { firstSteps } from "./firstSteps";
import { Button } from "@/ui/controls";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";

/** opened from the home screen: the browser shows the app without its bars (docs/specs/12) */
function isStandalone(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return !!nav.standalone || !!window.matchMedia?.("(display-mode: standalone)").matches;
}

/** each step has its own icon (rule 32) */
const STEP_ICON = { profile: "invoice", estimate: "doc", team: "users", install: "share" } as const;

export function SetupBlock() {
  const { db, role } = useStore();
  const { t } = useI18n();
  const { device } = useDevice();
  const toast = useToast();
  const [hidden, setHidden] = usePersistentState<boolean>("octo.setup.hidden.v1", false);
  // who hid «Первые шаги» before #5124 does not get them back (the company's row was never hideable — it stays)
  const [oldHidden] = usePersistentState<boolean>("octo.firstSteps.hidden.v1", false);
  const [howTo, setHowTo] = useState(false);
  const p = setupProgress(db.company, db.serviceCategories);
  const company = !!db.company && p.done < p.total;
  // the company's row covers the «profile» step; «install» — a phone's browser only (a desktop never does it)
  const steps = firstSteps(db, role, { web: Platform.OS === "web", standalone: isStandalone() }).filter(
    (s) => !oldHidden && !s.done && !(company && s.id === "profile") && !(s.id === "install" && device !== "phone"),
  );
  const left = steps.length + (company ? 1 : 0);
  if (hidden || !left) return null;
  const hide = () => {
    setHidden(true);
    toast.show(t("home5124.setupHidden"), localUndo(() => setHidden(false)));
  };
  return (
    <View testID="today-setup" style={{ gap: rhythm.headGap }}>
      <GroupHead title={t("home5124.setup", { n: left })} actions={<Button variant="ghost" label={t("first.hide")} onPress={hide} testID="setup-hide" />} />
      <ListGroup>
        {company ? (
          <GroupRow
            testID="setup-company"
            lead={{ icon: "settings" }}
            chevron
            title={t("co.setupTitle")}
            subtitle={[t("co.progress", { done: p.done, total: p.total }), p.next ? t(stepTitle(p.next)) : ""].filter(Boolean).join(" · ")}
            onPress={() => router.push(p.next ? `/company/${p.next}?wizard=1` : "/company")}
          />
        ) : null}
        {steps.map((s) => (
          <GroupRow key={s.id} testID={`setup-${s.id}`} lead={{ icon: STEP_ICON[s.id] }} title={t(s.label)} compact chevron={!!s.href} onPress={() => (s.href ? router.push(s.href) : setHowTo(true))} />
        ))}
      </ListGroup>
      <Sheet visible={howTo} onClose={() => setHowTo(false)} title={t("first.install")}>
        <View style={{ gap: space[2] }}>
          <T v="body">{t("first.install.ios")}</T>
          <T v="body">{t("first.install.android")}</T>
          <T v="caption" tone="mut">
            {t("first.install.note")}
          </T>
        </View>
      </Sheet>
    </View>
  );
}
