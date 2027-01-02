/**
 * The client's sections (#5105, one template for the six cards; DS §12.12 «Клиент»): «Обзор» (the upcoming visits, the debt, «Адреса»,
 * tasks, the last talk), «Работы» (each live job with its visits, the closed ones, the leads; the tech — his visits), «Сметы», «Счета»,
 * «История» (notes, tasks, files, the feed by day). The money stands once, in one card over the strip (`ClientSum`); every row of a
 * visit, job, estimate and invoice is the detailed one of features/recordRows.
 * Built from src/ui only (GroupedList / ListGroup / GroupRow, HeadSummary, NumberTrio, Empty, ActionRow).
 * Business rules are only called: money through the engine (clientMoneyOf, contractStatement in nextStep), rights (canSeeGateCode,
 * canSeeClientMoney), statuses (invoiceChip, estView, jobStatusView, leadStatusView), the stores' mutations with «Отменить».
 */
import { leadWordsShort } from "@/features/lead/leadWords";
import { estimateSum } from "@/features/estimate/sumText";
import { NO_MONEY, cashOr, foreignJob, isForeign } from "@/features/foreignDeal";
import { paymentWayName } from "@/features/payments/payWays";
import { canSeeClientLinkOf } from "@/features/estimateSign";
import { propertySub } from "@/features/addressLine";
import { creditIdleDays, creditLeft, creditState } from "@/features/payments/creditNote";
import { useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from "react";
import { Linking, View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { findJob } from "@/data/jobs";
import { peopleOf } from "@/data/people";
import { visitPropertyId } from "@/data/selectors";
import type { Customer, DB, Estimate, Invoice, Job, Person, Property, Visit } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { canSeeClientMoney, canServe, clientHistory, clientMoneyOf, clientOverdueOf, statusOf, type HistoryItem } from "@/features/clients";
import { clientRecords } from "@/features/clientRows";
import { dayOffsetOf, isoDayKey, todayKey } from "@/features/calendar";
import { remindersOf } from "@/features/invoiceRemind";
import { invoiceChip } from "@/features/ContractStatement";
import { VoidInvoiceCards } from "@/features/invoice/VoidInvoice";
import { estView } from "@/features/boards";
import { jobStatusView } from "@/features/jobs";
import { leadStatusView, sourceName } from "@/features/leads";
import { NotesBlock } from "@/features/NotesBlock";
import { AdvancesBlock } from "@/features/payments/AdvancesBlock";
import { placeNotesOf } from "@/features/client/placeNotes";
import { ClientDupCards } from "@/features/client/ClientDuplicates";
import { TaskSheet, type TaskDraft } from "@/features/tasks/TaskSheet";
import { useDialThenAsk } from "@/features/comms/dial";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { billingLine } from "@/features/clientForm";
import { canSeeGateCode, propertyMapQuery, propertyPeople, propertyTitle } from "@/features/properties";
import { canPlan, canReschedule, isAssigned, isOpenVisit } from "@/features/schedule";
import { memberName } from "@/features/team";
import { visitMissed } from "@/features/visitStatus";
import { OBJECT_ICON, OBJECT_WORD, objectTitle, splitOpenVisits } from "@/features/objectRow";
import { companyTz } from "@/features/scheduleSettings";
import { invoiceTitle } from "@/features/invoiceTitle";
import { mailtoHref } from "@/features/contactLinks";
import {
  billTripOf,
  clientMainStep,
  clientNextStep,
  clientNowOf,
  clientOpenEstimates,
  clientStateOf,
  clientTileKeys,
  clientToBill,
  jobFigures,
  owedByJob,
  wholeFigures,
  type ClientNow,
  type ClientState,
  type ClientTile,
  tripGo,
  clientDebt,
  unpaidInvoices,
  debtSubtitle,
  dueJobOf,
  remindedWords,
} from "@/features/client/nextStep";
import { Button, StatusChip } from "@/ui/controls";
import { NumberTrio } from "@/ui/figures";
import { HeadSummary } from "@/ui/headSummary";
import { rowAddress, estimateRow, invoiceRow, jobRow, visitRow, type RowWords } from "@/features/recordRows";
import { hasApprovedChangeOrder } from "@/features/changeOrder/changeOrderSheetRule";
import { creditAside, moneyBack } from "@/features/contractKind";
import { useDayWord } from "@/features/useDayWord";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { Menu, Sheet, useToast } from "@/ui/overlays";
import type { PeopleFocus } from "@/features/client/ClientSheets";
import { Empty, ListRow } from "@/ui/surfaces";
import { ActionRow } from "@/ui/multiValueField";
import { Icon } from "@/ui/primitives";
import { clientMediaOf } from "@/features/client/clientMedia";
import type { MainAction } from "@/ui/templates";
import { techPayVisit } from "@/features/visitDue";

/** #5105: the words of the detailed rows (features/recordRows) */
export function useRowWords(): RowWords {
  const { t, tn, day, time } = useI18n();
  return { t: t as RowWords["t"], tn: tn as RowWords["tn"], day: (iso) => day(iso), time };
}

/** what the five sections and the header share: read once per render of the client's screen */
export function useClientFacts(c: Customer) {
  const store = useStore();
  const { db, role, mode } = store;
  const office = role !== "tech";
  const r = clientRecords(db, c, role, mode);
  const m = clientMoneyOf(db, c.id);
  const overdue = office ? clientOverdueOf(db, c.id) : null;
  const toBillCents = office ? clientToBill(r.estimates, r.jobs, r.invoices, db.creditNotes) : 0;
  const jobIds = new Set(r.jobs.map((j) => j.id));
  const propIds = new Set(r.properties.map((p) => p.id));
  // the client's visits the role sees: the office all of them, the tech his own
  const visits = db.visits
    .filter((v) => (v.jobId ? jobIds.has(v.jobId) : propIds.has(visitPropertyId(db, v) ?? "")) && (office || isAssigned(v, db.me)))
    .sort((a, b) => a.start.localeCompare(b.start));
  const today = todayKey();
  const now: ClientNow = clientNowOf({
    jobs: r.jobs,
    visits: visits.map((v) => ({ ...v, start: v.start })),
    invoices: r.invoices,
    estimates: r.estimates,
    leads: r.leads,
    today,
  });
  const status = statusOf(c);
  const state: ClientState = clientStateOf(status, { owesCents: office ? m.owesCents : 0, jobs: r.jobs.length, paidCents: office ? m.paidTotalCents : 0, toBillCents });
  const advanceCents = office ? (db.advances ?? []).filter((a) => a.customerId === c.id).reduce((s, a) => s + a.amountCents, 0) : 0;
  // #5432: a client whose only invoice is voided keeps «Счета» (it lists the voided ones)
  const hasMoney = office && (r.invoices.length > 0 || (db.voidInvoices ?? []).some((i) => i.customerId === c.id) || r.receipts.length > 0 || toBillCents > 0 || advanceCents > 0 || (db.creditNotes ?? []).some((n) => n.customerId === c.id));
  const nextVisit = visits.find((v) => isOpenVisit(v) && dayOffsetOf(isoDayKey(v.start)) >= 0);
  // the tech's own visit of today or tomorrow: his «В путь»
  const techVisit = !office ? visits.find((v) => isOpenVisit(v) && [0, 1].includes(dayOffsetOf(isoDayKey(v.start))) && v.jobId) : undefined;
  const talks = clientHistory(db, c.id, role).filter((h) => h.kind === "talk" && ["phone", "sms", "mail"].includes(h.icon));
  return { db, role, office, r, m, overdue, toBillCents, visits, now, state, status, advanceCents, hasMoney, nextVisit, techVisit, talks, today };
}
export type ClientFacts = ReturnType<typeof useClientFacts>;

/** the main step of the client (the chain + the card's own steps) */
export function clientStepOf(f: ClientFacts, newEstimateHref: string | undefined) {
  const step = clientNextStep({ estimates: f.r.estimates, jobs: f.r.jobs, invoices: f.r.invoices, creditNotes: f.db.creditNotes, role: f.role, onVisit: (i) => !!techPayVisit(f.db, i), newEstimateHref, maySend: (e) => canSeeClientLinkOf(f.db, f.role, e) });
  const billTrip = billTripOf(f.visits, step, f.db.me, (v) => dayOffsetOf(isoDayKey(v.start)));
  return clientMainStep({ role: f.role, state: f.state, step, now: f.now, billTrip, techVisitId: f.techVisit?.id, techVisitGo: !!f.techVisit && tripGo(f.techVisit, dayOffsetOf(isoDayKey(f.techVisit.start))) });
}

/** «2 дн. назад», «сегодня», «вчера»; older than a week — the date (LAYOUT-RULES §8 п.13) */
/** #2363 F46: the day of a past moment — the ONE rule (features/dayWords.ts): «Сегодня» / «вчера» / «пт, 19 нояб.» */
export function useAgo() {
  const dw = useDayWord();
  return (iso: string, mid?: boolean) => dw(iso, !!mid);
}

/** «Сегодня 8:30», «Завтра 9:00», «пт, 21 нояб. 10:00» — the day by the one rule, then the time */
function useWhen() {
  const { time } = useI18n();
  const dw = useDayWord();
  return (iso: string) => `${dw(iso)} ${time(iso)}`;
}

const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** proto #5151: строка без того, что уже сказано заголовком группы (название работы, адрес) */
function shortRow<R extends { subtitle?: string; lines?: { text: string }[] }>(row: R, said: (string | undefined)[]): R {
  const drop = (x?: string) => !!x && said.some((w) => !!w && w === x);
  const rest = [...(row.subtitle && !drop(row.subtitle) ? [row.subtitle] : []), ...(row.lines ?? []).filter((l) => !drop(l.text)).map((l) => l)];
  const [first, ...lines] = rest;
  return { ...row, subtitle: typeof first === "string" ? first : first?.text, lines: lines as never };
}

/* ============================== Обзор ============================== */

export function ClientOverview({ c, f, onSection, onRoute, places, onAddPhone }: {
  onAddPhone?: () => void;
  /** #5124: the addresses stand in the card's «⌄», not here; the 1280 panel has no «⌄» and keeps them */
  places?: boolean;
  c: Customer;
  f: ClientFacts;
  onSection: (k: "work" | "estimates" | "money" | "log") => void;
  onRoute: (p: Property) => void;
}) {
  const { t, moneyWhole, money, day } = useI18n();
  const ago = useAgo();
  const when = useWhen();
  const words = useRowWords();
  const store = useStore();
  const toast = useToast();
  const { db, r, office } = f;
  const [newProp, setNewProp] = useState<Property | null>(null);
  // the visits ahead: every open visit but the missed ones (#4317: «Требует внимания» with «Перенести»), the overview keeps two
  const debt = clientDebt(r.invoices, undefined, (i) => foreignJob(db, i.jobId));
  const split = splitOpenVisits(f.visits.filter(isOpenVisit), (v) => visitMissed(v, db.members, Date.now(), companyTz(db.company)));
  const ahead = split.ahead.slice(0, 2);
  const needStep = split.needStep.slice(0, 2);
  const visitRow = useClientVisitRow(f);
  const addrOf = (v: Visit) => rowAddress(db.properties.find((p) => p.id === visitPropertyId(db, v)));
  const shared = ahead.length > 1 && ahead.every((v) => v.jobId && v.jobId === ahead[0]!.jobId && addrOf(v) === addrOf(ahead[0]!)) ? [findJob(db, ahead[0]!.jobId)?.title, addrOf(ahead[0]!)].filter(Boolean).join(" · ") : undefined;
  const oneAddress = r.properties.length < 2;
  // the jobs going on that no row above speaks of (no visit ahead) — never lost from the overview
  const shownJobs = new Set([...ahead, ...needStep].map((v) => v.jobId));
  const nowJobs = r.jobs.filter((j) => j.status !== "done" && !j.cancelledAt && !shownJobs.has(j.id));
  // what moves with the client and has no row elsewhere on this page: the estimates with him and the drafts (#5570), a lead just come
  const open = clientOpenEstimates(r.estimates);
  const lead = f.now?.kind === "lead" ? f.now.lead : undefined;
  const pinned = db.notes.filter((n) => n.pinned && (n.visibility === "team" || n.authorId === db.me) && ((n.subjectType === "customer" && n.subjectId === c.id) || (n.subjectType === "lead" && r.leadIds.includes(n.subjectId)))).slice(0, 2);
  const [taskEdit, setTaskEdit] = useState<TaskDraft | null>(null);
  const openTasks = r.tasks.filter((x) => !x.doneAt);
  const toggleTask = (x: (typeof openTasks)[number]) => {
    const res = store.saveTask({ ...x, doneAt: x.doneAt ? undefined : new Date().toISOString() });
    toast.show(t("task.done"), res.undo);
  };
  const addProperty = office || canServe(db, c.id) ? () => setNewProp(newProperty(c.id)) : undefined;

  const plate =
    f.state === "noService" || f.state === "archived" ? (
      <ListGroup testID="client-plate">
        <GroupRow
          lead={{ icon: f.state === "archived" ? "box" : "alert" }}
          title={f.state === "archived" ? t("proto.client.archivedTitle") : t("proto.client.noServiceTitle")}
          subtitle={f.state === "archived" ? t("proto.client.archivedHint") : [c.statusReason, t("client.noServiceHint")].filter(Boolean).join(" · ")}
        />
      </ListGroup>
    ) : null;
  return (
    <View style={{ gap: space[4] }} testID="client-overview">
      {plate}
      {office && f.state !== "noService" && f.state !== "archived" && (!c.phone && !peopleOf(c).some((p) => p.phones.length) || !r.properties.length) ? (
        <ListGroup separate title="Чего не хватает" testID="client-missing">
          {!c.phone && !peopleOf(c).some((p) => p.phones.length) ? <GroupRow testID="client-missing-phone" lead={{ icon: "plus" }} title="Телефон" onPress={onAddPhone} /> : null}
          {!r.properties.length && addProperty ? <GroupRow testID="client-missing-address" lead={{ icon: "plus" }} title="Адрес" onPress={addProperty} /> : null}
        </ListGroup>
      ) : null}
      <ListGroup separate testID="client-pinned">
        {pinned.map((x) => (
          <GroupRow key={x.id} testID={`client-pinned-${x.id}`} lead={{ icon: "pushpin" }} title={x.body} wrap onPress={() => onSection("log")} />
        ))}
      </ListGroup>
      {/* #3060: every record is its own frame (#3017, #3022) */}
      {needStep.length || ahead.length || open.rows.length || lead ? <GroupedList testID="client-top">
        <ListGroup separate title={t("today.attention")} testID="client-need-step">
          {needStep.map((v) => visitRow(v, `client-need-step-${v.id}`, true))}
        </ListGroup>
        <ListGroup separate title={t("ov3061.ahead")} note={shared} testID="client-ahead">
          {ahead.map((v) => visitRow(v, `client-ahead-${v.id}`, false, !!shared, oneAddress))}
        </ListGroup>
        <ListGroup
          separate
          title={t("proto.client.now")}
          // the technician has no «Сметы» section to go to
          all={open.all && office ? { label: t("ov5570.allEstimates", { n: open.all }), onPress: () => onSection("estimates"), testID: "client-estimates-all" } : undefined}
          testID="client-ov-now"
        >
          {open.rows.map((e) => (
            <GroupRow
              key={e.id}
              testID={`client-ov-estimate-${e.id}`}
              {...estimateRow(e, office ? isForeign(e) ? cashOr(true, 0, moneyWhole) : estimateSum(e, moneyWhole, t) : "", { status: estView(e).s, label: t(estView(e).l) }, words)}
              onPress={() => router.push(`/estimate/${e.id}`)}
            />
          ))}
          {lead ? (
            <GroupRow
              key={lead.id}
              testID={`client-ov-lead-${lead.id}`}
              lead={{ icon: OBJECT_ICON.lead }}
              title={t("proto.client.leadFrom", { source: sourceName(db, lead.source) })}
              subtitle={[ago(lead.receivedAt), leadWordsShort(lead, db.catalog)].filter(Boolean).join(" · ")}
              subtitleLines={2}
              chevron
              onPress={() => router.push(`/lead/${lead.id}`)}
            />
          ) : null}
        </ListGroup>
      </GroupedList> : null}
      <ClientDupCards c={c} />
      {debt && places ? (
        <GroupedList>
          <ListGroup separate title={t("c3400.debtTotal", { sum: cashOr(debt.totalHidden, debt.totalCents, debt.totalCents < 100 ? money : moneyWhole) })} testID="client-debt">
            {debt.rows.map(({ invoice: inv, owesCents, hidden }) => {
              const ic = invoiceChip(inv);
              const reminder = remindersOf(db, inv.id)[0];
              const reminded = reminder ? remindedWords(-dayOffsetOf(isoDayKey(reminder.at))) : undefined;
              const late = !!inv.dueDate && inv.dueDate < f.today;
              const when = [inv.dueDate ? t(late ? "c3400.overdueSince" : "c3400.due", { date: day(inv.dueDate) }) : null, reminded ? t(reminded.key, reminded.params) : null].filter(Boolean).join(" · ");
              return (
                <GroupRow
                  key={inv.id}
                  testID={`client-debt-${inv.id}`}
                  lead={{ icon: OBJECT_ICON.invoice }}
                  title={objectTitle("invoice", t(OBJECT_WORD.invoice), inv.number)}
                  subtitle={debtSubtitle(inv, findJob(db, inv.jobId)?.title, t)}
                  subtitleLines={2}
                  // #5053: the last reminder stands right here — without it the client is reminded twice
                  // the whole line: cut, it lost the date of the overdue and the reminder
                  lines={when ? [{ text: when, wrap: true }] : undefined}
                  figureRight
                  // whole dollars on an overview (rule 31); less than a dollar keeps its cents
                  value={cashOr(hidden, owesCents, owesCents < 100 ? money : moneyWhole)}
                  status={{ status: ic.s, label: t(ic.l, ic.p) }}
                  onPress={() => router.push(`/invoice/${inv.id}`)}
                />
              );
            })}
          </ListGroup>
        </GroupedList>
      ) : null}
      <GroupedList testID="client-overview-groups">
        <ListGroup separate title={t("proto.client.inWork")} testID="client-in-work">
          {nowJobs.map((j) => (
            <GroupRow
              key={j.id}
              testID={`client-job-${j.id}`}
              {...jobRow(db, j, f.visits.filter((v) => v.jobId === j.id), office ? jobSum(db, j, moneyWhole, t("c3072.noPrice")) : undefined, words)}
              onPress={() => router.push(`/job/${j.id}`)}
            />
          ))}
        </ListGroup>
        {r.properties.length ? <ListGroup separate title={t("proto.client.addresses")} testID="client-places">
          {r.properties.map((p) => (
            <GroupRow
              key={p.id}
              testID={`client-property-${p.id}`}
              lead={{ icon: "home2" }}
              title={propertyTitle(p) || t("lead.noAddress")}
              subtitle={[p.label, propertySub(p)].filter(Boolean).join(" · ") || undefined}
              wrap
              lines={[
                ...(p.gateCode ? [{ text: canSeeGateCode(db, f.role, p.id) ? t("proto.client.gateIs", { code: p.gateCode }) : t("proto.client.gateLater"), wrap: true }] : []),
                ...(p.accessNotes?.trim() ? [{ text: `${t("proto.client.access")} · ${p.accessNotes.trim()}`, wrap: true }] : []),
              ]}
              actions={propertyMapQuery(p) ? [{ icon: "navigate", a11y: `${t("client.route")}: ${propertyTitle(p)}`, onPress: () => onRoute(p), testID: `client-property-route-${p.id}` }] : undefined}
              onPress={() => router.push(`/property/${p.id}`)}
            />
          ))}
          {places && addProperty ? <GroupRow testID="client-add-property" lead={{ icon: "plus" }} title={t("c5105.addAddress")} onPress={addProperty} /> : null}
        </ListGroup> : null}
        <ListGroup separate title={t("ov3061.tasks")} testID="client-tasks">
          {openTasks.map((x) => (
            <GroupRow
              key={x.id}
              testID={`client-ov-task-${x.id}`}
              lead={{ done: !!x.doneAt, onToggle: () => toggleTask(x), label: x.title, testID: `client-task-done-${x.id}` }}
              title={x.title}
              subtitle={x.dueAt ? when(x.dueAt) : undefined}
              onPress={() => setTaskEdit(x)}
            />
          ))}
        </ListGroup>
        <ListGroup separate title={t("proto.client.lastTalk")} all={{ label: t("ov3061.all"), onPress: () => onSection("log"), testID: "client-log-all" }} testID="client-last-talk">
          {f.talks.slice(0, 1).map((h) => (
            <GroupRow key={h.id} lead={{ icon: h.icon }} title={t(h.title)} subtitle={[ago(h.at), h.detail].filter(Boolean).join(" · ")} />
          ))}
        </ListGroup>
      </GroupedList>
      <TaskSheet value={taskEdit} onClose={() => setTaskEdit(null)} />
      <PropertySheet value={newProp} onClose={() => setNewProp(null)} />
    </View>
  );
}

/** a job's sum in a list: «—» for a foreign deal, «Без цены» for none (#3072: «$0.00» reads as «free») */
const jobSum = (db: DB, j: Job, moneyWhole: (c: number) => string, noPrice: string) => (foreignJob(db, j.id) ? NO_MONEY : j.amountCents ? moneyWhole(j.amountCents) : noPrice);

const placeName = (db: DB, j: Job) => {
  const p = db.properties.find((x) => x.id === j.propertyId);
  return p ? propertyTitle(p) || null : null;
};

/** «выезд 1 из 2» of a job */
function jobVisitLine(visits: Visit[], j: Job, t: (k: DictKey, p?: Record<string, string | number>) => string) {
  const mine = visits.filter((v) => v.jobId === j.id);
  if (!mine.length) return null;
  const doneN = mine.filter((v) => !isOpenVisit(v)).length;
  return t("proto.client.visitOf", { n: Math.min(doneN + 1, mine.length), m: mine.length });
}

/** proto #5151: сколько клиент ещё заплатит — по всем его работам, один раз; открывает то, что посчитано */
export function ClientSum({ f, main, onMoney }: { f: ClientFacts; main?: MainAction; onMoney?: () => void }) {
  const { t, money, moneyWhole: whole, day } = useI18n();
  const m = (cents: number) => (cents > 0 && cents < 100 ? money : whole)(cents);
  const { db, r, office } = f;
  const step = main ? { label: main.label, onPress: main.onPress, testID: main.testID ?? "client-next", outline: main.outline } : undefined;
  if (!office) return <HeadSummary testID="client-sum" main={step} />;
  const d = { ...db, invoices: r.invoices };
  const jobs = r.jobs.filter((j) => !j.cancelledAt);
  const hidden = jobs.some((j) => foreignJob(db, j.id)) || !!clientDebt(r.invoices, undefined, (i) => foreignJob(db, i.jobId))?.totalHidden;
  const left = jobs.map((j) => ({ j, cents: Math.max(0, jobFigures(j, d)?.remaining ?? 0) })).filter((x) => x.cents > 0);
  const counted = new Set(jobs.filter((j) => jobFigures(j, d)).map((j) => j.id));
  const unpaid = unpaidInvoices(r.invoices);
  const loose = unpaid.filter((u) => !counted.has(u.invoice.jobId ?? ""));
  const total = [...left.map((x) => x.cents), ...loose.map((u) => u.owesCents)].reduce((x, y) => x + y, 0);
  const owes = f.m.owesCents, paid = f.m.paidTotalCents;
  const back = jobs.map((j) => owedByJob(d, j)).filter((x) => x.cents > 0);
  const backCents = back.reduce((x, y) => x + y.cents, 0);
  const label = total > 0 ? "Осталось получить" : paid > 0 ? "Оплачено всего" : undefined;
  const figure = total > 0 ? cashOr(hidden, total, m) : paid > 0 ? cashOr(hidden, paid, m) : undefined;
  const aside = total > 0 && !hidden ? ([owes > 0 && owes !== total ? `Из них в счетах ${m(owes)}` : null, paid > 0 ? `Оплачено ${m(paid)}` : null].filter(Boolean) as string[]) : [];
  const inv = unpaid.length === 1 && left.length + loose.length === 1 && owes === total ? unpaid[0]!.invoice : undefined;
  const job = !inv && left.length === 1 && !loose.length ? left[0]!.j : undefined;
  const note = inv ? [inv.number, findJob(db, inv.jobId)?.title].filter(Boolean).join(" · ") : job ? r.estimates.find((e) => e.id === job.estimateId)?.title || job.title : left.length > 1 ? `Работ: ${left.length}` : undefined;
  const open = !total ? undefined : inv ? { onPress: () => router.push(`/invoice/${inv.id}`), testID: "client-sum-open" } : job ? { onPress: () => router.push(`/job/${job.id}`), testID: "client-sum-open" } : onMoney ? { onPress: onMoney, testID: "client-sum-open" } : undefined;
  const lateInv = f.overdue ? unpaid[0]?.invoice : undefined;
  const rem = lateInv ? remindersOf(db, lateInv.id)[0] : undefined;
  const said = rem ? remindedWords(-dayOffsetOf(isoDayKey(rem.at))) : undefined;
  void day;
  const row = lateInv
    ? { label: [t("card.sign.overdueDays", { d: f.overdue!.days }), said ? t(said.key, said.params) : null].filter(Boolean).join(" · "), tone: "bad" as const, onPress: () => router.push(`/invoice/${lateInv.id}`), testID: "client-sum-late" }
    : backCents > 0 ? { label: `${t(back[0]!.word)} ${m(backCents)}`, tone: "warn" as const, testID: "client-sum-back" } : undefined;
  return <HeadSummary testID="client-sum" label={label} figure={figure} aside={aside} note={note} open={open} main={step} reason={main?.reason} row={row} />;
}

/* ============================== Работы ============================== */

/** «Выезды» — the client's visits, newest first (the tech's «Работы», the office's own section — #2363 q76) */
/** one row of a client's visit — the detailed row of every list (features/recordRows, #5105) */
export function useClientVisitRow(f: ClientFacts) {
  const { t } = useI18n();
  const words = useRowWords();
  const { db } = f;
  return (v: Visit, testID = `client-visit-${v.id}`, step = false, inJob = false, noAddress = false) => (
    <GroupRow
      key={v.id}
      testID={testID}
      {...(inJob || noAddress ? shortRow(visitRow(db, v, words), [inJob ? findJob(db, v.jobId)?.title : undefined, rowAddress(db.properties.find((p) => p.id === visitPropertyId(db, v)))]) : visitRow(db, v, words))}
      // a missed visit's one step (DS §5.5): «Перенести» opens the visit, whose main step it is; only who can plan moves a visit
      verb={step && canPlan([f.role]) && canReschedule(v) ? { label: t("vw.reschedule"), onPress: () => router.push(`/visit/${v.id}`), testID: `${testID}-reschedule` } : undefined}
      onPress={() => router.push(`/visit/${v.id}`)}
    />
  );
}

/** the tech's «Работы»: his own visits; he plans none (the office plans them on a job) */
export function ClientVisits({ f }: { f: ClientFacts }) {
  const { t } = useI18n();
  const { db, r } = f;
  // #3072 (design + crm review of #3060): «Впереди» and «Прошли» apart, each visit with its status (icon + word), all its people;
  // the row (design review): the job is the title, «вс, 29 нояб. · 1:00–3:00 PM · Alex, Dmitry» the line, the status on the right
  // crm review #3072: an open visit (missed, late, signed and waiting for payment) never sinks into «Прошли» — the past is the closed
  // ones only; «Впереди» is every open visit, the earliest first (a missed one on top: it wants a step)
  // #4317: a missed one (its day over, nobody started) is not «впереди» — its own group «Требует внимания» with «Перенести»
  const open = f.visits.filter(isOpenVisit);
  const { ahead, needStep } = splitOpenVisits(open, (v) => visitMissed(v, db.members, Date.now(), companyTz(db.company)));
  const past = f.visits.filter((v) => !open.includes(v)).sort((a, b) => b.start.localeCompare(a.start));
  const row = useClientVisitRow(f);
  return (
    <View style={{ gap: space[4] }} testID="client-visits">
      {f.visits.length === 0 ? <Empty icon="calendar" title={t("prop.noVisits")} /> : null}
      {f.visits.length ? (
        <GroupedList>
          {/* #3022 / #3060: each record its own frame (DS §5.5) */}
          <ListGroup separate title={t("today.attention")} count={needStep.length || undefined} testID="client-visits-need-step">
            {needStep.map((v) => row(v, `client-visit-${v.id}`, true))}
          </ListGroup>
          <ListGroup separate title={t("c3072.ahead")} count={ahead.length || undefined} testID="client-visits-ahead">
            {ahead.map((v) => row(v))}
          </ListGroup>
          <ListGroup separate title={t("c3072.past")} count={past.length || undefined} testID="client-visits-past">
            {past.map((v) => row(v))}
          </ListGroup>
        </GroupedList>
      ) : null}
    </View>
  );
}

export function ClientWork({ c, f, measure }: { c: Customer; f: ClientFacts; measure?: { key: string; where?: string; when?: string; href: string }[] }) {
  const { t, day, moneyWhole } = useI18n();
  const words = useRowWords();
  const { db, r, office } = f;
  const visitRowOf = useClientVisitRow(f);
  if (f.role === "tech") {
    // the tech: his own visits only (client-card.html §7 «Работы» → «Выезды»)
    return <ClientVisits f={f} />;
  }
  const live = r.jobs.filter((j) => !j.cancelledAt && j.status !== "done");
  const closed = r.jobs.filter((j) => j.status === "done" || j.cancelledAt);
  const planner = f.role === "director" || f.role === "dispatcher";
  // #5105: «Выезды» are here — the missed ones on top, then each live job with all its visits, then the visits outside a live job
  const { needStep } = splitOpenVisits(f.visits.filter(isOpenVisit), (v) => visitMissed(v, db.members, Date.now(), companyTz(db.company)));
  const missed = new Set(needStep.map((v) => v.id));
  const rest = f.visits.filter((v) => !missed.has(v.id));
  const liveIds = new Set(live.map((j) => j.id));
  const openFirst = (a: Visit, b: Visit) => Number(isOpenVisit(b)) - Number(isOpenVisit(a)) || (isOpenVisit(a) ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start));
  const loose = rest.filter((v) => !liveIds.has(v.jobId ?? "") && isOpenVisit(v)).sort(openFirst);
  const past = rest.filter((v) => !liveIds.has(v.jobId ?? "") && !isOpenVisit(v)).sort(openFirst);
  const jobLine = (j: Job) => (
    <GroupRow
      key={j.id}
      testID={`client-job-${j.id}`}
      {...shortRow(jobRow(db, j, f.visits.filter((v) => v.jobId === j.id), office ? jobSum(db, j, moneyWhole, t("c3072.noPrice")) : undefined, words), liveIds.has(j.id) ? [j.title] : [])}
      valueMark={!foreignJob(db, j.id) && !j.amountCents}
      onPress={() => router.push(`/job/${j.id}`)}
    />
  );
  const newJob = () => router.push(`/job/new?customerId=${c.id}&then=schedule` as Href);
  return (
    <View style={{ gap: space[4] }} testID="client-work">
      {r.jobs.length === 0 && r.leads.length === 0 && !f.visits.length ? <Empty icon="wrench" title={t("client.empty.jobs")} hint={t("proto.client.noJobsHint")} /> : null}
      {false as boolean ? <ActionRow testID="client-visit-plan" label={t("c3072.plan")} icon="plusCircle" onPress={newJob} /> : null}
      <GroupedList>
        <ListGroup separate title={t("today.attention")} count={needStep.length || undefined} testID="client-visits-need-step">
          {needStep.map((v) => visitRowOf(v, `client-visit-${v.id}`, true))}
        </ListGroup>
        {live.map((j) => (
          <ListGroup separate key={j.id} title={j.title || j.number || t("cc.kind.job")} testID={`client-work-job-${j.id}`}>
            {jobLine(j)}
            {rest.filter((v) => v.jobId === j.id).sort(openFirst).map((v) => visitRowOf(v, undefined, false, true))}
            {planner ? <GroupRow testID={`client-visit-plan-${j.id}`} lead={{ icon: "plus" }} title={t("c5105.addVisit")} onPress={() => router.push(`/job/schedule?jobId=${j.id}` as Href)} /> : null}
          </ListGroup>
        ))}
        <ListGroup separate title="Замеры" testID="client-measures">
          {(measure ?? []).map((x) => (
            <GroupRow key={x.key} testID={`client-measure-${x.key}`} lead={{ icon: "measure" as never }} title={["Замер", x.when].filter(Boolean).join(" · ")} subtitle={x.where} chevron onPress={() => router.push(x.href as Href)} />
          ))}
        </ListGroup>
        <ListGroup separate title={t("c5105.noJob")} testID="client-visits-ahead">
          {loose.map((v) => visitRowOf(v))}
        </ListGroup>
        <ListGroup separate title={t("c3072.closed")} count={closed.length || undefined} testID="client-closed-jobs">
          {closed.map(jobLine)}
        </ListGroup>
        <ListGroup separate title={t("c3072.past")} count={past.length || undefined} testID="client-visits-past">
          {past.map((v) => visitRowOf(v))}
        </ListGroup>
        <ListGroup separate title={t("c3072.leads")} count={r.leads.length || undefined} testID="client-leads">
          {r.leads.map((l) => (
            <GroupRow
              key={l.id}
              testID={`client-lead-${l.id}`}
              lead={{ icon: OBJECT_ICON.lead }}
              title={objectTitle("lead", t(OBJECT_WORD.lead), l.number)}
              subtitle={[leadWordsShort(l, db.catalog) || l.name, day(l.receivedAt)].filter(Boolean).join(" · ")}
              status={{ status: leadStatusView[l.status].status, label: t(leadStatusView[l.status].label) }}
              onPress={() => router.push(`/lead/${l.id}`)}
            />
          ))}
        </ListGroup>
      </GroupedList>
    </View>
  );
}

/* ============================== Сметы ============================== */

/** the client's estimates, newest first: the title, the number and when, the sum and the status (DS §12.12 «Сметы 1») */
export function ClientEstimates({ f }: { f: ClientFacts }) {
  const { t, moneyWhole } = useI18n();
  const words = useRowWords();
  const list = [...f.r.estimates].sort((a, b) => (b.savedAt ?? b.sentAt ?? "").localeCompare(a.savedAt ?? a.sentAt ?? ""));
  return (
    <View style={{ gap: space[4] }} testID="client-estimates">
      {list.length === 0 ? (
        <Empty icon="doc" title={t("client.empty.estimates")} />
      ) : (
        <ListGroup separate>
          {list.map((e) => (
            <GroupRow
              key={e.id}
              testID={`client-estimate-${e.id}`}
              {...estimateRow(e, (isForeign(e) ? NO_MONEY : estimateSum(e, moneyWhole, t)), { status: estView(e).s, label: t(estView(e).l) }, words)}
              onPress={() => router.push(`/estimate/${e.id}`)}
            />
          ))}
        </ListGroup>
      )}
    </View>
  );
}

/* ============================== Деньги ============================== */

export function ClientMoney({ c, f }: { c: Customer; f: ClientFacts }) {
  const { t, moneyWhole, day } = useI18n();
  const words = useRowWords();
  const { db, r } = f;
  const voided = (db.voidInvoices ?? []).filter((i) => i.customerId === c.id);
  return (
    <View style={{ gap: space[4] }} testID="client-money">
      <GroupedList>
        {/* #3867 (spec 82 §15.7): «Переплата клиента $X · N дн.» — the client's credit notes, the open ones first (the office's) */}
        <ListGroup separate title={t("cn.listTitle")} testID="client-credit-notes">
          {(f.office ? (db.creditNotes ?? []).filter((n) => n.customerId === c.id) : [])
            .sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === "open" ? -1 : 1))
            .map((n) => (
              <GroupRow
                key={n.id}
                testID={`client-cn-${n.id}`}
                lead={{ icon: "receipt" }}
                title={`${t("cn.title")} ${n.number}`}
                // #5161: the title and the sum are not said again; a note that moved today says no days
                subtitle={n.status !== "open" ? day(n.createdAt) : ((d) => (d > 0 ? t(n.autoCredit ? "cn.age" : "cn.clientCredit", { n: d }) : undefined))(creditIdleDays(db, n))}
                figureRight
                value={moneyWhole(n.status === "open" ? creditLeft(n) : n.amountCents)}
                status={((c) => ({ status: c.name, label: t(c.label) }))(creditState(db, n))}
                onPress={() => router.push(`/credit-note/${n.id}`)}
              />
            ))}
        </ListGroup>
        <ListGroup separate title={t("client.invoices")} testID="client-invoices">
          {r.invoices.map((inv) => {
            const ic = invoiceChip(inv);
            return (
              <GroupRow
                key={inv.id}
                testID={`client-invoice-${inv.id}`}
                {...invoiceRow(inv, [inv.title ? invoiceTitle(inv, t) : null, findJob(db, inv.jobId)?.title].filter(Boolean).join(" · "), cashOr(!!inv.amountHidden, inv.totalCents, moneyWhole), { status: ic.s, label: t(ic.l, ic.p) }, words)}
                onPress={() => router.push(`/invoice/${inv.id}`)}
              />
            );
          })}
        </ListGroup>
        <ListGroup separate title="Оплаты" testID="client-receipts">
          {[...r.receipts].sort((a, b) => b.at.localeCompare(a.at)).map((p) => (
            <GroupRow
              key={p.id}
              testID={`client-receipt-${p.id}`}
              lead={{ icon: OBJECT_ICON.payment }}
              title={objectTitle("payment", t(OBJECT_WORD.payment), p.receiptNumber)}
              subtitle={[paymentWayName(p, t), day(p.at), p.receivedBy ? t("proto.client.takenBy", { who: memberName(db, p.receivedBy, t) ?? "—" }) : null].filter(Boolean).join(" · ")}
              figureRight
              value={moneyWhole(p.amountCents)}
              onPress={() => router.push(`/receipt/${p.id}`)}
            />
          ))}
        </ListGroup>
      </GroupedList>
      <VoidInvoiceCards list={voided} testPrefix="client" />
      {/* spec 35 §4г: the client's money without an invoice — apply or refund it on its receipt */}
      <AdvancesBlock customerId={c.id} />
    </View>
  );
}

/* ============================== Объекты ============================== */

export function ClientPlaces({ c, f, onRoute, onCall, onSms }: { c: Customer; f: ClientFacts; onRoute: (p: Property) => void; onCall?: (p: Person, number: string) => void; onSms?: (p: Person) => void }) {
  const { t } = useI18n();
  const { db, r, office } = f;
  const [newProp, setNewProp] = useState<Property | null>(null);
  // #4503 (founder 16.12, #4440): the tech adds an address too (add_property — a client he sees)
  const add = office || canServe(db, c.id) ? () => setNewProp(newProperty(c.id)) : undefined;
  return (
    <View style={{ gap: space[4] }} testID="client-places">
      {r.properties.length === 0 ? (
        <Empty
          icon="home2"
          title={t("client.empty.properties")}
          hint={t("client.empty.propertiesHint")}
          action={add ? <Button testID="client-empty-add-property" label={t("prop.add")} icon="plus" variant="secondary" onPress={add} /> : undefined}
        />
      ) : (
        <GroupedList>
          {r.properties.map((p, i) => <PlaceCard key={p.id} p={p} n={i + 1} f={f} onRoute={onRoute} onCall={onCall} onSms={onSms} />)}
          {office ? (
            // #3068 (crm/design review): the billing address is the client's, under its own title; the same as a place — said so
            <ListGroup title={t("client.row.billing")} testID="client-billing">
              <GroupRow
                lead={{ icon: "invoice" }}
                title={c.billing ? billingLine(c.billing) : propertyTitle(r.properties[0]!) || t("lead.noAddress")}
                subtitle={c.billing ? undefined : t("ov3068.billingSame", { n: 1 })}
                chevron
                onPress={() => router.push(`/client/edit?id=${c.id}`)}
              />
            </ListGroup>
          ) : null}
          {add ? (
            <ListGroup testID="client-places-add">
              <GroupRow lead={{ icon: "plus" }} title={t("prop.add")} onPress={add} testID="client-add-property" />
            </ListGroup>
          ) : null}
        </GroupedList>
      )}
      <PropertySheet value={newProp} onClose={() => setNewProp(null)} />
    </View>
  );
}

/**
 * #3068 (founder 27.11: «объект 1, объект 2… адрес, по нему какие-то комментарии, доступы на объекте, имена, работы»): one card a place,
 * under its title «Объект 1 · Home» — the address with the route, the access (the gate code by its rights, the words of the way in),
 * the notes of the place (pinned first, two), the people on site, the jobs there (three, with their status; «Все работы · N»).
 */
function PlaceCard({ p, n, f, onRoute, onCall, onSms }: { p: Property; n: number; f: ClientFacts; onRoute: (p: Property) => void; onCall?: (p: Person, number: string) => void; onSms?: (p: Person) => void }) {
  const { t, tn } = useI18n();
  const dial = useDialThenAsk();
  const dw = useDayWord();
  const { db, r, office } = f;
  const seen = canSeeGateCode(db, f.role, p.id);
  const people = propertyPeople(db, p);
  const jobs = r.jobs.filter((j) => j.propertyId === p.id).sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || b.id.localeCompare(a.id));
  const notes = placeNotesOf(db.notes, p.id, db.me);
  const open = () => router.push(`/property/${p.id}`);
  return (
    // the review of #3060 (design): the label names the place («Home»), no label — «Объект N»; every record of the place its own frame
    // (#3060 «или все вместе, или все раздельно»), the kind said first in its line («Доступ · …», «Заметка · …»)
    <ListGroup separate title={p.label || t("ov3068.place", { n })} testID={`client-property-${p.id}`}>
      <GroupRow
        lead={{ icon: "home2" }}
        // the one address rule (propertyTitle: «77 Maple Dr, #3») — never a line of its own here
        title={propertyTitle(p) || t("lead.noAddress")}
        subtitle={[propertySub(p), p.stories ? tn("ov3068.stories", p.stories, { n: p.stories }) : null].filter(Boolean).join(" · ")}
        actions={propertyMapQuery(p) ? [{ icon: "navigate", a11y: `${t("client.route")}: ${propertyTitle(p)}`, onPress: () => onRoute(p), testID: `client-property-route-${p.id}` }] : undefined}
        onPress={open}
      />
      {p.gateCode || p.accessNotes ? (
        <GroupRow
          lead={{ icon: "key" }}
          // #4168: the words of the way in («собака, звонить за 30 мин») take 2 lines, the gate code 1 (DS §8)
          subtitleLines={2}
          title={p.gateCode ? (seen ? t("proto.client.gateIs", { code: p.gateCode }) : t("proto.client.gateLater")) : t("proto.client.access")}
          subtitle={p.gateCode ? [t("proto.client.access"), p.accessNotes].filter(Boolean).join(" · ") : p.accessNotes || undefined}
          testID={`client-property-gate-${p.id}`}
        />
      ) : null}
      {notes.slice(0, 2).map((x) => (
        <GroupRow
          key={x.id}
          testID={`client-property-note-${x.id}`}
          lead={{ icon: x.pinned ? "pushpin" : "note" }}
          wrap
          title={x.body}
          subtitle={`${t("proto.client.note")} · ${t(x.visibility === "team" ? "ov3061.pinnedTeam" : "ov3061.pinnedMine", { who: memberName(db, x.authorId, t)?.split(" ")[0] ?? "—", when: dw(x.at) })}`}
          onPress={open}
        />
      ))}
      {people.map((x) => (
        <GroupRow
          key={x.id}
          testID={`client-property-person-${x.id}`}
          lead={{ icon: "user" }}
          title={x.name}
          subtitle={t("proto.client.onSite")}
          // the review of #3060: the person on site is one tap away — the call (as the contacts panel: dial, then ask) and, a mobile, SMS
          actions={(() => {
            const ph = x.phones?.[0];
            if (!ph || !onCall) return undefined;
            return [
              { icon: "phone" as const, a11y: `${t("client.call")} ${x.name}: ${ph.number}`, testID: `client-property-call-${x.id}`, onPress: () => dial(ph.number, () => onCall(x, ph.number)) },
              ...(ph.label === "mobile" && onSms ? [{ icon: "sms" as const, a11y: `${t("cc.sms")} ${x.name}: ${ph.number}`, testID: `client-property-sms-${x.id}`, onPress: () => onSms(x) }] : []),
            ];
          })()}
        />
      ))}
      {jobs.slice(0, 3).map((j) => (
        <GroupRow
          key={j.id}
          wrap
          testID={`client-property-job-${j.id}`}
          lead={{ icon: "wrench" }}
          title={j.title || j.number || t("cc.kind.job")}
          subtitle={[j.number, jobVisitLine(f.visits, j, t)].filter(Boolean).join(" · ") || undefined}
          status={{ status: jobStatusView[j.status].status, label: t(jobStatusView[j.status].label) }}
          onPress={() => router.push(`/job/${j.id}`)}
        />
      ))}
      {jobs.length > 3 ? <GroupRow compact lead={{ icon: "wrench" }} title={t("ov3068.allJobs", { n: jobs.length })} chevron onPress={open} testID={`client-property-jobs-${p.id}`} /> : null}
    </ListGroup>
  );
}

/* ============================== Журнал ============================== */

/**
 * The log (#2350 «не больше одного ряда чипов»): no filter strip under the sections — the notes first («видно команде» / «только мне»
 * inside NotesBlock), the open tasks, the feed by day (calls, SMS, mail, documents), the photos and files as one row.
 */
export function ClientLog({ c, f }: { c: Customer; f: ClientFacts }) {
  const store = useStore();
  const { t, moneyWhole, day } = useI18n();
  const toast = useToast();
  const ago = useAgo();
  const { db, r, office } = f;
  const [taskEdit, setTaskEdit] = useState<TaskDraft | null>(null);
  const feed = clientHistory(db, c.id, f.role).filter((h) => h.icon !== "note");
  // the feed by day: «Сегодня», «18 нояб.»
  const days: [string, HistoryItem[]][] = [];
  for (const h of feed) {
    const k = ago(h.at) === t("common.today") ? t("common.today") : day(h.at);
    const last = days[days.length - 1];
    if (last && last[0] === k) last[1].push(h);
    else days.push([k, [h]]);
  }
  const openT = r.tasks.filter((x) => !x.doneAt);
  const doneN = r.tasks.length - openT.length;
  const newTask = () => setTaskEdit({ subjectType: "customer", subjectId: c.id, title: "", assigneeId: db.me });
  // #3076: the same count as the screen «Фото и файлы» (a visit's photo kept also as a file row is one photo)
  const files = clientMediaOf(db, f.visits, c.id, new Set(r.jobs.map((j) => j.id))).total;
  return (
    <View style={{ gap: space[4] }} testID="client-log">
      <View testID="client-notes">
        <NotesBlock subjectType="customer" subjectId={c.id} extraSubjects={r.leadIds.map((id) => ({ type: "lead" as const, id }))} />
      </View>
      <GroupedList testID="client-feed">
        {days.map(([k, hs]) => (
          <ListGroup separate key={k} title={k}>
            {hs.map((h) => (
              <GroupRow
                key={h.id}
                compact={!h.detail && !h.by}
                lead={{ icon: h.icon }}
                title={t(h.title)}
                // #4503: «Клиент добавлен · <кто>» — a member who left reads «бывший сотрудник» (memberName)
                subtitle={[h.detail, memberName(db, h.by, t)].filter(Boolean).join(" · ") || undefined}
                value={h.cents !== undefined ? moneyWhole(h.cents) : undefined}
                onPress={h.href ? () => router.push(h.href as never) : undefined}
              />
            ))}
          </ListGroup>
        ))}
      </GroupedList>
      <TaskSheet value={taskEdit} onClose={() => setTaskEdit(null)} />
    </View>
  );
}

/* ============================== the header's panel: contacts, addresses, facts ============================== */

const PHONE_KEY: Record<string, DictKey> = { mobile: "phone.mobile", home: "phone.home", work: "phone.work", other: "phone.other" };

/**
 * The panel under the header (client-card.html (б)): «Контакты · N» — each person with the role and the documents' language, each
 * phone with its type, ★ the main one and its own «тел» / «смс»; «Адреса · N» with «путь»; «Сведения» — the number, created and
 * responsible (not in the model: prototype), source, tax, where invoices go. A phone calls through dialThenAsk («Чем кончился?»).
 */
export function ClientDetails({ c, f, onCall, onSms, onRoute, onOpen, onAdd, onAddAddress, onEditPeople }: { onEditPeople?: () => void;  c: Customer; f: ClientFacts; onCall: (p: Person, number: string) => void; onSms: (p: Person) => void; onRoute: (p: Property) => void; /** a way out of the sheet (an address, the client's form) */ onOpen: (href: Href) => void; /** #5105: «＋ Добавить» at the end of the contacts — the office */ onAdd?: (what: PeopleFocus) => void; /** #5124: «＋ Адрес» — the office */ onAddAddress?: () => void }) {
  const { t } = useI18n();
  const addRef = useRef<ComponentRef<typeof View>>(null);
  const [addAt, setAddAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dial = useDialThenAsk();
  const people = peopleOf(c);
  const { db, r, office } = f;
  const star = (on: boolean | undefined, many: number) => (on && many > 1 ? " ★" : "");
  return (
    <View style={{ gap: space[4] }} testID="client-details">
      <ListGroup  testID="client-people">
        {people.flatMap((p, pi) => {
          // the client himself is the header's name: his phones come first, without his name again (#2350, audit 2.4)
          const self = pi === 0 && (!p.name || p.name === c.name);
          // #4259 (design review PR5): another person is ONE row with his first phone and its circles — on its own line under him the
          // number read as the client's third phone. #5105: no initials circle — the name, under it «Супруг(а) · (626) 555-0144» on
          // the same left edge; a long name takes two lines, the line under it wraps whole
          const first = self ? undefined : p.phones[0];
          const who = [t(`person.role.${p.role}` as DictKey), first?.number].filter(Boolean).join(" · ");
          // a language of the person's own, other than the client's
          const lang = p.language && p.language !== people[0]?.language ? t("proto.client.docLang", { lang: p.language.toUpperCase() }) : null;
          return [
          self ? null : <GroupRow
            key={`h${p.id}`}
            compact
            wrap
            testID={`client-person-${p.id}`}
            onPress={onEditPeople}
            title={p.name || c.name}
            lines={[{ text: who, wrap: true }, ...(lang ? [{ text: lang }] : [])]}
            actions={first ? [
              { icon: "phone", a11y: `${t("client.call")} ${p.name || c.name}: ${first.number}`, testID: `client-phone-call-${p.id}-0`, onPress: () => dial(first.number, () => onCall(p, first.number)) },
              ...(first.label === "mobile" ? [{ icon: "sms" as const, a11y: `${t("cc.sms")} ${p.name || c.name}: ${first.number}`, testID: `client-phone-sms-${p.id}-0`, onPress: () => onSms(p) }] : []),
            ] : undefined}
          />,
          ...p.phones.map((ph, i) => (first && i === 0 ? null : 
            <GroupRow
              key={`${p.id}-ph${i}`}
              compact
              testID={`client-phone-${p.id}-${i}`}
              title={ph.number}
              onPress={onEditPeople}
              subtitle={`${t(PHONE_KEY[ph.label] ?? "phone.other")}${star(ph.primary, p.phones.length)}`}
              actions={[
                { icon: "phone", a11y: `${t("client.call")} ${p.name || c.name}: ${ph.number}`, testID: `client-phone-call-${p.id}-${i}`, onPress: () => dial(ph.number, () => onCall(p, ph.number)) },
                ...(ph.label === "mobile" ? [{ icon: "sms" as const, a11y: `${t("cc.sms")} ${p.name || c.name}: ${ph.number}`, testID: `client-phone-sms-${p.id}-${i}`, onPress: () => onSms(p) }] : []),
              ]}
            />
          )),
          ...p.emails.map((e, i) => (
            <GroupRow
              key={`${p.id}-em${i}`}
              compact
              title={e.address}
              onPress={onEditPeople}
              subtitle={`${t("co.email")}${star(e.primary, p.emails.length)}`}
              actions={[{ icon: "mail", a11y: `${t("visit.message")}: ${e.address}`, testID: `client-mail-${p.id}-${i}`, onPress: () => { const u = mailtoHref(e.address); if (u) Linking.openURL(u).catch(() => {}); } }]}
            />
          )),
        ];
        })}
        {onAdd ? (
          <View ref={addRef} collapsable={false}>
            <GroupRow compact testID="client-add-contact" lead={{ icon: "plus" }} title={t("c5105.add")} onPress={() => addRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAddAt({ x, y, w, h }))} />
          </View>
        ) : null}
      </ListGroup>
      {onAdd ? (
        <Menu<PeopleFocus>
          visible={!!addAt}
          anchor={addAt}
          title={t("c5105.add")}
          items={[
            { key: "phone", label: t("co.phone"), icon: "phone" },
            { key: "email", label: t("co.email"), icon: "mail" },
            { key: "person", label: t("c5105.person"), icon: "users" },
          ]}
          onSelect={onAdd}
          onClose={() => setAddAt(null)}
        />
      ) : null}
      {/* #3023 (founder: «сведения пересобрать… адрес для счетов, налог»; design review 27.11): what the invoices need — only when it is
          not the default (a billing address of its own, no sales tax); the value large, its name small under it, as iOS Contacts */}
      {office && (c.billing || c.taxExempt) ? (
        <ListGroup title={t("oc.client.forInvoices")} testID="client-for-invoices">
          {c.billing ? <GroupRow compact title={billingLine(c.billing)} subtitle={t("client.row.billing")} /> : null}
          {c.taxExempt ? <GroupRow compact title={[t("client.f.taxExempt"), c.taxExemptNote].filter(Boolean).join(" · ")} subtitle={t("proto.client.tax")} /> : null}
        </ListGroup>
      ) : null}
      {office ? (
        <ListGroup title={t("proto.client.facts")} testID="client-facts">
          {office && c.sourceId ? <GroupRow compact title={sourceName(db, c.sourceId)} subtitle={t("proto.client.tile.source")} /> : null}
          {/* #4368, rule 33 (DS §13.2): no source — said, and «Указать» opens the client's form where the source is chosen */}
          {office && !c.sourceId ? (
            <GroupRow
              compact
              title={t("lead4368.noSource")}
              subtitle={t("proto.client.tile.source")}
              verb={{ label: t("lead4368.set"), a11y: `${t("lead4368.set")}: ${t("lead.source")}`, onPress: () => onOpen(`/client/edit?id=${c.id}` as Href), testID: "client-source-set" }}
              testID="client-source-none"
            />
          ) : null}
        </ListGroup>
      ) : null}
      {statusOf(c) === "do_not_service" ? <StatusChip status="bad" label={t("client.noServiceHint")} /> : null}
    </View>
  );
}

