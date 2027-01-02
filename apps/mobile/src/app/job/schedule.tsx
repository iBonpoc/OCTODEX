import { View } from "react-native";
import { useHelp } from "@/features/help/useHelp";
import { scheduleSettingsOf } from "@/features/scheduleSettings";
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { haptics } from "@/ui/haptics";
import { useStore } from "@/data/store";
import { jobSumText } from "@/features/foreignDeal";
import { useI18n } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { NotifySheet, useVisitForm, VisitFormFields } from "@/features/VisitForm";
import { Button } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Card, Empty, Screen } from "@/ui/surfaces";
import { jobServable } from "@/features/jobs";
import { useLeaveGuard } from "@/ui/templates";

/**
 * The client signed → the job waits for a date (S9). The same visit form as an inspection (docs/specs/03 §7.1):
 * day → person with the day's load → free slots → length → note; then «Сообщить клиенту?».
 * Only then a visit appears in the plan (founder decision 04.11: no automatic "tomorrow 9:00").
 */
export default function ScheduleJob() {
  // `day`: the Plan's «＋» of a free day → «Ждут даты» → this form opens on that day (its own first free time)
  const { jobId, day: onDay } = useLocalSearchParams<{ jobId: string; day?: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day, time } = useI18n();
  const help = useHelp("jobSchedule");
  const toast = useToast();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const [notifyId, setNotifyId] = useState<string | null>(null);
  // #5092: the visit just booked does not count as busy — the form behind «Сообщить клиенту?» keeps its time
  const f = useVisitForm({ exceptId: notifyId ?? undefined, durationMin: scheduleSettingsOf(db.company).jobMin, allowAllDay: true, day: onDay && /^\d{4}-\d{2}-\d{2}$/.test(onDay) ? onDay : undefined });

  /** booked: nothing of the form is lost by leaving any more (#5671) */
  const [booked, setBooked] = useState(false);
  const job = db.jobs.find((j) => j.id === jobId);
  const property = db.properties.find((p) => p.id === job?.propertyId);
  const customer = db.customers.find((c) => c.id === property?.customerId);
  // #5671 (rule 5): «назад» over a changed day, person, time or note asks first
  const open = !!job && job.status !== "done" && jobServable(db, job);
  const guard = useLeaveGuard({ dirty: open && !booked && f.dirty, back, save: f.past ? undefined : () => save() });
  if (!job) {
    return (
      <Screen title={t("sch.title")} back={back}>
        <Empty icon="calendar" title={t("clients.empty")} />
      </Screen>
    );
  }
  // a closed job takes no new visit: the server keeps it «completed» and the visit would hang open (17-job §4)
  if (job.status === "done") {
    return (
      <Screen title={t("sch.title")} back={back}>
        <Empty icon="check" title={t("job3.done.closed")} hint={t("job3.done.noVisit")} />
      </Screen>
    );
  }
  // «Не обслуживаем» (17-job §11.1): no new visit — the server refuses it too (t44_no_service_guard, db T44)
  if (!jobServable(db, job)) {
    return (
      <Screen title={t("sch.title")} back={back}>
        <Empty icon="close" title={t("client.st.doNotService")} hint={t("job5.noService")} />
      </Screen>
    );
  }
  const already = db.visits.filter((v) => v.jobId === job.id);

  const save = () => {
    if (f.past) return;
    haptics.success();
    setBooked(true);
    const visitId = uid();
    const undo = store.scheduleJob(job.id, { ...f.value, visitId });
    toast.show(store.online ? (f.value.allDay ? t("job5.allDaySaved", { date: day(f.value.start) }) : t("sch.saved", { date: day(f.value.start), time: time(f.value.start) })) : t("offline.queued"), undo);
    setNotifyId(visitId);
  };

  return (
    <>
    <Screen form title={t("sch.title")} help={help} back={guard.back} subtitle={[customer?.name, property?.address].filter(Boolean).join(" · ")}>
      <Card>
        <T v="heading">{job.title}</T>
        <T v="title" tabular>
          {jobSumText(db, job, money)}
        </T>
        {already.length ? (
          <T v="caption" tone="mut">
            {t("sch.already", { n: already.length })}
          </T>
        ) : null}
      </Card>
      <VisitFormFields f={f} />
      <View testID="sch-save">
        <Button label={t("sch.save")} icon="calendar" variant="primary" full disabled={f.past} onPress={save} />
      </View>
      <NotifySheet visitId={notifyId} onClose={() => { setNotifyId(null); back(); }} />
    </Screen>
    {guard.sheet}
    </>
  );
}
