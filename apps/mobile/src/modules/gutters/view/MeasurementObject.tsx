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
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { estimateView } from "@/features/estimateStatus";
import { StatusChip } from "@/ui/controls";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { ContactRow } from "@/ui/contactRow";
import { ObjectScreen } from "@/ui/templates/ObjectScreen";
import { viewHelp } from "./viewHelp";
import { initialsOf } from "@/features/invoice/moneySummary";
import type { MeasurementRow } from "../canvas/model";
import { otherEstimates } from "../estimateLink";
import { measurementState } from "../measurements";
import { useMeasurementActions } from "./CardHead";

export function MeasurementObject<S extends string>({ m, drawn, back, onGone, onEdit, onCrewDocs, now, extra, sections, section, onSection, children, protoBar, protoRelated }: {
  protoBar?: ReactNode;
  protoRelated?: ReactNode;
  m: MeasurementRow;
  drawn: boolean;
  back: () => void;
  onGone: () => void;
  onEdit: () => void;
  onCrewDocs?: () => void;
  /** «Сейчас» with the one step (#3028, as the lead's and the client's cards) */
  now: ReactNode;
  /** a rarer step for «⋯» (another estimate of the lead: «Открыть EST-…») */
  extra?: { label: string; onPress: () => void; testID: string };
  /** «Обзор · Фото · Сметы · История» (spec 67 §8.9 п.3) */
  sections: { key: S; label: string; count?: number }[];
  section: S;
  onSection: (k: S) => void;
  children: ReactNode;
}) {
  const store = useStore();
  const { t } = useI18n();
  const db = store.db;
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  const prop = m.propertyId ? db.properties.find((p) => p.id === m.propertyId) : undefined;
  const client = prop ? db.customers.find((c) => c.id === prop.customerId) : undefined;
  const where = prop ? joinAddress(prop.address, prop.city) : lead?.address || undefined;
  const title = client?.name ?? lead?.name ?? where ?? t("mod.gutters.list.draft");
  const v = measurementState(db, m, drawn);
  const est = v.estimate ? estimateView(v.estimate) : null;
  const status =
    v.state === "signed" ? { name: "ok" as const, label: t("mod.gutters.list.s.signed") }
    : est ? { name: est.s, label: t(est.l), ...(est.d ? { draft: true } : {}) }
    // #4677 (the leader's answer (б), #4660 «меньше слов»): the job has an estimate, only not from this measurement — no word («No estimate
    // from it» argued with the EST on screen); «Сделать смету» puts the measurement into it (#3027)
    : v.state !== "unlinked" && otherEstimates(db, m).length ? undefined
    // #4795 (founder 19.12: «Черновик | Замер · ◌ Черновик»): a draft with no lead, client or address is titled «Черновик» already — the word once
    : v.state === "unlinked" && !client && !lead && !where ? undefined
    : { name: "neutral" as const, label: t(v.state === "unlinked" ? "mod.gutters.list.draft" : "mod.gutters.list.s.noEstimate"), ...(v.state === "unlinked" ? { draft: true } : {}) };
  // what changed since the estimate — in «⌄» (one line of state on top, not a row of chips)
  const flags = [
    ...(v.changed ? [<View key="c" testID="view-changed"><StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.changedSigned" : "mod.gutters.list.s.changed")} /></View>] : []),
    ...(v.engineChanged ? [<View key="e" testID={v.state === "signed" ? "view-engine-signed" : "view-engine-changed"}><StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.engineSigned" : "mod.gutters.list.s.engine")} /></View>] : []),
  ];
  const acts = useMeasurementActions(m, onGone, onCrewDocs);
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
        cardBar={protoBar}
        protoRelated={<>{client && prop ? <ContactRow testID="view-contact" title={prop.address} subtitle={prop.city.split(",")[0]} kind="document" route contact={{ addr: where }} onContact={() => void Linking.openURL(mapsUrl(where!, Platform.OS as OS)).catch(() => {})} onOpen={() => router.push(`/client/${client.id}` as Href)} /> : undefined}{protoRelated}</>}
        edit={{ icon: "pencil", a11y: t("mod.gutters.view.edit"), onPress: onEdit, testID: "view-edit" }}
        back={back}
        // #4925 (founder #5014; DS Б7): the measurement's «?» in four parts, a tech's without the prices
        help={viewHelp(t, store.role)}
        header={{
          testID: "view-head",
          title,
          record: m.updatedAt ? `Замер ${new Date(m.updatedAt).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" })}` : "Замер 01.01",
          ...(status ? { status } : {}),
          ...(client || lead ? { avatar: initialsOf(title) } : {}),
          ...(flags.length ? { details: <View style={{ gap: space[2] }}>{flags}</View>, defaultOpen: false } : {}),
          labels: { expand: t("proto.client.expand"), collapse: t("proto.client.collapse"), more: (n) => t("cw4.moreTags", { n }) },
        }}
        now={now}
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
