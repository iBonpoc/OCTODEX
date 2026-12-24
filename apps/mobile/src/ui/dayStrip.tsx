/**
 * The day strip of the Plan (BUILD-SPEC §1 «DayStrip», BUILD-PLAN §1 поток В): moved here from features/PlanParts.tsx
 * (which re-exports it until wave 3). `DayCell` is one day — a cell of the Week / Month, or a pill of the strip;
 * `WeekStrip` — 7 cells in a row; `MonthHead` — «Ноябрь ⌄ · Сегодня · ‹ ›»; `DayStrip` — pills in one row that scrolls sideways;
 * `stripDays` — the strip's days.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";
import { component, statusIcon, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { addDays, addMonths, todayKey, type DayKey } from "@/features/calendar";
import { DatePick } from "@/features/DatePick";
import type { DayLoad } from "@/features/planFeed";
import { formatDayKey } from "@/features/zone";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Button, IconButton, StatusChip } from "./controls";
import { fillStyle } from "./fill";
import { Icon, Press, T } from "./primitives";
import { RowView } from "./surfaces";
import { pillDot, pillLook, stripDays, stripOffset } from "./dayStripLogic";

export { stripDays } from "./dayStripLogic";

const pill = component.dayPill;

/**
 * One day of the Week strip and of the Month (24 §B): the date, the number of the Feed's items («В плане: N» to a screen
 * reader), yellow only when an open visit has nobody on it; a day off of the picked person is the word «выходной»,
 * no colour. The picked cell is «Заливка» with a check (DS «Выделение выбранного», not the accent); today is bold.
 * As a pill of the Day's strip (`pill`): «Пн / 23 / •», the picked one filled with the accent (BUILD-SPEC §1 DayStrip).
 */
export function DayCell({ day, load, selected, dim, head, pill: asPill, onPress }: {
  day: DayKey;
  load?: DayLoad;
  selected: boolean;
  dim?: boolean;
  head?: string;
  /** the Day's strip: a pill «Пн / 23 / •» */
  pill?: boolean;
  onPress: () => void;
}) {
  const { t, dayOf } = useI18n();
  const { c } = useTheme();
  const today = day === todayKey();
  const n = load?.n ?? 0;
  const un = load?.unassigned ?? 0;
  // a screen reader hears the day in words, «В плане: N», «Не назначено · N», «выходной» (review of #267)
  const said = [dayOf(day), t("plan5.planned", { n }), un ? t("plan5.unassigned", { n: un }) : null, load?.dayOff ? t("plan5.dayOff") : null].filter(Boolean).join(", ");
  const look = pillLook(selected, today);
  const dot = pillDot(load, selected);
  return (
    <Press
      onPress={onPress}
      visibleHeight={asPill ? undefined : component.rowCompact}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={asPill ? { selected } : undefined}
      testID={asPill ? `plan-strip-${day}` : `plan-day-${day}`}
      containerStyle={asPill ? undefined : { flex: 1, minWidth: 0 }}
      // one cell, two looks: the Week / Month cell, or the Day's pill
      style={asPill
        ? {
            width: pill.w,
            minHeight: pill.h,
            borderRadius: radius.button,
            backgroundColor: c[look.fill],
            ...(selected ? fillStyle(c) : { borderWidth: component.checkbox.border, borderColor: "transparent" }),
            alignItems: "center" as const,
            justifyContent: "center" as const,
            gap: spaceHalf.hair,
          }
        : {
            minHeight: component.rowCompact + space[4],
            borderRadius: component.checkbox.radius,
            // chosen day: «Заливка» + a check (DS «Выделение выбранного»), not an ink frame
            ...(selected ? fillStyle(c) : { backgroundColor: c.in }),
            ...(selected ? null : { borderWidth: component.hairline, borderColor: c.bd }),
            opacity: dim ? component.dimOpacity : 1,
            alignItems: "center" as const,
            justifyContent: "center" as const,
            gap: space[1],
          }}
    >
      {asPill ? (
        <>
          <T v="micro" style={{ color: c[look.head] }} numberOfLines={1} capped>
            {head ? head.charAt(0).toUpperCase() + head.slice(1) : head}
          </T>
          <T v="heading" w={look.bold ? "bold" : "semibold"} style={{ color: c[look.num] }} tabular capped>
            {Number(day.slice(8))}
          </T>
          {/* the day has something: a dot; a visit with nobody on it — the warning icon (#5205); a day off is said to a screen reader */}
          <View style={{ height: size.iconXs, alignItems: "center", justifyContent: "center" }}>
            {dot === "warn" ? (
              <Icon name={statusIcon.warn} s={size.iconXs} color={c.status.warn.text} />
            ) : (
              <View style={{ width: pill.dot, height: pill.dot, borderRadius: radius.round.dot, backgroundColor: dot === "none" ? "transparent" : c[dot] }} />
            )}
          </View>
        </>
      ) : (
        <>
          {head ? (
            <T v="micro" tone="mut" numberOfLines={1}>
              {head}
            </T>
          ) : null}
          <T v="caption" w={today ? "bold" : "regular"} tabular>
            {Number(day.slice(8))}
          </T>
          {n ? <StatusChip status={un ? "warn" : "info"} label={String(n)} soft /> : null}
          {load?.dayOff ? (
            // a cell of the strip is ~46 px on a phone: the short word; the screen reader hears the whole one
            <T v="micro" tone="mut" numberOfLines={1}>
              {t("plan5.dayOffShort")}
            </T>
          ) : null}
        </>
      )}
    </Press>
  );
}

const localeOf = (lang: string) => (lang === "en" ? "en-US" : lang === "es" ? "es-US" : "ru-RU");

/** The Week strip: 7 days in a row, the same cell as the Month (24 §B) */
export function WeekStrip({ days, loads, date, onPick }: { days: DayKey[]; loads: Map<DayKey, DayLoad>; date: DayKey; onPick: (k: DayKey) => void }) {
  const { lang } = useI18n();
  const loc = localeOf(lang);
  return (
    <View style={{ flexDirection: "row", gap: space[1] }} testID="plan-week-strip">
      {days.map((k) => (
        <DayCell key={k} day={k} load={loads.get(k)} selected={k === date} head={formatDayKey(k, { weekday: "short" }, loc)} onPress={() => onPick(k)} />
      ))}
    </View>
  );
}

/**
 * The month over the Plan (BUILD-SPEC §1 «DayStrip», #2350): «Ноябрь ⌄» — the title is a button that opens the month calendar
 * (DatePick) right under the row, in place (a pick closes it); «Сегодня» when away; back / forward as icons — a week (`step` 7) or a
 * month (`step` "month", the view «Месяц»). The year only when it is not this one («Январь 2027»). testIDs: `<testID>-title`,
 * `-today`, `-prev`, `-next`, `-pick` (the calendar; its days `-pick-YYYY-MM-DD`).
 */
export function MonthHead({ date, onPick, step = 7, testID = "plan-month" }: { date: DayKey; onPick: (k: DayKey) => void; step?: 7 | "month"; testID?: string }) {
  const { t, lang } = useI18n();
  const { c } = useTheme();
  const loc = localeOf(lang);
  const today = todayKey();
  const [open, setOpen] = useState(false);
  const month = date.slice(0, 4) === today.slice(0, 4) ? formatDayKey(date, { month: "long" }, loc) : formatDayKey(date, { month: "long", year: "numeric" }, loc);
  const title = month.charAt(0).toUpperCase() + month.slice(1);
  const go = (n: number) => onPick(step === "month" ? addMonths(date, n) : addDays(date, n * 7));
  return (
    <View style={{ gap: space[2] }}>
      <RowView style={{ justifyContent: "space-between" }}>
        <Press
          testID={`${testID}-title`}
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={t("tpl.pickDay", { x: title })}
          accessibilityState={{ expanded: open }}
          containerStyle={{ flex: 1, minWidth: 0 }}
          style={{ minHeight: size.hitMin, flexDirection: "row", alignItems: "center", gap: space[1] }}
        >
          <T v="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </T>
          <Icon name={open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} />
        </Press>
        {date !== today ? <TodayButton testID={`${testID}-today`} onPress={() => onPick(today)} /> : null}
        <IconButton testID={`${testID}-prev`} icon="chevronLeft" label={t("plan.prev")} onPress={() => go(-1)} />
        <IconButton testID={`${testID}-next`} icon="chevronRight" label={t("plan.next")} onPress={() => go(1)} />
      </RowView>
      {open ? (
        <DatePick
          testID={`${testID}-pick`}
          value={date}
          min={PAST}
          onPick={(k) => {
            setOpen(false);
            onPick(k);
          }}
        />
      ) : null}
    </View>
  );
}

/** the Plan looks back too: any past day can be picked from the month */
const PAST: DayKey = "2000-01-01";

/** «Сегодня»: the word from 820; on the phone the calendar icon — the word left no room for the month in the header (#5212), a screen
 *  reader still says it */
function TodayButton({ testID, size, onPress }: { testID: string; size?: "card"; onPress: () => void }) {
  const { t } = useI18n();
  const { wide } = useDevice();
  if (!wide) return <IconButton testID={testID} icon="calendar" size={size} label={t("common.today")} onPress={onPress} />;
  return <Button testID={testID} label={t("common.today")} size="sm" variant="secondary" onPress={onPress} />;
}

/**
 * The month head as the one header's big block (DS макет 2 «План»: «Ноябрь ⌄» 30 — a button that opens the month in place — and
 * the circles ‹ › 32 on the right; «Сегодня» before them when another day is picked). `useMonthHead` keeps its state; the screen
 * gives `title` / `toggle` to the header (`HeadSpec.titlePress`), `MonthArrows` to its `trailing`, `MonthPick` under it.
 * The same testIDs as MonthHead: `-title`, `-today`, `-prev`, `-next`, `-pick`.
 */
export function useMonthHead(date: DayKey, onPick: (k: DayKey) => void, step: 7 | "month" = 7) {
  const { t, lang } = useI18n();
  const loc = localeOf(lang);
  const today = todayKey();
  const [open, setOpen] = useState(false);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  // #5212: the 30 title is the month alone — «Декабрь 2027» did not fit one line on the phone; the year of another year stands in the
  // date line over it (`headDay`), in the folded title and in the screen reader's words (`full`)
  const title = cap(formatDayKey(date, { month: "long" }, loc));
  const full = date.slice(0, 4) === today.slice(0, 4) ? title : cap(formatDayKey(date, { month: "long", year: "numeric" }, loc));
  return {
    title,
    full,
    open,
    label: t("tpl.pickDay", { x: full }),
    toggle: () => setOpen((o) => !o),
    close: () => setOpen(false),
    go: (n: number) => onPick(step === "month" ? addMonths(date, n) : addDays(date, n * 7)),
    toToday: date !== today ? () => onPick(today) : undefined,
  };
}

export function MonthArrows({ head, testID = "plan-month" }: { head: ReturnType<typeof useMonthHead>; testID?: string }) {
  const { t } = useI18n();
  return (
    <RowView style={{ gap: space[2] }}>
      {head.toToday ? <TodayButton testID={`${testID}-today`} size="card" onPress={head.toToday} /> : null}
      <IconButton testID={`${testID}-prev`} icon="chevronLeft" size="card" label={t("plan.prev")} onPress={() => head.go(-1)} />
      <IconButton testID={`${testID}-next`} icon="chevronRight" size="card" label={t("plan.next")} onPress={() => head.go(1)} />
    </RowView>
  );
}

export function MonthPick({ head, date, onPick, testID = "plan-month" }: { head: ReturnType<typeof useMonthHead>; date: DayKey; onPick: (k: DayKey) => void; testID?: string }) {
  if (!head.open) return null;
  return (
    <DatePick
      testID={`${testID}-pick`}
      value={date}
      min={PAST}
      onPick={(k) => {
        head.close();
        onPick(k);
      }}
    />
  );
}

/**
 * The days as pills «Пн / 23 / •» in one row that scrolls sideways (DS §12.12 «Пилюли дней»): 46 × 64, radius 23, the day
 * 12/600 over the number 17/700; the picked day is the accent's tone `tint` with a 1.5 `acc` frame and `accText` words (not a fill),
 * today's number `accText`, a dot 4 — «есть выезды» (`warn` when a visit there has nobody on it). The picked pill stands in the middle of the row — on the first draw, on a pick and when
 * the days change (another view: the Week's seven, the Day's four weeks). `head` (default) — the MonthHead above it; the
 * Calendar template draws its own MonthHead and passes `head={false}` (in «Месяц» it draws no strip at all).
 * `days` — the pills (default: `stripDays(date)`, four weeks around the picked day).
 */
export function DayStrip({ days: given, date, loads, onPick, head = true, testID = "plan-day-strip" }: { days?: DayKey[]; date: DayKey; loads: Map<DayKey, DayLoad>; onPick: (k: DayKey) => void; head?: boolean; testID?: string }) {
  const { lang } = useI18n();
  const loc = localeOf(lang);
  const days = useMemo(() => given ?? stripDays(date), [given, date]);
  const ref = useRef<ScrollViewInstance>(null);
  const [w, setW] = useState(0);
  const span = `${days[0]}:${days.length}`;
  const placed = useRef(false);
  // the picked pill to the middle of the row: at once on the first draw, smoothly after
  useEffect(() => {
    const i = days.indexOf(date);
    if (!w || i < 0) return;
    ref.current?.scrollTo({ x: stripOffset(i, w), animated: placed.current });
    placed.current = true;
  }, [date, w, span]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ gap: space[2] }} testID={testID}>
      {head ? <MonthHead date={date} onPick={onPick} /> : null}
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        // v2 макет 2: the row is the screen's width inside its padding — the picked day's week «Пн … Вс» fills it, no sliver of the
        // weeks beside it (stripOffset)
        contentContainerStyle={{ gap: pill.gap }}
      >
        {days.map((k) => (
          <DayCell key={k} day={k} load={loads.get(k)} selected={k === date} head={formatDayKey(k, { weekday: "short" }, loc)} pill onPress={() => onPick(k)} />
        ))}
      </ScrollView>
    </View>
  );
}
