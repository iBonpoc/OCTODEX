import { lateAfterOf, companyTz } from "@/features/scheduleSettings";
import { joinAddress } from "@/features/addressLine";
import { recordOverKeepNumber } from "@/ui/recordLine";
import { visitDueCents } from "@/features/visitDue";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { placeActions } from "@/modules/registry";
import { space } from "@octo/design-tokens";
import { jobProfit, useStore } from "@/data/store";
import { findJob } from "@/data/jobs";
import type { Estimate, Visit } from "@/data/types";
import { canOpen, canSeeProfit } from "@/nav/roles";
import { JobOrdersBlock } from "@/features/JobOrdersBlock";
import { canEditOrders, ordersOfJob } from "@/features/purchaseOrders";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { expenseTitle } from "@/features/expenseAmount";
import { ContractStatement } from "@/features/ContractStatement";
import { jobServable, jobStatusView } from "@/features/jobs";
import { peopleOf } from "@/data/people";
import { cleanPhone, telHref } from "@/features/contactLinks";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { enRouteSms, filterJobHistory, jobHistory, jobPhotoTarget, nextOpenVisit, type JobHistoryFilter, type JobPhotoTarget } from "@/features/jobHistory";
import { usePhotoPick } from "@/features/usePhotoPick";
import type { PickedPhoto } from "@/data/photoShrink";
import { canSeeGateCode } from "@/features/properties";
import { canPlan, isAssigned, visitWhen } from "@/features/schedule";
import { completeBlock, jobAwaitingClose, unagreedChangeOrders } from "@/features/jobDone";
import { invoiceOwes, invoicesOwe, sumCents } from "@octo/estimating-engine";
import { contractToInvoiceCents, creditText, restInvoiceKind } from "@/features/contractKind";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { propertyTitle } from "@/features/properties";
import { JobLinesBlock, canEditJobLines } from "@/features/JobLinesBlock";
import { JobTypeTags } from "@/features/JobTypeTags";
import { jobChecklistVisit } from "@/features/checklist";
import { ChecklistEditor } from "@/features/VisitChecklist";
import { ServiceCategoryRow } from "@/features/ServiceCategoryPicker";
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
import { visitStatus } from "@/features/visits";
import { Button, IconButton, TextField } from "@/ui/controls";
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
import { jobFigures, wholeFigures } from "@/features/client/nextStep";
import { jobHeadParts } from "@/features/job/headName";
import { lookAfterToggle, lookItems, useClientLook } from "@/features/client/clientLook";
import { JobLine } from "@/features/job/JobLineView";
import { cashOr, foreignJob, isForeign } from "@/features/foreignDeal";
import { StatusNote } from "@/ui/statusNote";
import { ChangeOrderSheet } from "@/features/changeOrder/ChangeOrderSheet";
import { creditLeft } from "@/features/payments/creditNote";
import { CHANGE_ORDER_VIEW, canWriteChangeOrder, sheetShowsMoney, changeOrdersOf, hasApprovedChangeOrder } from "@/features/changeOrder/changeOrderSheetRule";
import { jobChangeOrdersView } from "@/features/changeOrder/jobChangeOrders";

/** the job's sections, in the strip under the header (BUILD-SPEC §2.5) */
type Section = "overview" | "visits" | "estimates" | "invoices" | "expenses" | "orders" | "photos" | "notes";
const SECTION_LABEL: Record<Section, DictKey> = {
  overview: "client.tab.overview",
  visits: "jobs.visits",
  estimates: "client.estimates",
  invoices: "client.invoices",
  expenses: "jobs.expenses",
  orders: "job6.s.orders",
  photos: "cc.photos",
  notes: "client.row.notes",
};

/**
 * Работа — the «Объект» template (BUILD-SPEC §2.5, object-cards.html «Работа», design/gorix-ds/GORIX-DS.md §12.11 №6).
 * Screen's job: what is with the job and its next step — the same object system as the client (DS §12.12 «Объект», #2350):
 * the one header «Bathroom remodel | ◷ Запланирована» («Клиент ›» only when «‹» does not already name him) → QuickActions row
 * «Позвонить · SMS · Маршрут · Фото» → the «Сейчас» card: the next visit and who, the address small (→ «Маршрут»), the three
 * figures «Смета · Оплачено · Остаток» (the office) and the ONE main step inside by the state table (§2.5; the technician on his
 * own visit gets «В пути» beside it) → the sections strip → the open section. Nothing twice: the sum lives in the figures only, the
 * address in the card only. Rare and dangerous — «⋯», what is made from the job — «＋».
 */
export default function JobScreen() {
  // `co=1` — «⋯ → Доп. работы» of the job's approved estimate: the job opens with the sheet
  const { id, co } = useLocalSearchParams<{ id: string; co?: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, moneyWhole, day, time, duration } = useI18n();
  const help = useHelp("job");
  const toast = useToast();
  const makeWorkOrder = useWorkOrder();
  const [dialog, ask] = useConfirm();
  const [tab, setTab] = useState<Section>("overview");
  // #3867 (spec 82 §15.7, crm review п.1): the minus just approved left a credit note — its choice opens once the approval's toast
  // is gone (the demo's note is at once; the cloud's comes with the server's answer). «Вернуть» on the toast takes it all back
  const [creditOf, setCreditOf] = useState<string | null>(null);
  // the note stays once chosen: the sheet closes by `visible`, never cut away mid-close (DS #1163)
  const [creditNoteId, setCreditNoteId] = useState<string | null>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const toastShown = useToastShown();
  // #4140: «＋ → Фото до/после» takes the shot here — into the visit the rule chose (a ref: the hook is set up before the job is known)
  const shotTo = useRef<Extract<JobPhotoTarget, { to: "camera" }> | null>(null);
  const shotSaid = (what: string, undo: ReturnType<typeof store.addPhoto>, prep?: true) => {
    const v = shotTo.current && store.db.visits.find((x) => x.id === shotTo.current!.visitId);
    toast.show(store.online ? (prep ? t("photoUp.prep.toast") : t("ph4140.added", { what, date: v ? day(v.start) : "" })) : t("offline.queued"), undo);
  };
  const shotWhat = () => t(shotTo.current?.kind === "after" ? "visit.photosAfter" : shotTo.current?.kind === "during" ? "c4185.photosDuring" : "visit.photosBefore");
  const takeShot = usePhotoPick(
    (uri, small) => {
      const to = shotTo.current;
      if (to) shotSaid(shotWhat(), store.addPhoto(to.visitId, to.kind, uri && small ? { uri, small } : uri));
    },
    (got: Extract<PickedPhoto, { preparing: unknown }>) => {
      const to = shotTo.current;
      if (to) shotSaid(shotWhat(), store.addPhoto(to.visitId, to.kind, got), true);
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
  const [filter, setFilter] = useState<JobHistoryFilter>("all");
  const [noteText, setNoteText] = useState("");
  const [focusNote, setFocusNote] = useState(false);
  const [restSent, setRestSent] = useState(false);
  const [calling, setCalling] = useState<CallPreset | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  // #3131 В3а: «＋ → Доп. работы» opens the sheet of this job
  const [changeOrderOpen, setChangeOrderOpen] = useState(co === "1");
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  // #3124 В1: the same look as the client card («⋯ → Вид»), one value on the device
  const [look, setLook] = useClientLook();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const open = useCallback((k: Section) => {
    setFocusNote(false);
    setTab(k);
  }, []);
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 keep the step in the summary
  const footerOn = useFooterShown();
  // the location question of «Выезжаю» is about the visit the step is made on: today's one when it is mine and not started, else the next open one.
  // A hook: it stands HERE, above the early returns (a cancelled job returns early — the hooks must be the same on every render)
  const consentToday = visitTodayOf(db.visits.filter((v) => v.jobId === id), { me: db.me, members: db.members, now: Date.now(), tz: companyTz(db.company), lateAfterMin: lateAfterOf(db) });
  const consentNext = nextOpenVisit(db, id);
  const enRoute = useEnRoute(consentToday?.onVisit && consentToday.step === "scheduled" ? db.visits.find((v) => v.id === consentToday.id) : consentNext);
  const j = findJob(db, id);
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
  const orders = ordersOfJob(db, j.id).filter((o) => o.status !== "cancelled");
  const photos = visits.flatMap((v) => v.photos ?? []);
  const team = [...new Set(visits.flatMap((v) => v.assigneeIds ?? (v.techId ? [v.techId] : [])))]
    .map((mid) => memberName(db, mid, t))
    .filter(Boolean)
    .join(", ");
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
    if (block === "openVisits") return toast.show(t("job3.done.openVisits"));
    if (block === "notStarted") return toast.show(t("job3.done.notStarted"));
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
    const undo = store.issueInvoice(j.id, restInvoiceKind(db, j.id), rest, t("job3.done.restTitle"));
    // #865: refused (above the contract) — said so, nothing to undo; the button works again
    if (!undo) {
      setRestSent(false);
      toast.show(t("inv.overContract.screen"));
      return;
    }
    toast.show(store.online ? t("job3.done.invoiced") : t("offline.queued"), undo);
  };
  const canSchedule = office && servable && j.status !== "done";
  const schedule = () => router.push(`/job/schedule?jobId=${j.id}`);
  // where «Оплата» leads: the open invoice, else the visit that takes money on site
  const payTo = foreign ? null : openInvoice ? `/invoice/${openInvoice.id}` : next && visitDueCents(db, next) > 0 ? `/visit/${next.id}` : null;
  const payCents = dueCents || (next ? visitDueCents(db, next) : 0);
  const restShown = office && j.status === "done" && rest > 0 && !restSent;
  const mine = !!next && isAssigned(next, db.me);
  const nextWhen = next ? `${day(next.start)} ${visitWhen(next, time, t("plan5.allDay"), false)}` : "";
  const nextWho = next ? (memberLabel(db.members.find((m) => m.id === next.techId), t) ?? t("sch.noTech")) : "";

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
    foreign,
  });
  const todayV = todayVisit ? visits.find((v) => v.id === todayVisit.id) : undefined;
  // #4812 review: «В пути» does the step — as the visit's own screen: the consent question, the step is set (the toast carries «Вернуть»),
  // then the phone's SMS with the time of THIS visit; with no phone the step is still set and the toast says the SMS did not go
  // the one handler of «Выезжаю» for every card (features/card/useEnRoute): the question, the visit's step, the SMS to the client
  const enRouteFor = (v: Visit | undefined) => enRoute.run(v, { customerId: c?.id, tel });
  const todayWhen = todayV ? `${day(todayV.start)} ${visitWhen(todayV, time, t("plan5.allDay"), false)}` : nextWhen;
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
        return todayVisit ? { main: { label: label(main0), onPress: () => enRouteFor(todayV), reason: t("proto.job.nextVisit", { when: todayWhen, who: nextWho }), testID: "job-next-start" } } : null;
      case "arrived":
      case "start":
      case "finish_visit":
      case "reschedule":
        // the card does not do this step (the visit's own screen has the gates: photos, signature) — the button says what it does
        return todayVisit ? { main: { label: t("proto.job.openVisit"), onPress: () => openVisit(todayVisit.id), reason: t("proto.job.nextVisit", { when: todayWhen, who: nextWho }), testID: "job-next-start" } } : null;
      default:
        return null;
    }
  })();
  // the hint (rule 34: one place): a late / missed visit of today says so in the tone of the problem (the status line under the title does
  // not repeat it), else the step's reason when the visit line is not there. The bar shows it on a phone, the summary's step on 820 / 1280 (#4810)
  const jobHint: { text: string; tone: "warn" | "bad" | "info" } | undefined =
    todayVisit?.problem && todayV
      ? { text: todayVisit.problem === "late" ? t("v2799.lateFor", { d: duration(lateMinutes(todayV)) }) : t("st.missed"), tone: todayVisit.problem === "late" ? "warn" : "bad" }
      : !next && step?.main.reason
        ? { text: step.main.reason, tone: "info" }
        : undefined;
  const cancelBlocked = jobCancelRefusal(db, j.id, "x", store.role);
  const estimateHref = c ? `/estimate/new?customerId=${c.id}${p ? `&propertyId=${p.id}` : ""}` : null;
  const makes = c && servable ? fabItems("job", store.role, { jobId: j.id, customerId: c.id, propertyId: p?.id, changeOrder: (!foreign && canWriteChangeOrder(db, store.role, j.id)) }) : [];
  // «Создать» (Jobber Create): what is made from the job, the job already filled in
  // DS §12.13.0 part 3 (#4015 PR 6): «Фото» and an add-on module's action (#3247) are made from the job — «＋», not the
  // head's row; the photo is taken on the visit (the next open one), with no visit — the job's photos
  const modules = placeActions("job", store.db.company, { role: store.role, jobId: j.id, propertyId: j.propertyId, ...(j.customerId ? { customerId: j.customerId } : {}), ...(j.estimateId ? { estimateId: j.estimateId } : {}) }, undefined, store.db.moduleData);
  const createItems = [
    ...makes.map((m) => ({ key: m.id, label: t(m.label), icon: m.icon, testID: `job-create-${m.id}` })),
    // #4140 (design-review): the camera step says what it takes — «Фото до» / «Фото после», as the visit's own button; else «Добавить фото»
    { key: "photo", label: photoTarget.to === "camera" ? t(photoTarget.kind === "after" ? "visit.photosAfter" : photoTarget.kind === "during" ? "c4185.photosDuring" : "visit.photosBefore") : t("path.photoAdd"), icon: "camera" as const, testID: "job-photo" },
    ...modules.map((a) => ({ key: `module:${a.module}:${a.id}`, label: t(a.labelKey), icon: a.icon, testID: `module-${a.module}-${a.id}` })),
  ];
  const create = { a11y: `${t("proto.job.create")}: ${j.title}`, items: createItems };
  const onCreate = (k: string) => {
    // #4140: my visit on site / at work — the camera at once, the shot into the visit (2 taps, the job stays); else as before
    if (k === "photo") {
      if (photoTarget.to === "camera") {
        shotTo.current = photoTarget;
        return void takeShot();
      }
      return photoTarget.to === "visit" ? openVisit(photoTarget.visitId) : open("photos");
    }
    const a = modules.find((x) => `module:${x.module}:${x.id}` === k);
    if (a) return router.push(a.href as Href);
    const m = makes.find((x) => x.id === k);
    if (m?.href) router.push(m.href as never);
    else if (m?.act === "changeOrder") setChangeOrderOpen(true);
  };
  // «⋯»: rare and dangerous, «Отменить работу…» red and last; #4102 п.2: the number left it (it stands over the name) — 6 items, DS menuMaxRows
  const more: MoreAction = [
    // with the bar the step pair is gone from the summary — the awaiting-done question's second answer is here (one step — one place)
    ...(footerOn && step?.second ? [{ key: "stepSecond", label: step.second.label, icon: "calendar" as const, testID: step.second.testID }] : []),
    ...(next && todayVisit?.id === next.id && next.step === "scheduled" && (office || mine) && main0?.key !== "on_my_way" ? [{ key: "enRoute", label: t("job3.more.enRoute"), icon: "navigate" as const, place: "send" as const, testID: "job-act-enRoute" }] : []),
    // «Наряд» is the summary's «Открыть PDF» button only (design review 19.12: not twice) — the «Линия работы» look has no summary: it is here
    ...(look === "line" ? [{ key: "workOrder", label: t("wo.open"), icon: "doc" as const, testID: "job-act-work-order" }] : []),
    // the rest is billed from here when «Принять оплату» (the template: a balance first) is the main step — no dead end
    ...(restShown && step?.main.testID !== "job-next-rest" ? [{ key: "invoiceRest", label: t("w2b.job.rest"), icon: "invoice" as const, testID: "job-act-rest" }] : []),
    ...(payTo && step?.main.testID !== "job-next-pay" ? [{ key: "pay", label: t("job3.more.pay"), icon: "dollar" as const, testID: "job-act-pay" }] : []),
    ...(office && j.status !== "done" && j.status !== "unscheduled" && !awaiting && step?.main.testID !== "job-next-complete" ? [{ key: "complete", label: t("job3.done.complete"), icon: "check" as const, testID: "job-act-complete" }] : []),
    // #2015: for the director and the dispatcher, last and red; a refusal is told, not hidden (П7: no dead ends)
    ...(j.status !== "done" && (store.role === "director" || store.role === "dispatcher")
      ? [{ key: "cancel", label: t("job.cancel.menu"), icon: "close" as const, destructive: true, dim: !!cancelBlocked, testID: "job-act-cancel" }]
      : []),
    ...lookItems(look, t, "job"),
  ];
  const onMore = (k: string) => {
    if (k === "look.toggle") return setLook(lookAfterToggle(look));
    if (k === "stepSecond") step?.second?.onPress();
    else if (k === "enRoute") enRouteFor(next);
    else if (k === "workOrder") void workOrder();
    else if (k === "invoiceRest") invoiceRest();
    else if (k === "pay" && payTo) router.push(`${payTo}${payTo.includes("?") ? "&" : "?"}pay=1` as never);
    else if (k === "complete") complete();
    else if (k === "cancel") {
      if (cancelBlocked) toast.show(t(`job.cancel.why.${cancelBlocked}` as DictKey));
      else setCancelOpen(true);
    }
  };

  /* ---------- DS §12.13.0 part 3: the client as one row — the name, the job's address; ☎ · SMS · route; the tap opens the client ---------- */
  const who = c?.name ?? tel;
  // the job writes the contact down (wave 6: the call's outcome on this job; 6-3: the SMS in the client's language) — the row only shows it
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : route());
  // «⌄»: the row's own number and person (its mail and route open the phone's own app — ObjectFold)
  const onFoldContact = (a: ContactAction, personId?: string) => (a.kind === "call" ? call(a.value, personId) : sms(a.value, personId));
  const contact =
    c || tel || addr ? (
      <ContactRow
        testID="job-contact"
        // the street only (review #4085: «4512 Vent…, CA 91423» — the middle cut lost the street the crew needs); the city is the route's
        title={who || p?.address || addr}
        subtitle={who ? p?.address || addr || undefined : undefined}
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
      places={p ? [{ id: p.id, title: propertyTitle(p), sub: p.city || undefined, addr }] : []}
      onContact={onFoldContact}
      // with the bottom bar (a phone) the client's row is gone — the client and the property are the «⌄» panel's «Связано» rows
      related={{ of: { type: "job", id: j.id }, hide: footerOn ? ["job"] : ["customer", "property", "job"] }}
      facts={
        // one group of rows (design review PR2): «Команда · Тип работы · Метки · Направление»
        <View testID="job-kind">
          <JobTypeTags
            job={j}
            canEdit={!foreign && canEditJobLines(store.role)}
            group={(type, tags) => (
              <ListGroup>
                <GroupRow compact testID="job-team" title={t("job3.team")} subtitle={team || t("job3.noTeam")} />
                {type}
                {tags}
                <ServiceCategoryRow group value={j.serviceCategoryId} readOnly={foreign || !canChangeJobCategory(store.role)} onChange={(cid) => toast.show(t("dir.changed"), store.setJobCategory(j.id, cid))} />
              </ListGroup>
            )}
          />
        </View>
      }
    />
  );

  const { name: headName, rest: headRest } = jobHeadParts(j.title);

  /* ---------- DS §12.13.0 part 4: the sum once — the contract; what came in and what is left on one quiet line; the step as a pair ---------- */
  const exact = showMoney ? jobFigures(j, invoices, db.creditNotes) : null;
  // whole dollars, as the trio was (#3631: an overview; «Остаток» is the difference of the shown sums); to the cent when they cannot say it (#5093)
  const figs = exact ? wholeFigures(exact) : null;
  const figMoney = figs?.exact ? money : moneyWhole;
  // the open credit notes and the one of a minus approved offline (the server's note is on its way, #5093)
  const owedToClient = sumCents([exact?.coming ?? 0, ...(db.creditNotes ?? []).filter((n) => n.jobId === j.id && n.status === "open").map(creditLeft)]);
  const e0 = estimates[0];
  const workOrder = () => makeWorkOrder(j.id);
  const summary = (
    <HeadSummary
      testID="job-now"
      label={figs ? t(hasApprovedChangeOrder(db, j.id) ? "chg.estimatePlus" : e0 ? "proto.client.stEstimate" : "w2b.job.contract") : undefined}
      figure={figs ? figMoney(figs.contract) : undefined}
      note={
        figs
          ? [
              figs.credit ? undefined : headRest,
              // #4102 п.6а: nothing came in — «Не оплачено», not «Оплачено $0»
              figs.paid > 0 ? `${t("cl6.money.paid")} ${figMoney(figs.paid)}` : t("ds4102.notPaid"),
              // #5093: the sum − paid − credit = left; what the client is owed (#3867) stands beside it, never instead of it
              figs.credit ? `${t("c5093.credit")} ${creditText(figs.credit, figMoney)}` : undefined,
              `${t("w2b.client.left")} ${figMoney(figs.remaining)}`,
              owedToClient > 0 ? `${t("cn.owedToClient")} ${moneyWhole(owedToClient)}` : undefined,
              // with the credit's sums the title's tail stands last: the two lines may cut words, never money
              figs.credit ? headRest : undefined,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      main={step && !footerOn ? { label: step.main.label, onPress: step.main.onPress, testID: step.main.testID } : null}
      reason={!footerOn ? jobHint?.text : undefined}
      reasonTone={!footerOn && jobHint && jobHint.tone !== "info" ? jobHint.tone : undefined}
      second={step?.second && !footerOn ? { label: step.second.label, onPress: step.second.onPress, testID: step.second.testID } : null}
      // #4260: «Наряд» — the job's paper for the crew, no prices (as the estimate's and the invoice's PDF circle); in the app's language
      square={{ icon: "doc", a11y: t("wo.title"), onPress: () => void workOrder(), testID: "job-pdf" }}
    />
  );
  // DS §12.13.0 part 2: the status and ONE fact of what next — the next visit and who, or why this step; without the sums (the tech)
  // the title's tail stands before it (with them it is the summary's «what it is», as the invoice's)
  // the visit's day and time never break inside (review #4085: «11:00 / PM» on 390) — the line wraps between its parts
  const keep = (x: string) => x.replace(/ /g, "\u00a0");
  const fact = [figs ? undefined : headRest, next ? t("proto.job.nextVisit", { when: keep(nextWhen), who: nextWho }) : footerOn ? undefined : step?.main.reason].filter(Boolean).join(" · ") || undefined;

  /* ---------- «Доп. работы» (#3131 В3а; #3849 — on «Обзор» too, spec 82 §14.4) ---------- */
  // «Доп. работы №N · CO-0001 · статус · +$X» — the money only for who sees it (the tech: number, status and word, §14.5)
  const changeOrders = changeOrdersOf(db, j.id);
  const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${moneyWhole(Math.abs(cents))}`;
  const changeOrderCard = (co: (typeof changeOrders)[number], i: number, place: "estimates" | "overview" = "estimates") => {
    const v = CHANGE_ORDER_VIEW[co.status];
    return (
      <GroupRow
        key={co.id}
        testID={place === "overview" ? `job-ov-co-${co.id}` : `job-co-${co.id}`}
        lead={{ icon: "hammer" }}
        title={t("chg.row", { n: co.seq ?? i + 1 })}
        titleNote={co.number}
        figureRight
        // on «Обзор» a declined one has no sum (it is not in the job's — design review: it read as counted in the title's sum)
        value={showMoney && !(place === "overview" && co.status === "declined") ? signed(co.amountCents) : undefined}
        status={{ status: v.s, label: t(v.l), draft: v.d }}
        onPress={() => router.push(`/change-order/${co.id}`)}
      />
    );
  };
  const canAddChangeOrder = servable && (!foreign && canWriteChangeOrder(db, store.role, j.id));
  const creditNotes = (db.creditNotes ?? []).filter((n) => n.jobId === j.id);
  const creditNote = creditNoteId ? creditNotes.find((n) => n.id === creditNoteId) : undefined;
  const coView = jobChangeOrdersView(changeOrders, { canWrite: canAddChangeOrder, showMoney });
  // up to 3 rows for who has the «Сметы» tab; the tech has no other list of them — he sees all
  const coShown = coView.kind === "list" ? (showMoney && coView.rows.length > 3 ? 3 : coView.rows.length) : 0;
  const coMarks = coView.kind === "list" ? [coView.notSent ? t("chg.ov.notSent", { n: coView.notSent }) : "", coView.waiting ? t("chg.ov.waiting", { n: coView.waiting }) : ""].filter(Boolean).join(" · ") : "";
  const coSection =
    coView.kind === "add" ? (
      // none yet: one quiet button under «Позиции» — never a second main step (the tech's main one is «Начать выезд»; crm review)
      <View testID="job-ov-co-add" style={{ alignSelf: "flex-start" }}>
        <Button label={t("chg.ov.add")} icon="plus" variant="ghost" onPress={() => setChangeOrderOpen(true)} />
      </View>
    ) : coView.kind === "list" ? (
      <View testID="job-ov-co" style={{ gap: space[2] }}>
        <SectionTitle
          title={t("chg.title")}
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
                  status={n.status === "open" ? { status: "warn", label: t("cn.st.waiting") } : { status: "ok", label: t("cn.st.closed") }}
                  statusBelow
                  chevron
                  onPress={() => router.push(`/credit-note/${n.id}`)}
                />
              </View>
            ))}
          </ListGroup>
        ) : null}
        {coShown < coView.rows.length ? (
          // more than 3 (design review, DS PlaceCard «не больше 3»): the rest in «Сметы», where all of them stand under the estimate
          <ListGroup testID="job-ov-co-all" inset={space[4]}>
            <GroupRow compact chevron title={t("chg.ov.all", { n: coView.rows.length })} onPress={() => open("estimates")} />
          </ListGroup>
        ) : null}
        {canAddChangeOrder ? (
          <View testID="job-ov-co-more" style={{ alignSelf: "flex-start" }}>
            <Button label={t("chg.ov.add")} icon="plus" variant="ghost" onPress={() => setChangeOrderOpen(true)} />
          </View>
        ) : null}
      </View>
    ) : null;

  /* ---------- sections ---------- */
  // AccessNote (BUILD-SPEC §1): the first line of the overview; the tech sees the code on the visit day and the day before
  const accessText = p?.accessNotes?.trim();
  const codeLine = p?.gateCode ? (gate ? `${t("prop.gate")}: ${p.gateCode}` : t("proto.job.gateLater")) : undefined;
  const access =
    accessText || codeLine ? (
      <Banner tone="warn" testID="job-access" title={`${t("job3.access")}: ${codeLine && gate ? codeLine : accessText ?? codeLine}`} hint={codeLine && gate ? accessText : accessText ? codeLine : undefined} />
    ) : null;
  const overview = (
    <>
      {access}
      {foreign ? <View testID="job-foreign"><StatusNote tone="info">{t("foreign.note")}</StatusNote></View> : null}
      {!servable ? <Banner tone="warn" testID="job-no-service" title={t("client.st.doNotService")} hint={`${t("job5.noService")} ${t("job5.noServiceHint")}`} /> : null}
      {/* «Позиции · N» — the job's own lines (the technician reads them, changes nothing — server: app.is_staff) */}
      <JobLinesBlock job={j} />
      {/* #3849 (decision #3848): the job's change orders on its main page — the tech finds his own here («Сметы» is hidden from him) */}
      {coSection}
      {/* #4259: «Связано», the team and «Тип работы · Метки · Направление» are in «⌄» (one panel on every object) */}
      {showMoney && j.amountCents > 0 ? (
      <ListGroup testID="job-facts" inset={space[4]}>
        {showMoney && j.amountCents > 0 ? (
          <GroupRow
            compact
            testID="job-profit"
            title={t("proto.job.profitNow")}
            value={`${moneyWhole(pr.profit)}${pr.marginPct !== null ? ` · ${signedText(pr.marginPct)}%` : ""}`}
            onPress={() => open("expenses")}
          />
        ) : null}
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
      <SectionTitle
        title={t("job3.schedule")}
        right={
          canSchedule && visits.length ? (
            <View testID="job-schedule">
              <IconButton icon="plus" label={t("sch.another")} onPress={schedule} />
            </View>
          ) : undefined
        }
      />
      {visits.length ? (
        // #3022 (founder 26.11: «заходишь в работы, там тоже списки… разделить»): each record its own frame, the lists' rows (#3017)
        <ListGroup separate testID="job-visits">
          {visits.map((v) => {
            const vs = visitStatus(v, db.members, Date.now(), lateAfterOf(db), visitDueCents(db, v), companyTz(db.company));
            const tech = db.members.find((m) => m.id === v.techId);
            return (
              <GroupRow
                key={v.id}
                testID={`job-visit-${v.id}`}
                lead={{ icon: "calendar" }}
                title={`${day(v.start)} · ${visitWhen(v, time, t("plan5.allDay"), false)}`}
                subtitle={[memberLabel(tech, t) ?? t("sch.noTech"), v.allDay ? undefined : duration(v.durationMin)].filter(Boolean).join(" · ")}
                status={{ status: vs.status, label: t(vs.label) }}
                onPress={() => openVisit(v.id)}
              />
            );
          })}
        </ListGroup>
      ) : (
        <Empty icon="calendar" title={t("job3.noVisit")} />
      )}
      {/* #606: the office edits the checklist of the job's first visit not started yet — the same editor as on the visit */}
      {chkVisit ? <ChecklistEditor key={chkVisit.id} v={chkVisit} title={t("chk4.jobVisit", { date: `${day(chkVisit.start)} · ${visitWhen(chkVisit, time, t("plan5.allDay"), false)}` })} /> : null}
    </>
  );

  const estimateCard = (e: Estimate) => {
    const v = estView[e.status];
    return (
      <GroupRow
        key={e.id}
        testID={`job-estimate-${e.id}`}
        lead={{ icon: "invoice" }}
        title={e.title || e.number || t("cc.kind.estimate")}
        titleNote={e.title ? e.number : undefined}
        figureRight
        value={cashOr(isForeign(e), e.totalCents, moneyWhole)}
        status={{ status: v.s, label: t(v.l), draft: v.d }}
        onPress={() => router.push(`/estimate/${e.id}`)}
      />
    );
  };
  const newEstimate = office && estimateHref && !j.estimateId && makes.some((m) => m.id === "estimate") ? () => router.push(estimateHref as never) : undefined;
  const estimatesSection = estimates.length || changeOrders.length ? (
    <ListGroup separate testID="job-estimates">
      {estimates.map(estimateCard)}
      {changeOrders.map((co, i) => changeOrderCard(co, i))}
    </ListGroup>
  ) : (
    <View testID="job-money-no-estimate">
      <Empty
        icon="invoice"
        title={t("visitP2.att.noEstimateChip")}
        action={newEstimate ? <Button testID="job-rel-new-estimate" label={t("path.estimateNew")} icon="plus" size="sm" variant="secondary" onPress={newEstimate} /> : undefined}
      />
    </View>
  );

  const invoicesSection = showMoney ? (
    j.amountCents > 0 ? (
      // the contract sum is in the header (П7): the statement starts at «Выставлено»
      <ContractStatement jobId={j.id} hideContract quiet />
    ) : (
      <Empty icon="invoice" title={t("job6.noInvoices")} />
    )
  ) : (
    // the technician: only «К оплате» and the invoices of his job (13 §3.4 «Деньги», 15-flows §4 в. 3)
    <ListGroup testID="job-due" inset={space[4]}>
      <GroupRow title={t("job3.dueNow")} value={moneyWhole(payCents)} />
      {invoices.map((i) => (
        <GroupRow
          key={i.id}
          compact
          testID={`job-invoice-${i.id}`}
          title={(i.title && invoiceTitle(i, t)) || i.number || t("inv.title")}
          subtitle={i.title ? i.number : undefined}
          value={moneyWhole(invoiceOwes(i))}
          onPress={() => router.push(`/invoice/${i.id}`)}
        />
      ))}
    </ListGroup>
  );

  const expensesSection = (
    <>
      {/* the result first: spent and the profit, then the receipts */}
      <ListGroup testID="job-expense-sum" inset={space[4]}>
        <GroupRow compact title={t("jobs.expenses")} value={moneyWhole(pr.expenses)} />
        <GroupRow compact title={t("jobs.profit")} value={`${moneyWhole(pr.profit)}${pr.marginPct !== null ? ` · ${signedText(pr.marginPct)}%` : ""}`} />
      </ListGroup>
      <SectionTitle
        title={t("jobs.costs")}
        right={
          <View testID="job-add-expense">
            <IconButton icon="plus" label={t("quick.receipt")} onPress={() => router.push("/expense/new")} />
          </View>
        }
      />
      {expenses.length ? (
        <ListGroup separate testID="job-expenses">
          {expenses.map((x) => (
            <GroupRow
              key={x.id}
              testID={`job-expense-${x.id}`}
              onPress={() => router.push(`/expense/${x.id}?jobId=${j.id}`)}
              lead={{ icon: "wallet" }}
              title={expenseTitle(x, (k) => t(`exp.cat.${k}` as DictKey))}
              subtitle={`${t(`exp.cat.${x.category}` as DictKey)} · ${day(x.at)}`}
              value={moneyWhole(x.amountCents)}
            />
          ))}
        </ListGroup>
      ) : null}
    </>
  );

  const photosSection = photos.length ? (
    // the photos of the job's visits, shown only (they are taken on the visit)
    <PhotoStrip photos={photos} />
  ) : (
    <Empty icon="camera" title={t("job6.noPhotos")} />
  );

  const items = filterJobHistory(jobHistory(db, j.id, store.role), filter);
  const notesSection = (
    <>
      {/* the note composer on top, the job's history under it (one list, 17-job §7.1); the lane filters it (spec 56 §3.1) */}
      <TextField
        type="note"
        autoFocus={focusNote}
        value={noteText}
        onChangeText={setNoteText}
        placeholder={t("notes.placeholder")}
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

  /* ---------- the strip: what the role sees, with the numbers that matter ---------- */
  const shown: Record<Section, boolean> = {
    overview: true,
    visits: true,
    estimates: showMoney,
    // #4986 PR-3: another person's deal — its invoices are not the salesman's (the server gives none; never «К оплате $0»)
    invoices: !foreign,
    expenses: showMoney,
    orders: (canEditOrders(store.role) && !db.purchaseOrdersLegacy) || orders.length > 0,
    photos: true,
    notes: true,
  };
  const counts: Partial<Record<Section, number>> = {
    visits: visits.length,
    invoices: invoices.filter((i) => i.status !== "void").length,
    expenses: expenses.length,
    orders: orders.length,
    photos: photos.length,
    notes: filterJobHistory(jobHistory(db, j.id, store.role), "note").length,
  };
  // empty sections at the end (BUILD-SPEC §1 SectionStrip)
  const keys = (Object.keys(SECTION_LABEL) as Section[]).filter((k) => shown[k]);
  const ordered = [...keys.filter((k) => k === "overview" || counts[k] !== 0), ...keys.filter((k) => k !== "overview" && counts[k] === 0)];
  const current: Section = shown[tab] ? tab : "overview";
  const body =
    current === "overview"
      ? overview
      : current === "visits"
        ? visitsSection
        : current === "estimates"
          ? estimatesSection
          : current === "invoices"
            ? invoicesSection
            : current === "expenses"
              ? expensesSection
              : current === "orders"
                ? <JobOrdersBlock job={j} />
                : current === "photos"
                  ? photosSection
                  : notesSection;

  // #4692: the bottom bar on a phone — why this step (hint), Call · Text · Route of the client, the one step
  const cardBar = footerOn ? (
    <CardBar
      testID="job-bar"
      // the next visit is already the line under the title — never twice (and never cut): the hint says only a reason that line does not
      // the news in the status tone (the bar's hint: strong), the quiet reason in text
      hint={jobHint ? (jobHint.tone === "info" ? { text: jobHint.text, tone: "info" } : { strong: jobHint.text, tone: jobHint.tone }) : undefined}
      side={cardSide({
        t,
        id: "job-contact",
        name: c?.name ?? "",
        phone: tel || undefined,
        address: addr || undefined,
        onCall: () => call(),
        onText: () => sms(),
        onRoute: route,
        onFixPhone: () => (c && canOpen(store.role, `/client/${c.id}`) ? router.push(`/client/${c.id}`) : toast.show(t("w2b.client.noPhone"))),
        onFixAddress: () => (p && canOpen(store.role, `/property/${p.id}`) ? router.push(`/property/${p.id}`) : toast.show(t("w2b.client.noPhone"))),
      })}
      main={step ? { label: step.main.label, onPress: step.main.onPress, testID: step.main.testID } : undefined}
    />
  ) : undefined;
  return (
    <>
      {dialog}
      {enRoute.sheet}
      <ObjectScreen<Section>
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
          // #3850: «Работа · JOB-0006» over the name (the founder did not see what was open); #4102 п.2: the only place of the number
          record: recordOverKeepNumber(headName, t("rec.kind.job"), j.number),
          // the client and the address are the contact row's, the sum the summary's (DS §12.13.0; nothing twice, #2350)
          details,
          labels: { expand: t("proto.job.expand"), collapse: t("proto.job.collapse"), more: (n) => t("proto.job.moreN", { n }) },
        }}
        // DS §12.13.0 part 2 (#3770: the status under the name in its tone): «◷ Запланирована · Ближайший выезд: …» — one whole line
        subtitle={fact}
        statusLine
        contact={look === "line" || footerOn ? undefined : contact}
        cardBar={cardBar}
        summary={look === "line" ? undefined : summary}
        sections={look === "line" ? [] : ordered.map((k) => ({ key: k, label: t(SECTION_LABEL[k]), count: counts[k] || undefined }))}
        section={current}
        onSection={open}
        sectionsLabel={t("proto.job.sections")}
        more={more}
        onMore={onMore}
        create={create}
        onCreate={onCreate}
      >
        {look === "line" ? (
          <JobLine jobId={j.id} showMoney={showMoney} main={footerOn ? undefined : step?.main} add={create?.items ?? []} onAdd={onCreate} />
        ) : (
          <View testID={`job-section-${current}`} style={{ gap: space[3] }}>
            {body}
          </View>
        )}
      </ObjectScreen>
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
      <CancelJobSheet jobId={j.id} visible={cancelOpen} onClose={() => setCancelOpen(false)} />
      <ChangeOrderSheet jobId={j.id} visible={changeOrderOpen && (!foreign && canWriteChangeOrder(db, store.role, j.id))} onClose={() => setChangeOrderOpen(false)} clientName={c?.name ?? ""} customerId={c?.id} showMoney={sheetShowsMoney(store.role)} onCreditNote={setCreditOf} />
      {creditNote ? <CreditNoteChoice note={creditNote} visible={creditOpen} onClose={() => setCreditOpen(false)} /> : null}
    </>
  );
}
