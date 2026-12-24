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
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space, size } from "@octo/design-tokens";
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
import { canCancel, canNoShow, canPlan, canReschedule, mayMarkNoShow, visitEnd } from "@/features/schedule";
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
import { Button, IconButton, TextField } from "@/ui/controls";
import { NO_UNDO } from "@/data/undo";
import { useRequiredForm } from "@/ui/requiredForm";
import { FigureRow, ProgressWords, TimerLine, TonePill } from "@/ui/figures";
import { HeadSummary } from "@/ui/headSummary";
import { ContactRow } from "@/ui/contactRow";
import type { ContactAction } from "@/ui/listCardLayout";
import { initialsOf } from "@/features/invoice/moneySummary";
import { canOpen } from "@/nav/roles";
import { memberName } from "@/features/team";
import { workProgress } from "@/features/client/nextStep";
import { useAgo } from "@/features/client/ClientSections";
import { SelectField } from "@/ui/selectField";
import { Icon, Press, T } from "@/ui/primitives";
import { Sheet, useToast, type MenuItem } from "@/ui/overlays";
import { useWorkOrder } from "@/features/useWorkOrder";
import { Card, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { AccessNote } from "@/ui/accessNote";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { ObjectScreen, type MainAction } from "@/ui/templates";
import { canSeeVisit } from "@/features/access";
import { capFirst, visitHeadLine } from "@/ui/templates/templateRules";
import { plateHalves } from "@/features/planSlots";
import { StatusNote } from "@/ui/statusNote";
import { signedText } from "@/i18n/translate";

const haptic = () => haptics.medium();
type MoreKey = "checklist" | "addItem" | "noShow" | "backToWork" | "cancel" | "enRoute" | "reschedule" | "workOrder";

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
  // v2 макет 4: the note square of the button row and the access pill open their sheets; the timer's «⌃» folds the checklist
  const [notesOpen, setNotesOpen] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [folded, setFolded] = useState(false);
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
  const addPhoto = (kind: Photo["kind"]) => (uri?: string, small?: true) => toast.show(queuedHint() ?? t("toast.photo"), store.addPhoto(v.id, kind, uri && small ? { uri, small } : uri));
  // #1558: not made anew yet — kept on this phone as «preparing» (the original never sent), the phone tries again by itself
  const addPreparing = (kind: Photo["kind"]) => (got: Extract<PickedPhoto, { preparing: unknown }>) => toast.show(queuedHint() ?? t("photoUp.prep.toast"), store.addPhoto(v.id, kind, got));
  const sign = (path: string) => {
    // #4986 PR-3: the client's signature on another person's deal is not this salesman's (the store refuses it) — said, never a silent «done»
    if (foreign) return toast.show(t("foreign.refused"));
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
    else if (v.leadId) setCalling({ subjectType: "lead", subjectId: v.leadId });
  };
  const sms = () => {
    if (customer && main) return setWriting({ owner: { type: "customer", id: customer.id }, person: main });
    if (tel) Linking.openURL(smsWithBody(tel, "")).catch(() => {});
  };
  const addr = property ? (joinAddress(property.address, property.city) ?? "") : "";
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
    if (visitDueCents(store.db, v) > 0) return toast.show(t("visit.dueChanged"));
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

  // THE one main step (BUILD-SPEC §2.6 table), pinned at the bottom
  const step: MainAction | null =
    v.step === "scheduled" && startStep === "reschedule"
      ? { label: t("vw.reschedule"), reason: t("v2799.moveWhy"), onPress: () => setMoving(true), testID: "visit-main-reschedule" }
      : v.step === "scheduled"
      ? { label: t("proto.visit.enRoute"), reason: t("proto.visit.enRouteWhy"), onPress: enRoute, testID: "visit-main-en-route" }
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
    ...(v.step === "scheduled" && startStep === "reschedule" ? [{ key: "enRoute" as const, label: t("proto.visit.enRoute"), icon: "route" as const, place: "send" as const, testID: "visit-act-en-route" }] : []),
    // main red after #4275 (founder's rule: nothing the office does often hides in «⌄»): «Когда и кто» went into «⌄», so «Перенести»
    // stands in «⋯» too whenever it is not the main step — one tap from «⋯», never only inside the folded panel
    ...(office && canReschedule(v) && step?.testID !== "visit-main-reschedule" ? [{ key: "reschedule" as const, label: t("vw.reschedule"), icon: "calendar" as const, place: "edit" as const, testID: "visit-act-reschedule" }] : []),
    // #4295: «Наряд» of THIS visit — its window, crew and checklist; the same rights as the job's (no money, the gate code by role)
    ...(v.jobId ? [{ key: "workOrder" as const, label: t("wo.open"), icon: "doc" as const, place: "send" as const, testID: "visit-act-work-order" }] : []),
    ...(noShowOk ? [{ key: "noShow" as const, label: t("noShow.btn"), icon: "alert" as const, testID: "visit-no-show" }] : []),
    ...(mayCancel ? [{ key: "cancel" as const, label: t("vc.title"), icon: "close" as const, destructive: true, testID: "visit-act-cancel" }] : []),
  ];
  const onMore = (k: string) => {
    if (k === "checklist") setEditingChecklist(true);
    else if (k === "addItem") setAddingItem(true);
    else if (k === "noShow") setNoShow(true);
    else if (k === "enRoute") enRoute();
    else if (k === "backToWork") setSigning(false);
    else if (k === "cancel") setCancelling(true);
    else if (k === "reschedule") setMoving(true);
    else if (k === "workOrder" && v.jobId) void makeWorkOrder(v.jobId, v.id);
  };
  // «＋»: photo · estimate (an inspection) · lead · expense (the visit's set, nav/sections)
  const makes = fabItems("visit", store.role, { visitId: v.id, customerId: servable ? customer?.id : undefined, propertyId: property?.id, leadId: v.leadId, inspection: v.kind === "inspection" });
  const create = makes.length ? { a11y: `${t("proto.job.create")}: ${customer?.name ?? t("visit.title")}`, items: makes.map((m) => ({ key: m.id, label: t(m.label), icon: m.icon, testID: `visit-create-${m.id}` })) } : undefined;
  const photoStep = v.step === "on_site" || v.step === "working";
  const onCreate = (k: string) => {
    const m = makes.find((x) => x.id === k);
    if (m?.act === "photo") return photoStep ? setCamera(photoStageOf(v)) : toast.show(t("proto.visit.cameraLater"));
    if (m?.href) router.push(m.href as never);
  };

  /* ---------- v2 макет 4: «◷ Идёт · ⚿ Код 4512 · собака · ☎ ✉ ◎» under the header ---------- */
  const who = customer?.name ?? tel;
  // AccessNote first (BUILD-SPEC §2.6): the note, and the gate code — to the tech on the visit day and the day before
  const gateOk = property ? canSeeGateCode(db, store.role, property.id) : false;
  const accessText = property?.accessNotes?.trim();
  // the client's pinned notes the team sees («Gate code 4512. Small dog…», v2 «Код 4512 · собака»)
  const pinned = customer ? db.notes.filter((n) => n.subjectType === "customer" && n.subjectId === customer.id && n.pinned && n.visibility === "team") : [];
  const accessWord = property?.gateCode
    ? gateOk
      ? [t("px2.cv.code", { code: property.gateCode }), accessText].filter(Boolean).join(" · ")
      : t("proto.job.gateLater")
    : accessText || pinned[0]?.body.split("\n")[0];
  // a code not open yet is not drawn: the line says when it opens (AccessNote `locked`)
  const access = (
    <AccessNote
      testID="visit-access"
      label={t("job3.access")}
      text={accessText || undefined}
      code={property?.gateCode && gateOk ? property.gateCode : undefined}
      codeWord={t("prop.gate")}
      locked={property?.gateCode && !gateOk ? t("proto.job.gateLater") : undefined}
    />
  );
  const going = v.step === "on_site" || v.step === "working";
  // DS §12.13.0 (#4015 PR 7а): the status is the head's line under the day; the person — the contact row with its circles; here only
  // the access («⚿ Код 4512 · собака»): the tech needs it at the gate, and it opens the access sheet
  // the whole note, never cut (crm review #4090: «…call befor…» on 390 — the tech must read «call before entering» at the gate): the
  // shared `AccessNote` (the note in lines, the code apart), not a one-line pill
  const lead = accessWord ? (
    <AccessNote
      testID="visit-access-head"
      label={t("job3.access")}
      text={accessText || undefined}
      code={property?.gateCode && gateOk ? property.gateCode : undefined}
      codeWord={t("prop.gate")}
      locked={property?.gateCode && !gateOk ? t("proto.job.gateLater") : undefined}
      pinned={!accessText && !property?.gateCode ? pinned[0]?.body.split("\n")[0] : undefined}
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
        subtitle={personName ? property?.address || addr || undefined : undefined}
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
  // «8:30–12:30» as v2 draws it: the hours without AM / PM (the field's day; the full time is in «Когда и кто»)
  const bare = (iso: string) => plateHalves(time(iso), time(iso))[0];
  const span = v.allDay ? t("plan5.allDay") : `${bare(v.start)}–${bare(visitEnd(v))}`;
  const techFirst = memberName(db, v.techId, t)?.split(" ")[0];
  // v2 макет 4 «Выезд | Sarah Mitchell / 8:30–12:30 · Alex»: the object is the visit; the client and the hours with the tech right of
  // the rule; the sum only on the payment step, another day than today says its date
  const whoLine = customer?.name ?? db.leads.find((l) => l.id === v.leadId)?.name ?? day(v.start);
  // #4259 (DS §12.13.0 «Что в «⌄»»): the one panel — the client's (or the lead's) people, the place whole with its route,
  // «Связано» (the job, the lead, the estimate; the client is the contact row), «Сведения»: the window and the crew. The street and
  // the access stay on the screen (the tech at the gate). The rows call and write their own person (as the job, crm review PR2)
  const crew = (v.assigneeIds ?? (v.techId ? [v.techId] : [])).map((id) => memberName(db, id, t)).filter(Boolean).join(", ");
  // an inspection without a client: the lead's people (crm review PR3: the call on that person, the SMS in the lead's language)
  const foldPeople = customer ? peopleOf(customer) : leadOf ? leadPeopleOf(leadOf) : [];
  const onFoldContact = (a: ContactAction, personId?: string) => {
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
      places={property ? [{ id: property.id, title: propertyTitle(property), sub: property.city || undefined, addr }] : []}
      onContact={onFoldContact}
      related={{ of: { type: "visit", id: v.id }, hide: ["customer", "property"] }}
      facts={
        // the office's «Когда и кто» (its sheets: move, assign, notify) is the panel's «Сведения» — moved, not repeated in the body
        // (design review PR3); the technician reads the window and the crew as rows
        office ? (
          <WhenWho visitId={v.id} />
        ) : (
        <ListGroup>
          <GroupRow compact testID="visit-fold-when" title={t("card.fact.when")} subtitle={v.allDay ? `${capFirst(day(v.start))} · ${t("plan5.allDay")}` : `${capFirst(day(v.start))} · ${time(v.start)}–${time(visitEnd(v))}`} />
          <GroupRow compact testID="visit-fold-crew" title={t("job3.team")} subtitle={crew || t("job3.noTeam")} />
        </ListGroup>
        )
      }
    />
  );
  const header = {
    testID: "visit-head",
    // DS §12.13 «Шапка», вариант B (founder 09.12.2026, #3892, #3975): big — the day («Fri, Nov 6», the app's day format),
    // «Выезд» in the small line over it
    title: capFirst(day(v.start)),
    record: t("rec.kind.visit"),
    meta: [{ id: "client", label: whoLine }],
    // the status of the moment — «Идёт» while the work goes (it was the lead's pill, DS §12.13.0 part 2: one place)
    status: going ? { name: "info" as const, label: t("px2.cv.going") } : { name: st.status, label: stWord },
    amount: v.step === "signed" && due > 0 ? money(due) : undefined,
    details,
    labels: { expand: t("proto.job.expand"), collapse: t("proto.job.collapse"), more: (n: number) => t("proto.job.moreN", { n }) },
  };
  // under the name, a whole line (no column right of the rule, no «…»): «8:30–12:30 · Alex · Sarah Mitchell»; the sum on the payment step
  // the client left the line — he is the contact row's (DS §12.13.0 part 3, nothing twice)
  const headLine = visitHeadLine([span, techFirst, v.step === "signed" && due > 0 ? money(due) : undefined]);

  /* ---------- v2 макет 4: the work card — the job, its progress, the checklist cell with the timer, the step's buttons ---------- */
  const jobVisits = job ? db.visits.filter((x) => x.jobId === job.id).sort((a, b) => a.start.localeCompare(b.start)) : [];
  const wp = job ? workProgress(jobVisits) : null;
  const nth = jobVisits.findIndex((x) => x.id === v.id) + 1;
  const showCell = !signing && !(editingChecklist && mayEditChecklist) && !addingItem && v.checklist.length > 0;
  const timer = v.enRouteAt && (v.step === "en_route" || going) ? (
    <VisitTimer
      since={v.enRouteAt}
      sinceText={t("px2.cv.since", { time: bare(v.enRouteAt) })}
      action={v.checklist.length ? { icon: folded ? "chevronDown" : "chevronUp", a11y: t(folded ? "px2.cv.unfold" : "px2.cv.fold"), onPress: () => setFolded((x) => !x), testID: "visit-fold" } : undefined}
    />
  ) : null;
  const noteSquare = job || v.leadId ? { icon: "note" as const, a11y: t("px2.cv.notes"), onPress: () => setNotesOpen(true), testID: "visit-notes" } : null;
  const card = (
    <Card>
      <Press testID="visit-job" onPress={job ? () => router.push(`/job/${job.id}`) : undefined} accessibilityRole={job ? "link" : undefined} accessibilityLabel={job?.title}>
        <RowView gap={space[3]}>
          <IconButton icon={isInspection ? "clipboard" : "wrench"} label={job?.title ?? t("visit.title")} onPress={job ? () => router.push(`/job/${job.id}`) : undefined} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="heading" numberOfLines={1}>
              {est?.title || job?.title || v.scope[0] || t("visit.title")}
            </T>
            {job && nth > 0 ? (
              <T v="caption" tone="mut" numberOfLines={1}>
                {t("px2.cv.visitOf", { n: nth, m: jobVisits.length })}
              </T>
            ) : null}
          </View>
        </RowView>
      </Press>
      {/* #2363 F37: one visit = the checklist says the same «0 из 4 · 0 %» — the work progress only when the work has more visits */}
      {wp && jobVisits.length > 1 ? <ProgressWords testID="visit-work-progress" caption={t("px2.cv.workCap")} value={t("px2.cv.ofPct", { n: wp.done, m: wp.total, p: wp.pct })} /> : null}
      {showCell ? (
        <ChecklistCard cell v={v} missing={gate.missing} adding={false} foot={timer} folded={folded} />
      ) : timer ? (
        <Card inner>{timer}</Card>
      ) : null}
    </Card>
  );

  const summary = step ? (
    <View style={{ gap: space[1] }}>
      {/* DS §12.13.0 part 4 (#4015 PR 7б): the step pair at the top — the head's summary without a sum (no card), over the work card;
          DS §7.3 «пара — только ButtonPair» (#3609, #3645): every step — «На месте» and «Работа» alike — through the one pair:
          «Фото до» / «Фото после» (second, a word without the camera: #3780 п.4 — it says WHICH photos, the checklist's photo tile is the one camera; «Фото после | Завершить | ✎» keeps one row on 390) on the LEFT, the main step on the RIGHT, the note square at the row's end; a column — the main on top */}
      <HeadSummary
        testID="visit-summary"
        pairTestID="visit-step-pair"
        main={{ label: step.label, outline: step.outline, onPress: step.onPress, disabled: step.disabled, testID: step.testID }}
        second={photoStep && !signing ? { label: v.step === "working" ? t("c4185.during") : t("visit.photosBefore"), onPress: () => setCamera(photoStageOf(v)), testID: "visit-camera" } : null}
        square={noteSquare}
      />
      {/* #2799: under the late pill, a line — «не выехал» / «в пути с 8:40» (on the way the timer says it already) */}
      {problem === "late" && !timer ? (
        <View testID="visit-late-line">
          <T v="caption" tone="mut" numberOfLines={1}>
            {v.step === "en_route" ? (v.enRouteAt ? t("v2799.enRouteSince", { time: time(v.enRouteAt) }) : t("v2799.enRoute")) : t("v2799.notLeft")}
          </T>
        </View>
      ) : null}
      {v.step === "on_site" && gate.missing.photosBefore > 0 ? (
        <T v="caption" tone="mut" numberOfLines={2}>
          {step.reason}
        </T>
      ) : null}
    </View>
  ) : null;

  // the job's last expense (DS «Материалы / ABC Supply · вчера / Сумма $884»): the sum to who may see the money or who paid it
  const spent = job ? db.expenses.filter((x) => x.jobId === job.id).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined;

  return (
    <>
      <ObjectScreen
        testID="visit-screen"
        help={help}
        back={back}
        header={header}
        subtitle={headLine}
        statusLine
        lead={lead}
        contact={contact}
        summary={summary}
        now={card}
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
                icon="invoice"
                title={t(`exp.cat.${spent.category}` as "exp.cat.materials")}
                line={[spent.vendor, ago(spent.at, !!spent.vendor)].filter(Boolean).join(" · ")}
                cols={canSeeProfit(store.role) || spent.memberId === db.me ? [{ label: t("px2.cv.sum"), value: money(spent.amountCents) }] : undefined}
                // #2009: who may correct it opens the expense; the others — its job, as before
                onPress={() => router.push(canEditExpense(store.role, db, spent) ? `/expense/${spent.id}?jobId=${job.id}` : `/job/${job.id}`)}
              />
            ) : null}
          </View>
        ) : null}

        {/* the signature: the end of the work (the button says «Подпись клиента»; «⋯ → Вернуться к работе») */}
        {v.step === "working" && signing ? (
          <View testID="visit-signature" style={{ gap: space[2] }}>
            <SectionTitle title={t("step.sign")} />
            <Card>
              <StackBackGestureOff />
              <SignaturePad onConfirm={goSign} />
            </Card>
          </View>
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
          <View testID="visit-note" style={{ gap: space[1] }}>
            <SectionTitle title={t("lead.book.note")} />
            <T v="body">{v.note}</T>
          </View>
        ) : null}

        {/* «Что сделать» and the checklist — one list (wireframe №7) */}
        {!signing && v.scope.length ? (
          <ListGroup title={t("visit.scope")} testID="visit-scope" inset={space[4]}>
            {v.scope.map((s, i) => (
              <GroupRow key={`${i}-${s}`} title={s} />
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
        {photoStep && !signing ? (
          <View testID="visit-photos-before" style={{ gap: space[2] }}>
            <SectionTitle title={v.step === "on_site" && v.kind !== "inspection" && gate.missing.photosBefore > 0 ? t("proto.visit.photoBeforeReq") : t("visit.photosBefore")} />
            <PhotoStrip photos={before} onAdd={addPhoto("before")} onAddPreparing={addPreparing("before")} onRemove={removePhoto} onRetry={retryPhoto} />
          </View>
        ) : null}
        {photoStep && !signing && (v.step === "working" || during.length) ? (
          <View testID="visit-photos-during" style={{ gap: space[2] }}>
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
          <View testID="visit-photos-after" style={{ gap: space[2] }}>
            <SectionTitle title={t("visit.photosAfter")} />
            <PhotoStrip photos={after} onAdd={addPhoto("after")} onAddPreparing={addPreparing("after")} onRemove={removePhoto} onRetry={retryPhoto} />
            {gate.missing.photosAfter > 0 ? <StatusNote tone="warn">{t("chk.needAfter", { n: gate.missing.photosAfter })}</StatusNote> : null}
          </View>
        ) : null}
        {!photoStep && failedHere.length ? (
          <View style={{ gap: space[2] }}>
            <SectionTitle title={t("photoUp.title")} />
            <PhotoStrip photos={failedHere} onRetry={retryPhoto} />
          </View>
        ) : null}

        {office ? <OfficeLocation v={v} geo={property?.geo} /> : null}
        <TechLocation v={v} geo={property?.geo} />
        {/* add-on modules' place (spec 33 П24 А7): nothing unless a module is switched on */}
        <ModulePlaces place="visit" ctx={{ visitId: v.id, leadId: v.leadId, customerId: servable ? customer?.id : undefined, propertyId: property?.id }} />
        {job ? <NotesBlock subjectType="job" subjectId={job.id} /> : v.leadId ? <NotesBlock subjectType="lead" subjectId={v.leadId} /> : null}
        {/* #4259: «Связано» is in «⌄» */}
      </ObjectScreen>

      <Sheet visible={notesOpen} onClose={() => setNotesOpen(false)} title={t("px2.cv.notes")}>
        <View testID="visit-notes-sheet">{job ? <NotesBlock subjectType="job" subjectId={job.id} /> : v.leadId ? <NotesBlock subjectType="lead" subjectId={v.leadId} /> : null}</View>
      </Sheet>
      <Sheet visible={accessOpen} onClose={() => setAccessOpen(false)} title={t("px2.cv.access")}>
        <View testID="visit-access-sheet" style={{ gap: space[3] }}>
          {access}
          {pinned.map((n) => (
            <T key={n.id} v="body">
              {n.body}
            </T>
          ))}
        </View>
      </Sheet>
      <MissingSheet v={v} missing={gate.missing} open={!!ask} step={ask?.step ?? "sign"} onFill={() => setAsk(null)} onSkip={skipAndGo} onShootAfter={() => { setAsk(null); setCamera("after"); }} />
      <Sheet visible={!!camera && photoStep} onClose={() => setCamera(null)} title={t("proto.visit.photos")}>
        <View testID="visit-camera-sheet" style={{ gap: space[3] }}>
          <SectionTitle title={t(camera === "after" ? "visit.photosAfter" : camera === "during" ? "c4185.photosDuring" : "visit.photosBefore")} />
          <PhotoStrip photos={camera === "after" ? after : camera === "during" ? during : before} onAdd={addPhoto(camera ?? "before")} onAddPreparing={addPreparing(camera ?? "before")} onRemove={removePhoto} onRetry={retryPhoto} />
        </View>
      </Sheet>
      <Sheet visible={noShow} onClose={() => setNoShow(false)} title={t("noShow.title")}>
        <View testID="no-show-sheet" style={{ gap: space[3] }}>
          <T v="body" tone="mut">
            {t("noShow.hint")}
          </T>
          <T v="caption" tone="mut">
            {t("noShow.photo")}
          </T>
          <PhotoStrip photos={before} onAdd={addPhoto("before")} onAddPreparing={addPreparing("before")} onRemove={removePhoto} onRetry={retryPhoto} />
          <TextField type="note" label={t("noShow.note")} placeholder={t("noShow.notePh")} value={noShowNote} onChangeText={setNoShowNote} />
          <View testID="no-show-confirm">
            <Button label={t("noShow.confirm")} icon="check" full onPress={markNoShow} />
          </View>
          <View testID="no-show-keep">
            <Button label={t("noShow.keep")} variant="secondary" full onPress={() => setNoShow(false)} />
          </View>
        </View>
      </Sheet>
      {/* «Отменить выезд» asks the reason first — the sheet is the confirmation; a cancelled visit leaves the screens: the
          screen asks «Сообщить клиенту?» (cancelAsk outlives the visit), then goes back */}
      <MoveVisitSheet visit={moving ? v : undefined} onClose={() => setMoving(false)} />
      <CancelVisitSheet visitId={cancelling ? v.id : null} onClose={() => setCancelling(false)} onDone={setCancelled} />
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
    </>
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
