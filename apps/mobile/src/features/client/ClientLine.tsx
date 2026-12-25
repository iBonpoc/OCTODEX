/**
 * #3124 В1 (spec 74 §16): the client in the look «Линия работы» — instead of the sections strip, the client's work in rows
 * (rule 12: `ListGroup` / `GroupRow`): «Идут» — the jobs going, each with its current step and «шаг N из M», and an estimate not
 * signed yet with no job of its own («Ждёт подписи»); «Закрытые» — done and cancelled jobs; then «Объекты · N ›» and «Без работы · N ›»
 * (a visit or an invoice with no job) that open in place, and «История» from «⋯». A row opens the job in the same look — «‹» comes back.
 * Only the view: the data are what the client card already reads (useClientFacts); the base does not change.
 */
import { estimateSum } from "@/features/estimate/sumText";
import { NO_MONEY, foreignJob, isForeign } from "@/features/foreignDeal";
import { router, type Href } from "expo-router";
import { View } from "react-native";
import { layout, space } from "@octo/design-tokens";
import { T } from "@/ui/primitives";
import type { Customer, Job, Property } from "@/data/types";
import { useI18n } from "@/i18n";
import { estView } from "@/features/boards";
import { jobStatusView } from "@/features/jobs";
import { jobLineOf, unsignedWithoutJob } from "@/features/job/jobLine";
import { LINE_KIND } from "@/features/job/JobLineView";
import { ClientLog, ClientPlaces, type ClientFacts } from "@/features/client/ClientSections";
import { invoiceTitle } from "@/features/invoiceTitle";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { OBJECT_ICON, OBJECT_WORD, objectTitle } from "@/features/objectRow";

export type ClientLinePanel = null | "places" | "other" | "log";

export function ClientLine({ c, f, panel, onPanel, onRoute }: {
  c: Customer;
  f: ClientFacts;
  /** what is open in place under the rows */
  panel: ClientLinePanel;
  onPanel: (p: ClientLinePanel) => void;
  onRoute: (p: Property) => void;
}) {
  const { t, money, moneyWhole, day } = useI18n();
  const { db, r, office } = f;
  const cancelled = (db.cancelledJobs ?? []).filter((j) => j.customerId === c.id || r.properties.some((p) => p.id === j.propertyId));
  const going = r.jobs.filter((j) => j.status !== "done");
  const closed = [...r.jobs.filter((j) => j.status === "done"), ...cancelled];
  const waiting = office ? unsignedWithoutJob(r.estimates, [...r.jobs, ...cancelled]) : [];
  const otherVisits = f.visits.filter((v) => !v.jobId);
  const otherInvoices = office ? r.invoices.filter((i) => !i.jobId && i.status !== "void") : [];
  const otherN = otherVisits.length + otherInvoices.length;
  const toggle = (p: Exclude<ClientLinePanel, null>) => onPanel(panel === p ? null : p);

  const jobRow = (j: Job, isCancelled: boolean) => {
    const line = jobLineOf(db, j.id, office);
    const at = line.current ? line.steps.indexOf(line.current) + 1 : 0;
    const st = jobStatusView[j.status];
    const sub = isCancelled
      ? t("line.cancelled")
      : line.current
        ? `${t(LINE_KIND[line.current.kind])} · ${t("line.stepOf", { i: at, n: line.steps.length })}`
        : line.steps.length
          ? t("line.allClosed")
          : t("line.noSteps");
    return (
      <GroupRow
        key={j.id}
        testID={`client-line-job-${j.id}`}
        // #4317 (DS §12.18): the kind and the number are the title, the job's name under it
        lead={{ icon: OBJECT_ICON.job }}
        title={objectTitle("job", t(OBJECT_WORD.job), j.number)}
        // the sum in the line, not on the right: a StatusPill and a figure beside a long title squeeze it on 390; the sum first, never under «…»
        subtitle={[office && foreignJob(db, j.id) ? NO_MONEY : office && j.amountCents > 0 ? moneyWhole(j.amountCents) : null, j.title, sub].filter(Boolean).join(" · ")}
        subtitleLines={2}
        status={isCancelled ? { status: "neutral", label: t("line.cancelled") } : { status: st.status, label: t(st.label) }}
        onPress={() => router.push(`/job/${j.id}` as Href)}
        chevron
      />
    );
  };

  return (
    <View testID="client-line" style={{ gap: space[4], maxWidth: layout.formMax }}>
      {office ? (
        <View testID="client-line-money">
          <T v="body" w="semibold">
            {[t("line.paidAll", { paid: money(f.m.paidTotalCents) }), f.m.owesCents > 0 ? t("line.owes", { due: money(f.m.owesCents) }) : t("line.noDebt")].join(" · ")}
          </T>
        </View>
      ) : null}
      <ListGroup title={t("line.going")} count={going.length + waiting.length} testID="client-line-going">
        {going.map((j) => jobRow(j, false))}
        {waiting.map((e) => (
          <GroupRow
            key={e.id}
            testID={`client-line-est-${e.id}`}
            lead={{ icon: OBJECT_ICON.estimate }}
            title={objectTitle("estimate", t(OBJECT_WORD.estimate), e.number)}
            // the sum first, never under «…»
            subtitle={[(isForeign(e) ? NO_MONEY : estimateSum(e, moneyWhole, t)), e.title, e.sentAt ? day(e.sentAt) : null].filter(Boolean).join(" · ")}
            subtitleLines={2}
            status={{ status: estView[e.status].s, label: e.status === "draft" ? t(estView[e.status].l) : t("line.awaitSign"), draft: !!estView[e.status].d }}
            onPress={() => router.push(`/estimate/${e.id}` as Href)}
            chevron
          />
        ))}
      </ListGroup>
      <ListGroup title={t("line.closed")} count={closed.length} testID="client-line-closed">
        {closed.map((j) => jobRow(j, cancelled.includes(j)))}
      </ListGroup>
      <ListGroup testID="client-line-more">
        {r.properties.length ? <GroupRow testID="client-line-places" title={`${t("line.places")} · ${r.properties.length}`} onPress={() => toggle("places")} chevron /> : null}
        {otherN ? <GroupRow testID="client-line-other" title={`${t("line.noJob")} · ${otherN}`} onPress={() => toggle("other")} chevron /> : null}
      </ListGroup>
      {panel === "places" ? <ClientPlaces c={c} f={f} onRoute={onRoute} /> : null}
      {panel === "other" ? (
        <ListGroup title={t("line.noJob")} testID="client-line-other-list">
          {otherVisits.map((v) => (
            <GroupRow key={v.id} testID={`client-line-visit-${v.id}`} lead={{ icon: OBJECT_ICON.visit }} title={objectTitle("visit", t(OBJECT_WORD.visit), day(v.start))} onPress={() => router.push(`/visit/${v.id}` as Href)} chevron />
          ))}
          {otherInvoices.map((i) => (
            <GroupRow key={i.id} testID={`client-line-inv-${i.id}`} lead={{ icon: OBJECT_ICON.invoice }} title={objectTitle("invoice", t(OBJECT_WORD.invoice), i.number)} subtitle={invoiceTitle(i, t)} value={moneyWhole(i.totalCents)} onPress={() => router.push(`/invoice/${i.id}` as Href)} chevron />
          ))}
        </ListGroup>
      ) : null}
      {panel === "log" ? <ClientLog c={c} f={f} /> : null}
    </View>
  );
}
