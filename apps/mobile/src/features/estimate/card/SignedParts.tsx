/** What stands on a signed or declined estimate: who signed, the visits, the client's copy, the reason. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { canPlan, visitWhen } from "@/features/schedule";
import { type ComponentProps } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useRowWords } from "@/features/client/ClientSections";
import { visitRow } from "@/features/recordRows";
import { isOpenVisit } from "@/features/schedule";
import { ActionRow } from "@/ui/multiValueField";
import { Icon } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { space, size } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { SignedCopy } from "@/features/SignedCopy";
import { offersEstimateCopy } from "@/features/signedCopyRule";
import { estimateLanguage } from "@/data/people";
import { Button, StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ClientDocSheet } from "@/features/estimate/sign/ClientDocSheet";

/** #5105 (est2): who signed, then the job's visits as the detailed rows of every list and «Ещё один выезд» */
export function SignedVisits({ e, jobId }: { e: Estimate; jobId?: string }) {
  const { t, day } = useI18n();
  const words = useRowWords();
  const { db, role } = useStore();
  const { c } = useTheme();
  const planner = canPlan([role]);
  const visits = jobId ? db.visits.filter((v) => v.jobId === jobId).sort((x, y) => x.start.localeCompare(y.start)) : [];
  const a = e.approval!;
  return (
    <>
      <View testID="est-signed">
      <Card>
        <RowView style={{ gap: space[2] }}>
          <Icon name="signature" s={size.iconSm} color={c.status.ok.text} />
          <T v="body" w="semibold" tone="ok" style={{ flex: 1 }}>
            {t("c5105.signedOn", { when: day(a.at), name: a.signerName })}
          </T>
        </RowView>
        {e.countersign ? (
          <T v="caption" tone="mut">
            {t("c5105.byCompany")}: <T v="caption" tone="ink">{e.countersign.signerName}</T>
          </T>
        ) : null}
        <EstimateCopy e={e} />
        {jobId && visits.length === 0 ? (
          <>
            <StatusChip status="warn" label={t("st.toSchedule")} />
            <T v="caption" tone="mut">
              {t("ue.toSchedule")}
            </T>
          </>
        ) : null}
      </Card>
      </View>
      {jobId && visits.length ? (
        <>
          <SectionTitle title={t(visits.some((v) => isOpenVisit(v)) ? "c5105.visitsPlanned" : "tab.visits")} />
          <ListGroup separate testID="est-visits">
            {visits.map((v) => (
              <GroupRow key={v.id} testID={`est-visit-${v.id}`} {...visitRow(db, v, words)} onPress={() => router.push(`/visit/${v.id}`)} />
            ))}
          </ListGroup>
          {planner ? (
            <ListGroup>
              <ActionRow testID="est-visit-another" label={t("sch.another")} icon="plus" tone="acc" inGroup onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} />
            </ListGroup>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** #5330: the client's copy of the estimate they signed, by the signature */
export function EstimateCopy({ e, main }: { e: Estimate; main?: ComponentProps<typeof SignedCopy>["main"] }) {
  const { db, role } = useStore();
  return offersEstimateCopy(db, role, e) ? <SignedCopy main={main} doc={{ kind: "estimate", id: e.id }} customerId={e.customerId} lang={estimateLanguage(db, e)} /> : null;
}

/** `noPlan` — the screen's main step is «Запланировать работу» already (the estimate's screen): the card does not repeat it */
export function ApprovedCard({ e, jobId, noPlan }: { e: Estimate; jobId?: string; noPlan?: boolean }) {
  const { t, day, time } = useI18n();
  const { db, role } = useStore();
  // #2016: «Запланировать» opens a screen of the planners only — the others see where the job stands, not the button
  const planner = canPlan([role]);
  const visits = jobId ? db.visits.filter((v) => v.jobId === jobId).sort((x, y) => x.start.localeCompare(y.start)) : [];
  const a = e.approval!;
  const doc = e.doc!;
  return (
    <>
      <Card status="ok">
        <StatusChip status="ok" label={t("portal.approved")} />
        <T v="body">{t("ue.approvedBy", { name: a.signerName, date: day(a.at) })}</T>
        {e.countersign ? <T v="body">{t("est.countersign.by", { name: e.countersign.signerName, date: day(e.countersign.at) })}</T> : null}
        <EstimateCopy e={e} />
        {jobId && visits.length === 0 ? (
          <>
            <StatusChip status="warn" label={t("st.toSchedule")} />
            <T v="caption" tone="mut">
              {t("ue.toSchedule")}
            </T>
            {/* v2 «одна жёлтая на экран»: beside the deposit card (its «Взять задаток» is the step first) the plan is the dark one */}
            {planner && !noPlan ? <Button label={t("sch.title")} icon="calendar" variant="secondary" onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} /> : null}
          </>
        ) : null}
        {visits.map((v) => (
          <T key={v.id} v="body" tabular>
            {t("ue.scheduledOn", { date: day(v.start), time: visitWhen(v, time, t("plan5.allDay"), false) })}
          </T>
        ))}
        {jobId && visits.length && planner ? (
          <Button label={t("sch.another")} icon="plus" variant="ghost" size="sm" onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} />
        ) : null}
      </Card>
      <ClientDocSheet e={e} optionId={a.optionId} addonIds={a.addonIds} />
    </>
  );
}

/** E2b: the company declined after the client signed; the reason is for the team only. */
export function DeclinedCard({ e }: { e: Estimate }) {
  const { t } = useI18n();
  return (
    <Card status="bad">
      <StatusChip status="bad" label={e.declinedText ? t("est.declined.title") : t("st.declined")} />
      {e.declinedText ? (
        <T v="body" tone="mut">
          {t("est.declined.reason", { text: e.declinedText })}
        </T>
      ) : null}
    </Card>
  );
}
