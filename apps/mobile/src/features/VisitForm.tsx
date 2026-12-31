import { useTheme } from "@/theme/ThemeProvider";
/**
 * The visit form (docs/specs/03-visit-and-plan.md §7.1, wave П2): one form for «Записать осмотр», «Запланировать
 * работу», «Перенести»; «Сообщить клиенту?» after saving; «Отменить выезд» (§7.4). Rules — features/schedule.ts.
 * Menus in sheets are rows (rule 12); one accent: the save button.
 */
import { useHeldSheet } from "@/ui/heldSheet";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { space , radius } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { docLanguageFor } from "@/data/people";
import { visitContext, visitPropertyId } from "@/data/selectors";
import type { CancelReason, ID, Visit } from "@/data/types";
import { CANCEL_REASONS } from "@/data/types";
import { tFor } from "@/i18n/translate";
import { CaptionField as Field } from "@/features/fields";
import { useI18n, type DictKey } from "@/i18n";
import { assigneesOf, atMinute, canPlan, visitWhen, wholeDay, canReschedule, dayVisits, formHours, formWarnings, freeSlots, jobRollsBack, leadRollsBack, SCHEDULE_DEFAULTS } from "@/features/schedule";
import { nearestWindows } from "@/features/visitWindows";
import { startItems } from "@/features/visitStartRule";
import { arrivalWindow, businessHoursOf, clientDate, companyTime, companyTz, scheduleSettingsOf } from "@/features/scheduleSettings";
import { AssignSheet } from "@/features/sheets";
import { dayOffsetOf } from "@/features/DatePick";
import { DateField } from "@/ui/dateField";
import { SelectField } from "@/ui/selectField";
import { addDays, isoDayKey, todayKey, type DayKey } from "@/features/calendar";
import { formDayOffset } from "@/features/planFeed";
import { minuteIn } from "@/features/zone";
import { Button, ChoiceChips, IconButton, Stepper, labelInside, TextField } from "@/ui/controls";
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

/** a day of the company, `offset` days after its today (the form works on the company's calendar, П4b) */
const dayAt = (offset: number) => addDays(todayKey(), offset);

/** a labelled block that keeps its own height (Labeled grows with flex: 1 and collapses inside a wide screen) */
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
    value, day, hours, dayOffset, setDayOffset, duration, setDuration, techId, techIds, setTechId, toggleTech, note, setNote, slots, startMin,
    // #3780 п.4: «Начало» — every step of the day with what it is (free / busy / outside hours)
    startItems: startItems(db, { techId: techIds, day, durationMin: len, exceptId: init.exceptId }, startMin, { hours, from: SCHEDULE_DEFAULTS.earliestMin, to: SCHEDULE_DEFAULTS.latestMin }),
    setMinute, warnings, past: warnings.some((w) => w.key === "past"), exceptId: init.exceptId,
    allDay, setAllDay, allowAllDay: !!init.allowAllDay,
    dirty: dayOffset !== initDay || duration !== initDur || techIds.join() !== initTechs.join() || note.trim().length > 0 || (minute !== null && !initStart) || allDay !== (!!init.allDay && !!init.allowAllDay),
  };
}

/** the fields, top to bottom as in §7.1: date → person (with the day's load) → time (free slots) → length → note → warnings → summary */
import { AddRow, LOOK, RowCard } from "@/ui/formLook";

export function VisitFormFields({ f, noteLabel = true }: { f: ReturnType<typeof useVisitForm>; noteLabel?: boolean }) {
  const { db, role } = useStore();
  const planner = canPlan([role]);
  const { t, tn, day, time } = useI18n();
  const techs = db.members.filter((m) => m.roles.includes("tech") && !m.pending);
  const range = (v: Visit) => visitWhen(v, time, t("plan5.allDay"));
  const load = (id: ID) => {
    const vs = dayVisits(db, id, f.day, f.exceptId);
    return vs.length ? tn("vf.load", vs.length, { ranges: vs.map(range).join(", ") }) : t("vf.free");
  };
  return (
    <View style={{ gap: space[3] }}>
      {LOOK === "A" ? <ProtoVisitRows f={f} planner={planner} techs={techs} load={load} noteLabel={noteLabel} /> : (<>
      {/* the day — one row, the calendar opens under it (DS А7, spec 56 §3: «день в форме — DateField»); the company's days */}
      <DateField
        testID="vf-date"
        label={t("sch.date")}
        value={f.day}
        // the quick choices are the free windows below (#2208) — one row of quick choices, not two
        quick={false}
        // the same day again keeps the chosen time; another day takes its own first free one
        onChange={(k) => { if (k && k !== f.day) { f.setDayOffset(dayOffsetOf(k)); f.setMinute(null); } }}
      />
      {/* #2208 «ближайшие свободные окна»: the chosen people's nearest free windows (freeSlots — the one busy rule), one row of chips
          that scrolls sideways; a tap takes the window's day and its first start. «Перенести» had quick dates here — one row, not two */}
      {f.allDay ? null : <FreeWindows f={f} />}
      <Field label={t("sch.tech")}>
        {/* sales books, the office assigns (the server refuses sales: public.assign_visit) */}
        {!planner ? <T v="body" tone="mut">{t("vf.dispatcherAssigns")}</T> : <T v="caption" tone="mut">{t("vf.techsHint")}</T>}
        {/* several people — rows with a check, the day's load under each (spec 56 §3 row 7); none chosen — the dispatcher assigns */}
        {planner ? (
          <OptionRows<string>
            multiple
            testID="vf-tech"
            label={t("sch.tech")}
            items={techs.map((m) => ({ key: m.id, title: m.name, subtitle: load(m.id) }))}
            value={f.techIds}
            onChange={(ids) => {
              const added = ids.find((id) => !f.techIds.includes(id));
              const removed = f.techIds.find((id) => !ids.includes(id));
              const id = added ?? removed;
              if (id) f.toggleTech(id);
              f.setMinute(null);
            }}
          />
        ) : null}
        {/* #3245 (founder 01.12 «можно сохранить без мастера… обдумай»): saving with nobody is allowed (Jobber, Housecall Pro: «Unassigned»),
            but the form says where the visit goes — the card «Без мастера» of «Требует внимания» */}
        {planner && f.techIds.length === 0 ? <View testID="vf-tech-none"><T v="caption" tone="mut">{t("v3245.noTech")}</T></View> : null}
      </Field>
      {f.allowAllDay ? (
        // on / off — a row with a switch (spec 56 §3 row 2: «Весь день»)
        <ToggleRow testID="vf-all-day" label={t("plan5.allDay")} value={f.allDay} onChange={(on) => f.setAllDay(on)} />
      ) : null}
      {f.allDay ? null : (<>
      {/* #3780 п.4 (DS А8 «Время», З19): «Начало» — ОДНО поле, без «− время +»: один список по времени, у строки — свободно / занято / нерабочее */}
      <View style={{ gap: space[1] }}>
        <SelectField<string>
          testID="vf-start"
          label={t("sch.start")}
          value={String(f.startMin)}
          items={f.startItems.map((s) => ({
            key: String(s.minute),
            label: time(atMinute(f.day, s.minute)),
            subtitle: s.state === "busy" ? t("vf.startBusy", { ranges: (s.busy ?? []).map(range).join(", ") }) : t(s.state === "free" ? "vf.startFree" : "vf.startOff"),
          }))}
          onChange={(k) => f.setMinute(Number(k))}
        />
        {f.slots.length ? null : <T v="caption" tone="mut">{t("vf.startNoFree")}</T>}
      </View>
      <Stepper label={t("sch.duration")} unit={t("sch.min")} value={f.duration} step={SCHEDULE_DEFAULTS.durationStepMin} min={SCHEDULE_DEFAULTS.durationStepMin} max={SCHEDULE_DEFAULTS.maxDurationMin} onChange={f.setDuration} />
      </>)}
      {noteLabel ? (
        <Field label={t("lead.book.note")}>
          <TextField type="note" value={f.note} onChangeText={f.setNote} placeholder={t("lead.book.notePh")} />
        </Field>
      ) : null}
      </>)}
      {f.warnings.map((w) => (
        <StatusNote key={w.key} tone="warn">
          {w.key === "busy" ? t("vf.warn.busy", { ranges: w.visits.map(range).join(", ") }) : t(`vf.warn.${w.key}` as DictKey)}
        </StatusNote>
      ))}
      {LOOK ? null : <VisitSummary f={f} />}
    </View>
  );
}

/** итог и что увидит клиент (прототип #5562: стоит над кнопкой целиком) */
function VisitSummary({ f }: { f: ReturnType<typeof useVisitForm> }) {
  const { db } = useStore();
  const { t, day } = useI18n();
  const techs = db.members.filter((m) => m.roles.includes("tech") && !m.pending);
  return (
    <View style={{ gap: space[1] }}>
      <T v="body" tone="mut">
        {f.allDay ? t("job5.allDaySummary", { date: day(f.value.start), who: f.techIds.length ? f.techIds.map((id) => techs.find((m) => m.id === id)?.name ?? "").filter(Boolean).join(", ") : t("vf.dispatcherAssigns") }) : t("vf.summary", {
          date: day(f.value.start),
          // the company's clock, as the client's line below (П4a)
          from: companyTime(f.value.start, companyTz(db.company)),
          to: companyTime(new Date(new Date(f.value.start).getTime() + f.duration * 60_000).toISOString(), companyTz(db.company)),
          who: f.techIds.length ? f.techIds.map((id) => techs.find((m) => m.id === id)?.name ?? "").filter(Boolean).join(", ") : t("vf.dispatcherAssigns"),
        })}
      </T>
      {/* what the client is told (§7.1 п. 8): the window from the start, company time zone (П4a) */}
      <T v="caption" tone="mut">{f.allDay ? t("job5.clientDay") : clientSees(f.value.start, db, t)}</T>
    </View>
  );
}

/** прототип #5562, вид A: дата, начало и длительность — строки одной карточки; мастера — второй; заметка — строкой */
function ProtoVisitRows({ f, planner, techs, load, noteLabel }: { f: ReturnType<typeof useVisitForm>; planner: boolean; techs: { id: ID; name: string }[]; load: (id: ID) => string; noteLabel: boolean }) {
  const { t, time } = useI18n();
  const { c } = useTheme();
  const [note, setNote] = useState(!!f.note);
  return (
    <View style={{ gap: space[4] }}>
      <RowCard>
        <DateField testID="vf-date" label={t("sch.date")} value={f.day} quick={false} onChange={(k) => { if (k && k !== f.day) { f.setDayOffset(dayOffsetOf(k)); f.setMinute(null); } }} />
        {f.allDay ? null : <SelectField<string> testID="vf-start" label={t("sch.start")} value={String(f.startMin)} items={f.startItems.map((s) => ({ key: String(s.minute), label: time(atMinute(f.day, s.minute)) }))} onChange={(k) => f.setMinute(Number(k))} />}
        {f.allDay ? null : <Stepper label={t("sch.duration")} unit={t("sch.min")} value={f.duration} step={SCHEDULE_DEFAULTS.durationStepMin} min={SCHEDULE_DEFAULTS.durationStepMin} max={SCHEDULE_DEFAULTS.maxDurationMin} onChange={f.setDuration} />}
      </RowCard>
      {f.allDay ? null : <FreeWindows f={f} />}
      {f.allowAllDay ? <ToggleRow testID="vf-all-day" label={t("plan5.allDay")} value={f.allDay} onChange={(on) => f.setAllDay(on)} /> : null}
      {planner ? (
        <View style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("sch.tech")} · {t("vf.techsHint")}</T>
          <View style={{ backgroundColor: c.in, borderRadius: radius.field, paddingHorizontal: space[3] }}>
          <OptionRows<string> multiple testID="vf-tech" label={t("sch.tech")} items={techs.map((m) => ({ key: m.id, title: m.name, subtitle: load(m.id) }))} value={f.techIds}
            onChange={(ids) => { const id = ids.find((x) => !f.techIds.includes(x)) ?? f.techIds.find((x) => !ids.includes(x)); if (id) f.toggleTech(id); f.setMinute(null); }} />
          </View>
        </View>
      ) : <T v="body" tone="mut">{t("vf.dispatcherAssigns")}</T>}
      {noteLabel ? (note ? <RowCard><TextField type="note" value={f.note} onChangeText={f.setNote} label={t("lead.book.note")} /></RowCard> : <AddRow testID="vf-note-add" label="Добавить заметку мастеру" onPress={() => setNote(true)} />) : null}
    </View>
  );
}

/** #2208: the nearest free windows from the form's day on (test/visitWindows.test.ts) — chips «Сегодня · 10:00 AM–1:00 PM» */
function FreeWindows({ f }: { f: ReturnType<typeof useVisitForm> }) {
  const { db } = useStore();
  const { t, time, dayOf } = useI18n();
  const sch = scheduleSettingsOf(db.company);
  const bh = businessHoursOf(db.company);
  const from = f.dayOffset > 0 ? f.day : todayKey();
  const list = nearestWindows(db, f.techIds, from, f.duration, { hoursOf: (d) => formHours(bh, sch.stepMin, d), exceptId: f.exceptId, max: 6 });
  if (!list.length) return null;
  const today = todayKey();
  const label = (d: DayKey) => (d === today ? t("plan5.today") : d === addDays(today, 1) ? t("plan5.tomorrow") : dayOf(d));
  const key = (d: DayKey, m: number) => `${d}|${m}`;
  return (
    <Field label={t("w2a.windows")}>
      <ChoiceChips<string>
        layout="strip"
        testID="vf-windows"
        items={list.map((w) => ({ key: key(w.day, w.from), label: `${label(w.day)} · ${time(atMinute(w.day, w.from))}–${time(atMinute(w.day, w.to))}` }))}
        value={key(f.day, f.startMin)}
        onChange={(k) => {
          const w = list.find((x) => key(x.day, x.from) === k);
          if (!w) return;
          f.setDayOffset(dayOffsetOf(w.day));
          f.setMinute(w.from);
        }}
      />
    </Field>
  );
}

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
  visible, onExited, onClose, title, saveLabel, init, onSave, withNote = true, hidden, note,
}: {
  visible: boolean; onExited?: () => void; onClose: () => void; title: string; saveLabel: string;
  init: { durationMin: number; techId?: ID | null; techIds?: ID[]; start?: string; day?: DayKey; exceptId?: ID; propertyId?: ID; jobId?: ID; allDay?: boolean; allowAllDay?: boolean };
  /** null — the form closes; «keep» (after a question of the caller's) — it stays as filled in */
  onSave: (v: VisitFormValue) => ID | null | Promise<ID | null | "keep">; withNote?: boolean;
  /** #4841: the caller's question stands instead of the form for a while: what is filled in is kept */
  hidden?: boolean;
  /** a line under the address: whose the visit will be */
  note?: ReactNode;
}) {
  const f = useVisitForm(init);
  const [notifyId, setNotifyId] = useState<ID | null>(null);
  const save = () => {
    if (f.past) return;
    const done = (id: ID | null) => {
      if (id === "keep") return;
      if (id) setNotifyId(id);
      else onClose();
    };
    const r = onSave(f.value);
    if (r instanceof Promise) void r.then(done);
    else done(r);
  };
  return (
    <>
      <Sheet visible={visible && !notifyId && !hidden} onExited={onExited} onClose={onClose} title={title} dirty={f.dirty} onSave={f.past ? undefined : save} footer={LOOK ? <View style={{ gap: space[2] }}><VisitSummary f={f} /><Button label={saveLabel} variant="primary" size="bar" full disabled={f.past} onPress={save} /></View> : undefined}>
        <VisitFormHead propertyId={init.propertyId} jobId={init.jobId} exceptId={init.exceptId} />
        {note}
        <VisitFormFields f={f} noteLabel={withNote} />
        {LOOK ? null : <Button label={saveLabel} icon="calendar" variant="primary" full disabled={f.past} onPress={save} />}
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
      {reason === "other" ? <TextField type="note" value={text} onChangeText={setText} label={t("vc.otherPh")} placeholder={t("vc.otherPh")} required /> : null}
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
/** `onDone` — one of its sheets has shut (#5105: the visit's «⌄» is a sheet too — it shuts with it, or the «Вернуть» toast lies under it) */
export function WhenWho({ visitId, onDone }: { visitId: ID; onDone?: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t, day, time } = useI18n();
  const toast = useToast();
  const [sheet, setSheet] = useState<"move" | "notify" | "assign" | null>(null);
  const shut = () => {
    setSheet(null);
    onDone?.();
  };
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
          onClose={shut}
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
      <NotifySheet visitId={sheet === "notify" ? v.id : null} onClose={shut} />
      <AssignSheet visitId={sheet === "assign" ? v.id : null} onClose={shut} />
    </Card>
  );
}
