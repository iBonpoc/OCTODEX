/**
 * Шаблон «Список» (BUILD-PLAN §1 поток Г, BUILD-SPEC §1 GroupedList, DS §12.3): Клиенты, Сметы, Счета, Лиды, Задачи, Поиск.
 * Guarantees: a tab root or a section; search is an ICON of the header (the first one, `<testID>-search`) — a tap opens the field
 * under the title (it stays open while it holds text); the chips one strip that scrolls sideways (ChoiceChips layout="strip") — never
 * a second line; the other filters behind their own bar (`filters`, FilterBar); rows grouped (ListGroup / GroupRow 56), an empty group
 * is not drawn, an empty list is `empty` (one button); NO main button — making a new one is «＋» of the header; «⋯» the last.
 * `aside` — the open record beside the list on 1280 (ListPanel, spec 06 «Панель 1280»): drawn only on a desktop width, where the list
 * keeps its own scroll and the panel stands on the right; on 390/820 the record opens as its own screen and `aside` is not drawn.
 * `preview` — the showcase frame instead of the Screen.
 */
import { useState, type ReactNode, useCallback } from "react";
import { ListMore, PORTIONS } from "./listMore";
import { drawnBefore, keepDrawn, PORTION, portion, upTo } from "./listPortion";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useDevice } from "@/theme/ThemeProvider";
import { Button, ChoiceChips, Segmented, TextField } from "../controls";
import { useHideTabBar } from "@/nav/tabBarHide";
import { GroupedList, GroupRow, ListGroup, type GroupHelp, type GroupRowProps } from "../groupedList";
import { Screen } from "../surfaces";
import { CreateButton, HeaderIcons, MoreButton, TemplateFrame } from "./parts";
import { shownGroups, templateLayout } from "./templateRules";
import type { CreateAction, IconAction, MoreAction, TemplateHelp } from "./types";
import { EmptySearch, LoadFailed } from "../emptyStates";
import { listEmptyKind } from "./listEmpty";
import { usePullRefresh } from "../pullRefresh";
import { useFirstLoad } from "../firstLoad";
import { Arrive, Skeleton } from "../skeleton";

export interface ListSelectionView {
  active: boolean;
  /** the title before anything is marked («Выберите лиды») */
  pickTitle: string;
  count: number;
  /** the mode's own «?» — what can be picked, what happens to it; in the place of the list's */
  help?: TemplateHelp;
  allPicked: boolean;
  onAll: () => void;
  onCancel: () => void;
  bar: ReactNode;
}

export interface ListScreenProps<T> {
  /** the menu word of the list, exactly — no number (DS §12.13 «Шапка», #2841: the number is in the chip «Все N» and the group titles) */
  title: string;
  /** a list with no chips says its count here — a line under the title («Открытых: 5», ревью design/crm #2841) */
  subtitle?: string;
  headerIcons?: IconAction[];
  create?: CreateAction;
  onCreate?: (key: string) => void;
  /** `open` — the field always stands open under the title, focused on entry (the Search screen); then no search icon in the header */
  search: { placeholder: string; value: string; onChange: (s: string) => void; open?: boolean };
  chips?: { items: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void };
  /** DS §12.12: the parts of a tab («Сметы · Счета · Оплаты» of «Деньги») — a Segmented 36 across the width, not a chips strip;
   *  for a few parts that always fit (≤ 3) — a long list of filters stays chips */
  chipsAs?: "segment";
  /** the filter bar (FilterBar) under the chips */
  filters?: ReactNode;
  /** `count` (#5562) — the section's number, the CountPill beside its title (never «· N» in the words) */
  groups: { key: string; title?: string; count?: number; help?: GroupHelp; rows: T[]; all?: { label: string; onPress: () => void } }[];
  /** a row of the list: GroupRow (56) — its `swipe` is also in its long press and VoiceOver actions */
  row: (t: T) => GroupRowProps & { key: string };
  more?: MoreAction;
  onMore?: (key: string) => void;
  /** 1280: the open record beside the list (ListPanel); not drawn below the desktop width */
  aside?: ReactNode;
  /** nothing yet: Empty with one button (a search that found nothing — the template says «Ничего не нашлось по „…“» itself) */
  empty: ReactNode;
  back?: () => void;
  /** #5172: the place in the list kept over a tab press (Screen `place`) */
  place?: { y: number; onY: (y: number) => void };
  preview?: boolean;
  testID: string;
  /** the screen's «?» (DS Б7, #890): its entry of the help registry (features/help) */
  help?: TemplateHelp;
  /** DS Б14: the list picks records — the header says how many, «＋» · «⋯» are away, the bar stands at the bottom */
  selection?: ListSelectionView;
  /** founder 27.11 (#3017, the stand: «Клиенты», «Лиды»): each row its own card, not the rows of one card */
  separate?: boolean;
}

export function ListScreen<T>(p: ListScreenProps<T>) {
  const { t } = useI18n();
  const { device } = useDevice();
  // #4557 (DS §14.6): every list reads the server on a pull (phones)
  const onRefresh = usePullRefresh();
  // #5132 (DS §13): the company is not read yet on this device — a skeleton, then the error with «Повторить»; never «пусто»
  const load = useFirstLoad(p.preview);
  const aside = device === "desktop" && p.aside && !p.selection?.active ? p.aside : undefined;
  const [opened, setOpened] = useState(false);
  const always = !!p.search.open;
  // #5172: a search the list came back with keeps its field while it is erased — without the keyboard jumping up on entry
  const [held, setHeld] = useState(() => p.search.value !== "");
  const searchOpen = always || opened || held || p.search.value !== "";
  const groups = shownGroups(p.groups);
  // #5693: drawn in portions; another chip or search starts from the first again
  const view = `${p.chips?.value ?? ""}|${p.search.value}`;
  const [asked, setAsked] = useState<{ view: string; limit: number }>();
  // the list opens at a kept place (#5172): what was drawn when it was left is drawn again
  const back = (p.place?.y ?? 0) > 0;
  const sofar = asked?.view === view ? asked.limit : back ? drawnBefore(p.testID, view) : PORTION;
  // the record open beside the list (1280) is drawn however far down it is: it is marked and scrolled to
  const selectedAt = PORTIONS && aside ? groups.flatMap((g) => g.rows).findIndex((r) => p.row(r).selected) : -1;
  const limit = PORTIONS ? Math.max(sofar, upTo(selectedAt)) : Infinity;
  const drawn = portion<T, (typeof groups)[number]>(groups, limit);
  const more = useCallback(() => {
    setAsked({ view, limit: limit + PORTION });
    keepDrawn(p.testID, view, limit + PORTION);
  }, [view, limit, p.testID]);
  const layout = templateLayout("list", { back: !!p.back, icons: !!p.headerIcons?.length, create: !!p.create, more: !!p.more?.length, chips: !!p.chips, filters: !!p.filters, searchOpen, empty: groups.length === 0 });
  // a filter chip (not a view segment): its first item is «Все» — a search under another chip may miss what is in «Все»
  const emptyKind = listEmptyKind(p.search.value, {
    create: !!p.create,
    filterChip: p.chips && p.chipsAs !== "segment" && p.chips.items.length ? { value: p.chips.value, first: p.chips.items[0].key } : undefined,
  });
  const sel = p.selection?.active ? p.selection : undefined;
  // on a phone the «Выбрано» panel takes the tab bar's place; from 820 the side menu stays (Б14)
  useHideTabBar(!!sel && device === "phone");
  const title = sel ? (sel.count ? t("c5432.sel.n", { n: sel.count }) : sel.pickTitle) : p.title;
  const searchIcon: IconAction = { icon: "search", a11y: t("tpl.searchIn", { x: p.title }), onPress: () => { setHeld(false); setOpened(!(opened || held) || p.search.value !== ""); }, testID: `${p.testID}-search` };
  const icons = always ? (p.headerIcons ?? []) : [searchIcon, ...(p.headerIcons ?? [])];
  const chips =
    layout.under.includes("chips") && p.chips ? (
      p.chipsAs === "segment" ? (
        // not wider than a form column on 820/1280 (three words stretched over 1176 read as one)
        <View style={{ maxWidth: component.sheetFormMax, width: "100%" }}>
          <Segmented full equal testID={`${p.testID}-chips`} items={p.chips.items} value={p.chips.value} onChange={p.chips.onChange} />
        </View>
      ) : (
        <ChoiceChips layout="strip" testID={`${p.testID}-chips`} items={p.chips.items} value={p.chips.value} onChange={p.chips.onChange} />
      )
    ) : null;
  const field = layout.under.includes("searchField") ? (
    <TextField testID={`${p.testID}-search-field`} type="search" icon="search" value={p.search.value} onChangeText={p.search.onChange} placeholder={p.search.placeholder} label={p.search.placeholder} autoFocus={opened || always} />
  ) : null;
  const filters = layout.under.includes("filters") ? p.filters : null;
  const under = (
    <View style={{ gap: space[3] }}>
      {field}
      {chips}
      {filters}
    </View>
  );
  // the screen: the chips are the strip that sticks under the folded header (DS «полоса разделов / сегмент прилипает»)
  const content = layout.body.includes("empty") ? (
    <View testID={`${p.testID}-empty`}>
      {emptyKind === "search" ? (
        <EmptySearch q={p.search.value.trim()} testID={`${p.testID}-empty-search`} />
      ) : emptyKind === "searchInFilter" && p.chips ? (
        <EmptySearch q={p.search.value.trim()} inFilter={{ onShowAll: () => p.chips?.onChange(p.chips.items[0].key) }} testID={`${p.testID}-empty-search-filter`} />
      ) : (
        p.empty
      )}
    </View>
  ) : (
    <GroupedList testID={`${p.testID}-groups`}>
      {drawn.groups.map((g) => (
        <ListGroup key={g.key} title={g.title} count={g.count} help={g.help} all={g.all} separate={p.separate} testID={`${p.testID}-group-${g.key}`}>
          {g.rows.map((r) => {
            const { key, ...row } = p.row(r);
            return <GroupRow key={key} {...row} />;
          })}
        </ListGroup>
      ))}
      {drawn.more ? <ListMore key={limit} onMore={more} /> : null}
    </GroupedList>
  );
  const body = (
    <Arrive phase={load.phase} say={t("brand.boot.loading")}>
      {load.phase === "content" ? (
        content
      ) : load.phase === "skeleton" ? (
        <Skeleton shape="list" label={t("brand.boot.loading")} testID={`${p.testID}-skeleton`} />
      ) : load.phase === "failed" ? (
        <LoadFailed onRetry={load.retry} testID={`${p.testID}-load-failed`} />
      ) : null}
    </Arrive>
  );
  const rest = (
    <View style={{ gap: space[3] }}>
      {filters}
      {body}
    </View>
  );
  const tail = sel ? (
    <Button testID={`${p.testID}-select-cancel`} label={t("common.cancel")} variant="secondary" onPress={sel.onCancel} />
  ) : (
    <>
      {p.create && p.onCreate ? <CreateButton create={p.create} onCreate={p.onCreate} testID={`${p.testID}-create`} /> : null}
      {p.more?.length && p.onMore ? <MoreButton items={p.more} onMore={p.onMore} testID={`${p.testID}-more`} /> : null}
    </>
  );
  if (p.preview)
    return (
      <TemplateFrame
        testID={p.testID}
        kind={p.back ? "object" : "root"}
        title={title}
        back={p.back}
        right={
          <>
            <HeaderIcons icons={icons} />
            {tail}
          </>
        }
        under={under}
      >
        {aside ? (
          <View style={{ flexDirection: "row", gap: space[4], alignItems: "flex-start" }}>
            <View style={{ flex: 1, minWidth: 0 }}>{body}</View>
            {aside}
          </View>
        ) : (
          body
        )}
      </TemplateFrame>
    );
  return (
    <Screen
      testID={p.testID}
      help={sel ? sel.help : p.help}
      title={title}
      subtitle={p.subtitle}
      onRefresh={onRefresh}
      back={p.back}
      place={p.place}
      headerIcons={icons}
      right={tail}
      headerLead={sel ? <Button testID={`${p.testID}-select-all`} label={t(sel.allPicked ? "c5432.sel.none" : "c5432.sel.all")} variant="ghost" onPress={sel.onAll} /> : undefined}
      footer={sel ? sel.bar : undefined}
      footerWide={!!sel}
      aside={aside}
      tabs={chips ?? undefined}
      tabKey={chips ? p.chips?.value : undefined}
      below={chips ? rest : undefined}
    >
      {field}
      {chips ? null : rest}
    </Screen>
  );
}
