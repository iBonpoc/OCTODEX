import { sumCents } from "@octo/estimating-engine";
import { cashOr, foreignJob } from "@/features/foreignDeal";
import { handOffNote } from "@/features/visitHandOff";
import { ModulePlaces } from "@/modules/ModulePlaces";
import { PayMethodField, usePayWay } from "@/features/payments/PayMethodField";
import { paymentWayName } from "@/features/payments/payWays";
import { joinAddress } from "@/features/addressLine";
import { visitDueCents, visitDueParts } from "@/features/visitDue";
import { invoiceTitle } from "@/features/invoiceTitle";
import { signedAction } from "@/features/visitSignedAction";
import { lateAfterOf, companyTz } from "@/features/scheduleSettings";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { rhythm, space, size } from "@octo/design-tokens";
import { jobProfit, useStore, visitContext } from "@/data/store";
import { canSeeProfit } from "@/nav/roles";
import { canEditExpense } from "@/features/expenseEdit";
import { fabItems } from "@/nav/sections";
import { haptics } from "@/ui/haptics";
import type { Photo } from "@/data/types";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { CancelNotifySheet, CancelVisitSheet, WhenWho } from "@/features/VisitForm";
import { NotesBlock } from "@/features/NotesBlock";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { assigneesOf, canCancel, canNoShow, canPlan, canReschedule, mayMarkNoShow, visitEnd } from "@/features/schedule";
import { visitServable } from "@/features/jobs";
import { leadPeopleOf, peopleOf } from "@/data/people";
import { cleanPhone, telHref } from "@/features/contactLinks";
import { smsWithBody } from "@/features/sms";
import { canSeeGateCode, propertyTitle } from "@/features/properties";
import { linesOf } from "@/features/jobLines";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { useTheme } from "@/theme/ThemeProvider";
import { visitStatus } from "@/features/visits";
import { useTick } from "@/features/sheets";
import { lateMinutes, onVisit, startStepOf, visitProblem } from "@/features/visitStatus";
import { MoveVisitSheet } from "@/features/PlanParts";
import { SignaturePad } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { PhotoStrip } from "@/features/PhotoStrip";
import type { PickedPhoto } from "@/data/photoShrink";
import { canAddItem, canEditVisitItems, checklistGate, photoStageOf, visitSettings } from "@/features/checklist";
import { ChecklistCard, ChecklistEditor, MissingSheet } from "@/features/VisitChecklist";
import { OfficeLocation, TechLocation } from "@/features/LocationParts";
import { useEnRoute } from "@/features/card/useEnRoute";
import { Button, TextField } from "@/ui/controls";
import { NO_UNDO } from "@/data/undo";
import { useRequiredForm, useScreenScroll } from "@/ui/requiredForm";
import { FigureRow, TimerLine } from "@/ui/figures";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { AssignSheet } from "@/features/sheets";
import { ContactRow } from "@/ui/contactRow";
import type { ContactAction } from "@/ui/listCardLayout";
import { initialsOf } from "@/features/invoice/moneySummary";
import { canOpen } from "@/nav/roles";
import { memberName } from "@/features/team";
import { useAgo } from "@/features/client/ClientSections";
import { SelectField } from "@/ui/selectField";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast, type MenuItem } from "@/ui/overlays";
import { useWorkOrder } from "@/features/useWorkOrder";
import { Card, Empty, RowView, Screen, SectionTitle, useFooterShown } from "@/ui/surfaces";
import { AccessNote } from "@/ui/accessNote";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { ObjectScreen, type MainAction } from "@/ui/templates";
import { canSeeVisit } from "@/features/access";
import { capFirst } from "@/ui/templates/templateRules";
import { plateHalves } from "@/features/planSlots";
import { StatusNote } from "@/ui/statusNote";
import { signedText } from "@/i18n/translate";
import { SheetFooter } from "@/ui/sheetFooter";
import { ButtonPair } from "@/ui/pairs";

const haptic = () => haptics.medium();
type MoreKey = "checklist" | "addItem" | "noShow" | "backToWork" | "cancel" | "enRoute" | "reschedule";

/**
 * Выезд — the «Объект» template, the field one (BUILD-SPEC §2.6, object-cards.html «Выезд», design/gorix-ds/GORIX-DS.md §12.11 №7; Jobber's visit:
 * call, SMS, route on top; access first; checklist, line items, time). Screen's job: drive the visit by its steps with one hand.
 * ObjectHeader (the client; «StatusPill · when · due»; «работа ›»; the address › — the platform's maps) → AccessNote first →
 * QuickActions «Позвонить · SMS · Маршрут · Камера» → the steps strip → the one list «Что сделать» + checklist → «Фото до» →
 * «Позиции · N ›» → «Время». ONE main step pinned at the bottom: «В пути → На месте → Начать → Завершить → Подпись →
 * Принять · $X / Закрыть выезд / Передать офису»; «Сделать смету» after an inspection. Rare and dangerous — «⋯».
 * Works offline.
 */
export default function VisitScreen() {
  // #2799: «Опаздывает · N мин» counts on, the late threshold and the company's midnight («Не состоялся») come while the screen is open
  useTick();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const { t, time, day, money: money0, duration } = useI18n();
  const help = useHelp("visit");
  const { c } = useTheme();
  const toast = useToast();
  const makeWorkOrder = useWorkOrder();
  // #4858 PR3б-2: «Способ ⌄» — the card, cash, a check, the company's switched-on ways, «Другое…» with its name
  // #4573: none picked beforehand — «Принять» leads to the field
  const payForm = useRequiredForm();
  const payWay = usePayWay(db.company?.payment, payForm);
  // the «Не заполнено» sheet before the next step (docs/specs/08 §4): which step asks, and the signature it holds
  const [ask, setAsk] = useState<null | { step: "work" } | { step: "done" } | { step: "sign"; path: string }>(null);
  const [calling, setCalling] = useState<CallPreset | null>(null);
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  // «Сообщить клиенту об отмене?» (docs/specs/03 §13): asked here, because the cancelled visit leaves `visits`
  const [cancelled, setCancelled] = useState<string | null>(null);
  // #2066 «Клиента нет дома»: the confirmation sheet (rule 5) and its optional note
  const [noShow, setNoShow] = useState(false);
  const [noShowNote, setNoShowNote] = useState("");
  const noShowSent = useRef(false);
  const [editingChecklist, setEditingChecklist] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  // «Завершить» at work: the client's signature is the end of the work — the body turns to the signature pad
  const [signing, setSigning] = useState(false);
  // «Камера»: the photos of this step in a sheet (before — on site, after — at work)
  // #4185: the camera sheet opens in a stage — the row button by the step (photoStageOf: at work «во время»), «Снять» in «Не заполнено» in «после»
  const [camera, setCamera] = useState<Photo["kind"] | null>(null);
  // the timer's «⌃» folds the checklist
  const [folded, setFolded] = useState(false);
  // #5105: the office's main step on a visit with no tech is «Назначить»
  const [assigning, setAssigning] = useState(false);
  const [info, setInfo] = useState(false);
  // a row of «Связано» goes to another screen: the sheet does not stay over it
  useFocusEffect(useCallback(() => () => setInfo(false), []));
  // one sheet at a time: a call or an SMS of a contact row starts once the «⌄» has left the screen (as on the job)
  const afterInfo = useRef<(() => void) | null>(null);
  // the «⌄» of the header is a sheet (#5105, as on every card)
  const footerOn = useFooterShown();
  // #2799: «Перенести» — the main step of the office on a late or past visit (the Plan's sheet)
  const [moving, setMoving] = useState(false);
  const ago = useAgo();
  // «Передать офису» (sales on a signed visit with money): one note per tap
  const handedOff = useRef(false);
  const v = db.visits.find((x) => x.id === id);
  // wave 7б-2: the location question comes before the first «On the way» on my own visit (docs/specs/03 §12)
  // «Выезжаю»: the ONE handler of every card (features/card/useEnRoute) — the question, the step, the SMS to the client
  const enRouteHook = useEnRoute(v);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const cancelAsk = (
    <CancelNotifySheet
      visitId={cancelled}
      onClose={() => {
        setCancelled(null);
        // «Отменить» on the cancel toast brings the visit back: stay on it
        if (!v) router.canGoBack() ? router.back() : router.replace("/plan");
      }}
    />
  );

  if (!v)
    return (
      <Screen title={t("visit.title")} back={back}>
        {cancelled ? null : <Empty icon="alert" title={t("clients.empty")} />}
        {cancelAsk}
      </Screen>
    );
  // another tech's visit (#868): no access, as the server would answer
  if (!canSeeVisit(db, { role: store.role, mode: store.mode, me: db.me }, v.id))
    return (
      <Screen title={t("visit.title")} back={back}>
        <Empty icon="alert" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );

  const { job, property, customer } = visitContext(db, v);
  const dueParts = visitDueParts(db, v);
  const due = sumCents(dueParts.map((p) => p.amountCents));
  // #4986 PR-3: a visit of another person's deal of a salesman — its sum reads «—» and the money goes to the office (no «Принять»)
  const foreign = foreignJob(db, v.jobId);
  const money = (cents: number) => cashOr(foreign, cents, money0);
  const st = visitStatus(v, db.members, Date.now(), lateAfterOf(db), due, companyTz(db.company));
  // #2799 (founder #2768 В5 (б)): the day of the window «Опаздывает · 40 мин» and a line «не выехал» / «в пути с 8:40»; from the next
  // day «Не состоялся»; the main step by the matrix (startStepOf): the people on it go, the office reschedules
  const problem = visitProblem(v, db.members, Date.now(), lateAfterOf(db), companyTz(db.company));
  const stWord = problem === "late" ? t("v2799.lateFor", { d: duration(lateMinutes(v)) }) : t(st.label);
  const before = v.photos.filter((p) => p.kind === "before");
  const after = v.photos.filter((p) => p.kind === "after");
  // #4185: shots of the work in progress — their own block; they never count toward a minimum
  const during = v.photos.filter((p) => p.kind === "during");
  // #1431 «Повторить»: a photo the cloud did not take is sent again from this phone
  const retryPhoto = (pid: string) => toast.show(store.online ? t("photoUp.retried") : t("offline.queued"), store.retryPhoto(v.id, pid));
  // the photos the cloud did not take, on a step where the strips are not shown (before the work, after the signature)
  const failedHere = v.photos.filter((p) => p.upload);
  const gate = checklistGate(v, visitSettings(db), db.checklistTemplates ?? []);
  const queuedHint = () => (store.online ? undefined : t("offline.queued"));
  // «Перенести / Отменить»: the office only (owner / admin / office ↔ director / dispatcher), like cancel_visit on the server
  const office = canPlan([store.role]);
  const startStep = startStepOf(problem, { office, onVisit: onVisit(v, db.me) });

  // #2018: what «Подпись» offers — never a dead end, never «Принять оплату» on $0
  // #4986 PR-3: on another person's deal the sum here is not real (0) — the money is the office's: always «Передать офису»
  const signed = foreign ? "closeOffice" : signedAction(store.role, due);
  const advance = (msg: string) => {
    haptic();
    const undo = store.advanceVisit(v.id);
    toast.show(queuedHint() ?? msg, undo);
  };
  const removePhoto = (photoId: string) => toast.show(queuedHint() ?? t("photo.deleted"), store.removePhoto(v.id, photoId));
  // #5473: one of a batch is not said on its own — its «Вернуть» goes into the batch's one toast
  const added = (text: string, undo: ReturnType<typeof store.addPhoto>, batch?: boolean) => {
    if (!batch) toast.show(text, undo);
    return undo;
  };
  const addPhoto = (kind: Photo["kind"]) => (uri?: string, small?: true, batch?: boolean) => added(queuedHint() ?? t("toast.photo"), store.addPhoto(v.id, kind, uri && small ? { uri, small } : uri), batch);
  // #1558: not made anew yet — kept on this phone as «preparing» (the original never sent), the phone tries again by itself
  const addPreparing = (kind: Photo["kind"]) => (got: Extract<PickedPhoto, { preparing: unknown }>, batch?: boolean) => added(queuedHint() ?? t("photoUp.prep.toast"), store.addPhoto(v.id, kind, got), batch);
  const sign = (path: string) => {
    // #4986 PR-3: the client's signature on another person's deal is not this salesman's (the store refuses it) — said, never a silent «done»
    if (foreign) return toast.show(t("foreign.refused"), undefined, { tone: "bad" });
    haptic();
    setSigning(false);
    toast.show(queuedHint() ?? t("toast.step", { step: t("step.pay") }), store.signVisit(v.id, path));
  };
  // a warning, never a lock (founder 05.11): «Пропустить» marks what is left skipped and the step goes on
  const goWork = () => (gate.warnBeforeWork ? setAsk({ step: "work" }) : advance(t("toast.step", { step: t("step.working") })));
  const goDone = () => (gate.warnBeforeSign ? setAsk({ step: "done" }) : advance(t("toast.step", { step: t("st.done") })));
  const goSign = (path: string) => (gate.warnBeforeSign ? setAsk({ step: "sign", path }) : sign(path));
  const skipAndGo = () => {
    const a = ask;
    setAsk(null);
    if (!a) return;
    if (a.step !== "work" && gate.missing.items.length) store.skipItems(v.id, gate.missing.items);
    if (a.step === "work") advance(t("toast.step", { step: t("step.working") }));
    else if (a.step === "done") advance(t("toast.step", { step: t("st.done") }));
    else sign(a.path);
  };
  const isInspection = v.kind === "inspection" || (!v.jobId && !!v.leadId);
  // #2066: at the door — the visit's own person or the office, before the work (server: visit_no_show)
  const noShowOk = canNoShow(v) && mayMarkNoShow(store.role, db.me, v);
  const markNoShow = () => {
    if (noShowSent.current) return;
    noShowSent.current = true;
    haptic();
    setNoShow(false);
    // no «Отменить»: once sent the server has closed the visit (the sheet was the confirmation)
    store.markNoShow(v.id, noShowNote);
    toast.show(queuedHint() ?? t("noShow.toast"));
    back();
  };
  const makeEstimate = () => {
    if (v.leadId) {
      // #1112: nothing is made by opening the builder — a lead without a client gets one when the estimate is saved
      const plan = store.leadEstimatePlan(v.leadId);
      if (plan) return router.push(plan.pending ? `/estimate/new?leadId=${v.leadId}` : `/estimate/new?customerId=${plan.customerId}&propertyId=${plan.propertyId}&leadId=${v.leadId}`);
    } else if (customer && property) return router.push(`/estimate/new?customerId=${customer.id}&propertyId=${property.id}`);
    // nothing to tie the estimate to: say so instead of a silent button
    router.push("/estimate/new");
  };
  const tel = cleanPhone(customer?.phone);
  const [main] = customer ? peopleOf(customer) : [];
  // «Не обслуживаем» (17-job §11.1): no estimate from here; the visit itself is finished as usual
  const servable = visitServable(db, v);
  const call = () => {
    const href = telHref(tel);
    if (!href) return;
    Linking.openURL(href).catch(() => {});
    // wave 6: the call is written on the visit's job (an inspection — on its lead), the sheet asks the outcome
    if (v.jobId) setCalling({ subjectType: "job", subjectId: v.jobId, contactId: main?.id });
    else if (v.leadId) {
      // #5646: closed without an outcome, the lead's card asks «Дозвонились?»
      store.openContact(v.leadId, "call");
      setCalling({ subjectType: "lead", subjectId: v.leadId });
    }
  };
  const sms = () => {
    if (customer && main) return setWriting({ owner: { type: "customer", id: customer.id }, person: main });
    if (tel) Linking.openURL(smsWithBody(tel, "")).catch(() => {});
  };
  const addr = property ? (joinAddress(property.address, property.city) ?? "") : (db.leads.find((l) => l.id === v.leadId)?.address ?? "");
  // «Маршрут»: the platform's own maps (#2353) through the one shared rule
  const route = () => Linking.openURL(mapsUrl(addr, Platform.OS as OS)).catch(() => {});
  const enRoute = () => enRouteHook.run(v, { customerId: customer?.id, tel });
  const pay = () => {
    const pick = payWay.pick;
    if (!pick.ready) return;
    haptic();
    const undo = store.payVisit(v.id, pick.method, pick.methodLabel);
    // a second press before the screen is drawn again: taken already — no second toast over the first one's «Вернуть»
    if (undo === NO_UNDO) return;
    toast.show(queuedHint() ?? t("toast.paid", { amount: money(due) }), undo);
  };
  const close = () => {
    // review of #2018: «Закрыть выезд» never takes money — if the amount changed since the screen drew it (a sync), nothing is
    // sent and the screen shows the amount with «Принять» again
    if (visitDueCents(store.db, v) > 0) return toast.show(t("visit.dueChanged"), undefined, { tone: "bad" });
    haptic();
    toast.show(queuedHint() ?? t("toast.step", { step: t("st.done") }), store.closeVisit(v.id));
  };
  // sales on a signed visit with money (#2018 closeOffice, audit: was a dead end): a note to the office on the job — the office
  // takes the money by the job's invoice; the note can be undone
  const handOff = () => {
    if (handedOff.current) return;
    handedOff.current = true;
    // #5008 Ж1: the note has no sum (other salesmen read the job's notes; the office sees it in the job's invoice)
    const note = handOffNote(v, t);
    if (!note) return;
    toast.show(queuedHint() ?? t("proto.visit.handOffDone"), store.addNote(note));
  };

  // #5105: nobody goes on a visit with no tech — the office assigns one (a one-person company goes itself, as before)
  const needsAssign = office && v.step === "scheduled" && problem !== "missed" && !assigneesOf(v).length && db.members.filter((m) => !m.pending).length > 1;
  // THE one main step (BUILD-SPEC §2.6 table), in the bottom bar
  const step: MainAction | null =
    needsAssign
      ? { label: t("plan.assign"), reason: t("c5105.noTech"), onPress: () => setAssigning(true), testID: "visit-main-assign" }
      : v.step === "scheduled" && startStep === "reschedule"
      ? { label: t("vw.reschedule"), reason: t("v2799.moveWhy"), onPress: () => setMoving(true), testID: "visit-main-reschedule" }
      : v.step === "scheduled"
      ? { label: t("proto.visit.enRoute"), reason: problem === "late" ? t("v2799.notLeft") : t("proto.visit.enRouteWhy"), onPress: enRoute, testID: "visit-main-en-route" }
      : v.step === "en_route"
        ? { label: t("proto.visit.arrive"), reason: t("proto.visit.arriveWhy"), onPress: () => advance(t("toast.step", { step: t("step.on_site") })), testID: "visit-main-on-site" }
        : v.step === "on_site" && v.kind === "inspection"
          ? // an inspection ends on site with «Готово»: no work, signature or payment (S10, docs/specs/03 §4.1)
            { label: t("st.done"), reason: t("proto.visit.doneWhy"), onPress: goDone, testID: "visit-main-done" }
          : v.step === "on_site"
            ? {
                label: t("proto.visit.start"),
                reason: gate.missing.photosBefore > 0 ? t("chk.needBefore", { n: gate.missing.photosBefore }) : t("proto.visit.startWhy"),
                onPress: goWork,
                testID: "visit-main-work",
              }
            : v.step === "working" && foreign
              ? null
            : v.step === "working" && !signing
              ? { label: t("proto.visit.finish"), reason: t("proto.visit.finishWhy"), onPress: () => setSigning(true), testID: "visit-main-finish" }
              : v.step === "working"
                ? // the pad's own «Подтвердить» signs; the bar says where to look
                  { label: t("proto.visit.sign"), reason: t("proto.visit.signWhy"), onPress: () => {}, disabled: true, testID: "visit-main-sign" }
                : v.step === "signed" && signed === "pay"
                  ? { label: t("proto.visit.take", { amount: money(due) }), reason: payWay.pick.ready ? t("proto.visit.takeWhy") : t("pay.pickWhy"), onPress: () => payForm.submit(payWay.problems, pay), testID: "visit-record-payment" }
                  : v.step === "signed" && signed === "close"
                    ? { label: t("visit.close"), reason: t("proto.visit.closeWhy"), onPress: close, testID: "visit-close" }
                    : v.step === "signed"
                      ? { label: t("proto.visit.handOff"), reason: foreign ? t("foreign.handOffWhy") : t("proto.visit.handOffWhy", { amount: money(due) }), onPress: handOff, testID: "visit-hand-off" }
                      : v.step === "done" && isInspection && servable
                        ? // after an inspection the main action is the estimate, lead and property filled in (13 §3.9, 17-job §7.2)
                          { label: t("job3.makeEstimate"), reason: t("proto.visit.estimateWhy"), onPress: makeEstimate, testID: "visit-main-estimate" }
                        : null;

  // «⋯» (K6): the checklist's order and text (the office), «Свой пункт», «Клиента нет дома», back from the signature, and —
  // apart, red, with its own sheet as the confirmation — «Отменить выезд»
  const mayEditChecklist = canEditVisitItems(store.role, v);
  const mayCancel = office && canCancel(v);
  const mayAddItem = (v.step === "working" || (v.step === "on_site" && isInspection)) && canAddItem(store.role, v, false);
  const more: MenuItem<MoreKey>[] = [
    ...(signing && v.step === "working" ? [{ key: "backToWork" as const, label: t("proto.visit.backToWork"), icon: "undo" as const, place: "edit" as const, testID: "visit-act-back-to-work" }] : []),
    ...(mayEditChecklist ? [{ key: "checklist" as const, label: t("visit.editChecklist"), icon: "pencil" as const, place: "edit" as const, testID: "visit-act-checklist" }] : []),
    ...(mayAddItem ? [{ key: "addItem" as const, label: t("visit.addCheckItem"), icon: "plus" as const, testID: "visit-act-add-item" }] : []),
    // #2799: the office's main step is «Перенести» — «В пути» for a tech who called stays one tap away
    ...(v.step === "scheduled" && (startStep === "reschedule" || needsAssign) ? [{ key: "enRoute" as const, label: t("proto.visit.enRoute"), icon: "route" as const, place: "send" as const, testID: "visit-act-en-route" }] : []),
    // main red after #4275 (founder's rule: nothing the office does often hides in «⌄»): «Когда и кто» went into «⌄», so «Перенести»
    // stands in «⋯» too whenever it is not the main step — one tap from «⋯», never only inside the folded panel
    ...(office && canReschedule(v) && step?.testID !== "visit-main-reschedule" ? [{ key: "reschedule" as const, label: t("vw.reschedule"), icon: "calendar" as const, place: "edit" as const, testID: "visit-act-reschedule" }] : []),
    ...(noShowOk ? [{ key: "noShow" as const, label: t("noShow.btn"), icon: "alert" as const, testID: "visit-no-show" }] : []),
    ...(mayCancel ? [{ key: "cancel" as const, label: t("vc.title"), icon: "close" as const, destructive: true, ownAsk: true, testID: "visit-act-cancel" }] : []),
  ];
  const onMore = (k: string) => {
    if (k === "checklist") setEditingChecklist(true);
    else if (k === "addItem") setAddingItem(true);
    else if (k === "noShow") setNoShow(true);
    else if (k === "enRoute") enRoute();
    else if (k === "backToWork") setSigning(false);
    else if (k === "cancel") setCancelling(true);
    else if (k === "reschedule") setMoving(true);
  };
  // «＋»: photo · estimate (an inspection) · lead · expense (the visit's set, nav/sections)
  const makes = fabItems("visit", store.role, { visitId: v.id, customerId: servable ? customer?.id : undefined, propertyId: property?.id, leadId: v.leadId, inspection: v.kind === "inspection" });
  const create = makes.length ? { a11y: `${t("proto.job.create")}: ${customer?.name ?? t("visit.title")}`, items: makes.map((m) => ({ key: m.id, label: t(m.label), icon: m.icon, testID: `visit-create-${m.id}` })) } : undefined;
  const photoStep = v.step === "on_site" || v.step === "working";
  const onCreate = (k: string) => {
    const m = makes.find((x) => x.id === k);
    if (m?.act === "photo") return photoStep ? setCamera(photoStageOf(v)) : toast.show(t("proto.visit.cameraLater"), undefined, { tone: "bad" });
    if (m?.href) router.push(m.href as never);
  };

  const going = v.step === "on_site" || v.step === "working";
  /* ---------- the access first (BUILD-SPEC §2.6): the note, and the gate code — to the tech on the visit day and the day before ---------- */
  const gateOk = property ? canSeeGateCode(db, store.role, property.id) : false;
  const accessText = property?.accessNotes?.trim();
  // the client's pinned notes the team sees («Gate code 4512. Small dog…»)
  const pinned = customer ? db.notes.filter((n) => n.subjectType === "customer" && n.subjectId === customer.id && n.pinned && n.visibility === "team") : [];
  const hasAccess = !!(property?.gateCode || accessText || pinned[0]);
  // the whole note, never cut (crm review #4090); a pinned note stands as the text when the place has none (#5105)
  const lead = hasAccess ? (
    <AccessNote
      testID="visit-access-head"
      label={t("job3.access")}
      text={accessText || (!property?.gateCode ? pinned[0]?.body.split("\n")[0] : undefined)}
      code={property?.gateCode && gateOk ? property.gateCode : undefined}
      codeWord={t("prop.gate")}
      locked={property?.gateCode && !gateOk ? t("proto.job.gateLater") : undefined}
    />
  ) : undefined;
  // DS §12.13.0 part 3: the client (or the lead) as one row — the name, the street; ☎ · SMS · route; the tap opens them. The visit
  // writes the contact down itself (the call's outcome on the visit, the SMS in the client's language) — `onContact`, as the job
  const leadOf = v.leadId ? db.leads.find((l) => l.id === v.leadId) : undefined;
  const personName = customer?.name ?? leadOf?.name ?? tel;
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : route());
  const openPerson = customer && canOpen(store.role, `/client/${customer.id}`) ? () => router.push(`/client/${customer.id}`) : leadOf && canOpen(store.role, `/lead/${leadOf.id}`) ? () => router.push(`/lead/${leadOf.id}`) : undefined;
  const contact =
    personName || addr ? (
      <ContactRow
        testID="visit-contact"
        title={personName || property?.address || addr}
        subtitle={personName ? property?.address || addr || (property ? t("lead.noAddress") : undefined) : undefined}
        initials={personName ? initialsOf(personName) : undefined}
        kind="person"
        route
        contact={{ phone: tel || undefined, addr: addr || undefined }}
        onContact={onContact}
        onOpen={openPerson}
      />
    ) : null;

  const est = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const nLines = job ? (est ? est.lines?.length ?? 0 : linesOf(db, job.id).length) : 0;
  const bare = (iso: string) => plateHalves(time(iso), time(iso))[0];
  // #4259 (DS §12.13.0 «Что в «⌄»»): the one panel — the client's (or the lead's) people, the place whole with its route,
  // «Связано» (the job, the lead, the estimate; the client is the contact row), «Сведения»: the window and the crew. The street and
  // the access stay on the screen (the tech at the gate). The rows call and write their own person (as the job, crm review PR2)
  const crew = (v.assigneeIds ?? (v.techId ? [v.techId] : [])).map((id) => memberName(db, id, t)).filter(Boolean).join(", ");
  // an inspection without a client: the lead's people (crm review PR3: the call on that person, the SMS in the lead's language)
  const foldPeople = customer ? peopleOf(customer) : leadOf ? leadPeopleOf(leadOf) : [];
  const leaveInfo = (then: () => void) => {
    if (!info) return then();
    afterInfo.current = then;
    setInfo(false);
  };
  const onFoldContact = (a: ContactAction, personId?: string) => leaveInfo(() => foldContact(a, personId));
  const foldContact = (a: ContactAction, personId?: string) => {
    const who = foldPeople.find((x) => x.id === personId);
    const owner = customer ? { type: "customer" as const, id: customer.id } : leadOf ? { type: "lead" as const, id: leadOf.id } : null;
    if (a.kind === "sms" && owner && who) return setWriting({ owner, person: who });
    void Linking.openURL(a.url).catch(() => {});
    // wave 6: the call is written on the visit's job (an inspection — on its lead), on the person called
    if (a.kind === "call" && v.jobId) setCalling({ subjectType: "job", subjectId: v.jobId, contactId: who?.id ?? main?.id });
    else if (a.kind === "call" && v.leadId) setCalling({ subjectType: "lead", subjectId: v.leadId, contactId: who?.id });
  };
  const details = (
    <ObjectFold
      testID="visit-fold"
      people={foldPeople}
      name={personName ?? ""}
      places={property ? [{ id: property.id, title: propertyTitle(property) || t("lead.noAddress"), sub: property.city || undefined, addr }] : []}
      onContact={onFoldContact}
      // #5105 (crm review): a phone has no contact row — the client's card is a row of «Связано» there
      related={{ of: { type: "visit", id: v.id }, hide: footerOn ? ["property"] : ["customer", "property"] }}
      facts={
        // the office's «Когда и кто» (its sheets: move, assign, notify) is the panel's «Сведения» — moved, not repeated in the body
        // (design review PR3); the technician reads the window and the crew as rows
        office ? (
          <WhenWho visitId={v.id} onDone={() => setInfo(false)} />
        ) : (
        <ListGroup>
          <GroupRow compact testID="visit-fold-when" title={t("card.fact.when")} subtitle={v.allDay ? `${capFirst(day(v.start))} · ${t("plan5.allDay")}` : `${capFirst(day(v.start))} · ${time(v.start)}–${time(visitEnd(v))}`} />
          <GroupRow compact testID="visit-fold-crew" title={t("job3.team")} subtitle={crew || t("job3.noTeam")} />
        </ListGroup>
        )
      }
    />
  );
  // #5105: «Выезд 1 из 2 ›» over the name leads to the job; the name is what is done there, the day and the people under it
  const jobVisits = job ? db.visits.filter((x) => x.jobId === job.id).sort((a, b) => a.start.localeCompare(b.start)) : [];
  const nth = jobVisits.findIndex((x) => x.id === v.id) + 1;
  const [from, to] = plateHalves(time(v.start), time(visitEnd(v)));
  const whoNames = assigneesOf(v).map((id) => memberName(db, id, t)).filter(Boolean).join(", ");
  const client = customer?.name ?? leadOf?.name;
  // the street: before the tech is there the bar's hint says it, the wide screen's contact row always; otherwise — here
  const barSaysStreet = v.step === "en_route" || (v.step === "scheduled" && step?.testID === "visit-main-en-route");
  const facts = [
    [day(v.start), v.allDay ? t("plan5.allDay") : `${from} – ${to}`].join(" · "),
    (whoNames ? [whoNames, client, footerOn && !barSaysStreet ? property?.address || addr : undefined] : [client, property?.address || addr]).filter(Boolean).join(" · "),
  ].filter(Boolean).join("\n");
  const header = {
    testID: "visit-head",
    title: est?.title || job?.title || v.scope[0] || t("visit.title"),
    record: job && nth > 0 ? t("c5105.visitOf", { n: nth, m: jobVisits.length }) : t("rec.kind.visit"),
    recordPress: job && canOpen(store.role, `/job/${job.id}`) ? { onPress: () => router.push(`/job/${job.id}`), label: job.title, testID: "visit-job" } : undefined,
    // the status of the moment — «Идёт» while the work goes
    status: going ? { name: "info" as const, label: t("px2.cv.going") } : { name: st.status, label: stWord },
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
    labels: { expand: t("proto.job.expand"), collapse: t("proto.job.collapse"), more: (n: number) => t("proto.job.moreN", { n }) },
  };

  const timer = v.enRouteAt && (v.step === "en_route" || going) ? (
    <VisitTimer
      since={v.enRouteAt}
      sinceText={t("px2.cv.since", { time: bare(v.enRouteAt) })}
      action={v.checklist.length ? { icon: folded ? "chevronDown" : "chevronUp", a11y: t(folded ? "px2.cv.unfold" : "px2.cv.fold"), onPress: () => setFolded((x) => !x), testID: "visit-timer-fold" } : undefined}
    />
  ) : null;
  const showList = !signing && !(editingChecklist && mayEditChecklist) && !addingItem && v.checklist.length > 0;

  // the bar's hint: why this step (and where, before the tech has left)
  const street = property?.address || leadOf?.address || addr;
  const beforePhotos = v.step === "on_site" && gate.missing.photosBefore > 0;
  const hint = v.step === "working" && signing
    ? { text: t("c5105.signAbove") }
    : needsAssign
    ? { strong: t("c5105.noTech"), tone: "warn" as const }
    : v.step === "scheduled" && step?.testID === "visit-main-en-route"
      ? { text: [street, t("c5105.notLeft")].filter(Boolean).join(" · ") }
      : v.step === "en_route"
        ? { text: [street, v.enRouteAt ? t("v2799.enRouteSince", { time: time(v.enRouteAt) }) : t("v2799.enRoute")].filter(Boolean).join(" · ") }
        : step?.reason && !step.disabled
          ? beforePhotos
            ? { strong: step.reason, tone: "warn" as const }
            : { text: step.reason }
          : undefined;
  const cardBar = footerOn ? (
    <CardBar
      hintLines={2}
      testID="visit-bar"
      hint={hint}
      side={cardSide({
        t,
        id: "visit-contact",
        name: personName ?? "",
        phone: tel || cleanPhone(leadOf?.phone) || undefined,
        address: addr || undefined,
        onCall: () => (tel ? call() : onFoldContact({ kind: "call", url: telHref(cleanPhone(leadOf?.phone)) ?? "" } as ContactAction, foldPeople[0]?.id)),
        onText: () => (tel ? sms() : leadOf && foldPeople[0] ? setWriting({ owner: { type: "lead", id: leadOf.id }, person: foldPeople[0] }) : undefined),
        onRoute: route,
        onFixPhone: () => (openPerson ? openPerson() : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
        onFixAddress: () => (property && canOpen(store.role, `/property/${property.id}`) ? router.push(`/property/${property.id}`) : openPerson ? openPerson() : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
      })}
      main={step && !step.disabled ? { label: step.label, onPress: step.onPress, testID: step.testID } : undefined}
    />
  ) : undefined;

  // the job's last expense (DS «Материалы / ABC Supply · вчера / Сумма $884»): the sum to who may see the money or who paid it
  const spent = job ? db.expenses.filter((x) => x.jobId === job.id).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined;

  // on site the «before» shots are what «Начать» waits for: they stand first, over the checklist (#5105: no «Фото до» button)
  const photosBefore = (
  <View testID="visit-photos-before" style={{ gap: rhythm.headGap }}>
    <SectionTitle title={v.step === "on_site" && v.kind !== "inspection" && gate.missing.photosBefore > 0 ? t("proto.visit.photoBeforeReq") : t("visit.photosBefore")} />
    <PhotoStrip photos={before} onAdd={addPhoto("before")} onAddPreparing={addPreparing("before")} onRemove={removePhoto} onRetry={retryPhoto} />
  </View>
  );

  return (
    <>
      <ObjectScreen
        testID="visit-screen"
        help={help}
        back={back}
        header={header}
        subtitle={facts}
        statusLine
        factsPlain
        // #4295, #5305: «Наряд» of THIS visit — its window, crew and checklist; the job's button, word and icon (no money, the gate code by role)
        subtitleAside={v.jobId ? <Button testID="visit-work-order" label={t("wo.title")} icon="doc" size="phone" variant="secondary" onPress={() => void makeWorkOrder(v.jobId!, v.id)} /> : undefined}
        lead={lead}
        contact={footerOn ? undefined : contact}
        main={step ?? undefined}
        cardBar={cardBar}
        sections={[]}
        section="steps"
        onSection={() => {}}
        sectionsLabel={t("visit.title")}
        more={more}
        onMore={onMore}
        create={create}
        onCreate={onCreate}
      >
        {enRouteHook.sheet}

        {/* the signature: the end of the work (the button says «Подпись клиента»; «⋯ → Вернуться к работе») */}
        {v.step === "working" && signing ? (
          <ShowNow>
            <View testID="visit-signature" style={{ gap: rhythm.headGap }}>
              <SectionTitle title={t("step.sign")} />
              <Card>
                <StackBackGestureOff />
                <SignaturePad onConfirm={goSign} />
              </Card>
            </View>
          </ShowNow>
        ) : null}

        {/* #2018 the payment: the method is a value of the form; «Принять · $X» is the card's button */}
        {v.step === "signed" && signed === "pay" ? (
          <ListGroup testID="visit-pay" inset={space[4]}>
            <View testID="visit-amount-due">
              <GroupRow title={t("visit.amountDue")} value={money(due)} />
            </View>
            {/* #5089: what the sum is made of — a payment goes into each */}
            {dueParts.length > 1
              ? dueParts.map((p) => (
                  <GroupRow
                    key={p.invoice?.id ?? "rest"}
                    compact
                    testID={`visit-due-${p.rest ? "rest" : p.invoice!.id}`}
                    title={p.rest ? t("inv.kind.final") : [p.invoice!.kind === "standalone" && !p.invoice!.title?.trim() ? t("visit.dueInvoice") : invoiceTitle(p.invoice!, t), p.invoice!.number].filter(Boolean).join(" · ")}
                    value={money(p.amountCents)}
                  />
                ))
              : null}
            <View style={{ padding: space[4] }}>
              <PayMethodField {...payWay.field} label={t("visit.method")} testID="visit-method" />
            </View>
          </ListGroup>
        ) : null}
        {v.step === "paid" || v.step === "done" ? (
          <Card status="ok">
            <RowView>
              <Icon name="check" color={c.status.ok.text} />
              <T v="heading" tone="ok">
                {t("visit.completed")}
              </T>
            </RowView>
            <T v="body" tone="mut">
              {t(v.payment && v.payment.amountCents > 0 ? "visit.completedHint" : "visit.completedHintSigned")}
            </T>
            {job && canSeeProfit(store.role)
              ? (() => {
                  const p = jobProfit(db, job.id);
                  return (
                    <View style={{ gap: space[1] }}>
                      <RowView style={{ justifyContent: "space-between" }}>
                        <T v="body" tone="mut">
                          {t("job.profit")}
                        </T>
                        <T v="heading" tabular tone={p.profit >= 0 ? "ok" : "bad"}>
                          {money(p.profit)}
                          {p.marginPct !== null ? ` · ${signedText(p.marginPct)}%` : ""}
                        </T>
                      </RowView>
                      <T v="caption" tone="mut">
                        {t("job.revenue")} {money(p.revenue)} − {t("job.expenses")} {money(p.expenses)}. {t("job.laborNote")}
                      </T>
                    </View>
                  );
                })()
              : null}
            {/* a visit closed with nothing to pay keeps no «$0.00 · Карта» line (#2018) */}
            {v.payment && v.payment.amountCents > 0 ? (
              <T v="body" tabular>
                {money(v.payment.amountCents)} · {paymentWayName(v.payment, t)}
              </T>
            ) : null}
          </Card>
        ) : null}

        {/* the note for the tech from the visit form (docs/specs/03 §7.3): everyone on the visit sees it */}
        {v.note ? (
          <View testID="visit-note" style={{ gap: rhythm.headGap }}>
            <SectionTitle title={t("lead.book.note")} />
            <T v="body">{v.note}</T>
          </View>
        ) : null}

        {v.step === "on_site" && !signing ? photosBefore : null}
        {timer ? <Card>{timer}</Card> : null}
        {showList ? <ChecklistCard list v={v} missing={gate.missing} adding={false} folded={folded} /> : null}
        {/* «Позиции · 7 / по смете EST-0004 ›» and «Материалы / ABC Supply · вчера / Сумма $884» (DS rows «цифры справа») */}
        {job ? (
          <View testID="visit-facts" style={{ gap: space[2] }}>
            <FigureRow
              testID="visit-lines"
              icon="doc"
              title={t("px2.cv.lines", { n: nLines })}
              line={est?.number ? t("px2.cv.byEstimate", { n: est.number }) : t("proto.visit.linesHint")}
              onPress={() => router.push(`/job/${job.id}`)}
            />
            {spent ? (
              <FigureRow
                testID="visit-expense"
                icon="receipt"
                title={t(`exp.cat.${spent.category}` as "exp.cat.materials")}
                line={[spent.vendor, ago(spent.at, !!spent.vendor)].filter(Boolean).join(" · ")}
                value={canSeeProfit(store.role) || spent.memberId === db.me ? money(spent.amountCents) : undefined}
                // #2009: who may correct it opens the expense; the others — its job, as before
                onPress={() => router.push(canEditExpense(store.role, db, spent) ? `/expense/${spent.id}?jobId=${job.id}` : `/job/${job.id}`)}
              />
            ) : null}
          </View>
        ) : null}

        {/* «Что сделать» and the checklist — one list (wireframe №7) */}
        {!signing && v.scope.length ? (
          <ListGroup title={t("visit.scope")} testID="visit-scope" inset={space[4]}>
            {v.scope.map((s, i) => (
              <GroupRow key={`${i}-${s}`} compact title={s} />
            ))}
          </ListGroup>
        ) : null}
        {addingItem && !signing ? <ChecklistCard v={v} missing={gate.missing} adding onAdded={() => setAddingItem(false)} /> : null}
        {editingChecklist && mayEditChecklist ? (
          <>
            <ChecklistEditor v={v} />
            <View testID="visit-checklist-done">
              <Button label={t("visit.editChecklistDone")} icon="check" variant="secondary" full onPress={() => setEditingChecklist(false)} />
            </View>
          </>
        ) : null}
        {v.step === "working" && !signing ? photosBefore : null}
        {photoStep && !signing && (v.step === "working" || during.length) ? (
          <View testID="visit-photos-during" style={{ gap: rhythm.headGap }}>
            <SectionTitle title={t("c4185.photosDuring")} />
            <PhotoStrip
              photos={during}
              onAdd={v.step === "working" ? addPhoto("during") : undefined}
              onAddPreparing={v.step === "working" ? addPreparing("during") : undefined}
              onRemove={removePhoto}
              onRetry={retryPhoto}
              onMoveAfter={v.step === "working" ? (id) => toast.show(t("c4185.moved"), store.setPhotoStage(v.id, id, "after")) : undefined}
            />
          </View>
        ) : null}
        {v.step === "working" && foreign ? (
          <View testID="visit-foreign">
            <StatusNote tone="info">{t("foreign.visitNote")}</StatusNote>
          </View>
        ) : null}
        {v.step === "working" && !signing ? (
          <View testID="visit-photos-after" style={{ gap: rhythm.headGap }}>
            <SectionTitle title={t("visit.photosAfter")} />
            <PhotoStrip photos={after} onAdd={addPhoto("after")} onAddPreparing={addPreparing("after")} onRemove={removePhoto} onRetry={retryPhoto} />
            {gate.missing.photosAfter > 0 ? <StatusNote tone="warn">{t("chk.needAfter", { n: gate.missing.photosAfter })}</StatusNote> : null}
          </View>
        ) : null}
        {!photoStep && failedHere.length ? (
          <View style={{ gap: rhythm.headGap }}>
            <SectionTitle title={t("photoUp.title")} />
            <PhotoStrip photos={failedHere} onRetry={retryPhoto} />
          </View>
        ) : null}

        {office ? <OfficeLocation v={v} geo={property?.geo} /> : null}
        <TechLocation v={v} geo={property?.geo} />
        {/* add-on modules' place (spec 33 П24 А7): nothing unless a module is switched on */}
        <ModulePlaces place="visit" ctx={{ visitId: v.id, leadId: v.leadId, customerId: servable ? customer?.id : undefined, propertyId: property?.id, ...(job ? { jobId: job.id, ...(est ? { estimate: est } : {}), ...(job.estimateId ? { estimateId: job.estimateId } : {}) } : {}) }} />
        {job ? <NotesBlock subjectType="job" subjectId={job.id} /> : v.leadId ? <NotesBlock subjectType="lead" subjectId={v.leadId} /> : null}
        {/* #4259: «Связано» is in «⌄» */}
      </ObjectScreen>

      <MissingSheet v={v} missing={gate.missing} open={!!ask} step={ask?.step ?? "sign"} onFill={() => setAsk(null)} onSkip={skipAndGo} onShootAfter={() => { setAsk(null); setCamera("after"); }} />
      <Sheet visible={!!camera && photoStep} onClose={() => setCamera(null)} title={t("proto.visit.photos")}>
        <View testID="visit-camera-sheet" style={{ gap: space[3] }}>
          <SectionTitle title={t(camera === "after" ? "visit.photosAfter" : camera === "during" ? "c4185.photosDuring" : "visit.photosBefore")} />
          <PhotoStrip photos={camera === "after" ? after : camera === "during" ? during : before} onAdd={addPhoto(camera ?? "before")} onAddPreparing={addPreparing(camera ?? "before")} onRemove={removePhoto} onRetry={retryPhoto} />
        </View>
      </Sheet>
      <Sheet visible={noShow} onClose={() => { setNoShow(false); setNoShowNote(""); }} title={t("noShow.title")} dirty={noShowNote.trim() !== ""}>
        <View testID="no-show-sheet" style={{ gap: space[3] }}>
          <T v="body" tone="mut">
            {t("noShow.hint")}
          </T>
          <T v="caption" tone="mut">
            {t("noShow.photo")}
          </T>
          <PhotoStrip photos={before} onAdd={addPhoto("before")} onAddPreparing={addPreparing("before")} onRemove={removePhoto} onRetry={retryPhoto} />
          <TextField type="note" label={t("noShow.note")} placeholder={t("noShow.notePh")} value={noShowNote} onChangeText={setNoShowNote} />
          <SheetFooter>
            <ButtonPair
              ids={{ main: "no-show-confirm", second: "no-show-keep" }}
              main={{ label: t("noShow.confirm"), onPress: markNoShow }}
              second={{ label: t("noShow.keep"), variant: "secondary", onPress: () => setNoShow(false) }}
            />
          </SheetFooter>
        </View>
      </Sheet>
      {/* «Отменить выезд» asks the reason first — the sheet is the confirmation; a cancelled visit leaves the screens: the
          screen asks «Сообщить клиенту?» (cancelAsk outlives the visit), then goes back */}
      <AssignSheet visitId={assigning ? v.id : null} onClose={() => setAssigning(false)} />
      <MoveVisitSheet visit={moving ? v : undefined} onClose={() => setMoving(false)} />
      <CancelVisitSheet visitId={cancelling ? v.id : null} onClose={() => setCancelling(false)} onDone={setCancelled} />
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
    </>
  );
}

/** #5105: «Завершить» stands in the bottom bar — the page brings the signature pad into sight, wherever it was scrolled to */
function ShowNow({ children }: { children: ReactNode }) {
  const scroll = useScreenScroll();
  const at = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (at.current) scroll?.scrollToNode(at.current, space[4], false);
    });
    return () => cancelAnimationFrame(id);
  }, [scroll]);
  return (
    <View ref={at} collapsable={false}>
      {children}
    </View>
  );
}

/** «1:58:12» of a span in ms (the visit's timer: hours, then minutes and seconds two digits) */
export function clockText(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const x = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
}

/** v2 «Таймер»: «⏲ 1:58:12 с 8:34 ⌃» — the time since the tech left (the one step time the visit keeps, `enRouteAt`), ticking */
function VisitTimer({ since, sinceText, action }: { since: string; sinceText: string; action?: { icon: "chevronUp" | "chevronDown"; a11y: string; onPress: () => void; testID: string } }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <TimerLine testID="visit-timer" value={clockText(now - new Date(since).getTime())} since={sinceText} action={action} />;
}
