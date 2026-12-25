/**
 * «Ещё → Компания → Модули» (spec 33 П15.4 C2b; S0b; #3247 spec 71 §4.4): the add-on modules of a
 * trade, one row each — the module's mark, its name, what it does, the status (icon + word), «›» to its own page
 * (company/modules/[key]: switching on and off, the price, the module's rows). The office sees the list read-only (spec 26 §3).
 */
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { allModules, type ModuleDef } from "@/modules/registry";
import { moduleView } from "@/modules/moduleView";
import { StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Empty, Screen } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";

export default function CompanyModules() {
  const store = useStore();
  const { t } = useI18n();
  const help = useHelp("modules");
  const c = store.db.company;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company"));
  const ro = store.role !== "director";
  if (!c) {
    return (
      <Screen title={t("mod.title")} back={back}>
        <Empty icon="home2" title={t("co.none")} />
      </Screen>
    );
  }

  // #3247 (founder 01.12, spec 71 §4.4): one row per module — its own mark, its short name, what it does, the status (icon + word),
  // «›» to the module's own page (status, switching, its rows). Rule 12: the modules are rows of one group, not a card each
  const row = (d: ModuleDef) => {
    const v = moduleView(c.modules?.[d.key]);
    return (
      <GroupRow
        key={d.key}
        testID={`module-row-${d.key}`}
        title={t(d.nameKey ?? d.titleKey)}
        subtitle={t(d.hintKey)}
        // #5230: what the module does is read whole, not «Measure the hou…»; the status under it — the words keep the row's width
        whole
        statusBelow
        lead={{ icon: d.icon ?? "settings" }}
        status={{ status: v.status, label: t(v.label, { n: v.n ?? 0 }) }}
        chevron
        onPress={() => router.push(`/company/modules/${d.key}` as Href)}
      />
    );
  };

  return (
    <Screen title={t("mod.title")} help={help} back={back} subtitle={t("schs.who")} form>
      {ro ? <StatusChip status="info" label={t("fix.co.readOnly")} soft /> : null}
      <T v="caption" tone="mut">{t("mod.intro")}</T>
      <ListGroup testID="modules-list">{allModules().map(row)}</ListGroup>
    </Screen>
  );
}
