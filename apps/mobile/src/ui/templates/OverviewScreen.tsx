/**
 * Шаблон «Обзор» (BUILD-PLAN §1 поток Г, DS §12.3): Главная, «Мой день» мастера.
 * Guarantees: a tab root — no «назад»; the header icons (search, the bell) · «＋» · «⋯» on the right, «⋯» the last; the next step
 * first (`next` — the NowCard with ONE main button in it, 40 the whole width); «Нужно внимание» — at most three rows, the rest behind
 * «Все ›»; the summary line; the rest folded (`details` in a Collapsible). The head: the icons row on top, the 30 title in one line
 * under it; `greeting` adds the avatar and the 13 line over the title (the date · «Доброе утро, Алекс», `overviewHead`); `home` (default) — the company line.
 * `preview` — the showcase frame instead of the Screen.
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { layout as pageLayout, rhythm } from "@octo/design-tokens";
import { useDevice } from "@/theme/ThemeProvider";
import { Collapsible } from "../collapsible";
import { GroupedList, ListGroup } from "../groupedList";
import { NowCard, type NowCardProps } from "../nowCard";
import { Screen } from "../surfaces";
import { SummaryLine, type SummaryItem } from "../summaryLine";
import { CreateButton, HeaderIcons, MoreButton, TemplateFrame } from "./parts";
import { overviewHead } from "./overviewHead";
import { attentionRows, templateLayout } from "./templateRules";
import type { CreateAction, IconAction, MoreAction, TemplateHelp } from "./types";
import { usePullRefresh } from "../pullRefresh";
import { useI18n } from "@/i18n";
import { useStore } from "@/data/store";
import { LoadFailed } from "../emptyStates";
import { useFirstLoad } from "../firstLoad";
import { Arrive, Skeleton } from "../skeleton";

export interface OverviewScreenProps {
  /** the screen's name (the tests, VoiceOver, the tab) and its 30 title («Главная»), with or without `greeting` */
  title: string;
  /** the root header of a role's «Главная» (DS «Корень вкладки»): the avatar on the left (→ «Ещё»), the 13 line «дата · Доброе утро,
   *  Алекс» over the 30 title «Главная» (`overviewHead`, #2922); folded — «Сегодня, 20 нояб.» (`mini`, DS §12.13) */
  greeting?: { initials: string; text?: string; date: string; mini?: string; onAvatar?: () => void; avatarLabel: string };
  /** a role's «Главная» (default): the company line «Компания ▾» and its «not loaded yet» under the head, the sync badge; `false` — not */
  home?: boolean;
  headerIcons?: IconAction[];
  create?: CreateAction;
  onCreate?: (key: string) => void;
  more?: MoreAction;
  onMore?: (key: string) => void;
  /** «Сейчас / Дальше»: the NowCard with THE main step of the screen (its `main` — a button 40 the whole width, the reason under it) */
  next?: Omit<NowCardProps, "testID">;
  /** «Нужно внимание»: rows (GroupRow); only three are shown */
  attention?: { title: string; rows: ReactNode[]; all?: { label: string; onPress: () => void } };
  summary?: SummaryItem[];
  details?: { title: string; children: ReactNode };
  children?: ReactNode;
  /** #5124 (DS §12.10): the desktop's right column `layout.sidePanel` — «Сегодня у бригад» of the Home; the caller puts the same
   *  block among its `children` below the desktop */
  aside?: ReactNode;
  preview?: boolean;
  testID: string;
  /** the screen's «?» (DS Б7, #890): its entry of the help registry (features/help) */
  help?: TemplateHelp;
}

export function OverviewScreen(p: OverviewScreenProps) {
  // #4557 (DS §14.6): «Главная» reads the server on a pull (phones), as the lists
  const onRefresh = usePullRefresh();
  // #5132 (DS §13): the company is not read yet on this device — a skeleton (a low «Дальше» and one block), then the error with
  // «Повторить»; never zero tiles and «настройте компанию». The desktop with the crews' column (#5124) keeps the column's place
  const { t } = useI18n();
  const load = useFirstLoad(p.preview);
  // no network on «Главная»: the home line above says it, with its «Повторить» (`CompanyWaiting`) — one block, not two
  const saidAbove = useStore().link === "offline" && (p.home ?? true);
  const desktop = useDevice().device === "desktop";
  const layout = templateLayout("overview", {
    icons: !!p.headerIcons?.length,
    create: !!p.create,
    more: !!p.more?.length,
    main: p.next?.main,
    attention: !!p.attention?.rows.length,
    summary: !!p.summary?.length,
    details: !!p.details,
  });
  const att = attentionRows(p.attention?.rows ?? []);
  const g = p.greeting;
  // the same head for the live screen and the showcase preview (#2922: the showcase showed the old big greeting)
  const head = overviewHead(p.title, g);
  const avatar = g ? (g.onAvatar ? { initials: g.initials, onPress: g.onAvatar, label: g.avatarLabel, testID: "home-profile" } : null) : undefined;
  const column = (
    // DS §12.12 «Поля и ритм»: between blocks 20
    <View style={desktop && p.aside ? { gap: rhythm.blockGap, flex: 1, minWidth: 0 } : { gap: rhythm.blockGap }}>
      {p.next ? (
        <NowCard {...p.next} main={layout.body.includes("main") ? p.next.main : undefined} testID={`${p.testID}-next`} />
      ) : null}
      {layout.body.includes("attention") && p.attention ? (
        <GroupedList testID={`${p.testID}-attention`}>
          <ListGroup title={p.attention.title} all={att.more > 0 || p.attention.all ? p.attention.all : undefined}>
            {att.shown}
          </ListGroup>
        </GroupedList>
      ) : null}
      {layout.body.includes("summary") ? <SummaryLine testID={`${p.testID}-summary`} items={p.summary!} /> : null}
      {layout.body.includes("details") ? (
        <Collapsible testID={`${p.testID}-details`} title={p.details!.title}>
          {p.details!.children}
        </Collapsible>
      ) : null}
      {p.children}
    </View>
  );
  const content =
    desktop && p.aside ? (
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: rhythm.blockGap }}>
        {column}
        <View testID={`${p.testID}-aside`} style={{ width: pageLayout.sidePanel, gap: rhythm.blockGap }}>
          {p.aside}
        </View>
      </View>
    ) : (
      column
    );
  const body = (
    <Arrive phase={load.phase} say={t("brand.boot.loading")}>
      {load.phase === "content" ? (
        content
      ) : load.phase === "skeleton" ? (
        <Skeleton shape="overview" columns={desktop && !!p.aside} label={t("brand.boot.loading")} testID={`${p.testID}-skeleton`} />
      ) : load.phase === "failed" && !saidAbove ? (
        <LoadFailed onRetry={load.retry} testID={`${p.testID}-load-failed`} />
      ) : null}
    </Arrive>
  );
  const tail = (
    <>
      {p.create && p.onCreate ? <CreateButton create={p.create} onCreate={p.onCreate} testID={`${p.testID}-create`} /> : null}
      {p.more?.length && p.onMore ? <MoreButton items={p.more} onMore={p.onMore} testID={`${p.testID}-more`} /> : null}
    </>
  );
  if (p.preview)
    return (
      <TemplateFrame
        testID={p.testID}
        kind="root"
        title={head.title}
        kicker={head.kicker}
        avatar={avatar ?? undefined}
        right={
          <>
            <HeaderIcons icons={p.headerIcons ?? []} />
            {tail}
          </>
        }
      >
        {body}
      </TemplateFrame>
    );
  return (
    <Screen
      testID={p.testID}
      help={p.help}
      title={head.title}
      onRefresh={onRefresh}
      // DS §12.13 «Шапка» (#2841, #2844): the 30 title is the tab's word («Главная»); the greeting goes into the 13 line after the date
      head={{ kind: "root", kicker: head.kicker, mini: g?.mini ?? head.title, avatar }}
      home={p.home ?? true}
      headerIcons={p.headerIcons}
      right={tail}
    >
      {body}
    </Screen>
  );
}
