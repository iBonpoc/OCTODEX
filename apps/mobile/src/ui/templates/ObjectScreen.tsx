import { useQueueLine } from "../queueLine";
import { rhythm } from "@octo/design-tokens";
import { ColumnGapCtx } from "../inBlock";
/**
 * Шаблон «Объект» (BUILD-PLAN §1 поток Г, BUILD-SPEC §1, DS §12.2–§12.3): Клиент, Работа, Выезд, Счёт, Лид.
 * Guarantees: «‹ назад» at the top left; «＋» (if something is made from the object) and «⋯» on the right, «⋯» the last;
 * the name once (ObjectHeader — the Screen's title is not drawn, П7); IconRow under the header; ONE main step — `main` is a single
 * slot — right under the header and its quick actions: MainStep "top", a 44 button by its words (#4804), not across the screen (LAYOUT-RULES
 * П3, the founder 21.11 #2350: no pinned plate on an object — the tab bar stays seen, a plate always lit was too loud); a second
 * step always goes into «⋯»; then the sections strip (ViewTabs), sticking under the one header's row on scroll. The name is the one
 * header's big block (templates/screenHeader.tsx «Объект»: «Имя | две строки», a client's «⌄»); folded (from 112) the row reads
 * «← Имя ⌄ · ⋯» — «⌄» scrolls up and opens the panel, «＋» goes into «⋯» (ObjectRight).
 * `preview` — the showcase frame (templates/parts.tsx TemplateFrame) instead of the Screen.
 */
import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { layout as screenLayout, space } from "@octo/design-tokens";
import { IconRow, type IconRowItem } from "../iconRow";
import { MainStep, type MainStepTotal } from "../mainStep";
import { ObjectHeader, objectHeadSub, type ObjectHeaderProps } from "../objectHeader";
import { Sheet } from "../overlays";
import { Card, Screen, useFooterShown } from "../surfaces";
import { ViewTabs } from "../viewTabs";
import { T } from "../primitives";
import { CreateButton, HeaderIcons, MoreButton, TemplateFrame } from "./parts";
import { SECOND_KEY, moreItems, objectColumns, objectContactShown, objectStepPlace, templateLayout } from "./templateRules";
import type { CreateAction, IconAction, MainAction, MoreAction, TemplateHelp } from "./types";
import { HeaderFade, useHeaderStage } from "./screenHeader";
import { useDevice } from "@/theme/ThemeProvider";

/** #4822 (design review п.3): the fact line stands alone under the name now — it starts with a capital («Напоминаний не было»), the
 *  words it was the tail of («… · напоминаний не было») are gone; a node passes as it is */
function upFirst(v: ReactNode): ReactNode {
  return typeof v === "string" && v ? v.charAt(0).toLocaleUpperCase() + v.slice(1) : v;
}

export interface ObjectScreenProps<S extends string> {
  header: ObjectHeaderProps;
  /** QuickActions `row` under the header: 3–5, the fifth «Ещё» */
  actions?: IconRowItem[];
  /** THE main step — under the header and its quick actions, a 44 button by its words (#4804) (no pinned plate on an object) */
  main?: MainAction;
  /** #2363 (founder 21.11: «кнопка „Напомнить“ сдвигает контент… продумай»; both design reviews: the pinned bottom bar): a screen
   *  whose step exists in one section only (Смета · Подпись на месте) pins it at the BOTTOM (MainStep "bar", the Screen's footer) —
   *  the top of both sections is the same, nothing under the strip moves when the section changes */
  mainBelowSections?: boolean;
  /**
   * DS §12.12 «Клиент» (#2350, the lead №21: «кнопка следующего шага — в карточке „Сейчас“ вверху»): the object's «Сейчас» card under
   * the quick actions, before the sections — the screen puts its main step INSIDE it (then `main` is not given: never two steps)
   */
  now?: ReactNode;
  /** a second step — always in «⋯» on an object (the main one stands alone) */
  second?: MainAction;
  /** not drawn on an object since the pinned bar is gone (put the sum into the label: «Выставить · $3,078») — kept so «⋯» knows it */
  total?: MainStepTotal;
  sections: { key: S; label: string; count?: number }[];
  section: S;
  onSection: (k: S) => void;
  /** what the strip is of — read with the group («Разделы клиента») */
  sectionsLabel: string;
  /** the strip's look: DS §12.12 макет 3 «Клиент» — `chips` (a plate on every pill, the selected one light) */
  sectionsLook?: "plain" | "chips" | "fit";
  /**
   * the two lines right of the rule, when the screen says them itself (DS §12.12 макет 3 «Клиент · VIP / ◷ Активный», макет 4
   * «Sarah Mitchell / 8:30–12:30 · Alex»): a string `line2` is the quiet 13 line — no plate; default — `objectHeadSub(header)`
   */
  sub?: { line1?: string; line2?: ReactNode };
  /** a whole line UNDER the name instead of the two lines right of the rule (DS §12.13 «Шапка», ревью design/crm #2841: the visit's
   *  «8:30–12:30 · Alex · Sarah Mitchell» is never cut in a narrow column) */
  subtitle?: string;
  /** #3012: the status from the header and `subtitle` as ONE line under the name («✓ Оплачено · $342.00») — the screen asks for it
   *  (the invoice). A screen with its own status in `lead` (the visit's pill) does not: its status would be said twice (#3013 review) */
  statusLine?: boolean | "stack";
  /** #5105: what stands before the fact line of `statusLine` (the client's tag as a `MetaTag`, pressable) — the line wraps and
   *  stands close under the name (`null` — this kind of line with no tag now) */
  factsLead?: ReactNode;
  /** #5105 (the visit): the fact lines of `statusLine` are said as they are (lines of a date and people; no capital added) */
  factsPlain?: boolean;
  /** #5105 (the job): one button at the right of the fact lines («Наряд»); the lines are said as they are (no capital added) */
  subtitleAside?: ReactNode;
  /** what stands under the header instead of the quick actions row (макет 4 «Выезд»: «◷ Идёт · Код … · ☎ ✉ ◎») */
  lead?: ReactNode;
  /** DS §12.13.0 part 3 (#4015): the person's row (`ContactRow`) right under the header — instead of the quick actions row */
  contact?: ReactNode;
  /** DS §12.13.0 part 4 (#4015): the summary (`HeadSummary`: the sum once and the step pair) — instead of `main`; a screen that
   *  gives it passes its steps there, not as `main` / `second` (they would stand twice: in the pair and in «⋯») */
  summary?: ReactNode;
  /**
   * #4692 (SPEC 18.12): the card's bottom bar (`CardBar`: the hint, Call · Text · Route, the yellow main). On a phone whose route has
   * no tab bar it is the screen's footer and holds the step — `main` is then not drawn in the content (never two steps); on 820/1280
   * it is not drawn and `main` stands in the content as before (`objectStepPlace`)
   */
  cardBar?: ReactNode;
  /** the open section's content */
  children: ReactNode;
  more: MoreAction;
  onMore: (key: string) => void;
  create?: CreateAction;
  onCreate?: (key: string) => void;
  /** #5124 (founder 23.12): «Изменить» as the pencil of the top bar — «＋» · ✎ · «⋯»; it stays when the header folds */
  edit?: IconAction;
  back: () => void;
  /** the showcase frame instead of the Screen */
  preview?: boolean;
  testID: string;
  /** the screen's «?» (DS Б7, #890): its entry of the help registry (features/help) */
  help?: TemplateHelp;
}

export function ObjectScreen<S extends string>(p: ObjectScreenProps<S>) {
  return p.preview ? <ObjectPreview {...p} /> : <ObjectLive {...p} />;
}

/** the header's panel: the screen's own control when given, else held here (the compact bar's «⌄» opens it too) */
function useHeaderOpen(h: ObjectHeaderProps) {
  const [own, setOwn] = useState(!!h.defaultOpen);
  const open = h.open ?? own;
  const set = (next: boolean) => {
    if (h.open === undefined) setOwn(next);
    h.onToggle?.(next);
  };
  return [open, set] as const;
}

function useObjectParts<S extends string>(p: ObjectScreenProps<S>) {
  const [open, setOpen] = useHeaderOpen(p.header);
  // 1280: the summary moves to the right column and is not repeated on the left (DS §12.13.0 «Ширины», #4015)
  const { device } = useDevice();
  const cols = objectColumns(device, { summary: !!p.summary, framed: !!p.preview });
  const aside = cols === "aside";
  const layout = templateLayout("object", { back: true, create: !!p.create, more: true, main: p.main, second: p.second, total: p.total, sections: p.sections.length > 0 });
  const items = useMemo(() => moreItems(p.more, p.second, p.total, true), [p.more, p.second, p.total]);
  const onMore = (k: string) => (k === SECOND_KEY ? p.second?.onPress() : p.onMore(k));
  // the one step under the header: a 44 button by its words (#4804) (never a plate across the screen, never two)
  // the pinned bar exists only where the Screen has a footer (a phone, no tab bar): 820/1280 keep the step under the header
  const footerOn = useFooterShown();
  const sectioned = !!p.mainBelowSections && p.sections.length > 0;
  const place = objectStepPlace({ cardBar: !!p.cardBar, footerOn, sectioned, main: !!p.main && layout.under.includes("main") });
  const step = p.main && (place === "top" || place === "underStrip") ? <MainStep placement="top" fit main={p.main} /> : null;
  const below = place === "bar";
  // 820/1280 (no footer): the step stands first UNDER the strip — the strip still never moves between the sections
  const underStrip = place === "underStrip";
  const right = <ObjectRight create={p.create} onCreate={p.onCreate} edit={p.edit} items={items} onMore={onMore} testID={p.testID} />;
  // the selected pill stays one object while the section is the same (03 §2.5: the strip's items memoised)
  const tabs = useMemo(
    () => (p.sections.length ? <ViewTabs testID={`${p.testID}-sections`} items={p.sections} value={p.section} onChange={p.onSection} label={p.sectionsLabel} look={p.sectionsLook} /> : null),
    [p.sections, p.section, p.onSection, p.sectionsLabel, p.sectionsLook, p.testID],
  );
  // the whole line under the name with the status (#3012/#3031 review: «Оплачено» stood a grey word without its icon — rule 2):
  // the status with its icon first, then the line («✓ Оплачено · $342.00»); never cut — it wraps whole
  // #3131 В3б: a long line («✓ Одобрены · CO-0001 · Согласовано устно: … · ср, 2 дек.») wraps INSIDE its text, beside the status —
  // the «·» stays on the first line after the status; a wrapped line never starts with a separator (it did: the whole «· …» text
  // jumped to the second line)
  // #3770 (design-reviewer): `stack` — the status its own line under the name, the line under it (the job: a grey `neutral` word
  // beside a grey tail read as one grey line — the founder «не увидел статус»)
  // #4822 (founder 19.12, DS §12.13.0 п.2): the status stands in the kind line over the name («Смета · EST-0001 · ◷ Отправлена»);
  // under the name only the fact line, quiet 13 («$895.86 · маржа 63%»)
  const status = p.header.status ? objectHeadSub(p.header).line2 : undefined;
  const factWords = p.subtitle ? (
    <T v="caption" w="medium" tone="mut">
      {p.factsLead || p.subtitleAside || p.factsPlain ? p.subtitle : upFirst(p.subtitle)}
    </T>
  ) : null;
  const statusLine =
    p.statusLine && p.subtitleAside ? (
      <View testID={`${p.testID}-subtitle`} style={{ flexDirection: "row", alignItems: "center", gap: space[3], marginTop: -space[2] }}>
        {/* only the words fade under the pinned row; the button goes with the page (faded, it left a hole) */}
        <View style={{ flex: 1, minWidth: 0 }}>
          <HeaderFade>
            <View testID={`${p.testID}-subtitle-text`}>{factWords}</View>
          </HeaderFade>
        </View>
        {p.subtitleAside}
      </View>
    ) : p.statusLine && (p.subtitle || p.factsLead) ? (
      <View testID={`${p.testID}-subtitle`} style={p.factsPlain ? { marginTop: -space[2] } : p.factsLead !== undefined ? { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[2], rowGap: space[1], marginTop: -space[2] } : undefined}>
        {p.factsLead}
        <View testID={`${p.testID}-subtitle-text`} style={p.factsLead ? { flexShrink: 1 } : undefined}>
          {factWords}
        </View>
      </View>
    ) : null;
  const sheet = p.header.detailsSheet;
  // #5029: a phone's shut header draws nothing under the fact line — the empty block must not add a second gap before the first card
  const headEmpty = (!open || !!sheet) && !p.header.toggleInRow && !p.actions?.length && !p.lead && !p.header.link && !p.header.address && !p.header.actions?.length;
  const top = (
    <View style={{ gap: space[4] }}>
      {/* the line under the name fades as the page goes up, or it lay over the pinned row (#5105) */}
      {statusLine ? p.subtitleAside ? statusLine : <HeaderFade>{statusLine}</HeaderFade> : null}
      {/* v2 «Объект»: the quick actions stand right under the big block (its 4 + the column's 12 — v2 6 + 6), not a gap further */}
      <View style={{ gap: space[1], marginTop: statusLine && headEmpty ? -space[4] : 0 }}>
        {/* #4822 п.Б: a panel opened from the row («Связано») unfolds UNDER the row, where the finger pressed */}
        {p.header.toggleInRow ? null : <ObjectHeader {...p.header} inHead open={open} onToggle={setOpen} />}
        {/* 820/1280: the five 44s stay a phone's row on the left — never spread across 1180 with holes between them (audit 2.1).
            Under a status line the row is not the first under the name: it goes with the page — faded, it left a hole (#5105) */}
        {p.actions?.length ? (
          statusLine ? (
            <View style={{ maxWidth: screenLayout.formMax }}>
              <IconRow testID={`${p.testID}-actions`} actions={p.actions} />
            </View>
          ) : (
            <HeaderFade>
              <View style={{ maxWidth: screenLayout.formMax }}>
                <IconRow testID={`${p.testID}-actions`} actions={p.actions} />
              </View>
            </HeaderFade>
          )
        ) : null}
        {p.header.toggleInRow ? <ObjectHeader {...p.header} inHead open={open} onToggle={setOpen} /> : null}
        {p.lead ? <HeaderFade>{p.lead}</HeaderFade> : null}
      </View>
      {/* DS §12.13.0 «Ширины» (#4015, вариант Б): the person's row and the summary the whole column, as the cards under them — their
          right edges are one line on 820 (a form's 560 stayed only for the quick actions row above) */}
      {objectContactShown({ aside, place }) ? p.contact ?? null : null}
      {/* the summary (part 4) before the «now» card: the visit's step pair at the top, over its work card (#4015 PR 7б) */}
      {p.summary ? (aside ? null : p.summary) : null}
      {p.now ?? null}
      {p.summary || below || underStrip ? null : step}
      {/* #5105: the «⌄» of a client — a sheet over the page, nothing under it moves (a modal: it takes no room here) */}
      {sheet ? (
        <Sheet visible={open} onClose={() => setOpen(false)} onExited={sheet.onExited} title={sheet.title}>
          <View testID={`${p.header.testID}-details`}>{p.header.details}</View>
        </Sheet>
      ) : null}
    </View>
  );
  // v2 «Объект»: the name 30 | the rule | two lines; a client's «⌄» (the header has a panel) after the name
  const head = {
    kind: "object" as const,
    kicker: p.header.record,
    kickerOwner: p.header.recordOwner,
    kickerPress: p.header.recordPress,
    kickerStatus: status,
    // the status is in the kind line now (#4822): right of the rule only what the object is, its tags and the sum
    sub: p.subtitle !== undefined || (p.statusLine && p.header.status) ? undefined : p.sub ?? { line1: objectHeadSub(p.header).line1 },
    expand: p.header.details
      ? { open: sheet ? false : open, sheet: !!sheet, onToggle: setOpen, expandLabel: p.header.labels.expand, collapseLabel: p.header.labels.collapse, testID: `${p.header.testID}-toggle`, inRow: p.header.toggleInRow, panel: sheet ? undefined : p.header.contacts ?? <View testID={`${p.header.testID}-details`}><Card>{p.header.details}</Card></View> }
      : undefined,
  };
  const bar = place === "cardBar" ? p.cardBar : below && p.main ? <MainStep placement="bar" main={p.main} /> : null;
  // DS §12.12 «Десктоп» (#4114 п.1): the right column is the summary — the person's row (☎ · SMS · маршрут) over the money and the
  // step; it moves there, not repeated on the left (the column under a lone «Итого» stood empty)
  const side = aside ? { node: <>{p.contact ?? null}{p.summary}</>, testID: `${p.testID}-side` } : undefined;
  // #4283: no summary on a desktop — the right 360 kept empty, the column as wide as the left one of the other four screens
  const room = cols === "room";
  return { right, tabs, top, head, under: (underStrip ? step : null) as ReactNode, bar, side, room };
}

/**
 * «＋» · «⋯» of the object's row: once the header has folded (DS «С 112 — строка «← Sarah Mitchell ⌄ · ⋯», «＋» уходит в «⋯»»)
 * the «＋» items move to the top of «⋯» and the «＋» circle leaves the row.
 */
function ObjectRight({ create, onCreate, edit, items, onMore, testID }: { create?: CreateAction; onCreate?: (k: string) => void; edit?: IconAction; items: MoreAction; onMore: (k: string) => void; testID: string }) {
  const folded = useHeaderStage() === 2;
  const plusKeys = useMemo(() => new Set((create?.items ?? []).map((i) => i.key)), [create]);
  const merged = useMemo(() => (folded && create && onCreate ? [...create.items, ...items] : items), [folded, create, onCreate, items]);
  const pick = (k: string) => (folded && plusKeys.has(k) ? onCreate?.(k) : onMore(k));
  return (
    <>
      {create && onCreate && !folded ? <CreateButton create={create} onCreate={onCreate} testID={`${testID}-create`} /> : null}
      {edit ? <HeaderIcons icons={[edit]} /> : null}
      <MoreButton items={merged} onMore={pick} testID={`${testID}-more`} />
    </>
  );
}

function ObjectLive<S extends string>(p: ObjectScreenProps<S>) {
  const { right, tabs, top, head, under, bar, side, room } = useObjectParts(p);
  const footerOn = useFooterShown();
  const say = useQueueLine();
  return (
    <Screen
      // #5362: a card with no pinned bar on a phone (a receipt, an invoice with no step there) still has the place of the sync line:
      // an empty footer, and the Screen draws the line over it
      footer={bar ?? (footerOn && say ? <></> : undefined)}
      footerFlush={!!p.cardBar && bar === p.cardBar}
      help={p.help}
      side={side ?? (room ? { node: null, testID: `${p.testID}-room`, empty: true } : undefined)}
      testID={p.testID}
      title={p.header.title}
      subtitle={p.statusLine && p.header.status ? undefined : p.subtitle}
      head={head}
      back={p.back}
      right={right}
      tabs={tabs ?? undefined}
      tabKey={p.section}
      below={tabs ? <ColumnGapCtx.Provider value={rhythm.blockGap}><View style={{ gap: rhythm.blockGap }}>{under}{p.children}</View></ColumnGapCtx.Provider> : undefined}
    >
      {top}
      {tabs ? null : <ColumnGapCtx.Provider value={rhythm.blockGap}><View style={{ gap: rhythm.blockGap }}>{p.children}</View></ColumnGapCtx.Provider>}
    </Screen>
  );
}

function ObjectPreview<S extends string>(p: ObjectScreenProps<S>) {
  const { right, tabs, top, head, under } = useObjectParts(p);
  return (
    <TemplateFrame testID={p.testID} kind="object" title={p.header.title} kicker={p.header.record} kickerStatus={head.kickerStatus} sub={head.sub} back={p.back} right={right}>
      {top}
      {tabs}
      {under}
      {p.children}
      {/* the showcase frame has no footer: the card's bar (#4692) stands under the content, as at the bottom of a phone */}
      {p.cardBar ?? null}
    </TemplateFrame>
  );
}
