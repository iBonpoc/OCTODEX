import { lateAfterOf, companyTz } from "@/features/scheduleSettings";
import { estimateSum } from "@/features/estimate/sumText";
import { joinAddress } from "@/features/addressLine";
import { techPayVisit, visitDueCents } from "@/features/visitDue";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useModulePress } from "@/modules/ModulePlaces";
import { jobDrafts, placeActions } from "@/modules/registry";
import { rhythm, space } from "@octo/design-tokens";
import { jobProfit, useStore } from "@/data/store";
import { findJob } from "@/data/jobs";
import type { Estimate, Visit } from "@/data/types";
import { estimateRow, visitRow, type RowWords } from "@/features/recordRows";
import { jobSectionKeys, jobSectionOf, jobShortLine, type JobSectionKey } from "@/features/job/sections";
import { canOpen, canSeeProfit } from "@/nav/roles";
import { JobOrdersBlock } from "@/features/JobOrdersBlock";
import { canEditOrders, isEmptyDraft, ordersOfJob } from "@/features/purchaseOrders";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { expenseTitle } from "@/features/expenseAmount";
import { ContractStatement } from "@/features/ContractStatement";
import { NextInvoiceCredit } from "@/features/payments/NextInvoiceCredit";
import { AccessNote } from "@/ui/accessNote";
import { PeopleSheet, type PeopleFocus } from "@/features/client/ClientSheets";
import { useDayWord } from "@/features/useDayWord";
import { isOverdue } from "@/data/store";
import { daysOverdue } from "@/data/selectors";
import { jobServable, jobStatusView } from "@/features/jobs";
import { peopleOf } from "@/data/people";
import { cleanPhone, telHref } from "@/features/contactLinks";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { enRouteSms, filterJobHistory, jobHistory, jobPhotoTarget, nextOpenVisit, type JobHistoryFilter, type JobPhotoTarget } from "@/features/jobHistory";
import { usePhotoPick } from "@/features/usePhotoPick";
import { canSeeGateCode } from "@/features/properties";
import { canPlan, isAssigned, isOpenVisit, visitWhen } from "@/features/schedule";
import { completeBlock, jobAwaitingClose, unagreedChangeOrders } from "@/features/jobDone";
import { invoiceOwes, invoicesOwe, sumCents } from "@octo/estimating-engine";
import { contractStarted, contractToInvoiceCents, creditAside, moneyBack, restInvoiceKind } from "@/features/contractKind";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { propertyTitle } from "@/features/properties";
import { JobLinesBlock, canEditJobLines } from "@/features/JobLinesBlock";
import { JobPickSheets, JobTypeTags } from "@/features/JobTypeTags";
import { jobChecklistVisit } from "@/features/checklist";
import { ChecklistEditor } from "@/features/VisitChecklist";
import { ServiceCategoryRow, ServiceCategorySheet } from "@/features/ServiceCategoryPicker";
import { PhotoStrip } from "@/features/PhotoStrip";
import { estView } from "@/features/boards";
import { smsWithBody } from "@/features/sms";
import { lateMinutes } from "@/features/visitStatus";
import { haptics } from "@/ui/haptics";
import { useEnRoute } from "@/features/card/useEnRoute";
import { useToast, useToastShown } from "@/ui/overlays";
import { useWorkOrder } from "@/features/useWorkOrder";
import { CreditNoteChoice } from "@/features/payments/CreditNoteChoice";
import { useConfirm } from "@/ui/confirmDialog";
import { Button, TextField } from "@/ui/controls";
import { ActionRow } from "@/ui/multiValueField";
import { T } from "@/ui/primitives";
import { Card, Empty, Screen, SectionTitle, useFooterShown } from "@/ui/surfaces";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { fabItems } from "@/nav/sections";
import { FilterBar } from "@/ui/filterBar";
import { Banner } from "@/ui/banner";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";
import { jobMain, type MainAction as MainAction0 } from "@/features/card/mainAction";
import { mainLabel, visitTodayOf } from "@/features/card/barStep";
import { ContactRow } from "@/ui/contactRow";
import { HeadSummary } from "@/ui/headSummary";
import type { ContactAction } from "@/ui/listCardLayout";
import { initialsOf } from "@/features/invoice/moneySummary";
import { memberLabel, memberName } from "@/features/team";
import { canSeeJob, canChangeJobCategory } from "@/features/access";
import { invoiceTitle } from "@/features/invoiceTitle";
import { signedText } from "@/i18n/translate";
import { jobCancelRefusal } from "@/features/jobCancel";
import { CancelJobSheet, CancelledJobBody } from "@/features/job/CancelJob";
import { jobFigures, owedByJob, wholeFigures } from "@/features/client/nextStep";
import { jobHeadParts } from "@/features/job/headName";
import { lookAfterToggle, lookItems, useClientLook } from "@/features/client/clientLook";
import { JobLine } from "@/features/job/JobLineView";
import { NO_MONEY, foreignJob, isForeign } from "@/features/foreignDeal";
import { dueUnknown } from "@/features/invoiceStatus";
import { StatusNote } from "@/ui/statusNote";
import { ChangeOrderSheet } from "@/features/changeOrder/ChangeOrderSheet";
import { creditLeft, creditState, nextCreditOf } from "@/features/payments/creditNote";
import { changeOrderView, canWriteChangeOrder, sheetShowsMoney, changeOrdersOf, hasApprovedChangeOrder } from "@/features/changeOrder/changeOrderSheetRule";
import { jobChangeOrdersView } from "@/features/changeOrder/jobChangeOrders";
import { useIdleLinks } from "@/features/changeOrder/linkIdle";

/** the job's sections, in the strip under the header (#5105: five of the card template; an old address — features/job/sections) */
const SECTION_LABEL: Record<JobSectionKey, DictKey> = {
  overview: "client.tab.overview",
  visits: "jobs.visits",
  money: "c5105.money",
  files: "c5105.files",
  history: "c5105.history",
};

/**
 * Работа — the «Объект» template (BUILD-SPEC §2.5, object-cards.html «Работа», design/gorix-ds/GORIX-DS.md §12.11 №6).
 * Screen's job: what is with the job and its next step — the card template of #5105 (docs/design/2026-12-23-cards/SPEC.md, the same
 * as the client's): «JOB-0001 · ◷ статус» over the name, the job's tail and «2 выезда · Alex Petrov» under it with «Наряд» beside →
 * the sum's card «Осталось получить» with «Смета · Оплачено», a tap opens «Деньги» (the office) → the overdue invoice's line → five
 * tabs «Обзор · Выезды · Деньги · Файлы · История» → the bottom bar
 * of a phone (call · SMS · route and the ONE main step by the state table, §2.5; on 820/1280 the step stands in the sum's card).
 * Nothing twice. Rare and dangerous — «⋯», what is made from the job — «＋».
 */
export default function JobScreen() {
  // `co=1` — «⋯ → Доп. работы» of the job's approved estimate: the job opens with the sheet
  const { id, co, tab } = useLocalSearchParams<{ id: string; co?: string; tab?: string }>();
  const store = useStore();
  const idleLinks = useIdleLinks();
  const { db } = store;
  const { t, tn, money, moneyWhole, day, time, duration } = useI18n();
  const help = useHelp("job");
  const toast = useToast();
  const makeWorkOrder = useWorkOrder();
  const [dialog, ask] = useConfirm();
  // #3867 (spec 82 §15.7, crm review п.1): the minus just approved left a credit note — its choice opens once the approval's toast
  // is gone (the demo's note is at once; the cloud's comes with the server's answer). «Вернуть» on the toast takes it all back
  const [creditOf, setCreditOf] = useState<string | null>(null);
  // the note stays once chosen: the sheet closes by `visible`, never cut away mid-close (DS #1163)
  const [creditNoteId, setCreditNoteId] = useState<string | null>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const toastShown = useToastShown();
  // #4140: «＋ → Фото до/после» takes the shot here — into the visit the rule chose (a ref: the hook is set up before the job is known)
  const shotTo = useRef<Extract<JobPhotoTarget, { to: "camera" }> | null>(null);
  const shotSaid = (what: string, undo: ReturnType<typeof store.addPhoto>, batch?: boolean, prep?: true) => {
    if (batch) return undo;
    const v = shotTo.current && store.db.visits.find((x) => x.id === shotTo.current!.visitId);
    toast.show(store.online ? (prep ? t("photoUp.prep.toast") : t("ph4140.added", { what, date: v ? day(v.start) : "" })) : t("offline.queued"), undo);
    return undo;
  };
  const shotWhat = () => t(shotTo.current?.kind === "after" ? "visit.photosAfter" : shotTo.current?.kind === "during" ? "c4185.photosDuring" : "visit.photosBefore");
  const { pick: takeShot, sheet: shotSheet } = usePhotoPick(
    (uri, small, batch) => {
      const to = shotTo.current;
      if (to) return shotSaid(shotWhat(), store.addPhoto(to.visitId, to.kind, uri && small ? { uri, small } : uri), batch);
    },
    (got, batch) => {
      const to = shotTo.current;
      if (to) return shotSaid(shotWhat(), store.addPhoto(to.visitId, to.kind, got), batch, true);
    },
  );
  // the note may not come (taken back by «Вернуть», the server's answer late): the wait ends in a minute — no sheet out of place
  useEffect(() => {
    if (!creditOf) return;
    const stop = setTimeout(() => setCreditOf(null), 60_000);
    return () => clearTimeout(stop);
  }, [creditOf]);
  useEffect(() => {
    if (!creditOf || toastShown) return;
    const n = (db.creditNotes ?? []).find((x) => x.changeOrderId === creditOf);
    if (!n) return;
    setCreditOf(null);
    if (n.status === "open") {
      setCreditNoteId(n.id);
      setCreditOpen(true);
    }
  }, [creditOf, toastShown, db.creditNotes]);
  // the one-press guard of the rest lets go once the job's invoices changed — billed, or taken back by «Вернуть»
  const billed = db.invoices.filter((i) => i.jobId === id).length;
  useEffect(() => setRestSent(false), [billed]);
  const [filter, setFilter] = useState<JobHistoryFilter>("all");
  const [noteText, setNoteText] = useState("");
  const [focusNote, setFocusNote] = useState(false);
  const [restSent, setRestSent] = useState(false);
  // «⌄»: the contacts sheet (#5105); «＋ Добавить» closes it and opens the client's own form in its place (one sheet at a time)
  const [info, setInfo] = useState(false);
  const [addPeople, setAddPeople] = useState<PeopleFocus | undefined>();
  // «Тип работы», «Метки», «Направление» of «⌄»: the picker stands in place of the contacts sheet, then that one comes back
  const [pick, setPick] = useState<"type" | "tags" | "dir" | null>(null);
  // what to do once the contacts sheet has left the screen (one sheet at a time, as the client's card)
  const afterInfo = useRef<(() => void) | null>(null);
  // a row of «Связано» goes to another screen: the sheet does not stay over it
  useFocusEffect(useCallback(() => () => setInfo(false), []));
  const dayWord = useDayWord();
  const [calling, setCalling] = useState<CallPreset | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  // #3131 В3а: «＋ → Доп. работы» opens the sheet of this job
  const [changeOrderOpen, setChangeOrderOpen] = useState(co === "1");
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  // #3124 В1: the same look as the client card («⋯ → Вид»), one value on the device
  const [look, setLook] = useClientLook();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const leaveInfo = (then: () => void) => {
    if (!info) return then();
    afterInfo.current = then;
    setInfo(false);
  };
  // the choice goes to `?tab=` (as the client's card): «назад» leaves the job, not the section
  const open = useCallback((k: JobSectionKey) => {
    setFocusNote(false);
    router.setParams({ tab: k === "overview" ? undefined : k });
  }, []);
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 keep the step in the summary
  const footerOn = useFooterShown();
  // the location question of «Выезжаю» is about the visit the step is made on: today's one when it is mine and not started, else the next open one.
  // A hook: it stands HERE, above the early returns (a cancelled job returns early — the hooks must be the same on every render)
  const consentToday = visitTodayOf(db.visits.filter((v) => v.jobId === id), { me: db.me, members: db.members, now: Date.now(), tz: companyTz(db.company), lateAfterMin: lateAfterOf(db) });
  const consentNext = nextOpenVisit(db, id);
  const enRoute = useEnRoute(consentToday?.onVisit && consentToday.step === "scheduled" ? db.visits.find((v) => v.id === consentToday.id) : consentNext);
  const j = findJob(db, id);
  // #5509: the add-on modules' actions of «＋»; a job of several measurements — a choice before going (a hook too — above the early returns)
  const modules = j ? placeActions("job", store.db.company, { role: store.role, jobId: j.id, propertyId: j.propertyId, ...(j.customerId ? { customerId: j.customerId } : {}), ...(j.estimateId ? { estimateId: j.estimateId, estimate: db.estimates.find((e) => e.id === j.estimateId) } : {}) }, undefined, store.db.moduleData) : [];
  const modulePress = useModulePress(modules);
  if (!j)
    return (
      <Screen title={t("jobs.title")} back={back}>
        <Empty icon="wrench" title={t("clients.empty")} />
      </Screen>
    );
  // a job with no visit of this tech (#868): no access
  if (!canSeeJob(db, { role: store.role, mode: store.mode, me: db.me }, j.id))
    return (
      <Screen title={t("jobs.title")} back={back}>
        <Empty icon="wrench" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );
  // #2015: a cancelled job — StatusPill «Отменена», the reason and its links; no steps (§2.5 last row)
  if (!db.jobs.some((x) => x.id === j.id))
    return (
      <Screen testID="job-screen" title={j.title} back={back}>
        <CancelledJobBody job={j} />
      </Screen>
    );
  const p = db.properties.find((x) => x.id === j.propertyId);
  const c = db.customers.find((x) => x.id === (j.customerId ?? p?.customerId));
  const visits = db.visits.filter((v) => v.jobId === j.id).sort((a, b) => a.start.localeCompare(b.start));
  const next = nextOpenVisit(db, j.id);
  const photoTarget = jobPhotoTarget(next, db.me);
  const chkVisit = jobChecklistVisit(db, store.role, j.id);
  const expenses = db.expenses.filter((x) => x.jobId === j.id);
  const pr = jobProfit(db, j.id);
  const st = jobStatusView[j.status];
  const tel = cleanPhone(c?.phone);
  const [main] = c ? peopleOf(c) : [];
  // «Не обслуживаем» (17-job §11.1): no new visit or estimate from this job; the visit already set is finished as usual
  const servable = jobServable(db, j);
  // #4986 PR-3: another person's deal of a salesman — no sums, no change order, invoice or payment from here
  const foreign = foreignJob(db, j.id);
  const showMoney = canSeeProfit(store.role) && !foreign;
  const office = canPlan([store.role]);
  const invoices = db.invoices.filter((i) => i.jobId === j.id);
  const dueCents = invoicesOwe(invoices);
  const openInvoice = invoices.find((i) => i.totalCents > i.paidCents);
  const estimates = db.estimates.filter((e) => e.id === j.estimateId);
  const orders = ordersOfJob(db, j.id).filter((o) => !isEmptyDraft(o) && (o.status !== "cancelled" || o.lines.length > 0));
  const photos = visits.flatMap((v) => v.photos ?? []);
  const crew = [...new Set(visits.flatMap((v) => v.assigneeIds ?? (v.techId ? [v.techId] : [])))].map((mid) => memberName(db, mid, t) ?? "").filter(Boolean);
  const team = crew.join(", ");
  const addr = joinAddress(p?.address, p?.city) ?? "";
  const gate = p ? canSeeGateCode(db, store.role, p.id) : false;

  // #4259 (crm review PR2): «⌄» calls and writes the person and the number of the pressed row; the contact row — the main person
  const personOf = (id?: string) => (c && id ? peopleOf(c).find((x) => x.id === id) : undefined) ?? main;
  const call = (number?: string, personId?: string) => {
    const href = telHref(number ? cleanPhone(number) : tel);
    if (href) Linking.openURL(href).catch(() => {});
    // wave 6: after «Позвонить» the call is written on this job (the sheet asks the outcome) — on the person called
    setCalling({ subjectType: "job", subjectId: j.id, contactId: personOf(personId)?.id });
  };
  const sms = (number?: string, personId?: string) => {
    // wave 6-3: a ready text in the client's language through the messages sheet; without a person — the phone's SMS
    const who = personOf(personId);
    if (c && who) return setWriting({ owner: { type: "customer", id: c.id }, person: who });
    Linking.openURL(smsWithBody(number ? cleanPhone(number) : tel, "")).catch(() => {});
  };
  // «Маршрут»: the platform's own maps (#2353) through the one shared rule
  const route = () => Linking.openURL(mapsUrl(addr, Platform.OS as OS)).catch(() => {});
  const addNote = () => {
    const body = noteText.trim();
    if (!body) return;
    toast.show(store.online ? t("notes.added") : t("offline.queued"), store.addNote({ subjectType: "job", subjectId: j.id, body, visibility: "team" }));
    setNoteText("");
  };

  // S10: «Да, выполнена» / «Завершить работу» — the office, no open visit (the server checks the same in complete_job)
  const awaiting = jobAwaitingClose(db, j);
  // #2061: the contract's own invoices only (a standalone one is extra work) — as the server's limit
  const rest = contractToInvoiceCents(db, j);
  const complete = async () => {
    const block = completeBlock(db, j);
    if (block === "openVisits") return toast.show(t("job3.done.openVisits"), undefined, { tone: "bad" });
    if (block === "notStarted") return toast.show(t("job3.done.notStarted"), undefined, { tone: "bad" });
    if (block) return;
    // #3868 (spec 82 §14.2 Р6): change orders not agreed yet — one warning; they stay as they are, not in the job's sum
    const unagreed = unagreedChangeOrders(db, j.id);
    if (unagreed.length > 0) {
      const k = await ask({
        title: t("chg.done.title"),
        text: t("chg.done.text", { n: String(unagreed.length) }),
        actions: [
          { key: "back", label: t("chg.done.back"), tone: "cancel", testID: "job-done-co-back" },
          { key: "open", label: t("chg.done.open"), tone: "primary", testID: "job-done-co-open" },
          { key: "done", label: t("chg.done.anyway"), testID: "job-done-co-anyway" },
        ],
        testID: "job-done-co-ask",
      });
      if (k === "open") return router.push(`/change-order/${unagreed[0].id}`);
      if (k !== "done") return;
    }
    toast.show(store.online ? t("job3.done.closed") : t("offline.queued"), store.completeJob(j.id));
  };
  const invoiceRest = () => {
    // one tap = one balance invoice (a double tap before the re-render made two)
    if (restSent) return;
    setRestSent(true);
    // review of #2061: one final per job (the server refuses a second) — with a final already, the rest is a progress invoice
    const credit = nextCreditOf(db, j.id, rest);
    const undo = store.issueInvoice(j.id, restInvoiceKind(db, j.id), rest, t("job3.done.restTitle"));
    // #865: refused (above the contract) — said so, nothing to undo; the button works again
    if (!undo) {
      setRestSent(false);
      toast.show(t("inv.overContract.screen"), undefined, { tone: "bad" });
      return;
    }
    toast.show(!store.online ? t("offline.queued") : credit > 0 ? t("c5161.next.issued", { due: money(sumCents([rest, -credit])) }) : t("job3.done.invoiced"), undo);
  };
  const canSchedule = office && servable && j.status !== "done";
  const schedule = () => router.push(`/job/schedule?jobId=${j.id}`);
  // where «Оплата» leads: the open invoice, else the visit that takes money on site
  // #5303: a technician — an invoice he may take money into now (his visit on site or done), else his visit
  const payInvoice = store.role === "tech" ? invoices.find((i) => i.totalCents > i.paidCents && !!techPayVisit(db, i)) : openInvoice;
  const payTo = foreign ? null : payInvoice ? `/invoice/${payInvoice.id}` : next && visitDueCents(db, next) > 0 ? `/visit/${next.id}` : null;
  const payCents = dueCents || (next ? visitDueCents(db, next) : 0);
  const restShown = office && j.status === "done" && rest > 0 && !restSent;
  const mine = !!next && isAssigned(next, db.me);

  /**
   * The ONE main step by the state table of §2.5: the office closes a job whose visits are over («Нужен ещё выезд» beside it) →
   * bills the rest → the open visit: mine — «Начать выезд» with «В пути» beside it, another's — «Открыть выезд» → the money →
   * a job with no visit gets one → paid and not closed — «Завершить работу».
   */
  type Step = { main: MainAction; second?: MainAction };
  const openVisit = (vid: string) => router.push(`/visit/${vid}`);
  // #4810 (DS §8.9б): the ONE main step comes from the template's table — `jobMain` (features/card/mainAction): a job with no visit
  // today and nothing to bill has NO main button (it was «Начать выезд» for a visit tomorrow); the words are the template's
  // (`card.main.*`), the handlers are this card's own. A visit step (On my way → Arrived → Start → Finish visit) opens the visit,
  // where it is done.
  const todayVisit = visitTodayOf(visits, { me: db.me, members: db.members, now: Date.now(), tz: companyTz(db.company), lateAfterMin: lateAfterOf(db) });
  const main0 = jobMain({
    status: j.status,
    role: store.role,
    visitToday: todayVisit,
    payableCents: payTo ? payCents : 0,
    unbilled: restShown,
    invoiced: contractStarted(db, j.id),
    foreign,
  });
  const todayV = todayVisit ? visits.find((v) => v.id === todayVisit.id) : undefined;
  // #4812 review: «В пути» does the step — as the visit's own screen: the consent question, the step is set (the toast carries «Вернуть»),
  // then the phone's SMS with the time of THIS visit; with no phone the step is still set and the toast says the SMS did not go
  // the one handler of «Выезжаю» for every card (features/card/useEnRoute): the question, the visit's step, the SMS to the client
  const enRouteFor = (v: Visit | undefined) => enRoute.run(v, { customerId: c?.id, tel });
  // the quiet line of a step on a visit of today: «Выезд сегодня в 1:30 PM»
  const todayReason = todayV ? (todayV.allDay ? t("c5105.visitTodayAll") : t("c5105.visitToday", { time: time(todayV.start) })) : "";
  const label = (a: MainAction0) => mainLabel(t as never, a, moneyWhole);
  const step: Step | null = (() => {
    if (!main0) return null;
    switch (main0.key) {
      case "schedule":
        return canSchedule ? { main: { label: label(main0), onPress: schedule, reason: t("job3.noVisit"), testID: "job-next-schedule" } } : null;
      case "collect":
        return payTo ? { main: { label: label(main0), onPress: () => router.push(`${payTo}${payTo.includes("?") ? "&" : "?"}pay=1` as never), reason: payCents > 0 ? `${t("job3.dueNow")} ${moneyWhole(payCents)}` : undefined, testID: "job-next-pay" } } : null;
      case "create_invoice":
        if (foreign) return null;
        return { main: { label: label(main0), onPress: invoiceRest, reason: t("job6.why.rest"), testID: "job-next-rest" } };
      case "mark_done":
        // an unfinished visit (a multi-day job, the crew is out today) — the office cannot close it: no main button, «⋯» tells why
        if (!awaiting && completeBlock(db, j) !== null) return null;
        // the office closes a job whose visits are over («Нужен ещё выезд» beside it, in «⋯» on a phone)
        return office && awaiting
          ? { main: { label: t("job3.done.yes"), onPress: complete, reason: t("job3.done.ask"), testID: "job-next-close" }, second: servable ? { label: t("job3.done.more"), onPress: schedule, testID: "job-next-more" } : undefined }
          : { main: { label: label(main0), onPress: complete, reason: t("proto.job.completeWhy"), testID: "job-next-complete" } };
      case "on_my_way":
        // the step is DONE here, by the same handler as «⋯» «Сообщить «В пути»» (which then leaves the menu)
        return todayVisit ? { main: { label: label(main0), onPress: () => enRouteFor(todayV), reason: todayReason, testID: "job-next-start" } } : null;
      case "arrived":
      case "start":
      case "finish_visit":
      case "reschedule":
        // the card does not do this step (the visit's own screen has the gates: photos, signature) — the button says what it does
        return todayVisit ? { main: { label: t("proto.job.openVisit"), onPress: () => openVisit(todayVisit.id), reason: todayReason, testID: "job-next-start" } } : null;
      default:
        return null;
    }
  })();
  // the hint (rule 34: one place): a late / missed visit of today says so in the tone of the problem, else the step's reason. The bar
  // shows it on a phone, the summary's step on 820 / 1280 (#4810)
  const jobHint: { text: string; tone: "warn" | "bad" | "info" } | undefined =
    todayVisit?.problem && todayV
      ? { text: todayVisit.problem === "late" ? t("v2799.lateFor", { d: duration(lateMinutes(todayV)) }) : t("st.missed"), tone: todayVisit.problem === "late" ? "warn" : "bad" }
      : step?.main.reason
        ? { text: step.main.reason, tone: "info" }
        : undefined;
  const cancelBlocked = jobCancelRefusal(db, j.id, "x", store.role);
  const estimateHref = c ? `/estimate/new?customerId=${c.id}${p ? `&propertyId=${p.id}` : ""}` : null;
  const makes = c && servable ? fabItems("job", store.role, { jobId: j.id, customerId: c.id, propertyId: p?.id, changeOrder: (!foreign && canWriteChangeOrder(db, store.role, j.id)) }) : [];
  // «Создать» (Jobber Create): what is made from the job, the job already filled in
  // DS §12.13.0 part 3 (#4015 PR 6): «Фото» and an add-on module's action (#3247) are made from the job — «＋», not the
  // head's row; the photo is taken on the visit (the next open one), with no visit — the job's photos
  const createItems = [
    ...makes.map((m) => ({ key: m.id, label: t(m.label), icon: m.icon, testID: `job-create-${m.id}` })),
    // #4140 (design-review): the camera step says what it takes — «Фото до» / «Фото после», as the visit's own button; else «Добавить фото»
    { key: "photo", label: photoTarget.to === "camera" ? t(photoTarget.kind === "after" ? "visit.photosAfter" : photoTarget.kind === "during" ? "c4185.photosDuring" : "visit.photosBefore") : t("path.photoAdd"), icon: "camera" as const, testID: "job-photo" },
    ...modules.map((a) => ({ key: `module:${a.module}:${a.id}`, label: t(a.labelKey), icon: a.icon, testID: `module-${a.module}-${a.id}` })),
  ];
  const create = { a11y: `${t("proto.job.create")}: ${j.title}`, items: createItems };
  const addExpense = () => router.push(`/expense/new?jobId=${j.id}`);
  const onCreate = (k: string) => {
    // #4140: my visit on site / at work — the camera at once, the shot into the visit (2 taps, the job stays); else as before
    if (k === "photo") {
      if (photoTarget.to === "camera") {
        shotTo.current = photoTarget;
        return takeShot();
      }
      return photoTarget.to === "visit" ? openVisit(photoTarget.visitId) : open("files");
    }
    const a = modules.find((x) => `module:${x.module}:${x.id}` === k);
    if (a) return modulePress.press(a);
    const m = makes.find((x) => x.id === k);
    // the cost of this job, not of the first visit today
    if (m?.id === "expense") return addExpense();
    if (m?.href) router.push(m.href as never);
    else if (m?.act === "changeOrder") setChangeOrderOpen(true);
  };
  // «⋯»: rare and dangerous, «Отменить работу…» red and last; #4102 п.2: the number left it (it stands over the name) — 6 items, DS menuMaxRows
  const more: MoreAction = [
    // with the bar the step pair is gone from the summary — the awaiting-done question's second answer is here (one step — one place)
    ...(footerOn && step?.second ? [{ key: "stepSecond", label: step.second.label, icon: "calendar" as const, testID: step.second.testID }] : []),
    ...(next && todayVisit?.id === next.id && next.step === "scheduled" && (office || mine) && main0?.key !== "on_my_way" ? [{ key: "enRoute", label: t("job3.more.enRoute"), icon: "navigate" as const, place: "send" as const, testID: "job-act-enRoute" }] : []),
    // the rest is billed from here when «Принять оплату» (the template: a balance first) is the main step — no dead end
    ...(restShown && step?.main.testID !== "job-next-rest" ? [{ key: "invoiceRest", label: t(contractStarted(db, j.id) ? "w2b.job.rest" : "card.main.create_invoice"), icon: "invoice" as const, testID: "job-act-rest" }] : []),
    ...(payTo && step?.main.testID !== "job-next-pay" ? [{ key: "pay", label: t("job3.more.pay"), icon: "dollar" as const, testID: "job-act-pay" }] : []),
    ...(office && j.status !== "done" && j.status !== "unscheduled" && !awaiting && step?.main.testID !== "job-next-complete" ? [{ key: "complete", label: t("job3.done.complete"), icon: "check" as const, testID: "job-act-complete" }] : []),
    // #2015: for the director and the dispatcher, last and red; a refusal is told, not hidden (П7: no dead ends)
    // #5432: a done one keeps it too — pale, the press says why (rule 33); its sheet is its own question (`ownAsk`)
    ...(store.role === "director" || store.role === "dispatcher"
      ? [{ key: "cancel", label: t("job.cancel.menu"), icon: "close" as const, destructive: true, ownAsk: true, dim: !!cancelBlocked, testID: "job-act-cancel" }]
      : []),
    ...lookItems(look, t, "job"),
  ];
  const onMore = (k: string) => {
    if (k === "look.toggle") return setLook(lookAfterToggle(look));
    if (k === "stepSecond") step?.second?.onPress();
    else if (k === "enRoute") enRouteFor(next);
    else if (k === "invoiceRest") invoiceRest();
    else if (k === "pay" && payTo) router.push(`${payTo}${payTo.includes("?") ? "&" : "?"}pay=1` as never);
    else if (k === "complete") complete();
    else if (k === "cancel") {
      if (cancelBlocked) toast.show(t(`job.cancel.why.${cancelBlocked}` as DictKey), undefined, { tone: "bad" });
      else setCancelOpen(true);
    }
  };

  /* ---------- DS §12.13.0 part 3: the client as one row — the name, the job's address; ☎ · SMS · route; the tap opens the client ---------- */
  const who = c?.name ?? tel;
  // the job writes the contact down (wave 6: the call's outcome on this job; 6-3: the SMS in the client's language) — the row only shows it
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : route());
  // «⌄»: the row's own number and person (its mail and route open the phone's own app — ObjectFold)
  const onFoldContact = (a: ContactAction, personId?: string) => leaveInfo(() => (a.kind === "call" ? call(a.value, personId) : sms(a.value, personId)));
  const contact =
    c || tel || addr ? (
      <ContactRow
        testID="job-contact"
        // the street only (review #4085: «4512 Vent…, CA 91423» — the middle cut lost the street the crew needs); the city is the route's
        title={who || p?.address || addr}
        subtitle={who ? p?.address || addr || (p ? t("lead.noAddress") : undefined) : undefined}
        initials={who ? initialsOf(who) : undefined}
        kind="document"
        route
        contact={{ phone: tel || undefined, addr: addr || undefined }}
        onContact={onContact}
        onOpen={c && canOpen(store.role, `/client/${c.id}`) ? () => router.push(`/client/${c.id}`) : undefined}
      />
    ) : null;

  // #4259 (DS §12.13.0 «Что в «⌄»»): the one panel — the client's people, the job's place (its route), «Связано» (the lead, the
  // estimate — `relatedOf`; the invoices are the «Счета» section, the client is the contact row), «Сведения»: the team and «Тип работы · Метки · Направление»
  const details = (
    <ObjectFold
      testID="job-fold"
      people={c ? peopleOf(c) : []}
      name={who ?? ""}
      places={p ? [{ id: p.id, title: propertyTitle(p) || t("lead.noAddress"), sub: p.city || undefined, addr }] : []}
      onContact={onFoldContact}
      peopleTitle={c ? `${t("proto.client.contacts")} · ${peopleOf(c).length}` : undefined}
      placesTitle={t("c5105.addr1")}
      plainPeople
      onAdd={c && store.role !== "tech" && !foreign ? (what) => leaveInfo(() => setAddPeople(what)) : undefined}
      // with the bottom bar (a phone) the client's row is gone — the client and the property are the «⌄» panel's «Связано» rows
      related={{ of: { type: "job", id: j.id }, hide: footerOn ? ["job", "property"] : ["customer", "property", "job"] }}
      facts={
        // one group of rows (design review PR2): «Команда · Тип работы · Метки · Направление»
        <View testID="job-kind">
          <JobTypeTags
            job={j}
            onPick={(k) => leaveInfo(() => setPick(k))}
            canEdit={!foreign && canEditJobLines(store.role)}
            group={(type, tags) => (
              <ListGroup>
                <GroupRow compact testID="job-team" title={t("job3.team")} subtitle={team || t("job3.noTeam")} />
                {type}
                {tags}
                <ServiceCategoryRow group value={j.serviceCategoryId} readOnly={foreign || !canChangeJobCategory(store.role)} onChange={(cid) => toast.show(t("dir.changed"), store.setJobCategory(j.id, cid))} onOpen={() => leaveInfo(() => setPick("dir"))} />
              </ListGroup>
            )}
          />
        </View>
      }
    />
  );

  const { name: headName, rest: headRest } = jobHeadParts(j.title);

  /* ---------- DS §12.13.0 part 4: the sum once — the contract; what came in and what is left on one quiet line; the step as a pair ---------- */
  const exact = showMoney ? jobFigures(j, { ...db, invoices }) : null;
  // whole dollars, as the trio was (#3631: an overview; «Остаток» is the difference of the shown sums); to the cent when they cannot say it (#5093)
  const figs = exact ? wholeFigures(exact, moneyBack(db, j)) : null;
  const figMoney = figs?.exact ? money : moneyWhole;
  const owed = owedByJob(db, j);
  const e0 = estimates[0];
  const workOrder = () => makeWorkOrder(j.id);
  // «Смета $3,420» (the estimate with its change orders) or, with none, «Сумма $680»
  const sumWord = (sum: string) => (hasApprovedChangeOrder(db, j.id) ? `${t("chg.estimatePlus")} ${sum}` : t(e0 ? "c5105.estimate" : "c5105.total", { sum }));
  const summary = (
    <HeadSummary
      testID="job-now"
      label={figs ? t("c5105.toGet") : undefined}
      figure={figs ? (figs.remaining === 0 ? "$0" : figMoney(figs.remaining)) : undefined}
      // #5093: the sum − paid − credit = left
      aside={figs ? [sumWord(figMoney(figs.contract)), t("c5105.paid", { sum: figs.paid === 0 ? "$0" : figMoney(figs.paid) }), ...creditAside(db, j, figs.credit, t, figMoney)] : undefined}
      // #3867: what the client is owed stands beside the rest, never instead of it
      note={figs && owed.cents > 0 ? `${t(owed.word)} ${figMoney(owed.cents)}` : undefined}
      open={figs ? { onPress: () => open("money"), testID: "job-now-open" } : null}
      main={step && !footerOn ? { label: step.main.label, onPress: step.main.onPress, testID: step.main.testID } : null}
      reason={!footerOn ? jobHint?.text : undefined}
      reasonTone={!footerOn && jobHint && jobHint.tone !== "info" ? jobHint.tone : undefined}
      second={step?.second && !footerOn ? { label: step.second.label, onPress: step.second.onPress, testID: step.second.testID } : null}
    />
  );
  // the invoice overdue the longest — its own line under the sum's card, with the way to it
  const late = showMoney ? invoices.filter((i) => i.status !== "void" && i.paidCents < i.totalCents && isOverdue(i.dueDate)).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] : undefined;
  const lateCard = late ? (
    <Card>
      <StatusNote tone="bad" v="body" testID="job-overdue" action={{ label: t("c5105.open"), onPress: () => router.push(`/invoice/${late.id}`), testID: "job-overdue-open" }}>
        {tn("c5105.overdueN", daysOverdue(late.dueDate), { num: late.number ?? "", d: daysOverdue(late.dueDate) })}
      </StatusNote>
    </Card>
  ) : null;
  // under the name: the tail of the job's name, then «2 выезда · Alex Petrov» (the status stands in the kind line over the name)
  const fact = jobShortLine(headRest, visits.length, tn("px1.visitsN" as never, visits.length, { n: visits.length }), crew);
  const words: RowWords = { t: t as RowWords["t"], tn: tn as RowWords["tn"], day: (iso) => day(iso), time };

  /* ---------- «Доп. работы» (#3131 В3а; #3849 — on «Обзор» too, spec 82 §14.4) ---------- */
  // «Доп. работы №N · CO-0001 · статус · +$X» — the money only for who sees it (the tech: number, status and word, §14.5)
  const changeOrders = changeOrdersOf(db, j.id);
  const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${moneyWhole(Math.abs(cents))}`;
  // #5522: the link is made on this phone and not sent yet — never «Отправлено»
  const idleOf = (co: { id: string; status: string }) => co.status === "sent" && idleLinks.includes(co.id);
  const changeOrderCard = (co: (typeof changeOrders)[number], i: number, place: "money" | "overview" = "money") => {
    const v = { ...changeOrderView(co), ...(idleOf(co) ? { l: "chg.link.ready" as const } : {}) };
    return (
      <GroupRow
        key={co.id}
        testID={place === "overview" ? `job-ov-co-${co.id}` : `job-co-${co.id}`}
        lead={{ icon: "hammer" }}
        title={t("chg.row", { n: co.seq ?? i + 1 })}
        // the number of the change is never cut off («Изменение заказа …», #5161)
        wrap
        titleNote={co.number}
        // #5522: what is changed («Убрать D3»), as the document says it — in the client's language
        subtitle={co.reason?.trim() || undefined}
        figureRight
        // on «Обзор» a declined one has no sum (it is not in the job's — design review: it read as counted in the title's sum)
        value={showMoney && !co.amountHidden && !(place === "overview" && co.status === "declined") ? signed(co.amountCents) : undefined}
        status={{ status: v.s, label: t(v.l), draft: v.d }}
        onPress={() => router.push(`/change-order/${co.id}`)}
      />
    );
  };
  const canAddChangeOrder = servable && (!foreign && canWriteChangeOrder(db, store.role, j.id));
  const creditNotes = (db.creditNotes ?? []).filter((n) => n.jobId === j.id);
  const creditNote = creditNoteId ? creditNotes.find((n) => n.id === creditNoteId) : undefined;
  const coView = jobChangeOrdersView(changeOrders, { idle: idleLinks, canWrite: canAddChangeOrder, showMoney });
  // up to 3 rows for who has the «Сметы» tab; the tech has no other list of them — he sees all
  const coShown = coView.kind === "list" ? (showMoney && coView.rows.length > 3 ? 3 : coView.rows.length) : 0;
  const coMarks = coView.kind === "list" ? [coView.notSent ? t("chg.ov.notSent", { n: coView.notSent }) : "", coView.idle ? t("chg.ov.idle", { n: coView.idle }) : "", coView.waiting ? t("chg.ov.waiting", { n: coView.waiting }) : ""].filter(Boolean).join(" · ") : "";
  const coSection =
    coView.kind === "add" ? (
      // none yet: one quiet button under «Позиции» — never a second main step (the tech's main one is «Начать выезд»; crm review)
      <ListGroup testID="job-ov-co-add">
        <ActionRow label={t("chg.ov.add")} icon="plus" tone="acc" inGroup onPress={() => setChangeOrderOpen(true)} />
      </ListGroup>
    ) : coView.kind === "list" ? (
      <View testID="job-ov-co" style={{ gap: space[2] }}>
        <SectionTitle
          title={t(coView.rows.length > 1 ? "chg.titleMany" : "chg.title")}
          right={
            coView.sum !== null ? (
              <View testID="job-ov-co-sum">
                <T v="body" w="semibold" tabular>
                  {signed(coView.sum)}
                </T>
              </View>
            ) : undefined
          }
        />
        {coMarks ? (
          <View testID="job-ov-co-marks">
            <T v="caption" w="medium" tone="mut">
              {coMarks}
            </T>
          </View>
        ) : null}
        <ListGroup separate testID="job-ov-co-rows">
          {coView.rows.slice(0, coShown).map((co) => changeOrderCard(co, changeOrders.indexOf(co), "overview"))}
        </ListGroup>
        {/* #3867 (spec 82 §15.7): the job's credit notes under its change orders — the office's (a tech reads none) */}
        {showMoney && creditNotes.length ? (
          <ListGroup separate testID="job-ov-cn">
            {creditNotes.map((n) => (
              <View key={n.id} testID={`job-ov-cn-${n.id}`}>
                <GroupRow
                  lead={{ icon: "receipt" }}
                  title={`${t("cn.title")} ${n.number}`}
                  value={moneyWhole(n.status === "open" ? creditLeft(n) : n.amountCents)}
                  status={((c) => ({ status: c.name, label: t(c.label) }))(creditState(db, n))}
                  statusBelow
                  chevron
                  onPress={() => router.push(`/credit-note/${n.id}`)}
                />
              </View>
            ))}
          </ListGroup>
        ) : null}
        {coShown < coView.rows.length ? (
          // more than 3 (design review, DS PlaceCard «не больше 3»): the rest in «Деньги», where all of them stand under the estimate
          <ListGroup testID="job-ov-co-all" inset={space[4]}>
            <GroupRow compact chevron title={t("chg.ov.all", { n: coView.rows.length })} onPress={() => open("money")} />
          </ListGroup>
        ) : null}
        {canAddChangeOrder ? (
          <ListGroup testID="job-ov-co-more">
            <ActionRow label={t("chg.ov.add")} icon="plus" tone="acc" inGroup onPress={() => setChangeOrderOpen(true)} />
          </ListGroup>
        ) : null}
      </View>
    ) : null;

  /* ---------- sections ---------- */
  // AccessNote (BUILD-SPEC §1): the first block of the overview; the tech sees the code on the visit day and the day before
  const accessText = p?.accessNotes?.trim();
  const access = p ? (
    <AccessNote
      testID="job-access"
      label={t("job3.access")}
      codeWord={t("prop.gate")}
      text={accessText || undefined}
      code={gate ? p.gateCode || undefined : undefined}
      locked={p.gateCode && !gate ? t("proto.job.gateLater") : undefined}
    />
  ) : null;
  /** the detailed row of a visit, as in every list (features/recordRows) */
  const visitLine = (v: Visit, testID: string) => <GroupRow key={v.id} testID={testID} {...visitRow(db, v, words, visitDueCents(db, v))} onPress={() => openVisit(v.id)} />;
  const profitWords = `${moneyWhole(pr.profit)}${pr.marginPct !== null ? ` · ${signedText(pr.marginPct)}%` : ""}`;
  const ahead = visits.filter((v) => isOpenVisit(v));
  const overview = (
    <>
      {foreign ? <View testID="job-foreign"><StatusNote tone="info">{t("foreign.note")}</StatusNote></View> : null}
      {!servable ? <Banner tone="warn" testID="job-no-service" title={t("client.st.doNotService")} hint={`${t("job5.noService")} ${t("job5.noServiceHint")}`} /> : null}
      {access}
      {/* «Впереди» — every visit still to do, the nearest first */}
      {ahead.length ? (
        <View style={{ gap: rhythm.headGap }} testID="job-ov-next">
          <SectionTitle title={t("c5105.ahead")} />
          <ListGroup separate>{ahead.map((v) => visitLine(v, `job-ov-next-${v.id}`))}</ListGroup>
        </View>
      ) : null}
      {/* «Позиции · N» — the job's own lines (the technician reads them, changes nothing — server: app.is_staff) */}
      <JobLinesBlock job={j} />
      {/* #4259: «Связано», the team and «Тип работы · Метки · Направление» are in «⌄» (one panel on every object) */}
      {/* #3849 (decision #3848): the job's change orders on its main page — the tech finds his own here */}
      {coSection}
      {showMoney && canAddChangeOrder ? jobDrafts(store.db.company).map(({ key, Rows }) => <Rows key={key} jobId={j.id} />) : null}
      {showMoney && (j.amountCents > 0 || expenses.length > 0) ? (
        <ListGroup separate testID="job-facts">
          <GroupRow testID="job-profit" title={t("proto.job.profitNow")} value={profitWords} chevron onPress={() => open("money")} />
        </ListGroup>
      ) : null}
      {j.description ? (
        <View style={{ gap: space[1] }}>
          <SectionTitle title={t("job3.desc")} />
          <T v="body">{j.description}</T>
        </View>
      ) : null}
    </>
  );

  const visitsSection = (
    <>
      {visits.length ? (
        // #3022: each record its own frame
        <ListGroup separate testID="job-visits">
          {visits.map((v) => visitLine(v, `job-visit-${v.id}`))}
        </ListGroup>
      ) : (
        <Empty icon="calendar" title={t("job3.noVisit")} />
      )}
      {canSchedule ? (
        <View testID="job-schedule">
          <ActionRow label={t("c5105.visit")} icon="plus" onPress={schedule} />
        </View>
      ) : null}
      {/* #606: the office edits the checklist of the job's first visit not started yet — the same editor as on the visit */}
      {chkVisit ? <ChecklistEditor key={chkVisit.id} v={chkVisit} title={t("chk4.jobVisit", { date: `${day(chkVisit.start)} · ${visitWhen(chkVisit, time, t("plan5.allDay"), false)}` })} /> : null}
    </>
  );

  /* ---------- «Деньги»: «Сметы», «Счета», «Расходы», «Заказы поставщику» — each under its title with its «＋» at the right ---------- */
  // #5105: a row of «Деньги» says its number and its sum in one line («EST-0005 · $3,420»)
  const estimateCard = (e: Estimate) => {
    const v = estView(e);
    const sum = (isForeign(e) ? NO_MONEY : estimateSum(e, moneyWhole, t));
    const row = estimateRow(e, sum, { status: v.s, label: t(v.l) }, words);
    return <GroupRow key={e.id} testID={`job-estimate-${e.id}`} {...row} title={[e.number, sum].filter(Boolean).join(" · ")} value={undefined} onPress={() => router.push(`/estimate/${e.id}`)} />;
  };
  const newEstimate = office && estimateHref && !j.estimateId && makes.some((m) => m.id === "estimate") ? () => router.push(estimateHref as never) : undefined;
  const ordersShown = (canEditOrders(store.role) && !db.purchaseOrdersLegacy) || orders.length > 0;
  const titleAdd = (testID: string, label: string, onPress: () => void) => <Button testID={testID} label={label} icon="plus" size="sm" variant="ghost" tone="acc" onPress={onPress} />;
  const moneySection = (
    <>
      {/* #4986 PR-3: another person's deal — its sums and invoices are not the salesman's (the server gives none; never «К оплате $0») */}
      {showMoney ? (
        <View style={{ gap: rhythm.blockGap }} testID="job-money">
          <View style={{ gap: rhythm.headGap }}>
            {/* #5124 п.14: with an invoice and no estimate there is nothing to say about estimates */}
            {estimates.length || changeOrders.length || newEstimate || !invoices.length ? (
              <SectionTitle title={t("cl6.tab.estimates")} right={newEstimate ? titleAdd("job-rel-new-estimate", t("cc.kind.estimate"), newEstimate) : undefined} />
            ) : null}
            {estimates.length || changeOrders.length ? (
              <ListGroup separate testID="job-estimates">
                {estimates.map(estimateCard)}
                {changeOrders.map((co, i) => changeOrderCard(co, i))}
              </ListGroup>
            ) : invoices.length === 0 ? (
              // #5124 п.14: a job with no estimate says so
              <View testID="job-money-no-estimate">
                <Empty icon="invoice" title={t("visitP2.att.noEstimateChip")} />
              </View>
            ) : null}
          </View>
          {j.amountCents > 0 || invoices.length ? (
            <ContractStatement jobId={j.id} hideContract quiet split />
          ) : (
            <View style={{ gap: rhythm.headGap }}>
              <SectionTitle title={t("client.invoices")} />
              <Empty icon="invoice" title={t("job6.noInvoices")} />
            </View>
          )}
        </View>
      ) : !foreign ? (
        // the technician: only «К оплате» and the invoices of his job (13 §3.4 «Деньги», 15-flows §4 в. 3)
        <View style={{ gap: space[3] }}>
          <SectionTitle title={t("client.invoices")} />
          <ListGroup testID="job-due" inset={space[4]}>
            <GroupRow title={t("job3.dueNow")} value={moneyWhole(payCents)} />
            {invoices.map((i) => (
              <GroupRow
                key={i.id}
                compact
                testID={`job-invoice-${i.id}`}
                title={(i.title && invoiceTitle(i, t)) || i.number || t("inv.title")}
                subtitle={i.title ? i.number : undefined}
                // #5146: nothing to take of an invoice whose sums did not come: «Оплачен» by the server's word, else (money on its way, a recurring one) «—»
                value={dueUnknown(i) ? NO_MONEY : i.amountHidden && invoiceOwes(i) === 0 ? t("money.paid") : moneyWhole(invoiceOwes(i))}
                onPress={() => router.push(`/invoice/${i.id}`)}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}
      {ordersShown ? <JobOrdersBlock job={j} /> : null}
      {showMoney ? (
        <View style={{ gap: space[2] }}>
          <SectionTitle title={t("jobs.expenses")} right={<View testID="job-add-expense">{titleAdd("job-add-expense-btn", t("c5105.receipt"), addExpense)}</View>} />
          {expenses.length ? (
            <ListGroup separate testID="job-expenses">
              {expenses.map((x) => (
                <GroupRow
                  key={x.id}
                  testID={`job-expense-${x.id}`}
                  chevron
                  onPress={() => router.push(`/expense/${x.id}?jobId=${j.id}`)}
                  lead={{ icon: "receipt" }}
                  title={`${expenseTitle(x, (k) => t(`exp.cat.${k}` as DictKey))} · ${moneyWhole(x.amountCents)}`}
                  subtitle={`${t(`exp.cat.${x.category}` as DictKey)} · ${dayWord(x.at, true)}`}
                />
              ))}
            </ListGroup>
          ) : null}
          {j.amountCents > 0 || expenses.length > 0 ? (
            <ListGroup separate testID="job-money-profit">
              {/* #5208: the sum of the receipts — only where there is more than one to add */}
              {expenses.length > 1 ? <GroupRow testID="job-expenses-total" title={t("c5105.expTotal")} value={moneyWhole(sumCents(expenses.map((x) => x.amountCents)))} /> : null}
              <GroupRow title={t("c5105.profit")} value={profitWords} />
            </ListGroup>
          ) : null}
        </View>
      ) : null}
    </>
  );

  const photosSection = photos.length ? (
    // the photos of the job's visits, shown only (they are taken on the visit)
    <PhotoStrip photos={photos} />
  ) : (
    // rule 33: the way to a photo — the same action as «＋» (the visit's camera); with no visit to take it on, the visit first
    <Empty
      icon="camera"
      title={t("job6.noPhotos")}
      action={
        photoTarget.to !== "photos" ? (
          <Button testID="job-files-add" label={t("path.photoAdd")} icon="camera" size="sm" variant="secondary" onPress={() => onCreate("photo")} />
        ) : canSchedule ? (
          <Button testID="job-files-add" label={t("c5105.addVisit")} icon="plus" size="sm" variant="secondary" onPress={schedule} />
        ) : undefined
      }
    />
  );

  const items = filterJobHistory(jobHistory(db, j.id, store.role), filter);
  const historySection = (
    <>
      {/* the note composer on top, the job's history under it (one list, 17-job §7.1); the lane filters it (spec 56 §3.1) */}
      <TextField
        type="note"
        autoFocus={focusNote}
        value={noteText}
        onChangeText={setNoteText}
        label={t("notes.new")} placeholder={t("notes.placeholder")}
        action={{ icon: "send", label: t("notes.add"), onPress: addNote }}
      />
      <View testID="job-history-filter">
        <FilterBar<JobHistoryFilter>
          value={filter}
          onChange={setFilter}
          items={[
            { key: "all", label: t("job3.f.all") },
            { key: "action", label: t("job3.f.action") },
            { key: "note", label: t("job3.f.note") },
            { key: "call", label: t("job3.f.call") },
          ]}
        />
      </View>
      {items.length ? (
        <ListGroup separate testID="job-history">
          {items.map((e) => (
            <GroupRow
              key={e.id}
              lead={{ icon: e.icon }}
              title={t(e.title)}
              subtitle={[day(e.at), e.reason ? t(e.reason) : undefined, e.detail].filter(Boolean).join(" · ")}
              value={e.cents !== undefined ? moneyWhole(e.cents) : undefined}
              onPress={e.href ? () => router.push(e.href as never) : undefined}
            />
          ))}
        </ListGroup>
      ) : (
        <Empty icon="history" title={t("job3.h.empty")} />
      )}
    </>
  );

  /* ---------- the strip: what the role sees; the counts as before (job.jpg «Выезды 2», «Счета 1» — now on «Деньги») ---------- */
  // without the sums «Деньги» is what there is to take, the invoices and the orders: none of them — no tab
  const keys = jobSectionKeys({ sums: showMoney, invoices: !foreign && (invoices.length > 0 || payCents > 0), orders: ordersShown });
  const counts: Partial<Record<JobSectionKey, number>> = { visits: visits.length };
  const asked = jobSectionOf(tab);
  const current: JobSectionKey = keys.includes(asked) ? asked : "overview";
  const body = current === "visits" ? visitsSection : current === "money" ? moneySection : current === "files" ? photosSection : current === "history" ? historySection : overview;

  // #5161: «Счёт на остаток» is on this screen (the step or «⋯») — what comes off it; «Обзор» only: on «Деньги» the statement says it already
  const restCredit = restShown && !foreign && (look === "line" || current === "overview") ? <NextInvoiceCredit jobId={j.id} amountCents={rest} /> : null;

  // #4692: the bottom bar on a phone — why this step (hint), Call · Text · Route of the client, the one step
  const cardBar = footerOn ? (
    <CardBar
      testID="job-bar"
      // the next visit is already the line under the title — never twice (and never cut): the hint says only a reason that line does not
      // the news in the status tone (the bar's hint: strong), the quiet reason in text
      hint={jobHint ? (jobHint.tone === "info" ? { text: jobHint.text, tone: "info" } : { strong: jobHint.text.split(" · ")[0]!, text: jobHint.text.split(" · ").slice(1).join(" · ") || undefined, tone: jobHint.tone }) : undefined}
      side={cardSide({
        t,
        id: "job-contact",
        name: c?.name ?? "",
        phone: tel || undefined,
        address: addr || undefined,
        onCall: () => call(),
        onText: () => sms(),
        onRoute: route,
        onFixPhone: () => (c && canOpen(store.role, `/client/${c.id}`) ? router.push(`/client/${c.id}`) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
        onFixAddress: () => (p && canOpen(store.role, `/property/${p.id}`) ? router.push(`/property/${p.id}`) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
      })}
      main={step ? { label: step.main.label, onPress: step.main.onPress, testID: step.main.testID } : undefined}
    />
  ) : undefined;
  return (
    <>
      {dialog}
      {shotSheet}
      {enRoute.sheet}
      <ObjectScreen<JobSectionKey>
        testID="job-screen"
        help={help}
        back={back}
        header={{
          testID: "job-head",
          // v2 «Bathroom remodel | vanity, toilet, tile»: the name before «:» is the big title, the rest the line right of the rule
          title: headName,
          // #3770 (the founder 03.12: «В работах я вообще не увидел статус»): the status under the name in its tone, as on every
          // object (§12.13) and in both looks — it left the «Сейчас» card (nothing twice, #2350)
          status: { name: st.status, label: t(st.label) },
          // #5105: the number over the name (the client is the row's «‹ Sarah Mitchell»); #4102 п.2: the only place of the number
          record: j.number || undefined,
          recordOwner: c?.name,
          // the client's row, the sum the summary's (DS §12.13.0; nothing twice, #2350)
          details,
          open: info,
          onToggle: setInfo,
          detailsSheet: {
            title: t("c5105.contactsAddr"),
            onExited: () => {
              const then = afterInfo.current;
              afterInfo.current = null;
              then?.();
            },
          },
          labels: { expand: t("proto.job.expand"), collapse: t("proto.job.collapse"), more: (n) => t("proto.job.moreN", { n }) },
        }}
        subtitle={fact}
        statusLine
        subtitleAside={<Button testID="job-pdf" label={t("wo.title")} icon="doc" size="phone" variant="secondary" onPress={() => void workOrder()} />}
        now={
          lateCard || restCredit ? (
            <>
              {lateCard}
              {restCredit}
            </>
          ) : null
        }
        contact={look === "line" || footerOn ? undefined : contact}
        cardBar={cardBar}
        summary={look === "line" ? undefined : summary}
        sections={look === "line" ? [] : keys.map((k) => ({ key: k, label: t(SECTION_LABEL[k]), count: counts[k] || undefined }))}
        section={current}
        onSection={open}
        sectionsLabel={t("proto.job.sections")}
        sectionsLook="fit"
        more={more}
        onMore={onMore}
        create={create}
        onCreate={onCreate}
      >
        {look === "line" ? (
          <JobLine jobId={j.id} showMoney={showMoney} main={footerOn ? undefined : step?.main} add={create?.items ?? []} onAdd={onCreate} />
        ) : (
          <View testID={`job-section-${current}`} style={{ gap: rhythm.blockGap }}>
            {body}
          </View>
        )}
      </ObjectScreen>
      {modulePress.ui}
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
      {c ? <PeopleSheet visible={!!addPeople} focus={addPeople} customer={c} onExited={() => setInfo(true)} onClose={() => setAddPeople(undefined)} /> : null}
      <JobPickSheets job={j} sheet={pick === "dir" ? null : pick} onClose={() => setPick(null)} onExited={() => setInfo(true)} />
      <ServiceCategorySheet value={j.serviceCategoryId} visible={pick === "dir"} onChange={(cid) => toast.show(t("dir.changed"), store.setJobCategory(j.id, cid))} onClose={() => setPick(null)} onExited={() => setInfo(true)} />
      <CancelJobSheet jobId={j.id} visible={cancelOpen} onClose={() => setCancelOpen(false)} />
      <ChangeOrderSheet jobId={j.id} visible={changeOrderOpen && (!foreign && canWriteChangeOrder(db, store.role, j.id))} onClose={() => setChangeOrderOpen(false)} clientName={c?.name ?? ""} customerId={c?.id} showMoney={sheetShowsMoney(store.role)} onCreditNote={setCreditOf} />
      {creditNote ? <CreditNoteChoice note={creditNote} visible={creditOpen} onClose={() => setCreditOpen(false)} /> : null}
    </>
  );
}
