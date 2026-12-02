/**
 * The visit form (docs/specs/03-visit-and-plan.md §7.1, wave П2): one form for «Записать осмотр», «Запланировать
 * работу», «Перенести»; «Сообщить клиенту?» after saving; «Отменить выезд» (§7.4). Rules — features/schedule.ts.
 * Menus in sheets are rows (rule 12); one accent: the save button.
 */
import { useHeldSheet } from "@/ui/heldSheet";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { component, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { docLanguageFor } from "@/data/people";
import { visitContext, visitPropertyId } from "@/data/selectors";
import type { CancelReason, ID, Visit } from "@/data/types";
import { CANCEL_REASONS } from "@/data/types";
import { tFor } from "@/i18n/translate";
import { useI18n, type DictKey } from "@/i18n";
import { overlaps, assigneesOf, atMinute, canPlan, visitWhen, wholeDay, canReschedule, dayVisits, formHours, formWarnings, freeSlots, jobRollsBack, leadRollsBack } from "@/features/schedule";
import { arrivalWindow, businessHoursOf, clientDate, companyTime, companyTz, scheduleSettingsOf } from "@/features/scheduleSettings";
import { AssignSheet } from "@/features/sheets";
import { dayOffsetOf } from "@/features/DatePick";
import { DateField } from "@/ui/dateField";
import { SelectField } from "@/ui/selectField";
import { addDays, isoDayKey, todayKey, type DayKey } from "@/features/calendar";
import { formDayOffset } from "@/features/planFeed";
import { minuteIn } from "@/features/zone";
import { Avatar, Button, IconButton, TextField } from "@/ui/controls";
import { ChoiceGroup, ChoiceList } from "@/ui/choiceList";
import { ChoiceRow } from "@/ui/choiceRow";
import { choiceLeadSlot } from "@/ui/choiceRowRule";
import type { IconKey } from "@/ui/primitives";
import { initialsOf, peopleSummary } from "@/ui/peopleFieldRule";
import { nearestWindows } from "@/features/visitWindows";
import { DaySlotPickerDraft } from "@/features/DaySlotPickerDraft";

import { OptionRows } from "@/ui/optionRow";
import { ToggleRow } from "@/ui/toggleRow";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, Divider, ListRow, RowView } from "@/ui/surfaces";
import { mailtoHref, smsHref } from "@/features/contactLinks";
import { memberName } from "@/features/team";
import { cancelNotice } from "@/features/cancelNotify";
import { NO_UNDO } from "@/data/undo";
import { StatusNote } from "@/ui/statusNote";

export type VisitFormValue = { start: string; durationMin: number; techId: ID | null; assigneeIds: ID[]; note: string; allDay?: boolean };

/** «Начало ⌄»: the first 12 free slots as before (a menu, not a sheet: MENU_MAX), the chosen minute always among them */
export const startMinutes = (slots: number[], chosen: number): number[] =>
  (slots.slice(0, 12).includes(chosen) ? slots.slice(0, 12) : [...slots.slice(0, 11), chosen]).sort((x, y) => x - y);

/** the usual lengths of a visit (DS А8 «Длительность»), the chosen one always among them */
export const durationChoices = (chosen: number): number[] => [...new Set([30, 60, 120, 180, 240, chosen])].sort((x, y) => x - y);
/** every start of the working day by its step (a day with no free slot still offers a time) */
const dayGrid = (h: { dayStartMin: number; dayEndMin: number; stepMin: number }): number[] => {
  const out: number[] = [];
  for (let m = h.dayStartMin; m < h.dayEndMin; m += h.stepMin) out.push(m);
  return out;
};

/** a day of the company, `offset` days after its today (the form works on the company's calendar, П4b) */
const dayAt = (offset: number) => addDays(todayKey(), offset);

/** a labelled block that keeps its own height (Labeled grows with flex: 1 and collapses inside a wide screen) */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[1] }}>
      <T v="caption" tone="mut">
        {label}
      </T>
      {children}
    </View>
  );
}

/** state of the form: day (0 = today), start minute, length, person, note; derived start and warnings */
export function useVisitForm(init: { durationMin: number; techId?: ID | null; techIds?: ID[]; start?: string; day?: DayKey; exceptId?: ID; allDay?: boolean; allowAllDay?: boolean }) {
  const { db, role } = useStore();
  const initStart = init.start && !Number.isNaN(new Date(init.start).getTime()) ? init.start : null;
  // the day and the minute of an existing start on the company's calendar and clock, not the phone's
  // a day picked in the Plan opens that day with the form's own first free time (formDayOffset; never before today)
  const initDay = formDayOffset({ start: initStart, day: init.day }, todayKey());
  const [dayOffset, setDayOffset] = useState(initDay);
  // an all-day visit has no length of its own: back to a time, it takes the company's usual job length
  const [initDur] = useState(init.allDay && init.allowAllDay ? scheduleSettingsOf(db.company).jobMin : init.durationMin);
  const [duration, setDuration] = useState(initDur);
  // sales books without people: the office assigns (canPlan); a form for a visit that has people keeps them
  const initTechs = init.techIds ?? (init.techId && canPlan([role]) ? [init.techId] : []);
  // several people on a visit (wave П3a): the first one is techId; none = «Назначит диспетчер»
  const [techIds, setTechIds] = useState<ID[]>(initTechs);
  const techId = techIds[0] ?? null;
  const setTechId = (id: ID | null) => { setTechIds(id ? [id] : []); setTouched(true); };
  // the default person (the lead's owner, Р3) is only a preselection: the first person the user ticks replaces it;
  // after that ticks add and untick (several people). People of an existing visit (techIds, «Перенести») are real: ticks add.
  const [touched, setTouched] = useState(init.techIds !== undefined);
  const toggleTech = (id: ID) => {
    setTechIds((p) => (!touched && !p.includes(id) ? [id] : p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    setTouched(true);
  };
  const [note, setNote] = useState("");
  // «Весь день» only for a job visit (job/schedule, «Перенести» of a job visit); an inspection keeps its hour
  const [allDay, setAllDay] = useState(!!init.allDay && !!init.allowAllDay);
  const day = dayAt(dayOffset);
  // the company's hours of that weekday and its step (П4a; «Компания → Расписание»)
  const sch = scheduleSettingsOf(db.company);
  const hours = formHours(businessHoursOf(db.company), sch.stepMin, day);
  const slots = freeSlots(db, techIds, day, duration, { exceptId: init.exceptId, hours });
  const [minute, setMinute] = useState<number | null>(initStart ? minuteIn(initStart) : null);
  const startMin = minute ?? slots[0] ?? hours.dayStartMin;
  const whole = wholeDay(day);
  const start = allDay ? whole.start : atMinute(day, startMin);
  const len = allDay ? whole.durationMin : duration;
  const warnings = formWarnings(db, { techId: techIds, start, durationMin: len, exceptId: init.exceptId, allDay }, { hours });
  const value: VisitFormValue = { start, durationMin: len, techId, assigneeIds: techIds, note, allDay: allDay || undefined };
  return {
    value, day, hours, dayOffset, setDayOffset, duration, setDuration, techId, techIds, setTechIds: (ids: ID[]) => { setTechIds(ids); setTouched(true); }, setTechId, toggleTech, note, setNote, slots, startMin,
    setMinute, warnings, past: warnings.some((w) => w.key === "past"), exceptId: init.exceptId,
    allDay, setAllDay, allowAllDay: !!init.allowAllDay,
    dirty: dayOffset !== initDay || duration !== initDur || techIds.join() !== initTechs.join() || note.trim().length > 0 || (minute !== null && !initStart) || allDay !== (!!init.allDay && !!init.allowAllDay),
  };
}

/** #3594 (proposal, draft): a field of the form that opens its own list sheet — the place of the future `TimeField`, `DurationField`
 *  and the visit's people in `PeopleField` (DS А2: more than 6 → a sheet-list, the check on the right) */
function ListSheetField({ label, testID, shown, placeholder, lead, more, title, children, footer, height = "large" }: {
  label: string; testID: string; shown: string | null; placeholder?: string; lead?: ReactNode; more?: string; title: string;
  children: (close: () => void) => ReactNode; footer?: ReactNode; height?: "fit" | "large";
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <SelectField<string>
        testID={testID}
        labelAbove
        label={label}
        value={shown === null ? null : "v"}
        items={shown === null ? [] : [{ key: "v", label: shown }]}
        placeholder={placeholder}
        onChange={() => {}}
        onOpen={() => setOpen(true)}
        opens="list"
        expanded={open}
        lead={lead}
        more={more}
      />
      <Sheet visible={open} onClose={close} title={title} height={height} footer={footer}>
        {children(close)}
      </Sheet>
    </>
  );
}

/** one action row in its own group (DS §9в.1 `ChoiceRow` 48, «›» — the next step) */
function NextRow({ testID, title, icon, onPress }: { testID: string; title: string; icon: IconKey; onPress: () => void }) {
  return (
    <ChoiceGroup leadSlot={choiceLeadSlot([{ icon }])} testID={testID}>
      <ChoiceRow kind="action" next title={title} lead={{ icon }} leadSlot={choiceLeadSlot([{ icon }])} onPress={onPress} testID={`${testID}-row`} />
    </ChoiceGroup>
  );
}

/** the people of the visit (#3594 review 1 п.6, review 2 п.1): one tap chooses one and closes; «Не назначать» first («Попадёт в
 *  «Требует внимания»»); «Выбрать нескольких ›» — ticks and «Готово · N»; under each name — the load at the CHOSEN day and time;
 *  an overlap of the chosen people — the same warn line as in the form, over the list */
function VisitPeopleField({ f, techs, sub, clashNote }: { f: ReturnType<typeof useVisitForm>; techs: { id: ID; name: string; initials?: string }[]; sub: (id: ID) => string; clashNote: string | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [many, setMany] = useState(false);
  const [draft, setDraft] = useState<ID[]>([]);
  const chosen = f.techIds.map((id) => techs.find((m) => m.id === id)).filter((m): m is { id: ID; name: string; initials?: string } => !!m);
  const sum = peopleSummary(chosen.map((m) => m.name));
  const first = chosen[0];
  const NONE = "~nobody";
  const none = { key: NONE, title: t("p3594.noTech"), subtitle: t("p3594.noTechSub"), icon: "minusCircle" as const, iconLarge: true };
  const items = techs.map((m) => ({ key: m.id, title: m.name, subtitle: sub(m.id), avatar: m.initials ?? initialsOf(m.name) }));
  const close = () => { setOpen(false); setMany(false); };
  return (
    <View style={{ gap: space[1] }}>
      <SelectField<string>
        testID="vf-tech"
        labelAbove
        label={t("sch.tech")}
        value={first ? "v" : null}
        items={first ? [{ key: "v", label: sum.names }] : []}
        placeholder={t("p3594.noTech")}
        onChange={() => {}}
        onOpen={() => { setDraft(f.techIds); setOpen(true); }}
        opens="list"
        expanded={open}
        lead={first ? <Avatar initials={first.initials ?? initialsOf(first.name)} s={component.avatar.sm} /> : undefined}
        more={sum.more ? t("ui.people.more", { n: sum.more }) : undefined}
      />
      {f.techIds.length === 0 ? <View testID="vf-tech-none"><T v="caption" tone="mut">{t("v3245.noTech")}</T></View> : null}
      <Sheet
        visible={open}
        onClose={close}
        title={t("sch.tech")}
        height="fit"
        footer={many ? <Button testID="vf-tech-done" variant="secondary" full label={t("ui.people.done", { n: draft.length })} onPress={() => { f.setTechIds(draft); close(); }} /> : undefined}
      >
        <View style={{ gap: space[4] }}>
          {clashNote ? <StatusNote tone="warn">{clashNote}</StatusNote> : null}
          {many ? (
            <ChoiceList<string>
              multiple
              testID="vf-tech-many"
              label={t("sch.tech")}
              items={[none, ...items]}
              value={draft.length ? draft : [NONE]}
              // «Не назначать» clears the others; a person takes «Не назначать» away
              onChange={(keys) => setDraft(keys.includes(NONE) && !draft.length ? keys.filter((k) => k !== NONE) : keys.includes(NONE) ? [] : keys)}
            />
          ) : (
            <>
              <ChoiceList<string>
                testID="vf-tech-list"
                label={t("sch.tech")}
                items={[none, ...items]}
                value={f.techIds.length === 1 ? f.techIds[0] : f.techIds.length === 0 ? NONE : null}
                onChange={(k) => { f.setTechIds(k === NONE ? [] : [k]); close(); }}
              />
              <NextRow testID="vf-tech-several" title={t("p3594.many")} icon="users" onPress={() => setMany(true)} />
            </>
          )}
        </View>
      </Sheet>
    </View>
  );
}

/** the fields, top to bottom («когда → кто», #3594 review п.1): all day → date | start → length → people → note */
export function VisitFormFields({ f, noteLabel = true }: { f: ReturnType<typeof useVisitForm>; noteLabel?: boolean }) {
  const { db, role } = useStore();
  const planner = canPlan([role]);
  const { t, tn, time, duration, dayOf, lang } = useI18n();
  const techs = db.members.filter((m) => m.roles.includes("tech") && !m.pending);
  const range = (v: Visit) => visitWhen(v, time, t("plan5.allDay"));
  const nameOf = (id: ID) => techs.find((m) => m.id === id)?.name ?? "";
  // «Alex Petrov занят 9:00 AM – 10:30 AM»: who of the chosen people the visits belong to
  const whoBusy = (vs: Visit[], among: ID[]) => {
    const who = among.filter((id) => vs.some((v) => assigneesOf(v).includes(id))).map(nameOf).filter(Boolean).join(", ");
    return t("p3594.busyWho", { who, ranges: vs.map(range).join(", ") });
  };
  // the load at the chosen day AND time (an overlap warns, it does not forbid — spec 03 §7.1 п.7)
  const sub = (id: ID) => {
    const clash = f.allDay ? [] : overlaps(db, id, f.value.start, f.duration, f.exceptId);
    if (clash.length) return t("p3594.overlap", { ranges: clash.map(range).join(", ") });
    const vs = dayVisits(db, id, f.day, f.exceptId);
    return vs.length ? tn("vf.load", vs.length, { ranges: vs.map(range).join(", ") }) : t("vf.free");
  };
  const busyWarn = f.warnings.find((w) => w.key === "busy");
  const clashNote = busyWarn && busyWarn.key === "busy" ? whoBusy(busyWarn.visits, f.techIds) : null;
  // «Начало»: ONE list in time order — every start of the working day that fits the length; the busy ones say who and when;
  // outside the hours — only through «Другое время…»
  const fits = dayGrid(f.hours).filter((m) => m + f.duration <= f.hours.dayEndMin);
  const starts = fits.includes(f.startMin) ? fits : [...fits, f.startMin].sort((x, y) => x - y);
  const busyAt = (m: number) => {
    const clash = overlaps(db, f.techIds, atMinute(f.day, m), f.duration, f.exceptId);
    if (!clash.length) return undefined;
    const who = f.techIds.filter((id) => clash.some((v) => assigneesOf(v).includes(id))).map(nameOf).join(", ");
    return t("p3594.busyAt", { who, ranges: clash.map(range).join(", ") });
  };
  const end = new Date(new Date(f.value.start).getTime() + f.duration * 60_000).toISOString();
  const tz = companyTz(db.company);
  const sch = scheduleSettingsOf(db.company);
  const bh = businessHoursOf(db.company);
  // no free time this day for the chosen people: the warning, then one action row «Взять …» (review 2 п.4)
  const nearest = !f.allDay && (f.techIds.length || f.hours.off) && !f.slots.length
    ? nearestWindows(db, f.techIds, addDays(f.day, 1), f.duration, { hoursOf: (d) => formHours(bh, sch.stepMin, d), exceptId: f.exceptId, max: 1 })[0]
    : undefined;
  const whoFull = f.techIds.map(nameOf).filter(Boolean).join(", ");
  const win = arrivalWindow(f.value.start, sch);
  const until = win && win.to !== end
    ? t("p3594.untilWindow", { time: companyTime(end, tz), from: companyTime(win.from, tz), to: companyTime(win.to, tz) })
    : t("p3594.until", { time: companyTime(end, tz) });
  const other = f.warnings.filter((w) => w.key !== "busy");
  const [startSheet, setStartSheet] = useState(false);
  // the grey pieces of the strip: the chosen people's visits that day, in minutes of the day
  const busyPieces = f.techIds.flatMap((id) => dayVisits(db, id, f.day, f.exceptId).filter((v) => !v.allDay).map((v) => {
    const from = minuteIn(v.start);
    return { from, to: from + (v.durationMin || 0), who: nameOf(id) };
  }));
  const span = `${companyTime(f.value.start, tz)} – ${companyTime(end, tz)}`;
  const summary = win && win.to !== end ? t("p3594.spanWindow", { span, from: companyTime(win.from, tz), to: companyTime(win.to, tz) }) : span;
  // «10:30» over the block; «8 AM · 10 · 12 PM · 2 · 4 · 6 PM» under the strip
  const slotTime = (m: number, form?: "hour" | "bare") => {
    const full = time(atMinute(f.day, m));
    if (form === "bare") return full.replace(/\s?[AP]M$/i, "");
    if (form === "hour") {
      const h = Math.floor(m / 60) % 12 || 12;
      return m === f.hours.dayStartMin || m === f.hours.dayEndMin || m === 12 * 60 ? `${h} ${m < 12 * 60 ? "AM" : "PM"}` : String(h);
    }
    return full;
  };
  return (
    <View style={{ gap: space[3] }}>
      {f.allowAllDay ? (
        // «Весь день» over the fields it switches (as All-day in iOS Calendar)
        <ToggleRow testID="vf-all-day" label={t("plan5.allDay")} value={f.allDay} onChange={(on) => f.setAllDay(on)} />
      ) : null}
      {/* «Дата» alone, the label over it (§9б.2); «Завтра, 3 дек.» */}
      <DateField
        testID="vf-date"
        label={t("sch.date")}
        labelAbove
        value={f.day}
        // the chosen hour stays on another day (#3594 review п.4)
        onChange={(k) => { if (k && k !== f.day) f.setDayOffset(dayOffsetOf(k)); }}
      />
      {/* «дата → мастер → время» (DS §9 вводная; crm round 3): the strip shows the busy time of the people chosen above it */}
      {planner ? <VisitPeopleField f={f} techs={techs} sub={sub} clashNote={clashNote} /> : <T v="body" tone="mut">{t("vf.dispatcherAssigns")}</T>}
      {f.allDay ? null : (
        // #3594 round 3 (#3658/#3659): ONE block «Время» — S14 DaySlotPicker of «Встраивание» (here a draft): the small length
        // capsule, the strip of the working day with the busy pieces and the visit's block; the warnings right under the strip
        <View style={{ gap: space[2] }}>
          <DaySlotPickerDraft
            testID="vf-slot"
            label={t("p3594.time")}
            busyWord={t("p3594.busyWord")}
            offWord={t("schs.dayOff")}
            off={!!f.hours.off}
            hours={f.hours}
            startMin={f.startMin}
            duration={f.duration}
            busy={busyPieces}
            durations={[...durationChoices(f.duration).map((m) => ({ key: m as number | "other", label: duration(m) })), { key: "other" as const, label: t("p3594.otherDur") }]}
            durationLabel={duration(f.duration)}
            timeLabel={slotTime}
            busyTip={(b) => t("p3594.busyWho", { who: b.who, ranges: `${slotTime(b.from)} – ${slotTime(b.to)}` })}
            onStart={(m) => f.setMinute(m)}
            onDuration={f.setDuration}
            onTimePress={() => setStartSheet(true)}
            legend={f.techIds.length > 1 && busyPieces.length ? <T v="caption" tone="mut">{t("p3594.legend", { ranges: busyPieces.map((b) => `${slotTime(b.from)} – ${slotTime(b.to)} · ${b.who}`).join(", ") })}</T> : undefined}
            hint={t("p3594.hint")}
          />
          {/* what the client is told — one line, only when it differs from the visit's time */}
          {win && win.to !== end ? <T v="caption" tone="mut">{t("p3594.clientWindow", { from: companyTime(win.from, tz), to: companyTime(win.to, tz) })}</T> : null}
          {clashNote ? <StatusNote tone="warn">{clashNote}</StatusNote> : null}
          {/* a day off says so on the strip itself; a working day with nothing free — the warning */}
          {f.hours.off ? <View testID="vf-day-off"><T v="caption" tone="mut">{t("p3594.dayOffLine", { day: weekdayOf(f.day, lang) })}</T></View> : null}
          {nearest && !f.hours.off ? <StatusNote tone="warn">{t("p3594.noneFor", { who: whoFull, day: dayOf(f.day) })}</StatusNote> : null}
          {!nearest ? other.map((w) => <StatusNote key={w.key} tone="warn">{t(`vf.warn.${w.key}` as DictKey)}</StatusNote>) : null}
          {nearest ? (
            <NextRow
              testID="vf-nearest"
              title={t("p3594.take", { when: `${dayOf(nearest.day)}, ${time(atMinute(nearest.day, nearest.from))}` })}
              icon="calendar"
              onPress={() => { f.setDayOffset(dayOffsetOf(nearest.day)); f.setMinute(nearest.from); }}
            />
          ) : null}
          {/* the day's list of starts — opened by the time over the block; «Другое время…» — its last row */}
          <Sheet visible={startSheet} onClose={() => setStartSheet(false)} title={t("p3594.startTitle", { day: dayWord(f.day, t, dayOf) })} height="large">
            <View style={{ gap: space[4] }}>
              <ChoiceList<string>
                testID="vf-start-list"
                label={t("sch.start")}
                items={starts.map((m) => ({ key: String(m), title: time(atMinute(f.day, m)), subtitle: busyAt(m) }))}
                value={String(f.startMin)}
                onChange={(k) => { f.setMinute(Number(k)); setStartSheet(false); }}
              />
              <NextRow testID="vf-start-other" title={t("p3594.otherTime")} icon="clock" onPress={() => {}} />
            </View>
          </Sheet>
        </View>
      )}
      {noteLabel ? (
        <Field label={t("lead.book.note")}>
          <TextField type="note" value={f.note} onChangeText={f.setNote} placeholder={t("lead.book.notePh")} />
        </Field>
      ) : null}
      {f.allDay ? <T v="caption" tone="mut">{t("job5.clientDay")}</T> : null}
    </View>
  );
}

/** «Воскресенье» — the weekday of a company day, in the interface language */
const weekdayOf = (d: DayKey, lang: string) => {
  const w = new Intl.DateTimeFormat(lang === "en" ? "en-US" : lang === "es" ? "es-US" : "ru-RU", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/** «Завтра, чт 3 дек.» / «чт 3 дек.» — the sheet's title */
const dayWord = (d: DayKey, t: ReturnType<typeof useI18n>["t"], dayOf: (d: DayKey) => string) => {
  const today = todayKey();
  const w = d === today ? t("common.today") : d === addDays(today, 1) ? t("common.tomorrow") : null;
  return w ? `${w}, ${dayOf(d).replace(",", "")}` : dayOf(d).replace(",", "");
};

/** «Клиент увидит окно 10:00–12:00» / «Клиент увидит время 10:00» — times en-US in the company time zone */
function clientSees(start: string, db: ReturnType<typeof useStore>["db"], t: ReturnType<typeof useI18n>["t"]): string {
  const tz = companyTz(db.company);
  const w = arrivalWindow(start, scheduleSettingsOf(db.company));
  return w ? t("schs.clientWindow", { from: companyTime(w.from, tz), to: companyTime(w.to, tz) }) : t("schs.clientExact", { time: companyTime(start, tz) });
}

/** The head of the form (§7.1 п. 1): the address of the place; for a job — how many visits it has already */
export function VisitFormHead({ propertyId, jobId, exceptId }: { propertyId?: ID; jobId?: ID; exceptId?: ID }) {
  const { db } = useStore();
  const { t } = useI18n();
  const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
  const p = db.properties.find((x) => x.id === (propertyId ?? job?.propertyId));
  if (!p && !job) return null;
  const n = job ? db.visits.filter((v) => v.jobId === job.id && v.id !== exceptId).length : 0;
  return (
    <View style={{ gap: space[1] }}>
      {p ? <T v="body" tone="mut">{[p.address, p.city].filter(Boolean).join(", ")}</T> : null}
      {job && n ? <T v="caption" tone="mut">{t("vf.visitsSoFar", { n })}</T> : null}
    </View>
  );
}

/** «Записать осмотр» / «+ Осмотр» / «Перенести» as one sheet; `onSave` returns the visit id (for «Сообщить клиенту?») */
export function VisitFormSheet({
  visible, onExited, onClose, title, saveLabel, init, onSave, withNote = true,
}: {
  visible: boolean; onExited?: () => void; onClose: () => void; title: string; saveLabel: string;
  init: { durationMin: number; techId?: ID | null; techIds?: ID[]; start?: string; day?: DayKey; exceptId?: ID; propertyId?: ID; jobId?: ID; allDay?: boolean; allowAllDay?: boolean };
  onSave: (v: VisitFormValue) => ID | null; withNote?: boolean;
}) {
  const f = useVisitForm(init);
  const [notifyId, setNotifyId] = useState<ID | null>(null);
  const save = () => {
    if (f.past) return;
    const id = onSave(f.value);
    if (id) setNotifyId(id);
    else onClose();
  };
  return (
    <>
      <Sheet visible={visible && !notifyId} onExited={onExited} onClose={onClose} title={title} dirty={f.dirty} onSave={f.past ? undefined : save}>
        <VisitFormHead propertyId={init.propertyId} jobId={init.jobId} exceptId={init.exceptId} />
        <VisitFormFields f={f} noteLabel={withNote} />
        <Button label={saveLabel} icon="calendar" variant="primary" full disabled={f.past} onPress={save} />
      </Sheet>
      <NotifySheet visitId={notifyId} onClose={() => { setNotifyId(null); onClose(); }} />
    </>
  );
}

/** «Сообщить клиенту?»: a ready text in the CLIENT's language (rule 7). We never send it ourselves: SMS / Email open the
 *  phone's app with the text; the visit is marked notified when a button is pressed. */
export function NotifySheet({ visitId, onClose }: { visitId: ID | null; onClose: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useToast();
  const v = visitId ? db.visits.find((x) => x.id === visitId) : undefined;
  // nothing was saved (e.g. a second booking while one is planned): close quietly
  const missing = !!visitId && !v;
  useEffect(() => {
    if (!missing) return;
    const id = setTimeout(onClose, 0);
    return () => clearTimeout(id);
  }, [missing, onClose]);
  if (!v) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const ctx = visitContext(db, v);
  const lead = v.leadId ? db.leads.find((l) => l.id === v.leadId) : undefined;
  const ct = tFor(docLanguageFor(db, { customerId: ctx.customer?.id, leadId: v.leadId }));
  // the client's time is the company's (en-US, company time zone), with the arrival window if the company gives one (П4a)
  const tz = companyTz(db.company);
  const date = clientDate(v.start, tz);
  const w = arrivalWindow(v.start, scheduleSettingsOf(db.company));
  const at = companyTime(v.start, tz);
  const name = (ctx.customer?.name ?? lead?.name ?? "").split(" ")[0] ?? "";
  const company = db.company?.name ?? "";
  const insp = v.kind === "inspection";
  // «Весь день»: the client gets the date only, no hour (17-job §11.1)
  const text = v.allDay
    ? ct("job5.msg.allDay", { name, company, date })
    : w
    ? ct(insp ? "schs.msg.inspection" : "schs.msg.job", { name, company, date, from: companyTime(w.from, tz), to: companyTime(w.to, tz) })
    : ct(insp ? "vf.msg.inspection" : "vf.msg.job", { name, company, date, time: at });
  // numbers and addresses may come from outside (a web form): only digits and + for SMS; an address that looks like one, encoded
  const sms = smsHref(ctx.customer?.phone ?? lead?.phone, text, Platform.OS);
  const mail = mailtoHref(ctx.customer?.email ?? lead?.email, { subject: company, body: text });
  const done = () => {
    store.markNotified(v.id);
    onClose();
  };
  return (
    <Sheet visible={!!v} onClose={onClose} title={t("vf.notify.title")}>
      <T v="body">{text}</T>
      {/* DS §7.5 (#3065): the channel is a row of one choice (as the iOS share sheet), not a column of buttons; «Не сейчас» — the one quiet button */}
      <View testID="vf-notify-channels">
        {sms ? <ListRow title={t("vf.notify.sms")} left={<Icon name="sms" />} chevron={false} onPress={() => { Linking.openURL(sms).catch(() => {}); done(); }} /> : null}
        {mail ? <ListRow title={t("vf.notify.email")} left={<Icon name="mail" />} chevron={false} onPress={() => { Linking.openURL(mail).catch(() => {}); done(); }} /> : null}
        <ListRow title={t("vf.notify.copy")} left={<Icon name="copy" />} chevron={false} onPress={() => { Clipboard.setStringAsync(text).catch(() => {}); toast.show(t("vf.notify.copied")); done(); }} />
      </View>
      <Button label={t("vf.notify.later")} variant="ghost" full onPress={onClose} />
    </Sheet>
  );
}

/** «Сообщить клиенту об отмене?» (§7.4, §13): the cancelled visit is read from `cancelledVisits`; a ready text in the
 *  CLIENT's language. SMS / Email open the phone's app and write an `sms` / `email` event (spec 20, «Отменить» 5 s,
 *  offline — the queue); «Скопировать» writes nothing (we do not know the channel). A tech never gets here (office only). */
export function CancelNotifySheet({ visitId, onClose }: { visitId: ID | null; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const n = visitId ? cancelNotice(store.db, visitId) : null;
  // the cancel was undone (the visit is back in the Plan) or never happened: close quietly
  const missing = !!visitId && !n;
  useEffect(() => {
    if (!missing) return;
    const id = setTimeout(onClose, 0);
    return () => clearTimeout(id);
  }, [missing, onClose]);
  if (!n) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const sms = smsHref(n.phone, n.text, Platform.OS);
  const mail = mailtoHref(n.email, { subject: store.db.company?.name ?? "", body: n.text });
  const open = (url: string, channel: "sms" | "email") => {
    Linking.openURL(url).catch(() => {});
    const undo = n.subject ? store.logMessage({ ...n.subject, channel, text: n.text }) : undefined;
    toast.show(store.online ? t("visitP2.notify.opened") : t("offline.queued"), undo);
    onClose();
  };
  return (
    <Sheet visible={!!n} onClose={onClose} title={t("visitP2.notify.title")}>
      <T v="body">{n.text}</T>
      {!sms && !mail ? <T v="caption" tone="mut">{t("visitP2.notify.noContact")}</T> : null}
      {/* DS §7.5 (#3065): the channel — rows of one choice, not a column of buttons */}
      <View testID="vc-notify-channels">
        {sms ? <ListRow title={t("vf.notify.sms")} left={<Icon name="sms" />} chevron={false} onPress={() => open(sms, "sms")} /> : null}
        {mail ? <ListRow title={t("vf.notify.email")} left={<Icon name="mail" />} chevron={false} onPress={() => open(mail, "email")} /> : null}
        <ListRow title={t("vf.notify.copy")} left={<Icon name="copy" />} chevron={false} onPress={() => { Clipboard.setStringAsync(n.text).catch(() => {}); toast.show(t("vf.notify.copied")); onClose(); }} />
      </View>
      <Button label={t("vf.notify.later")} variant="ghost" full onPress={onClose} />
    </Sheet>
  );
}

/** «Отменить выезд» (§7.4): a reason (5), a text for "other", what happens next; an ordinary button, «Не отменять» beside it */
export function CancelVisitSheet({ visitId, onClose, onDone }: { visitId: ID | null; onClose: () => void; onDone?: (visitId: ID) => void }) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState<CancelReason>("client_cancelled");
  const [text, setText] = useState("");
  if (!visitId) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const leadBack = leadRollsBack(db, visitId);
  const jobBack = jobRollsBack(db, visitId);
  const ok = reason !== "other" || text.trim().length > 0;
  const cancel = () => {
    if (!ok) return;
    toast.show(t("vc.done"), store.cancelVisit(visitId, reason, text));
    onClose();
    onDone?.(visitId);
  };
  return (
    <Sheet visible={!!visitId} onClose={onClose} title={t("vc.title")} dirty={text.trim().length > 0}>
      {/* the reason — the one question of this sheet: rows, the chosen one with a check on the right (spec 56 §3 row 5) */}
      <OptionRows<CancelReason>
        testID="vc-reason"
        label={t("vc.title")}
        items={CANCEL_REASONS.map((r) => ({ key: r, title: t(`vc.r.${r}` as DictKey) }))}
        value={reason}
        onChange={setReason}
      />
      {reason === "other" ? <TextField type="note" value={text} onChangeText={setText} placeholder={t("vc.otherPh")} /> : null}
      <Divider />
      {leadBack ? <T v="caption" tone="mut">{t("vc.leadBack")}</T> : null}
      {jobBack ? <T v="caption" tone="mut">{t("vc.jobBack")}</T> : null}
      <RowView style={{ gap: space[2] }}>
        <View style={{ flex: 1 }}>
          <Button label={t("vc.keep")} variant="ghost" full onPress={onClose} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t("vc.title")} variant="secondary" full disabled={!ok} onPress={cancel} />
        </View>
      </RowView>
    </Sheet>
  );
}

/** «Когда и кто» on the visit card, for the office (§7.3): date, time – end, the person; «Перенести» · «Назначить»
 *  (only before the tech is on site); «Клиенту сообщили …» or «Сообщить клиенту». «Отменить выезд» is not here: a dangerous
 *  action never sits beside an ordinary one (K6) — the visit screen keeps it in its «⋯» menu (CancelVisitSheet). */
export function WhenWho({ visitId }: { visitId: ID }) {
  const store = useStore();
  const { db } = store;
  const { t, day, time } = useI18n();
  const toast = useToast();
  const [sheet, setSheet] = useState<"move" | "notify" | "assign" | null>(null);
  const moveHeld = useHeldSheet(sheet === "move" ? true : null); // the sheet goes out before it is unmounted (#1163)
  const v = db.visits.find((x) => x.id === visitId);
  if (!v) return null;
  const people = assigneesOf(v);
  const who = people.length ? people.map((id) => memberName(db, id, t) ?? "").filter(Boolean).join(", ") : t("vf.dispatcherAssigns");
  const open = canReschedule(v);
  return (
    <Card>
      {/* the actions are icons in the card's header (founder 21.11, #2350: «Сообщить клиенту, Перенести, Назначить… их слишком
          много… растягиваются»): send · calendar · user, their words for the screen reader and the hover hint */}
      <RowView style={{ justifyContent: "space-between", alignItems: "center" }}>
        <T v="heading" style={{ flex: 1 }}>{t("vw.title")}</T>
        <RowView gap={space[1]}>
          {v.customerNotifiedAt ? null : <IconButton icon="send" label={t("vw.notify")} testID="vw-notify" onPress={() => setSheet("notify")} />}
          {open ? <IconButton icon="calendar" label={t("vw.reschedule")} testID="vw-reschedule" onPress={() => setSheet("move")} /> : null}
          {open ? <IconButton icon="user" label={t("plan.assign")} testID="vw-assign" onPress={() => setSheet("assign")} /> : null}
        </RowView>
      </RowView>
      <T v="body" tabular>{`${day(v.start)} · ${visitWhen(v, time, t("plan5.allDay"))} · ${who}`}</T>
      {v.customerNotifiedAt ? <T v="caption" tone="mut">{t("vw.notified", { date: day(v.customerNotifiedAt) })}</T> : null}
      {moveHeld.value ? (
        <VisitFormSheet
          key={moveHeld.opening}
          visible={moveHeld.visible}
          onExited={moveHeld.onExited}
          onClose={() => setSheet(null)}
          title={t("vw.reschedule")}
          saveLabel={t("vw.reschedule")}
          withNote={false}
          init={{ durationMin: v.durationMin, techIds: people, start: v.start, exceptId: v.id, propertyId: visitPropertyId(db, v), jobId: v.jobId, allDay: v.allDay, allowAllDay: !!v.jobId && v.kind !== "inspection" }}
          onSave={(f) => {
            const undoMove = store.rescheduleVisit(v.id, f.start, f.durationMin, f.allDay);
            const undoTech = f.assigneeIds.join() !== people.join() ? store.assignVisit(v.id, f.assigneeIds) : NO_UNDO;
            toast.show(f.allDay ? t("job5.allDaySaved", { date: day(f.start) }) : t("vf.rescheduled", { date: day(f.start), time: time(f.start) }), store.undoTogether([undoMove, undoTech]));
            // the client was told the old time: offer to tell the new one (§5.2)
            return v.customerNotifiedAt ? v.id : null;
          }}
        />
      ) : null}
      <NotifySheet visitId={sheet === "notify" ? v.id : null} onClose={() => setSheet(null)} />
      <AssignSheet visitId={sheet === "assign" ? v.id : null} onClose={() => setSheet(null)} />
    </Card>
  );
}
