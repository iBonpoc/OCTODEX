// ПРОТОТИП #5562 — не вливать: окно «Новая задача» в видах A и B. Строки зашиты по-русски, в продукте — i18n.
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { addDays, isoDayKey, todayKey, type DayKey } from "@/features/calendar";
import { dayAtHour } from "@/features/lead/bookRules";
import { atMinute, SCHEDULE_DEFAULTS } from "@/features/schedule";
import { getZone } from "@/features/zone";
import { DatePick } from "@/features/DatePick";
import { AddRow, LOOK, RowCard } from "@/ui/formLook";
import { Button, Segmented, Stepper, TextField } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { OptionRows } from "@/ui/optionRow";
import { FieldAnchor, FieldError } from "@/ui/requiredForm";
import { ButtonPair } from "@/ui/pairs";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";

const QUICK = [
  { key: "today", label: "Сегодня", n: 0, h: 17 },
  { key: "tomorrow", label: "Завтра", n: 1, h: 9 },
  { key: "in3", label: "Через 3 дня", n: 3, h: 9 },
  { key: "week", label: "Через неделю", n: 7, h: 9 },
] as const;

export function ProtoTaskForm(p: any) {
  const { day: dayText, time } = useI18n();
  const [page, setPage] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [noteOpen, setNoteOpen] = useState(!!p.description);
  const tz = getZone();
  const dueDay: DayKey | null = p.mode !== "none" ? p.day : p.dueAt ? isoDayKey(p.dueAt, tz) : null;
  const word = !dueDay ? "" : dueDay === todayKey(tz) ? "Сегодня" : dueDay === addDays(todayKey(tz), 1) ? "Завтра" : "";
  const date = dueDay ? dayText(atMinute(dueDay, 12 * 60)) : "";
  const tail = p.mode === "allDay" ? " · весь день" : p.mode === "time" ? ` · ${time(atMinute(p.day, p.startMin)).replace(/ (AM|PM)$/, "")}–${time(atMinute(p.day, p.startMin + p.duration))}` : "";
  const dueTime = p.dueAt ? time(p.dueAt) : "";
  const time0 = p.mode === "time" ? `${time(atMinute(p.day, p.startMin)).replace(/ (AM|PM)$/, "")}–${time(atMinute(p.day, p.startMin + p.duration))}` : p.mode === "allDay" ? "весь день" : dueTime;
  const when = dueDay ? [word || date, time0].filter(Boolean).join(", ") : "Без даты";
  // срок идёт за тем, что видно: со временем — начало, весь день — конец рабочего дня
  const dueFor = (k: DayKey, m: string, min: number) => atMinute(k, m === "time" ? min : m === "allDay" ? 17 * 60 : 9 * 60);
  const oldDue = p.value.startsAt && p.value.dueAt && isoDayKey(p.value.dueAt, tz) !== isoDayKey(p.value.startsAt, tz) ? dayText(p.value.dueAt) : "";
  const pickDay = (k: DayKey, at?: string) => { p.setDay(k); p.setDueAt(p.mode === "none" && at ? at : dueFor(k, p.mode, p.startMin)); };
  const key = p.s ? `${p.draft.subjectType}:${p.draft.subjectId}` : null;
  const places = p.places.map((x: any) => ({ key: `${x.kind}:${x.subjectId}`, label: x.label }));
  const items = key && !places.some((x: any) => x.key === key) ? [{ key, label: p.s.label }, ...places] : places;

  const title = (
    <TextField type="title" headline value={p.title} onChangeText={p.setTitle} label="Что сделать" placeholder="Например: перезвонить" field={p.form.field("title")} testID="task-title" />
  );
  const subject = (
    <FieldAnchor field={p.form.field("subject")} testID="task-subject">
      <SelectField<string>
        testID="task-subject-select"
        icon="users"
        label="К чему"
        required
        value={key}
        items={items}
        list
        onOpen={p.value.subjectId ? () => { if (p.go) { p.onClose(); router.push(p.go); } } : undefined}
        onChange={(k) => { const [kind, id] = k.split(":"); p.setSubject({ subjectType: kind, subjectId: id }); p.form.field("subject").clear(); }}
        error={p.form.errors.subject}
      />
    </FieldAnchor>
  );
  const whenField = <SelectField<string> testID="task-when-row" icon="calendar" label="Когда" value="v" items={[{ key: "v", label: when }]} onOpen={() => setPage(true)} opens="list" onChange={() => {}} />;
  const who = <SelectField<string> testID="task-who" icon="user" label="Кто" value={p.assigneeId ?? null} onChange={(k) => { p.setAssigneeId(k); p.form.field("who").clear(); }} items={p.people.map((m: any) => ({ key: m.id, label: m.name }))} field={p.form.field("who")} />;
  const note = <View testID="task-description"><TextField type="note" rows={1} value={p.description} onChangeText={p.setDescription} label="Описание" /></View>;

  let body: ReactNode;
  if (page)
    body = (
      <View style={{ gap: space[4] }}>
        <OptionRows<string>
          testID="task-when"
          label="Дата"
          value={(QUICK.find((q) => dueDay === addDays(todayKey(tz), q.n))?.key as string) ?? (dueDay ? "other" : "none")}
          onChange={(k) => {
            setCalendar(k === "other");
            if (k === "none") { p.setDueAt(undefined); p.setMode("none"); }
            const q = QUICK.find((x) => x.key === k);
            if (q) pickDay(addDays(todayKey(tz), q.n), dayAtHour(q.n, q.h));
          }}
          items={[...QUICK.map((q) => ({ key: q.key as string, title: q.label })), { key: "other", title: dueDay && !QUICK.some((q) => dueDay === addDays(todayKey(tz), q.n)) ? `Другая дата · ${date}` : "Другая дата…" }, { key: "none", title: "Без даты" }]}
        />
        {oldDue ? <T v="caption" tone="mut">{`Прежний срок был другим: ${oldDue}`}</T> : null}
        {calendar ? <DatePick value={p.day} onPick={(k) => { pickDay(k); setCalendar(false); }} /> : null}
        {dueDay ? (
          <View style={{ gap: space[2] }}>
            <Segmented<"none" | "allDay" | "time"> full equal radio label="Время" testID="task-when-mode" value={p.mode} onChange={(m) => { p.setDay(dueDay); p.setMode(m); p.setDueAt(dueFor(dueDay, m, p.startMin)); }} items={[{ key: "none", label: "Не в Календаре" }, { key: "allDay", label: "Весь день" }, { key: "time", label: "Со временем" }]} />
            <T v="caption" tone="mut">{p.mode === "none" ? `Срок ${dueTime}, только в списке задач` : "Будет видна в Календаре"}</T>
          </View>
        ) : null}
        {dueDay && p.mode === "time" ? (
          <RowCard>
            <SelectField<string> testID="task-start" icon="clock" label="Начало" value={String(p.startMin)} list items={Array.from({ length: 48 }, (_, i) => ({ key: String(i * 30), label: time(atMinute(p.day, i * 30)) }))} onChange={(k) => { p.setStartMin(Number(k)); p.setDueAt(dueFor(p.day, "time", Number(k))); }} />
            <Stepper label="Длительность" unit="мин" value={p.duration} step={15} min={15} max={SCHEDULE_DEFAULTS.maxDurationMin} onChange={p.setDuration} />
          </RowCard>
        ) : null}
      </View>
    );
  else if (LOOK === "A")
    body = (
      <View style={{ gap: space[4] }}>
        {title}
        <RowCard>
          {subject}
          {whenField}
          {who}
          {noteOpen ? note : null}
        </RowCard>
        {noteOpen ? null : <AddRow testID="task-description-add" label="Добавить описание" onPress={() => setNoteOpen(true)} />}
      </View>
    );
  else body = <View style={{ gap: space[3] }}>{title}{subject}{whenField}{who}{note}</View>;

  const footer = page ? (
    <Button testID="task-when-done" label="Готово" size="bar" full onPress={() => setPage(false)} />
  ) : (
    <ButtonPair
      keepRow
      fill
      main={{ label: p.value.id ? "Сохранить" : "Создать задачу", variant: "primary", onPress: p.trySave, testID: "task-save" }}
      second={p.value.id ? { label: p.draft.doneAt ? "Вернуть в работу" : "Выполнено", variant: "secondary", onPress: p.toggleDone, testID: "task-done" } : null}
    />
  );
  return (
    <Sheet visible={p.visible} onExited={p.onExited} onClose={p.onClose} title={page ? "Когда" : p.value.id ? "Задача" : "Новая задача"} onBack={page ? () => setPage(false) : undefined} help={page ? undefined : { body: "Задача — дело с исполнителем: что сделать, к чему оно относится и когда. Со временем или на весь день видна в Календаре." }} dirty={p.dirty} onSave={p.trySave} more={page ? undefined : p.more} footer={footer}>
      {body}
    </Sheet>
  );
}
