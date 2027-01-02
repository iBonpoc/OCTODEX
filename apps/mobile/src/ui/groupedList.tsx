/**
 * GroupedList / ListGroup / GroupRow (BUILD-SPEC §1 «GroupedList / ListRow 56»): grouped rows, as in iOS Contacts —
 * the prototype's lists (decision of the lead №21, 21.11: rule 12 «списки карточками» is waived for the prototype).
 * - ListGroup (DS §12.12): the title 17/700, on the right «Все ›» 13/600 `mut`; the group is a `surf` card, `radius.card`,
 *   hairlines `bd` inset by `listRow.inset` 64 (past the initials). An empty group is not drawn.
 * - GroupRow: from `listRow.h` 56 (compact — `rowCompact` 40): initials 36 or a type icon · the title 15 semibold and a line
 *   13 `mut` · on the right a sum 15, a StatusPill or small quick actions (36, the zone 44). Pressed — `surf2`.
 *   A swipe is the shared `SwipeRow`; the same actions are on a long press (a Menu) and in `accessibilityActions`
 *   (the web has no swipe — the long press and the screen reader keep them). Archive / delete give their own «Отменить» toast (rule 5).
 */
import { SelectedCheck } from "./selectedCheck";
import { CheckMark } from "./checkMark";
import { selectedFrame } from "./fill";
import { Children, useState, type ReactNode, createContext, isValidElement, useContext } from "react";
import { StyleSheet, View, type AccessibilityActionEvent, type GestureResponderEvent, type ViewStyle } from "react-native";
import { component, font, radius, rhythm, size, space, spaceHalf, statusIcon, type StatusName } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Avatar, Button, IconButton } from "./controls";
import { DoneCircle } from "./doneCircle";
import { HelpButton, Menu } from "./overlays";
import type { Href } from "expo-router";
import { Icon, Press, T, type IconKey } from "./primitives";
import { Card, RowView } from "./surfaces";
import { StatusPill } from "./statusPill";
import { FitText } from "./mainStep";
import { CountPill, TimeStack, type FigureCol } from "./figures";
import { SwipeRow, type SwipeAction } from "./swipeRow";
import type { IconAction } from "./templates/types";
import { leadIconTone, rowActions, rowLines, rowSaid } from "./groupedListLogic";

/** A column of groups, `rhythm.blockGap` apart (DS §12.12 «Поля и ритм»). */
export function GroupedList({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={{ gap: rhythm.blockGap }} testID={testID}>
      {children}
    </View>
  );
}

/** the rows of a group, without the empty ones (`null`, `false`): an empty group is not drawn */
export function groupRows(children: ReactNode): ReactNode[] {
  return Children.toArray(children).filter(Boolean);
}

/** #5027 (DS §8.3а, §8.14 «одна колонка количества»): the group holds rows that open (a `FoldRow`, its «⌄» last) — a row with a
 *  figure and no chevron keeps the chevron's place, so the figures of the group stand in one column. A row says it has that column
 *  by `chevronColumn` on its component (no import from here to there) */
const ChevronColumn = createContext(false);
const opensInPlace = (r: ReactNode) => isValidElement(r) && !!(r.type as { chevronColumn?: boolean }).chevronColumn;

/** #5105 (DS §8.3а): the group stands inside a block's card — its rows at the block's edge, no card of their own, a hairline over
 *  each. `ListGroup flush` says it; a row's body (`GroupRowBody`, `FoldRow`) reads it and drops its side padding */
const Flush = createContext(false);
export const useFlushRows = () => useContext(Flush);

/** a group's «?» (the same shape as a screen's: the words, or the words and the way) */
export type GroupHelp = string | { body: string; to: { href: Href; label?: string } };

/** One group: its title (and «Все ›»), the rows in one card with inset hairlines between them. */
export function ListGroup({ title, note, count, all, help, children, inset = component.listRow.inset, bare, separate, flush, testID }: {
  title?: string;
  /** #4841 (DS §12.12): why the group is here — a sentence under the title, above the cards («У лида тот же телефон…») */
  note?: string;
  /** DS Б7 (#890): the group's «?» right after its title — what the group is, by what rule a record gets into it (an entry of features/help) */
  help?: GroupHelp;
  /** #2363 F08: the number of the group beside its title — the same CountPill as «Позиции 7» and «Выезды сегодня 6» */
  count?: number;
  /** DS §12.12 Главная (макет 1): the block's children stand as their own cards `rhythm.cardGap` 8 apart (tiles, FigureRows) — no
   *  card around them, no hairlines */
  bare?: boolean;
  /** founder 27.11 (#3017, on the stand): each row is its OWN card `rhythm.cardGap` apart — no one card round the group, no hairlines */
  separate?: boolean;
  /** #5105 (est1/est2): the group lies inside a block's card — no second card round a row, a hairline over each, the rows at the
   *  block's edge (never a card in a card) */
  flush?: boolean;
  /** «Все ›» on the right of the title: the whole list */
  all?: { label: string; onPress: () => void; testID?: string };
  children: ReactNode;
  /** where a hairline starts: past the lead (64); rows without a lead — `space[4]` */
  inset?: number;
  testID?: string;
}) {
  const { c } = useTheme();
  const rows = groupRows(children);
  if (!rows.length) return null;
  return (
    <ChevronColumn.Provider value={rows.some(opensInPlace)}>
    <View style={{ gap: rhythm.headGap }} testID={testID}>
      {title || all || count != null ? <GroupHead title={title ?? ""} count={count} countTestID={testID ? `${testID}-count` : undefined} all={all} help={help} helpTestID={testID ? `${testID}-help` : undefined} /> : null}
      {note ? <T v="body">{note}</T> : null}
      {flush ? (
        <Flush.Provider value>
          <View>
            {rows.map((r, i) => (
              <View key={i}>
                <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.bd }} />
                {r}
              </View>
            ))}
          </View>
        </Flush.Provider>
      ) : bare ? (
        <View style={{ gap: rhythm.cardGap }}>{rows}</View>
      ) : separate ? (
        <View style={{ gap: rhythm.cardGap }}>
          {rows.map((r, i) => (
            <Card key={i} record style={{ padding: 0, gap: 0, overflow: "hidden" }}>
              {r}
            </Card>
          ))}
        </View>
      ) : (
      <Card style={{ padding: 0, gap: 0 }}>
        {rows.map((r, i) => (
          <View key={i}>
            {i ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.bd, marginLeft: inset }} /> : null}
            {r}
          </View>
        ))}
      </Card>
      )}
    </View>
    </ChevronColumn.Provider>
  );
}

/**
 * The title of a group (DS §12.12 «Заголовок блока»): 17/700 `ink` and its CountPill 8 apart; on the right «Все ›», a figure
 * (`value` 17/700 tabular — an estimate group's sum) and quiet actions (`actions` — bare icons 36, the zone 44, in a column of their
 * own so a group's «⋯» stands over its rows' trash). `fold` makes the title a button that folds the group («˅»/«›» before the
 * word, `aria-expanded`). One title for every group of the app: Главная, Деньги, a client, an estimate's groups (#2387).
 */
export function GroupHead({ title, sub, count, countTestID, all, icon, value, valueNote, valueTestID, fold, actions, help, helpTestID, testID }: {
  title: string;
  /** a group under a section's title (#5146 Б1, «What's in Better» → «Services»): quieter, `body` `mut` */
  sub?: boolean;
  /** «?» right after the title (DS Б7): the row keeps its height — the mark is 18 to the eye, its zone 44 is the mark's own (hit area), it takes no room */
  help?: GroupHelp;
  helpTestID?: string;
  count?: number;
  countTestID?: string;
  all?: { label: string; onPress: () => void; testID?: string };
  /** a kind's icon before the word (an estimate group: materials, labor, services) */
  icon?: IconKey;
  value?: string;
  /** a second figure for the person alone (the crossed eye before it), quiet, under the first — or in its place when there is no first (an estimate's group: what its expenses cost) */
  valueNote?: string;
  valueTestID?: string;
  /** `after` — the chevron right after the word (an estimate's group, #5571) */
  fold?: { open: boolean; onToggle: () => void; label: string; testID?: string; after?: boolean; /** a hold, and what the screen reader offers on the title (#5571) */ onHold?: () => void; actions?: { name: string; label: string }[]; onAction?: (name: string) => void };
  actions?: ReactNode;
  testID?: string;
}) {
  const { c } = useTheme();
  const words = (
    <RowView gap={space[2]} style={{ flex: 1, minWidth: 0 }}>
      {/* (the marks keep their size: only the title gives way) */}
      {fold && !fold.after ? <View style={{ flexShrink: 0 }}><Icon name={fold.open ? "chevronDown" : "chevronRight"} s={size.iconSm} color={c.mut} /></View> : null}
      {icon ? <View style={{ flexShrink: 0 }}><Icon name={icon} s={size.iconSm} color={c.mut} /></View> : null}
      {/* the title wraps (never «Материа…»: a narrow column of 820 holds the sum, «⋯» and «⠿» too). #5381: one word beside a sum has
          nowhere to wrap — with the phone's bigger text «Материалы» ran over «$152.84»; it shrinks to its room, then breaks */}
      {fold && (value != null || valueNote) && !sub && !/\s/.test(title) ? (
        <FitText v="heading" text={title} floor={font.fitMinScale} wrapPast />
      ) : (
        <T v={sub ? "body" : "heading"} w={sub ? "semibold" : undefined} tone={sub ? "mut" : undefined} style={{ flexShrink: 1, minWidth: 0 }} numberOfLines={2}>
          {title}
        </T>
      )}
      {count != null ? <CountPill n={count} testID={countTestID} /> : null}
      {fold?.after ? <View style={{ flexShrink: 0 }}><Icon name={fold.open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} /></View> : null}
      {help ? (
        <View style={{ flexShrink: 0 }}>
          <HelpButton title={title} text={typeof help === "string" ? help : help.body} to={typeof help === "string" ? undefined : help.to} testID={helpTestID} />
        </View>
      ) : null}
    </RowView>
  );
  return (
    // (no gap after the figure: it ends where a row's figure ends — right before the actions' column, as the rows' sums before their trash)
    <View testID={testID}>
    <RowView gap={0} style={{ justifyContent: "space-between", alignItems: fold || actions || help ? "center" : "baseline", minHeight: fold || actions ? size.hitMin : undefined }}>
      {fold ? (
        <Press onPress={fold.onToggle} onLongPress={fold.onHold} accessibilityActions={fold.actions} onAccessibilityAction={fold.onAction ? (e: AccessibilityActionEvent) => fold.onAction?.(e.nativeEvent.actionName) : undefined} visibleHeight={size.hitMin} accessibilityRole="button" accessibilityLabel={fold.label} accessibilityState={{ expanded: fold.open }} testID={fold.testID} containerStyle={{ flex: 1, minWidth: 0 }}>
          {words}
        </Press>
      ) : (
        words
      )}
      {all ? (
        <Press onPress={all.onPress} visibleHeight={size.iconMd} accessibilityRole="link" accessibilityLabel={all.label} testID={all.testID} containerStyle={{ marginLeft: space[3] }}>
          <RowView gap={space[1]}>
            <T v="caption" w="semibold" tone="mut">
              {all.label}
            </T>
            <Icon name="chevronRight" s={size.iconXs} color={c.mut} />
          </RowView>
        </Press>
      ) : null}
      {value != null || valueNote ? (
        <View testID={valueTestID} style={{ marginLeft: space[3], flexShrink: 0, alignItems: "flex-end", ...(value != null && valueNote ? { alignSelf: "flex-start", paddingTop: (size.hitMin - font.size.heading * font.lineHeight.body) / 2 } : null) }}>
          {value != null ? (
            <T v="heading" tabular numberOfLines={1}>
              {value}
            </T>
          ) : null}
          {valueNote ? (
            <RowView gap={space[1]}>
              <Icon name="eyeOff" s={value != null ? size.iconXs : size.iconSm} color={c.mut} />
              <T v={value != null ? "caption" : "heading"} tone="mut" tabular numberOfLines={1}>
                {valueNote}
              </T>
            </RowView>
          ) : null}
        </View>
      ) : null}
      {actions}
    </RowView>
    </View>
  );
}

/**
 * #4661 (DS §8.3а): the edge of a record drawn on its own (an estimate's line, #4497 «каждая позиция — отдельная карточка»): the
 * `surf` ground, all four corners `radius.inner` 14 — the same card as `ListGroup separate` (`Card record`), no shadow.
 */
export function useRecordEdge() {
  const { c } = useTheme();
  // the four corners one by one: a sortable row takes its clip from them (features/rowCorners)
  const r = radius.inner;
  return (): ViewStyle => ({ backgroundColor: c.surf, borderTopLeftRadius: r, borderTopRightRadius: r, borderBottomLeftRadius: r, borderBottomRightRadius: r });
}

/** the inset hairline between two rows of a group (ListGroup draws its own; a group drawn row by row takes this one) */
export function GroupHairline({ inset = space[4] }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.bd, marginLeft: inset }} />;
}

/**
 * What leads a row: initials 36, a type icon 36, or the hour column (as in the Plan): `time` 17 semibold tabular («8:30») and under
 * it `sub` 12 `mut` («AM», «2 ч»), `listRow.timeW` wide so the hours of a group stand in one column. `stack` — the calendar's hour
 * (План «День» / «Неделя», founder 02.12, #3653: «В календаре, да, должны быть, в столбик, AM, PM»; #3655): `time` is the whole time
 * «8:30 AM», drawn by `TimeStack` `lg` (the digits, «AM» two small letters in a column beside them), `listRow.timeStackW` wide.
 * The column is a MINIMUM width: with a larger system text (DS §4.3) it grows with the hour and pushes the name, never runs into it.
 */
export type RowLead = { initials: string } | { icon: IconKey; /** #4253: a hint row («Проверка чертежа») — the icon in a status tone; the row's words say it (rule 2) */ tone?: StatusName } | { time: string; sub?: string; stack?: boolean } | RowDone;
/**
 * A task's row: the DoneCircle 22 on the left (`done`, `onToggle`; `label` — what is read: «Сделано: Позвонить Смитам»). The circle is
 * the row's NEIGHBOUR, not inside its press (no button in a button); done — the title `mut` and struck through.
 */
export type RowDone = { done: boolean; onToggle: (done: boolean) => void; label: string; testID?: string };

export interface GroupRowProps {
  title: string;
  /** #3017: a quiet fact in the title's own line, after the name — the phone («Sarah Mitchell  (626) 555-0142»); never cut: when the
   *  two do not fit (a pill on the right), the phone goes under the name, the name is never cut for it */
  titleNote?: string;
  /** #3017: a third line under the subtitle — what is going on with it («Выезд сегодня · Panel upgrade»); no line when empty */
  extra?: string;
  /** #3018 (design/crm review): a money list keeps its sum on the right, big — a column read top to bottom (Jobber, Wallet); with
   *  `titleNote` and without it the sum goes to line 3 (clients, leads, jobs: the right side is the call) */
  figureRight?: boolean;
  /** #3035 (founder 27.11; design/crm review — В): the object's own number («CLT-0008», «EST-0006»), right-aligned in line 2 under
   *  the sum, `micro` `mut`, never cut — the address gives way; a linked document's number stays in line 3 */
  refNo?: string;
  /** #3038 (review 27.11: «пропадает город»): the subtitle is an address «street, town» — the street gives way («4512 Ventura Can…,
   *  Sherman Oaks»), the town is never cut */
  addressLine?: boolean;
  /** #3033: the sum in the name's own line, at the right end (with the status icon when there is one) — the clients' list */
  valueTop?: boolean;
  /** the line under the title: «работа · адрес · когда» */
  subtitle?: string;
  lead?: RowLead;
  /** a sum on the right (15, tabular) */
  value?: string;
  /** DS §12.12 «цифры справа» (FigureRow): columns «word 12 / value 15» on the right instead of a bare `value` — «Срок Просрочен 9 дн ·
   *  Сумма $1,840»; each but the last at least `figureRow.colW` wide (a floor, not a fixed width: a wide word «Просрочен 9 дн» widens its column, never overlaps the line — the subtitle shrinks and is cut with «…») */
  cols?: FigureCol[];
  /** #4589 (founder 17.12, #4586; DS §3.1 п.10): the row's state at the start of line 3 — its icon and the coloured word, no plate
   *  («⊗ Просрочен 9 дн · из $2,000»); the rest of `extra` follows it in `mut` */
  extraStatus?: { status: StatusName; label: string };
  /** a StatusPill on the right */
  /** `iconOnly` (founder #3033, on the stand): the status as its icon only — the shape of the icon tells the state, not the colour alone;
   *  the words are said to VoiceOver (`label`); beside the sum on the right («⊗ $1,840») */
  status?: { status: StatusName; label: string; draft?: boolean; iconOnly?: boolean };
  /** small quick actions on the right (call, SMS): ≤ 2, the label names the object (П6) */
  actions?: IconAction[];
  /** the swipe (native): `left` — revealed by a swipe right, `right` — by a swipe left; the same on a long press and to VoiceOver */
  swipe?: { left?: SwipeAction[]; right?: SwipeAction[] };
  onPress?: () => void;
  /** a 40 row (`rowCompact`): small lists inside an object */
  compact?: boolean;
  /** #2363 F21/F24, #4168 (DS §8 «имя 2 + подзаголовок 1»): the name may take 2 lines (a long name beside a pill), the subtitle stays 1 —
   *  3 lines of text at most; a long subtitle (a link, a note's first words, a sum in the line) — `subtitleLines={2}` instead */
  wrap?: boolean;
  /** #4141, #4168 (DS §8 «имя 1 + подзаголовок 2»): the subtitle may take 2 lines, the name then stays 1 whatever else asks for 2
   *  (`wrap`, a status-word column, `titleNote`) — the contact row's street, a link; 3 lines at most */
  subtitleLines?: 1 | 2;
  /** #4639 (DS §4.3): with big system text the name takes 2 lines even beside a 2-line subtitle — «Lin…» beside three circles */
  nameWhole?: boolean;
  /** #5146 (DS §8 «Сколько строк»): nothing is cut — the name, the subtitle and the quiet lines take the lines they need (an estimate's
   *  line in the editor, a variant's card). #4841: also a record shown to DECIDE on (a question's one-off
   *  card, not a list) — `extraStatus` stands right under the name, before the lines */
  whole?: boolean;
  /** 1280: the row whose record is open in the panel beside the list (`aria-current`, a tinted row; the focus returns to it, spec 06) */
  selected?: boolean;
  /** «›» at the right end: the row opens something (an estimate's discount, tax, deposit) */
  chevron?: boolean;
  /** the testID of the figure on the right (the tests read it) */
  valueTestID?: string;
  /** the right side is a quiet mark (a document's language «EN»), not a figure: 13 `mut` */
  valueMark?: boolean;
  /** #3519 В1 (design + crm review of #3566): the sum and the StatusPill (its icon beside its word) in the row's last line, whatever
   *  the title has beside it — the right side keeps only the actions; one look for every row of a list with a verb */
  statusBelow?: boolean;
  /** #3519 В1: more quiet lines under the subtitle, each one line, in this order (a notice: the phone, the estimate, the address);
   *  `address` — «street, town, ST zip»: the street (before the first comma) gives way, the town and the state are never cut */
  lines?: RowLine[];
  /** #3519 В1 (DS §5.5 «глагол решения — словом»): the ONE step that settles the row («Ответить», «Назначить», «Просмотрено») — a
   *  `secondary` Button with its word (40, the zone 44), never an icon; the contact ways (call, SMS) stay icons (`actions`). From 820
   *  it stands at the right end of the row; on a phone under the row's text, so the word and the phone both stay whole */
  verb?: RowVerb;
  /** #5146: the chosen one of a few whose look is the card's frame — said to the screen reader, the row drawn as ever */
  current?: boolean;
  testID?: string;
  /** DS Б14 «Режим выбора»: the list is picking — a press marks, the buttons and the swipe are away (their place stays) */
  picking?: boolean;
  /** Б14: marked — the «Выбранное» frame and the `CheckMark` in the corner (§9 «Выделение выбранного», #5562) */
  picked?: boolean;
  /** Б14: no action of the bar applies to it: the row is pale, the reason stands in the place of line 3, not pale; the press says it whole */
  why?: string;
}

/** one more quiet line of a row (`GroupRowProps.lines`) */
export type RowLine = { text: string; address?: boolean; testID?: string; /** #5146: a mark before the words («★ рекомендуем») */ icon?: IconKey; /** #5105, #5146: the line wraps whole instead of a cut (an address is never cut on a detailed row) */ wrap?: boolean; /** where the row's press goes: the words and «›» right after them, both `mut` (#5571) */ link?: boolean };
/** the word step of a row (`GroupRowProps.verb`); `a11y` — what is read when the word alone does not name the record */
export type RowVerb = { label: string; onPress: () => void; testID?: string; a11y?: string };

/**
 * The inside of a GroupRow — the lead, the title 15/600 over its line 13 `mut`, the figure or columns, a StatusPill and «›» — for a
 * row whose press is its owner's (an estimate's line: it opens in place, it is held to be carried). One look for every row (#2387).
 */
export function GroupRowBody({ title, titleNote, extra, extraStatus, figureRight, valueTop, refNo, addressLine, subtitle, lead, value, cols, status, compact, wrap, subtitleLines, nameWhole, whole, selected, chevron, quiet, valueMark, statusBelow, lines, padRight = space[4], below, ids, onLeadWidth, why }: Pick<GroupRowProps, "why" | "title" | "titleNote" | "extra" | "extraStatus" | "figureRight" | "valueTop" | "refNo" | "addressLine" | "subtitle" | "lead" | "value" | "cols" | "status" | "compact" | "wrap" | "subtitleLines" | "nameWhole" | "whole" | "selected" | "chevron" | "valueMark" | "statusBelow" | "lines"> & {
  /** a row that counts for nothing now (a hidden line, a line on the client's choice): the title and the figure `mut` */
  quiet?: boolean;
  padRight?: number;
  /** under the line: the row's marks (chips) */
  below?: ReactNode;
  /** testIDs of the parts (the tests read them); `subtitleInner` — a second name of the line (an estimate's «по желанию клиента») */
  ids?: { title?: string; subtitle?: string; subtitleInner?: string; value?: string };
  /** the time column's width, for what stands under the words */
  onLeadWidth?: (w: number) => void;
}) {
  const { c } = useTheme();
  const chevronColumn = useContext(ChevronColumn);
  const flush = useFlushRows();
  const check = lead && "done" in lead ? lead : null;
  /** the sum and the status go to the last line: beside a phone in the title's line (#3017), or asked (`statusBelow`, #3519) */
  const low = !!titleNote || !!statusBelow;
  const top = !!value && !low && (!!status?.iconOnly || !!valueTop);
  /** #3035: where the sum stands in the right column, the number goes under it there; else at the end of line 2 */
  // #3046 (founder 27.11: «номер — под значком слева»): with an avatar or an icon on the left the number stands under it, centred,
  // `micro`; the line under the lead is as wide as the lead and the gap after it, so the text column does not move
  const refLead = !!refNo && !!lead && ("initials" in lead || "icon" in lead);
  const refRight = !refLead && !!refNo && !!value && !top && !(titleNote && !figureRight) && !cols?.length;
  const refLine2 = refNo && !refRight && !refLead ? refNo : undefined;
  const refUnder = refRight ? (
    <View testID="row-ref-no">
      <T v="micro" tone="mut" tabular numberOfLines={1}>
        {refNo}
      </T>
    </View>
  ) : null;
  /** a column with a status word («Просрочен 9 дн», DS §3.3) is wide and never shrinks: the name takes a second line, the subtitle is cut first */
  const wordCol = !!cols?.some((x) => x.tone);
  // #4168 (DS §8): 3 lines of text at most — the name 2 + the subtitle 1, or the name 1 + the subtitle 2; never 2 + 2
  const tone = leadIconTone(lead);
  const leadColor = tone ? c.status[tone].text : c.ink;
  const lines2 = rowLines({ wrap, subtitleLines, wordCol, titleNote: !!titleNote, nameWhole, whole });
  /** #4841: a card to decide on (`whole`) says its state right under the name, before the reasons; a list's row — in line 3 */
  const stateLine = extraStatus ? (
    <View testID="row-extra-status" style={{ flexDirection: "row", alignItems: "center", gap: spaceHalf.tight, flexShrink: 0 }}>
      <Icon name={statusIcon[extraStatus.status]} s={size.iconXs} color={c.status[extraStatus.status].text} />
      <T v="caption" w="semibold" tabular numberOfLines={1} style={{ color: c.status[extraStatus.status].text }}>
        {extraStatus.label}
      </T>
    </View>
  ) : null;
  const lowState = whole ? undefined : extraStatus;
  const pale = why ? { opacity: component.dimOpacity } : null;
  const pad = { minHeight: compact ? component.rowCompact : component.listRow.h, paddingVertical: space[2], gap: space[3] };
  return (
    <RowView style={[pad, { paddingLeft: check || flush ? 0 : space[4], paddingRight: flush ? 0 : padRight }]}>
      {selected && !flush ? <SelectedCheck left /> : null}
      {!lead || check ? null : refLead ? (
        <View style={[{ width: component.avatar.md, alignItems: "center", gap: spaceHalf.hair }, pale]}>
          {"initials" in lead ? (
            <Avatar initials={lead.initials} s={component.avatar.md} />
          ) : (
            <View style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.inner, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
              <Icon name={(lead as { icon: IconKey }).icon} s={size.iconMd} color={leadColor} />
            </View>
          )}
          {/* the short form under the lead — «0008», the lead and the list already say what it is (#3046; «CLT-0008» was wider than the
              lead and ran into line 3); the whole number is said to VoiceOver */}
          <View testID="row-ref-no" accessible accessibilityLabel={refNo} style={{ width: component.avatar.md, alignItems: "center" }}>
            <T v="micro" tone="mut" tabular numberOfLines={1}>
              {refNo.replace(/^[A-Z]{2,4}-/, "")}
            </T>
          </View>
        </View>
      ) : "initials" in lead ? (
        <View style={pale}>
          <Avatar initials={lead.initials} s={component.avatar.md} />
        </View>
      ) : "time" in lead ? (
        // minWidth, not width: a larger system text grows the column (and pushes the name) instead of cutting «10:20» or running into
        // the name (#3655, DS §4.3); the hours of a group still stand in one column at the usual size
        <View onLayout={onLeadWidth ? (e) => onLeadWidth(e.nativeEvent.layout.width) : undefined} style={{ minWidth: lead.stack ? component.listRow.timeStackW : component.listRow.timeW, flexShrink: 0 }}>
          {lead.stack ? (
            // #3653/#3655: the calendar — «8:30» with «AM» as two small letters in a column beside it
            <TimeStack size="lg" text={lead.time} testID="row-time" />
          ) : (
            <T v="heading" tabular numberOfLines={1}>
              {lead.time}
            </T>
          )}
          {lead.sub ? (
            <T v="micro" tone="mut" numberOfLines={1}>
              {lead.sub}
            </T>
          ) : null}
        </View>
      ) : "icon" in lead ? (
        <View testID={lead.tone ? `row-lead-${lead.tone}` : undefined} style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.inner, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
          <Icon name={lead.icon} s={size.iconMd} color={leadColor} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* #3033 (founder 27.11: «имя в одной строке и сумма в другом углу»): with an icon-only status the sum and its icon stand in the
            name's own line, at the right end; lines 2–3 keep the whole width */}
        <View testID={ids?.title} style={[pale, titleNote ? { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space[2] } : top ? { flexDirection: "row", alignItems: "center", gap: space[2] } : undefined]}>
          <T v="body" w="semibold" tone={check?.done || quiet ? "mut" : "ink"} numberOfLines={lines2.name} style={[check?.done ? { textDecorationLine: "line-through" } : null, titleNote || top ? { flexShrink: 1 } : null]}>
            {title}
          </T>
          {titleNote ? (
            <T v="caption" tone="mut" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
              {titleNote}
            </T>
          ) : null}
          {top ? (
            <View testID={ids?.value} style={{ flexDirection: "row", alignItems: "center", gap: space[1], flexShrink: 0, marginLeft: "auto" }}>
              {/* with the sum in the name's line the status is its icon, the word said to VoiceOver (#3033) — a status without iconOnly
                  was dropped here (the jobs on «Все» lost their status) */}
              {status ? (
                <View accessible accessibilityLabel={status.label} testID="row-status-icon">
                  <Icon name={statusIcon[status.status]} s={size.iconSm} color={c.status[status.status].text} />
                </View>
              ) : null}
              {/* #3519 (review of #3566): a quiet mark in the name's line (a message's day and time, a task's hour) stays quiet — 13
                  `mut`, not a sum */}
              {valueMark ? (
                <T v="caption" tone="mut" tabular numberOfLines={1}>
                  {value}
                </T>
              ) : (
                <T v="body" w="semibold" tabular tone={quiet ? "mut" : "ink"} numberOfLines={1}>
                  {value}
                </T>
              )}
            </View>
          ) : null}
        </View>
        {whole ? stateLine : null}
        {subtitle || refLine2 ? (
          <View testID={ids?.subtitle} style={[pale, refLine2 ? { flexDirection: "row", alignItems: "baseline", gap: space[2] } : undefined]}>
            <View testID={ids?.subtitleInner} style={refLine2 ? { flex: 1, minWidth: 0 } : undefined}>
              {subtitle && addressLine && subtitle.lastIndexOf(", ") > 0 ? (
                <View style={{ flexDirection: "row", minWidth: 0 }}>
                  <T v="caption" tone="mut" tabular numberOfLines={1} style={{ flexShrink: 1 }}>
                    {subtitle.slice(0, subtitle.lastIndexOf(", "))}
                  </T>
                  <T v="caption" tone="mut" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
                    {subtitle.slice(subtitle.lastIndexOf(", "))}
                  </T>
                </View>
              ) : subtitle ? (
                <T v="caption" tone="mut" tabular numberOfLines={lines2.subtitle}>
                  {subtitle}
                </T>
              ) : null}
            </View>
            {refLine2 ? (
              <View testID="row-ref-no" style={{ flexShrink: 0 }}>
                <T v="micro" tone="mut" tabular numberOfLines={1}>
                  {refLine2}
                </T>
              </View>
            ) : null}
          </View>
        ) : null}
        {lines?.map((x, i) => (
          <View key={i} testID={x.testID} style={x.address && !x.wrap ? { flexDirection: "row", minWidth: 0 } : undefined}>
            {x.address && !x.wrap && x.text.indexOf(", ") > 0 ? (
              <>
                <T v="caption" tone="mut" tabular numberOfLines={1} style={{ flexShrink: 1 }}>
                  {x.text.slice(0, x.text.indexOf(", "))}
                </T>
                <T v="caption" tone="mut" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
                  {x.text.slice(x.text.indexOf(", "))}
                </T>
              </>
            ) : x.icon ? (
              <RowView gap={spaceHalf.tight}>
                <View style={{ flexShrink: 0 }}>
                  <Icon name={x.icon} s={size.iconXs} color={c.mut} />
                </View>
                <T v="caption" tone="mut" tabular numberOfLines={whole ? 0 : 2} style={{ flexShrink: 1 }}>
                  {x.text}
                </T>
              </RowView>
            ) : x.link ? (
              <RowView gap={spaceHalf.tight}>
                <T v="caption" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {x.text}
                </T>
                <View style={{ flexShrink: 0 }}>
                  <Icon name="chevronRight" s={size.iconXs} color={c.mut} />
                </View>
              </RowView>
            ) : (
              <T v="caption" tone="mut" tabular numberOfLines={x.wrap || whole ? undefined : 1}>
                {x.text}
              </T>
            )}
          </View>
        ))}
        {why ? (
          <T v="caption" w="semibold" numberOfLines={1}>
            {why}
          </T>
        ) : null}
        {/* #3519: asked for the last line, a third line keeps its own line over it (the sum and the status are never cut for it) */}
        {statusBelow && !titleNote && extra ? (
          <T v="caption" tone="mut" numberOfLines={1}>
            {extra}
          </T>
        ) : null}
        {/* #3017: with the phone in the name's line the right side keeps only the call — the status and the sum go to line 3
            («⊗ Просрочен 9 дн  $1,840.00 · Сегодня 1:30 PM · …»): the name, the phone and the address keep the whole width */}
        {/* #3026 (founder 27.11: «не помещается сумма… не помещается уведомление»; design/crm review — B): a card with a mark keeps
            3 lines — line 3 is the sum and the mark, whole; the deeds then live in the object (Jobber, HCP: one mark in a list row) */}
        {!why && ((low && !figureRight && (status || statusBelow) ? false : !!(extra || lowState)) || (low && (status || (value && !figureRight)))) ? (
          // the deeds keep at least 40 % of the line; less left after the sum and the status — they take their own line (never «С…»);
          // the sum first and never cut (#2672, design-review 27.11)
          <RowView gap={space[2]} style={{ flexWrap: "wrap", rowGap: 0 }}>
            {low && value && !figureRight ? (
              <T v="caption" w="semibold" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
                {value}
              </T>
            ) : null}
            {low && status ? (
              // #5124 (one left line — the name, line 2, the mark, the verb): the plain pill's side padding taken off when it opens the line
              <View style={value && !figureRight ? undefined : { marginLeft: -component.statusPill.padL, flexShrink: 1 }}>
                <StatusPill status={status.status} label={status.label} draft={status.draft} />
              </View>
            ) : null}
            {lowState && !(low && !figureRight && (status || statusBelow)) ? stateLine : null}
            {extra && !(low && !figureRight && (status || statusBelow)) ? (
              <T v="caption" tone="mut" numberOfLines={whole ? undefined : 1} style={{ flexShrink: 1, flexGrow: 1, flexBasis: whole ? "100%" : 0, minWidth: "40%" }}>
                {extra}
              </T>
            ) : null}
          </RowView>
        ) : null}
        {below}
      </View>
      {low && figureRight && value ? (
        <View testID={ids?.value} style={{ flexShrink: 0, alignItems: "flex-end" }}>
          <T v="body" w="bold" tabular tone={quiet ? "mut" : "ink"} numberOfLines={1}>
            {value}
          </T>
          {refUnder}
        </View>
      ) : low ? null : cols?.length
        ? cols.map((x, i, all) => (
            <View key={x.label} style={{ alignItems: "flex-end", flexShrink: 0, minWidth: i < all.length - 1 ? component.figureRow.colW : undefined }}>
              <T v="micro" tone="mut" numberOfLines={1}>
                {x.label}
              </T>
              {/* a value in a status tone («Просрочен 9 дн» overdue) carries its status icon — rule 2, never the colour alone (#2363 X01) */}
              <RowView gap={spaceHalf.tight}>
                {x.tone ? <Icon name={statusIcon[x.tone]} s={size.iconXs} color={c.status[x.tone].text} /> : null}
                <T v="body" w="bold" tabular tone={x.tone ?? "ink"} numberOfLines={1}>
                  {x.value}
                </T>
              </RowView>
            </View>
          ))
        : top ? null
        : value && status ? (
            // #2992 (lists B, design/crm review 27.11): a sum and its status stand as ONE column on the right — the sum, under it the
            // status word with its icon (Jobber, Housecall Pro) — not side by side: the name keeps its room on 390
            <View testID={ids?.value} style={{ alignItems: "flex-end", flexShrink: 0, gap: spaceHalf.hair }}>
              <T v="body" w="semibold" tabular tone={quiet ? "mut" : "ink"} numberOfLines={1}>
                {value}
              </T>
              {refUnder}
              <StatusPill status={status.status} label={status.label} draft={status.draft} />
            </View>
          )
        : value ? (
            <View testID={ids?.value} style={refUnder ? { alignItems: "flex-end" } : undefined}>
              {valueMark ? (
                <T v="caption" tone="mut" numberOfLines={1}>
                  {value}
                </T>
              ) : (
                <T v="body" w="semibold" tabular tone={quiet ? "mut" : "ink"} numberOfLines={1}>
                  {value}
                </T>
              )}
              {refUnder}
            </View>
          ) : null}
      {status?.iconOnly && !value && !low ? (
        <View accessible accessibilityLabel={status.label} testID="row-status-icon">
          <Icon name={statusIcon[status.status]} s={size.iconSm} color={c.status[status.status].text} />
        </View>
      ) : null}
      {status && !status.iconOnly && !(value && !cols?.length) && !low ? <StatusPill status={status.status} label={status.label} draft={status.draft} /> : null}
      {chevron ? <Icon name="chevronRight" s={size.iconSm} color={c.mut} /> : chevronColumn && value ? <View testID="row-chevron-place" style={{ width: size.iconSm, flexShrink: 0 }} /> : null}
      {/* #5105: at the block's edge a chosen row is marked as a chosen value (DS §9в): the thin check on the right, its place kept */}
      {flush && selected !== undefined ? <View style={{ width: size.iconMd, flexShrink: 0 }}>{selected ? <CheckMark testID="row-check" /> : null}</View> : null}
    </RowView>
  );
}

export function GroupRow({ title, titleNote, extra, extraStatus, figureRight, valueTop, refNo, addressLine, subtitle, lead, value, cols, status, actions = [], swipe, onPress, compact, wrap, subtitleLines, nameWhole, whole, selected, current, chevron, valueTestID, valueMark, statusBelow, lines, verb, picking, picked, why, testID }: GroupRowProps) {
  const { c } = useTheme();
  const { wide } = useDevice();
  const flush = useFlushRows();
  /** the word step on a phone: under the text (#3519), from 820 at the right end */
  const verbUnder = !!verb && !wide;
  const verbButton = verb ? <Button label={verb.label} variant="secondary" onPress={verb.onPress} testID={verb.testID} accessibilityLabel={verb.a11y} /> : null;
  const right = actions.length || (verb && !verbUnder);
  const [down, setDown] = useState(false);
  // where the words start under this lead: a time column is as wide as its hours (grows with a bigger system text)
  const [timeW, setTimeW] = useState<number>(lead && "time" in lead && lead.stack ? component.listRow.timeStackW : component.listRow.timeW);
  const textX = !lead || "done" in lead ? (lead ? component.listRow.inset : space[4]) : space[4] + ("time" in lead ? timeW : component.avatar.md) + space[3];
  const [menu, setMenu] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const more = picking ? [] : rowActions(swipe);
  const said = rowSaid({ title: titleNote ? `${title}, ${titleNote}` : title, subtitle: [whole ? extraStatus?.label : undefined, subtitle, ...(lines ?? []).map((x) => x.text), whole ? undefined : extraStatus?.label, extra].filter(Boolean).join(", ") || undefined, value: cols?.length ? cols.map((x) => `${x.label} ${x.value}`).join(", ") : value, status, when: lead && "time" in lead ? [lead.time, lead.sub].filter(Boolean).join(" ") : undefined });
  const onLong = more.length ? (e: GestureResponderEvent) => setMenu({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, w: 0, h: 0 }) : undefined;
  const onAction = (e: AccessibilityActionEvent) => more.find((a) => a.key === e.nativeEvent.actionName)?.onPress();
  const check = lead && "done" in lead ? lead : null;
  const main = <GroupRowBody why={why} title={title} titleNote={titleNote} extra={extra} extraStatus={extraStatus} figureRight={figureRight} valueTop={valueTop} refNo={refNo} addressLine={addressLine} subtitle={subtitle} lead={lead} value={value} cols={cols} status={status} compact={compact} wrap={wrap} subtitleLines={subtitleLines} nameWhole={nameWhole} whole={whole} selected={selected} chevron={chevron} padRight={right ? 0 : space[4]} ids={valueTestID ? { value: valueTestID } : undefined} valueMark={valueMark} statusBelow={statusBelow} lines={lines} onLeadWidth={verbUnder ? setTimeW : undefined} />;
  const tap = onPress || onLong ? (
    <Press
      onPress={onPress}
      onLongPress={onLong}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityActions={more.map((a) => ({ name: a.key, label: a.label }))}
      onAccessibilityAction={onAction}
      testID={testID}
      {...({ "aria-current": selected || current ? "true" : undefined } as object)}
      accessibilityState={picking ? { selected: !!picked } : current === undefined ? undefined : { selected: current }}
      containerStyle={{ flex: 1, minWidth: 0 }}
    >
      {main}
    </Press>
  ) : (
    <View testID={testID} accessible accessibilityLabel={said} style={{ flex: 1, minWidth: 0 }}>
      {main}
    </View>
  );
  // the quick actions are the row's NEIGHBOURS, not its children: a button inside the row's button is not a thing on the web
  // («<button> cannot contain a nested <button>») nor to a screen reader — the row reads as one, each action as its own
  // #3519 (review of #3566): the circle's zone 44 stands centred over the avatar's column, so a task's words start where every row's
  // do (`listRow.inset` 64) — the lead is as wide as the circle's column, not wider
  const circlePad = (size.hitMin - component.avatar.md) / 2;
  const row = (
    <RowView gap={0} style={{ backgroundColor: down || (selected && !flush) ? c.surf2 : c.surf }}>
      {check ? (
        <View style={{ paddingLeft: space[4] - circlePad, paddingRight: space[3] - circlePad }}>
          <DoneCircle done={check.done} onChange={check.onToggle} label={check.label} testID={check.testID} />
        </View>
      ) : null}
      {tap}
      {right ? (
        <RowView gap={space[1]} style={{ paddingLeft: space[3], paddingRight: space[4], opacity: picking ? 0 : 1, pointerEvents: picking ? "none" : "auto" }}>
          {actions.map((a) => (
            <IconButton key={a.testID} icon={a.icon} label={a.a11y} onPress={a.onPress} testID={a.testID} />
          ))}
          {verbUnder ? null : verbButton}
        </RowView>
      ) : null}
    </RowView>
  );
  const shown = verbUnder ? (
    <View style={{ backgroundColor: c.surf }}>
      {row}
      {/* under the words, where they start; the row's neighbour, not its child (no button in a button) */}
      <View style={{ paddingLeft: textX, paddingRight: space[4], paddingBottom: space[3] }}>{verbButton}</View>
    </View>
  ) : (
    row
  );
  return (
    <>
      <SwipeRow left={picking ? undefined : swipe?.left} right={picking ? undefined : swipe?.right} round={0} testID={testID ? `${testID}-swipe` : undefined}>
        {shown}
      </SwipeRow>
      {/* #5105, #5562: at the block's edge a chosen row wears the same frame, stepped out so the words are not touched */}
      {flush && selected ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: -space[2], right: -space[2], bottom: 0, borderRadius: radius.tab, ...selectedFrame(c) }} /> : null}
      {picked ? (
        <>
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.inner, ...selectedFrame(c) }} />
          <CheckMark placement="corner" testID={testID ? `${testID}-picked` : undefined} />
        </>
      ) : null}
      {more.length ? (
        <Menu
          visible={!!menu}
          anchor={menu}
          items={more.map((a) => ({ key: a.key, label: a.label, icon: a.icon, destructive: a.tone === "bad", undoable: true, dim: a.dim, testID: a.testID ? `${a.testID}-menu` : undefined }))}
          onSelect={(k) => more.find((a) => a.key === k)?.onPress()}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  );
}
