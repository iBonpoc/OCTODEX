/**
 * «Замеры» — the module's home (spec 33 П25.3 А, PR-H1; before П20.22, founder 09.11 версия 475; founder 11.11:
 * «открываешь модуль — там кнопка „Новый замер“, внутри — карточки замеров»): every measurement the phone has, the
 * drafts without a client too, newest first. The search (client, lead, address, phone) and the chips by the computed
 * state (П25.4) — the chip is kept on this device. One row per measurement (rule 12; lists B #2992).
 * A card opens the measurement's card («Просмотр замера», `view`); 1280 — beside the list in the ListPanel.
 */
import { useRef, useState, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { router, type Href } from "expo-router";
import { usePersistentState } from "@/data/persist";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { estimateView } from "@/features/estimateStatus";
import { moduleDef, moduleHref, moduleState, moduleTabs } from "@/modules/registry";
import { Banner } from "@/ui/banner";
import { trialEndBanner } from "@/features/trialEnd";
import { useTrialEndWrite } from "@/features/useTrialEndWrite";
import { useListPanel } from "@/nav/listPanel";
import { useKeptPlace } from "@/nav/useKeptPlace";
import { useDevice } from "@/theme/ThemeProvider";
import { Button, IconButton } from "@/ui/controls";
import { FilterBar, useFilterHeader } from "@/ui/filterBar";
import { filterStoreKey } from "@/ui/filterBarRules";
import { openContact, type CardSign, type CardStatus } from "@/ui/listCard";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { telHref } from "@/features/contactLinks";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { listSum } from "./listSum";
import { ListPanel } from "@/ui/listPanel";
import { Empty, RowView, Screen } from "@/ui/surfaces";
import { Menu } from "@/ui/overlays";
import { asMeasurementFilter, filterMeasurements, MEASUREMENT_FILTERS, measurementList, type MeasurementFilter, type MeasurementItem } from "../measurements";
import { MeasurementView } from "../view/ViewScreen";
import { initialsOf } from "@/features/invoice/moneySummary";
import { usePullRefresh } from "@/ui/pullRefresh";
import { demoHouseName } from "../three/demoHouses";

const CHIP: Record<MeasurementFilter, DictKey> = {
  all: "mod.gutters.list.f.all",
  drafts: "mod.gutters.list.f.drafts",
  noEstimate: "mod.gutters.list.f.noEstimate",
  estimate: "mod.gutters.list.f.estimate",
  signed: "mod.gutters.list.f.signed",
};

export default function MeasurementsScreen() {
  const store = useStore();
  const pullRefresh = usePullRefresh(); // #4557: the list reads the server on a pull (phones), as the core lists
  const { t, day, moneyWhole } = useI18n();
  const { device } = useDevice();
  const draw = moduleHref("gutters", "draw");
  const view = moduleHref("gutters", "view");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  // «Замеры» is a tab of the app for this person (the bottom bar, the side menu): a tab is a root — no «‹ Назад» over it, as the
  // core's tab lists (#1426, design review); opened where it is not a tab (the role has no such tab) it keeps its «back»
  const asTab = moduleTabs(store.db.company, store.role).some((m) => m.href === moduleHref("gutters", "list"));
  // the trial is over (founder 18.11: the tab stays, never «План» in its place silently): the screen says so and why —
  // drafts open, nothing is saved; the director gets the way to «Компания → Модули»
  const writeUs = useTrialEndWrite("gutters");
  const ended = trialEndBanner(store.role === "director", t, writeUs);
  const expired = moduleState(store.db.company?.modules?.gutters).access === "expired";
  const [kept, setKept] = usePersistentState<MeasurementFilter>(`${filterStoreKey("gutters.measurements")}.status`, "all");
  const f = asMeasurementFilter(kept);
  const { q, setQ, place } = useKeptPlace(moduleHref("gutters", "list"));
  const items = measurementList(store.db);
  const { shown, counts } = filterMeasurements(items, f, q);
  const panel = useListPanel(
    shown.map((x) => x.id),
    (id) => `${view}?m=${encodeURIComponent(id)}`,
    (id) => items.some((x) => x.id === id),
  );
  // DS §12 «FilterBar значки в шапке» (founder 29.11 on the stand: «кнопка поиска находится не там, где должна быть»): on the phone and
  // the tablet the search is the first icon of the header, as on «Клиенты», «Лиды», «План»; 1280 — FilterBar's own row
  const fh = useFilterHeader({ search: { value: q }, searchA11y: t("tpl.searchIn", { x: t("mod.gutters.list.tab") }), testID: "measurements" });
  const openItem = panel.openId ? items.find((x) => x.id === panel.openId) : undefined;
  // #3028 (founder 26.11, the lists' rule #3017): who it is for by name (no «Лид:»), a draft for nobody — «Черновик» (its state says why)
  // the 3D trial's set of houses goes by its names
  const titleOf = (m: MeasurementItem) => m.forName ?? t(demoHouseName(m.id) ?? "mod.gutters.list.draft");

  /** П25.4: the state's chip; an estimate's — the core's own words and tone of its status */
  const statusOf = (m: MeasurementItem): CardStatus => {
    const v = m.view;
    if (v.state === "signed") return { tone: "ok", label: t("mod.gutters.list.s.signed") };
    if (v.state === "estimate" && v.estimate) {
      const s = estimateView(v.estimate);
      return { tone: s.s, label: t(s.l), draft: s.d };
    }
    return { tone: "neutral", label: t(v.state === "unlinked" ? "mod.gutters.list.draft" : "mod.gutters.list.s.noEstimate"), draft: v.state === "unlinked" };
  };
  const signsOf = (m: MeasurementItem): CardSign[] | undefined => {
    const out: CardSign[] = [];
    if (m.view.changed) out.push({ tone: "warn", label: t(m.view.state === "signed" ? "mod.gutters.list.s.changedSigned" : "mod.gutters.list.s.changed") });
    // #1165: the engine's rule changed after the estimate was made (a signed one is only told)
    if (m.view.engineChanged) out.push({ tone: "warn", label: t(m.view.state === "signed" ? "mod.gutters.list.s.engineSigned" : "mod.gutters.list.s.engine") });
    return out.length ? out : undefined;
  };

  /**
   * Lists B (#2992, founder 27.11): a measurement is a row of one group (rule 12) — the measure's icon · who it is for, «адрес ·
   * пробеги · футы · водостоки» · on the right the estimate's sum (the office) or the day it was touched, under it the state; a
   * drawing changed after its estimate says so first (warn, icon + word), as the old card's sign did.
   */
  const office = store.role !== "tech";
  const row = (m: MeasurementItem) => {
    const sign = signsOf(m)?.[0];
    const st = statusOf(m);
    // #4469: an estimate with no price says «Без цены», never «$0.00» (the core's rule, `listSum`)
    const sum = office && m.view.estimate ? listSum(m.view.estimate) : undefined;
    const tel = telHref(m.phone ?? undefined);
    return (
      <GroupRow
        key={m.id}
        testID={`measurement-${m.id}`}
        title={titleOf(m)}
        // the lists' one rule (founder #3033, #3038; «Списки» #3034): 1 — the name · [the state's icon] the estimate's sum (no cents, #3029)
        // or a draft's day; 2 — the address, the town never cut; 3 — what is measured (feet, downspouts); on the right
        // «Позвонить · Маршрут» — no phone in the row (the call button IS the phone); left — the initials, a draft — the measure's icon
        subtitle={m.address ?? (m.forKind === "none" ? t("mod.gutters.list.noAddress") : undefined)}
        addressLine={!!m.address}
        // the state is the icon in line 1 (its word is the screen reader's, #3033): line 3 is what is measured, never cut to «2 do…»
        extra={t("mod.gutters.list.what2", { ft: Math.round(m.lengthIn / 12), ds: m.downspouts })}
        lead={m.forName ? { initials: initialsOf(m.forName) } : { icon: "measure" }}
        value={sum ? (sum.kind === "noPrice" ? t("mod.gutters.view.totalNoPrice") : moneyWhole(sum.cents)) : m.updatedAt && !m.forName ? day(m.updatedAt) : undefined}
        valueMark={!sum || sum.kind === "noPrice"}
        valueTop
        wrap
        status={sign ? { status: sign.tone, label: sign.label, iconOnly: true } : { status: st.tone, label: st.label, draft: st.draft, iconOnly: true }}
        actions={[
          ...(tel ? [{ icon: "phone" as const, a11y: `${t("client.call")} ${m.forName ?? ""}`, onPress: () => openContact({ kind: "call", icon: "phone", url: tel, value: m.phone ?? "" }), testID: `mrow-call-${m.id}` }] : []),
          ...(m.address ? [{ icon: "route" as const, a11y: `${t("client.route")}: ${m.address}`, onPress: () => openContact({ kind: "map", icon: "map", url: mapsUrl(m.address!, Platform.OS as OS), value: m.address! }), testID: `mrow-route-${m.id}` }] : []),
        ]}
        selected={m.id === panel.openId}
        onPress={() => panel.open(m.id)}
      />
    );
  };
  const pick = (x: MeasurementFilter) => setKept(x);
  const startNew = () => router.push(draw as Href);
  // «＋» in the header — the round button 40 without a word on every width (DS §3.1 п.3, §12.2, Д-шапка-6 #2935; #2599): its
  // name is read aloud (and a tooltip on the web); yellow is only the screen's main action — on an empty list the empty state's «Новый замер»
  const add = (
    <View testID="measurements-new">
      <IconButton icon="plus" label={t("mod.gutters.list.new")} onPress={startNew} />
    </View>
  );

  // #1919 (founder 16.11: «настройки спрятаны очень далеко… открываешь Gutters, там сверху»): the module's settings and prices from
  // its own tab — «⋯» last in the header (DS §12.2 «прочие действия»), the same places and roles as «Компания → Модули» (one truth:
  // places.settings); nothing for this role (a tech) — no «⋯»
  const links = (moduleDef("gutters")?.places?.settings?.({ role: store.role }, store.db.moduleData?.gutters) ?? []).filter((a) => a.id === "settings" || a.id === "prices");
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [moreAt, setMoreAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const more = links.length ? (
    <View ref={moreRef} collapsable={false} testID="measurements-more">
      <IconButton
        icon="more"
        label={`${t("lead.more")}: ${t("mod.gutters.list.title")}`}
        onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMoreAt({ x, y, w, h }))}
      />
    </View>
  ) : null;

  return (
    <Screen
      onRefresh={pullRefresh}
      place={place}
      // the tab's own word (DS §12.13: the title is the menu word, exactly; founder 29.11: «Замеры (Водостоки Gutters)» — непонятно):
      // «Gutters» over the groups «Черновики» and «Замеры», no second line
      title={t("mod.gutters.list.tab")}
      headerIcons={device === "desktop" || items.length === 0 ? undefined : fh.icons}
      back={asTab ? undefined : back}
      // DS §12.2: «?» first on the right of the header
      // #5151: «Где настроить» — the first of the module's own places this role may open (the tech has none: words only)
      help={links[0] ? { body: t("mod.gutters.list.help"), to: { href: links[0].href as Href, label: t(links[0].id === "settings" ? "mod.gutters.help.toSettings" : "mod.gutters.help.toPrices") } } : t("mod.gutters.list.help")}
      // #4297: the trial is over — nothing is saved, so nothing new is started here (the drawing would be lost, rule 6); the banner
      // over the list says why and what to do
      right={
        expired ? more : more ? (
          <RowView>
            {add}
            {more}
          </RowView>
        ) : (
          add
        )
      }
      aside={
        openItem ? (
          <ListPanel title={titleOf(openItem)} subtitle={openItem.address ?? undefined} outside={panel.outside} onOpen={panel.full} onClose={panel.close}>
            <MeasurementView key={openItem.id} mid={openItem.id} onGone={panel.close} panel />
          </ListPanel>
        ) : undefined
      }
    >
      {expired ? (
        // #2166: no payment yet — «Написать нам» (the director), «обратитесь к руководителю» (the others); not «Подключить» to a dead end
        <Banner tone="warn" testID="measurements-expired" title={ended.title} hint={ended.hint} action={ended.action} />
      ) : null}
      {items.length === 0 ? (
        // DS §13 «Пусто — данных нет вообще»: the object's icon, the words, why, and the one button to start
        <Empty
          icon="measure"
          testID="measurements-empty"
          title={t("mod.gutters.list.empty")}
          // «всё сохраняется само» is not true after the trial: the banner says what is
          hint={expired ? undefined : t("mod.gutters.list.emptyHint")}
          // #4297: no start after the trial — the banner above holds the one action (rule 34)
          action={
            expired ? undefined : (
              <View testID="measurements-empty-new">
                <Button label={t("mod.gutters.list.new")} icon="plus" variant="primary" onPress={startNew} />
              </View>
            )
          }
        />
      ) : (
        <>
          <FilterBar<MeasurementFilter>
            search={{ value: q, onChange: setQ, placeholder: t("mod.gutters.list.search") }}
            header={device === "desktop" ? undefined : fh.state}
            value={f}
            onChange={pick}
            items={MEASUREMENT_FILTERS.map((k) => ({ key: k, label: t(CHIP[k]), count: counts[k] }))}
          />
          {shown.length === 0 ? (
            <Empty icon="note" title={t("mod.gutters.list.emptyFilter")} action={f !== "all" ? <View testID="measurements-show-all"><Button label={t("mod.gutters.list.showAll")} variant="secondary" onPress={() => pick("all")} /></View> : undefined} />
          ) : (
            // spec 67 §8.9 п.1 (founder 25.11: «два списка»): «Черновики» — nobody yet, «Замеры» — for a lead or a client; each row its own frame
            <GroupedList testID="measurements-list">
              <ListGroup separate title={t("mod.gutters.list.gDrafts")} count={shown.filter((m) => m.forKind === "none").length} testID="measurements-drafts">{shown.filter((m) => m.forKind === "none").map(row)}</ListGroup>
              <ListGroup separate title={t("mod.gutters.list.gLinked")} count={shown.filter((m) => m.forKind !== "none").length} testID="measurements-linked">{shown.filter((m) => m.forKind !== "none").map(row)}</ListGroup>
            </GroupedList>
          )}
        </>
      )}
      <Menu
        visible={!!moreAt}
        anchor={moreAt}
        title={t("mod.gutters.list.title")}
        items={links.map((a) => ({ key: a.id, label: t(a.labelKey), icon: a.icon }))}
        onSelect={(k) => {
          setMoreAt(null);
          const a = links.find((x) => x.id === k);
          if (a) router.push(a.href as Href);
        }}
        onClose={() => setMoreAt(null)}
      />
    </Screen>
  );
}
