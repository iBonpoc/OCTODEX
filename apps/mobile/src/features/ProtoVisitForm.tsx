// ПРОТОТИП #5562 — не вливать: запись на выезд. Расчёты занятости не менялись (freeSlots, overlaps). Строки по-русски — в продукте i18n.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import type { ID } from "@/data/types";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { addDays } from "@/features/calendar";
import { nearestWindows } from "@/features/visitWindows";
import { businessHoursOf, scheduleSettingsOf } from "@/features/scheduleSettings";
import { ToggleRow } from "@/ui/toggleRow";
import { StatusNote } from "@/ui/statusNote";
import { useTheme } from "@/theme/ThemeProvider";
import { dayOffsetOf, type DayKey } from "@/features/calendar";
import { DateField } from "@/ui/dateField";
import { AddRow } from "@/ui/formLook";
import { Button, Stepper, TextField } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { ChoiceList, type ChoiceItem } from "@/ui/choiceList";
import type { RowStatus } from "@/ui/choiceRow";
import { Icon, Press, T } from "@/ui/primitives";
import { atMinute, dayVisits, formHours, overlaps, wholeDay, SCHEDULE_DEFAULTS } from "@/features/schedule";

/** «list» — мастера строками в окне; «field» (по умолчанию) — одно поле, список отдельной страницей */
export const WHO: "list" | "field" = typeof localStorage !== "undefined" && localStorage.getItem("octo.proto.who") === "list" ? "list" : "field";

/** понятные начала: первое свободное, дальше — не ближе чем через 2,5 часа */
export function startPicks(slots: number[], step: number, max = 4): number[] {
  // сначала начало каждого свободного промежутка, потом добираем с разбегом 2,5 часа
  const out = slots.filter((m, i) => i === 0 || m - slots[i - 1]! > step).slice(0, max);
  for (const m of slots) if (out.length < max && out.every((x) => Math.abs(m - x) >= 150)) out.push(m);
  return out.sort((a, b) => a - b);
}

export function usePeople(day: DayKey, startMin: number, duration: number, exceptId?: ID, allDay?: boolean) {
  const { db } = useStore();
  const { time } = useI18n();
  const hm = (iso: string) => time(iso);
  return db.members
    .filter((m) => m.roles.includes("tech") && !m.pending)
    .map((m) => {
      const vs = dayVisits(db, m.id, day, exceptId);
      const whole = wholeDay(day);
      const clash = overlaps(db, m.id, allDay ? whole.start : atMinute(day, startMin), allDay ? whole.durationMin : duration, exceptId, !!allDay);
      const span = (v: (typeof vs)[number]) => v.allDay ? "весь день" : `${hm(v.start).replace(/ (AM|PM)$/, "")}–${hm(new Date(Date.parse(v.start) + v.durationMin * 60_000).toISOString())}`;
      const status: RowStatus = clash.length
        ? { icon: "warn", tone: "warn", text: `занят в это время · ${clash.map(span).join(", ")}` }
        : vs.length
          ? { icon: "clock", tone: "neutral", text: `выезды ${vs.length} · ${vs.map(span).join(", ")}` }
          : { icon: "ok", tone: "ok", text: "свободен" };
      const rank = clash.length ? 2 : vs.length ? 1 : 0;
      const initials = m.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
      if (m.kind === "sub") status.text = `субподрядчик · ${status.text}`;
      return { key: m.id, title: m.name, avatar: initials, status, rank };
    })
    .sort((a, b) => a.rank - b.rank);
}

/** начала на выбранный день: чипы */
export function Starts({ day, slots, value, onPick, next, step }: { step: number; day: DayKey; slots: number[]; value: number; onPick: (m: number) => void; next?: { label: string; go: () => void } }) {
  const { time } = useI18n();
  const { c } = useTheme();
  const picks = startPicks(slots, step);
  if (!picks.length)
    return (
      <View style={{ gap: space[1] }}>
        <T v="caption" tone="mut">В этот день свободного времени нет</T>
        {next ? <Button testID="vf-next-free" variant="ghost" tone="acc" size="sm" icon="calendar" label={next.label} onPress={next.go} /> : null}
      </View>
    );
  return (
    <View style={{ gap: space[1] }}>
      <T v="caption" tone="mut">Свободно в этот день</T>
      <View style={{ flexDirection: "row", gap: space[2] }}>
        {picks.map((m) => {
          const on = m === value;
          return (
            <Press key={m} testID={`vf-free-${m}`} onPress={() => onPick(m)} visibleHeight={component.button.phone} accessibilityRole="radio" accessibilityState={{ selected: on }} containerStyle={{ flex: 1 }}
              style={{ height: component.button.phone, borderRadius: radius.field, borderWidth: on ? component.floatField.focusW : component.hairline, borderColor: on ? c.acc : c.bdField, alignItems: "center", justifyContent: "center" }}>
              <T v="caption" w="semibold" tabular numberOfLines={1}>{time(atMinute(day, m))}</T>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

type Form = {
  day: DayKey; dayOffset: number; setDayOffset: (n: number) => void; setMinute: (m: number | null) => void; startMin: number; duration: number; setDuration: (n: number) => void;
  slots: number[]; warnings: { key: string; visits?: unknown[] }[]; allowAllDay: boolean; setAllDay: (on: boolean) => void; startItems: { minute: number; state: string; busy?: { start: string; durationMin: number }[] }[]; techIds: ID[]; toggleTech: (id: ID) => void; note: string; setNote: (s: string) => void; exceptId?: ID; allDay: boolean;
};

export function ProtoVisitFields({ f, planner, noteLabel, openWho }: { f: Form; planner: boolean; noteLabel: boolean; openWho?: () => void }) {
  const { t, time, dayOf } = useI18n();
  const { db } = useStore();
  const { c } = useTheme();
  const sch = scheduleSettingsOf(db.company);
  const bh = businessHoursOf(db.company);
  const found = f.slots.length ? undefined : nearestWindows(db, f.techIds, addDays(f.day, 1), f.duration, { hoursOf: (d) => formHours(bh, sch.stepMin, d), exceptId: f.exceptId, max: 1 })[0];
  const next = found ? { label: `Ближайшее: ${dayOf(found.day)}, ${time(atMinute(found.day, found.from))}`, go: () => { f.setDayOffset(dayOffsetOf(found.day)); f.setMinute(found.from); } } : undefined;
  const [note, setNote] = useState(!!f.note);
  const [all, setAll] = useState(false);
  const range = (v: { start: string; durationMin: number }) => `${time(v.start)}–${time(new Date(Date.parse(v.start) + v.durationMin * 60_000).toISOString())}`;
  const people = usePeople(f.day, f.startMin, f.duration, f.exceptId, f.allDay);
  // прототип: по умолчанию свободный (в продукте сейчас — тот, кто ведёт лид, правило Р3 — решить отдельно); только новая запись
  useEffect(() => {
    const first = people[0];
    const now = people.find((p) => p.key === f.techIds[0]);
    if (!f.exceptId && f.techIds.length === 1 && now && first && now.rank > 0 && first.rank === 0) f.toggleTech(first.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // выбранные видны всегда, остальные места — свободным первым
  const chosen = f.techIds.map((id) => people.find((p) => p.key === id)!).filter(Boolean);
  const rest = people.filter((p) => !f.techIds.includes(p.key));
  const shown = all ? people : people.filter((p) => chosen.includes(p) || rest.indexOf(p) < 3 - chosen.length && rest.includes(p));
  const names = chosen.map((p) => p.title);
  const whoValue = !chosen.length ? "none" : "v";
  const whoText = chosen.length === 1 ? names[0]! : chosen.length ? `${names[0]} +${chosen.length - 1}` : "Назначит диспетчер";
  const worst = [...chosen].sort((a, b) => b.rank - a.rank)[0];
  return (
    <View style={{ gap: space[3] }}>
      <DateField testID="vf-date" label={t("sch.date")} value={f.day} quick={false} onChange={(k) => { if (k && k !== f.day) { f.setDayOffset(dayOffsetOf(k)); f.setMinute(null); } }} />
      {f.allDay ? null : <Starts step={sch.stepMin} day={f.day} slots={f.slots} value={f.startMin} onPick={f.setMinute} next={next} />}
      {f.allowAllDay ? <ToggleRow testID="vf-all-day" label={t("plan5.allDay")} value={f.allDay} onChange={(on) => f.setAllDay(on)} /> : null}
      {f.allDay ? null : (
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <View style={{ flex: 4 }}>
            <SelectField<string> testID="vf-start" label={t("sch.start")} value={String(f.startMin)} list items={f.startItems.map((s) => ({ key: String(s.minute), label: time(atMinute(f.day, s.minute)), subtitle: s.state === "busy" ? t("vf.startBusy", { ranges: (s.busy ?? []).map(range).join(", ") }) : t(s.state === "free" ? "vf.startFree" : "vf.startOff") }))} onChange={(k) => f.setMinute(Number(k))} />
          </View>
          <View style={{ flex: 7 }}>
            <Stepper label={t("sch.duration")} unit={t("sch.min")} value={f.duration} step={SCHEDULE_DEFAULTS.durationStepMin} min={SCHEDULE_DEFAULTS.durationStepMin} max={SCHEDULE_DEFAULTS.maxDurationMin} onChange={f.setDuration} />
          </View>
        </View>
      )}
      {!planner ? (
        <T v="body" tone="mut">{t("vf.dispatcherAssigns")}</T>
      ) : WHO === "field" && openWho ? (
        <View style={{ gap: space[1] }}>
        <SelectField<string> testID="vf-who" icon="user" label={t("sch.tech")} value={whoValue === "v" ? "v" : null} placeholder={whoText} items={[{ key: "v", label: whoText }]} onOpen={openWho} opens="list" onChange={() => {}} />
          {worst ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], paddingLeft: space[3] }}>
              <Icon name={worst.status.icon} s={size.iconXs} color={worst.status.tone === "neutral" ? c.mut : c.status[worst.status.tone].text} />
              <T v="caption" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>{chosen.length > 1 ? `${worst.title}: ` : ""}{worst.status.text}</T>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("sch.tech")}</T>
          <ChoiceList multiple testID="vf-tech" label={t("sch.tech")} items={shown as ChoiceItem<string>[]} value={f.techIds} onChange={(ids) => { const id = ids.find((x) => !f.techIds.includes(x)) ?? f.techIds.find((x) => !ids.includes(x)); if (id) f.toggleTech(id); f.setMinute(f.startMin); }} />
          {people.length > shown.length ? <AddRow testID="vf-tech-more" label={`Ещё ${people.length - shown.length}`} onPress={() => setAll(true)} /> : null}
        </View>
      )}
      {f.warnings.map((w) => (
        <StatusNote key={w.key} tone="warn">{w.key === "busy" ? t("vf.warn.busy", { ranges: ((w.visits ?? []) as { start: string; durationMin: number }[]).map(range).join(", ") }) : t(`vf.warn.${w.key}` as DictKey)}</StatusNote>
      ))}
      {planner && !f.techIds.length && !openWho ? <T v="caption" tone="mut">{t("v3245.noTech")}</T> : null}
      {noteLabel ? note ? <TextField type="note" rows={1} value={f.note} onChangeText={f.setNote} label={t("lead.book.note")} /> : <AddRow testID="vf-note-add" label="Добавить заметку мастеру" onPress={() => setNote(true)} /> : null}
    </View>
  );
}

/** страница выбора мастеров */
export function WhoPage({ f }: { f: Form }) {
  const people = usePeople(f.day, f.startMin, f.duration, f.exceptId, f.allDay);
  const { t } = useI18n();
  return <ChoiceList multiple testID="vf-tech" label={t("sch.tech")} items={people as ChoiceItem<string>[]} value={f.techIds} onChange={(ids) => { const id = ids.find((x) => !f.techIds.includes(x)) ?? f.techIds.find((x) => !ids.includes(x)); if (id) f.toggleTech(id); f.setMinute(f.startMin); }} />;
}
