/**
 * «Компания → Модули → <модуль>» — the module's own page (#3247, founder 01.12; spec 71 §4.4): the status, switching it on or off,
 * and every place of the module (its work, its settings, its prices) as rows «›» — the module gives them through the registry
 * (place `page`, each row in its `groupKey`). The core knows no trade here: the name, the mark and the rows are the module's.
 * Only the director switches (owner / admin in the database); the office sees the page read-only (spec 26 §3). «Отключить»
 * deletes nothing and is asked in the middle (DS Б3, rule 5); switched on — «Вернуть» 5 s (rule 5). Offline — into the queue.
 */
import { router, useLocalSearchParams, type Href } from "expo-router";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { T } from "@/ui/primitives";
import { useI18n, type DictKey } from "@/i18n";
import { moduleDef, modulePageGroups, type ModuleAction } from "@/modules/registry";
import { moduleView } from "@/modules/moduleView";
import { Button, StatusChip } from "@/ui/controls";
import { useConfirm } from "@/ui/confirmDialog";
import { useToast } from "@/ui/overlays";
import { Empty, Screen } from "@/ui/surfaces";
import { ModulePage } from "@/ui/templates";

export default function CompanyModulePage() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  const [dialog, ask] = useConfirm();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/modules"));
  const d = key ? moduleDef(key) : undefined;
  const c = store.db.company;
  if (!d || !c) {
    return (
      <Screen title={t("mod.title")} back={back}>
        <Empty icon="settings" title={t("mod.noScreen")} />
      </Screen>
    );
  }
  const ro = store.role !== "director";
  const noTerm = store.mode === "demo" || c.developerAccount === true;
  const v = moduleView(c.modules?.[d.key]);
  const name = t(d.nameKey ?? d.titleKey);
  const saved = (k: DictKey) => (store.online ? t(k) : t("offline.queued"));
  const on = () => toast.show(saved(v.main === "start" ? (noTerm ? "mod.startedNoTerm" : "mod.started") : "mod.resumed"), store.enableModule(d.key));
  const off = async () => {
    const k = await ask({
      title: t("mod.page.disableAsk", { name }),
      text: t("mod.page.disableText"),
      testID: `module-${d.key}-disable-ask`,
      actions: [
        { key: "cancel", label: t("common.cancel"), tone: "cancel" },
        { key: "off", label: t("mod.disable"), tone: "danger", testID: `module-${d.key}-disable-yes` },
      ],
    });
    if (k === "off") toast.show(saved("mod.disabled"), store.disableModule(d.key));
  };
  const groups = modulePageGroups(d, { role: store.role }, store.db.moduleData?.[d.key], "mod.page.groupWork");
  const row = (a: ModuleAction) => ({
    key: a.id,
    testID: `module-${d.key}-${a.id}`,
    title: t(a.labelKey),
    subtitle: a.subtitleKey ? t(a.subtitleKey) : undefined,
    lead: { icon: a.icon },
    chevron: true,
    onPress: () => router.push(a.href as Href),
  });
  // the one main step of a module that is off: «Подключить» / «Включить снова»; the trial over — «Оплатить» (soon: off, secondary)
  const main = (() => {
    if (ro) return null;
    if (v.main === "start" || v.main === "resume")
      return (
        <View testID={`module-${d.key}-enable`}>
          <Button label={v.main === "start" ? (noTerm ? t("mod.startNoTerm") : t("mod.start", { days: d.trialDays })) : t("mod.resume")} icon="check" onPress={on} />
        </View>
      );
    if (v.main === "pay")
      return (
        <View testID={`module-${d.key}-pay`} style={{ gap: space[1] }}>
          <Button label={t("mod.pay")} icon="wallet" variant="secondary" disabled onPress={() => {}} />
          <T v="caption" tone="mut">{t("mod.paySoon")}</T>
        </View>
      );
    return null;
  })();
  return (
    <>
      <ModulePage
        testID={`module-${d.key}`}
        title={name}
        subtitle={t("mod.title")}
        back={back}
        icon={d.icon ?? "settings"}
        heading={t(d.titleKey)}
        hint={t(d.hintKey)}
        status={{ status: v.status, label: t(v.label, { n: v.n ?? 0 }) }}
        notes={[...(noTerm || !v.main ? [] : [t("mod.price", { days: d.trialDays, price: money(d.priceCentsMonthly) })])]}
        banner={v.locked ? { title: t("mod.st.expired"), hint: t("mod.lockedHint") } : undefined}
        toggle={!ro && v.canDisable && !v.locked ? { label: t("mod.page.on"), caption: t("mod.page.onHint"), value: true, onChange: (x) => (x ? undefined : void off()) } : undefined}
        main={main}
        groups={groups.map((g) => ({ key: g.key, title: t(g.key), rows: g.rows.map(row) }))}
        disable={!ro && v.canDisable ? { label: t("mod.disable"), onPress: () => void off() } : undefined}
        top={ro ? <StatusChip status="info" label={t("fix.co.readOnly")} soft /> : undefined}
      />
      {dialog}
    </>
  );
}
