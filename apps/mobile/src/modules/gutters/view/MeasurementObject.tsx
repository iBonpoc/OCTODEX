/**
 * The measurement's card on its own screen in the open cards' one frame (#2995, ObjectScreen; proposed by «Открытые карточки» after
 * design + crm + layout review 27.11, taken by the director of shift 9): «‹ · ⋯», the name (the client, the lead, else the address or
 * «Без клиента») | its state (#5562: no second name of the screen — no «Замер · клиент»); «изменён» / «движок» — in «⌄» (no row of chips, founder 27.11 #2978); the row of
 * no row «Позвонить · SMS · Маршрут» (founder 29.11: «эти кнопки касаются клиента, а не замера»); the one step under the name («Сделать / Обновить смету», «Привязать…»); «Править чертёж»,
 * «Привязать к другому», «Отвязать», «Документы бригады», «Дублировать», «Удалить» — in «⋯» (rule 29: no menu of its own on the name).
 * The 1280 panel of «Замеры» keeps `CardHead` (a panel has no frame of its own).
 */
import { joinAddress } from "@/features/addressLine";
import type { ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router, type Href } from "expo-router";
import { size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { estimateView } from "@/features/estimateStatus";
import { StatusChip } from "@/ui/controls";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { ObjectScreen } from "@/ui/templates/ObjectScreen";
import { useHideTabBar } from "@/nav/tabBarHide";
import { CardBar } from "@/ui/actionBar";
import { Icon, Press, T } from "@/ui/primitives";
import { useFooterShown } from "@/ui/surfaces";
import { viewHelp } from "./viewHelp";
import { initialsOf } from "@/features/invoice/moneySummary";
import type { MeasurementRow } from "../canvas/model";
import { otherEstimates } from "../estimateLink";
import { measurementState } from "../measurements";
import { useMeasurementActions } from "./CardHead";

export function MeasurementObject<S extends string>({ m, drawn, back, onGone, onEdit, onCrewDocs, now, step, extra, sections, section, onSection, children }: {
  m: MeasurementRow;
  drawn: boolean;
  back: () => void;
  onGone: () => void;
  onEdit: () => void;
  onCrewDocs?: () => void;
  /** «Сейчас» with the one step (#3028, as the lead's and the client's cards) */
  now: ReactNode;
  /** proto #5151: the one step at the bottom (CardBar) */
  step?: { label: string; onPress: () => void; testID: string; hint?: string; tone?: "warn" | "info" };
  /** a rarer step for «⋯» (another estimate of the lead: «Открыть EST-…») */
  extra?: { label: string; onPress: () => void; testID: string };
  /** «Обзор · Фото · Сметы · История» (spec 67 §8.9 п.3) */
  sections: { key: S; label: string; count?: number }[];
  section: S;
  onSection: (k: S) => void;
  children: ReactNode;
}) {
  const store = useStore();
  const { t, day } = useI18n();
  useHideTabBar(true);
  const barOn = useFooterShown();
  const db = store.db;
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  const prop = m.propertyId ? db.properties.find((p) => p.id === m.propertyId) : undefined;
  const client = prop ? db.customers.find((c) => c.id === prop.customerId) : undefined;
  const where = prop ? joinAddress(prop.address, prop.city) : lead?.address || undefined;
  const title = client?.name ?? lead?.name ?? where ?? t("mod.gutters.list.draft");
  const v = measurementState(db, m, drawn);
  const est = v.estimate ? estimateView(v.estimate) : null;
  const statusOld =
    v.state === "signed" ? { name: "ok" as const, label: t("mod.gutters.list.s.signed") }
    : est ? { name: est.s, label: t(est.l), ...(est.d ? { draft: true } : {}) }
    // #4677 (the leader's answer (б), #4660 «меньше слов»): the job has an estimate, only not from this measurement — no word («No estimate
    // from it» argued with the EST on screen); «Сделать смету» puts the measurement into it (#3027)
    : v.state !== "unlinked" && otherEstimates(db, m).length ? undefined
    // #4795 (founder 19.12: «Черновик | Замер · ◌ Черновик»): a draft with no lead, client or address is titled «Черновик» already — the word once
    : v.state === "unlinked" && !client && !lead && !where ? undefined
    : { name: "neutral" as const, label: t(v.state === "unlinked" ? "mod.gutters.list.draft" : "mod.gutters.list.s.noEstimate"), ...(v.state === "unlinked" ? { draft: true } : {}) };
  void statusOld;
  // proto #5151: статус самого замера, а не его сметы
  const linkedAny = !!(client || lead);
  const status = !linkedAny ? (where ? { name: "neutral" as const, label: "Без клиента", draft: true } : undefined)
    : v.changed ? { name: "warn" as const, label: "Изменён после сметы" }
    : v.engineChanged ? { name: "warn" as const, label: "Расчёт обновился" }
    : v.estimate ? undefined
    : store.role === "tech" ? undefined : { name: "neutral" as const, label: "Без сметы", draft: true };
  const mday = m.updatedAt ? day(m.updatedAt).replace(/^[^,]+, /, "") : "";
  // what changed since the estimate — in «⌄» (one line of state on top, not a row of chips)
  const flags = [
    ...(v.changed ? [<View key="c" testID="view-changed"><StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.changedSigned" : "mod.gutters.list.s.changed")} /></View>] : []),
    ...(v.engineChanged ? [<View key="e" testID={v.state === "signed" ? "view-engine-signed" : "view-engine-changed"}><StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.engineSigned" : "mod.gutters.list.s.engine")} /></View>] : []),
  ];
  const acts = useMeasurementActions(m, onGone);
  const parent = client ? { label: t("mod.gutters.card.openClient"), href: `/client/${client.id}` } : lead ? { label: t("mod.gutters.card.openLead"), href: `/lead/${lead.id}` } : null;
  // founder 29.11 (#3182): «Позвонить · SMS · Маршрут» and «Лид» are the client's, not the measurement's — no row of actions on its card;
  // the lead / the client opens from «⋯»
  const more = [
    ...(extra ? [{ key: "extra", label: extra.label, testID: extra.testID }] : []),
    ...acts.whoItems,
    // «Удалить замер» asks its own question (which estimates stand on it, #2013) or gives «Отменить»: red and last, but not the frame's
    // yes / no as well (`ownAsk`, the object frame's flag)
    ...acts.moreItems.map((i) => (i.key === "delete" ? { ...i, ownAsk: true } : i)),
  ];
  const onMore = (k: string) => (k === "parent" && parent ? router.push(parent.href as Href) : k === "extra" && extra ? extra.onPress() : k === "edit" ? onEdit() : acts.onAction(k));
  return (
    <>
      <ObjectScreen<S>
        testID="view"
        back={back}
        // #4925 (founder #5014; DS Б7): the measurement's «?» in four parts, a tech's without the prices
        help={viewHelp(t, store.role)}
        header={{
          testID: "view-head",
          title: linkedAny || where ? title : "Замер без клиента",
          ...(status ? { status } : {}),
          record: `Замер ${mday}`.trim(),
          ...(parent ? { titleOpen: { label: parent.label, onPress: () => router.push(parent.href as Href), testID: "view-open-who" } } : {}),
          ...(false as boolean ? { address: { text: where ?? "", onPress: () => void Linking.openURL(mapsUrl(where ?? "", Platform.OS as OS)).catch(() => {}) } } : {}),
          ...(client || lead ? { avatar: initialsOf(title) } : {}),
          ...(false as boolean ? { details: <View style={{ gap: space[2] }}>{flags}</View>, defaultOpen: false } : {}),
          labels: { expand: t("proto.client.expand"), collapse: t("proto.client.collapse"), more: (n) => t("cw4.moreTags", { n }) },
        }}
        now={now}
        statusLine={where ? true : undefined}
        factsLead={where && where !== title ? (
          <Press testID="view-head-address" onPress={() => void Linking.openURL(mapsUrl(where, Platform.OS as OS)).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${t("client.route")}: ${where}`} visibleHeight={size.iconMd} style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
            <T v="caption" w="medium" tone="mut">{where}</T>
            <Icon name="route" s={size.iconSm} />
          </Press>
        ) : null}
        subtitle=""
        edit={{ icon: "pencil", a11y: t("mod.gutters.view.edit"), onPress: onEdit, testID: "view-edit" }}
        main={step && !barOn ? { label: step.label, onPress: step.onPress, testID: step.testID, reason: step.hint } : undefined}
        cardBar={barOn && step ? <CardBar testID="view-bar" hint={step.hint ? (step.tone === "warn" ? { strong: step.hint, tone: "warn" } : { text: step.hint, tone: "info" }) : undefined} side={[]} main={{ label: step.label, onPress: step.onPress, testID: step.testID }} /> : undefined}
        sections={sections}
        section={section}
        onSection={onSection}
        sectionsLabel={t("mod.gutters.view.title")}
        more={more}
        onMore={onMore}
      >
        {children}
      </ObjectScreen>
      {acts.sheets}
    </>
  );
}
