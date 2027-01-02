/**
 * The lead — template «Объект» (DS §12.11, object-cards «Лид», BUILD-SPEC §2.11, LAYOUT-RULES §3): the work of the screen is to
 * answer faster than the others and bring the lead to an estimate — or close it.
 * The same object system as the client (DS §12.12 «Объект», #2350): the header «Kevin Brooks | ◷ Новый»; QuickActions «Позвонить ·
 * SMS · Почта · Маршрут · Ответил в источнике» (a call always asks «Чем кончился?» after it, Р13); the «Сейчас» card — whose turn it is
 * in words and the ONE main step inside it (`leadStepOf`); the strip «Обзор · Переписка · Задачи · Сметы · Файлы». Nothing twice: the
 * address and the source are in «Контакт» / «Кто ведёт» only, the turn in the card only. The step order: «Ответить» →
 * «Открыть клиента» → «Что дальше?» → «Потерян или подождать?» → «Напомнить про смету» (+ «Потерян?») → «Составить смету» →
 * «Задачи» → «Вернуть сейчас» → «Вернуть в работу». «＋» makes from the lead (estimate, task, the estimate visit); «⋯» holds the rare:
 * status, «Сделать клиентом», «Отложить», «Закрыть лид». Built on `ObjectScreen` — nothing of its own; the rules are only called.
 */
import { estimateSum } from "@/features/estimate/sumText";
import { NO_MONEY, isForeign } from "@/features/foreignDeal";
import { NO_UNDO } from "@/data/undo";
import { leadPlace } from "@/features/addressLine";
import { leadUrgency } from "@/features/urgency";
import { useNestedRadius } from "@/ui/nestedRadius";
import { useCallback, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { MoreButton } from "@/ui/templates/parts";
import { ViewTabs } from "@/ui/viewTabs";
import { Image, Linking, Platform, View } from "react-native";
import { router, useFocusEffect, type Href } from "expo-router";
import { component, radius, rhythm, size, space } from "@octo/design-tokens";
import { visitPropertyId } from "@/data/selectors";
import { peopleForLead } from "@/data/people";
import { useStore } from "@/data/store";
import type { Customer, Estimate, Lead, Photo, Task, Visit } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { ru } from "@/i18n/ru";
import {
  canSeeLeadCost, isClosedLead, isOpenLead, isOverdueTask, openTasks, isSnoozed, clientOfAnswer, leadClientMatch, leadDuplicatesFor, leadStatusView, leadTimeline, leadTurn,
  MANUAL_WIN_REASONS, sourceName, sourceOf, timelineText, type FoundClient, type LeadClientAnswer, type LeadClientMatch, type ManualWinReason,
  leadDraftOf,
} from "@/features/leads";
import { leadSettingsOf } from "@/features/leadSettings";
import { canSeeClientMoney, canServe, leadOfProspect, notServed } from "@/features/clients";
import { estView } from "@/features/boards";
import { canMakeEstimateAt, canSeeEstimate, leadEstimatePropertyId } from "@/features/access";
import { cleanPhone, mailtoHref, smsHref } from "@/features/contactLinks";
import { useDialThenAsk } from "@/features/comms/dial";
import { liveUri } from "@/features/photoUri";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { isOpenVisit, liveAssignees } from "@/features/schedule";
import { memberLabel } from "@/features/team";
import { NotesBlock } from "@/features/NotesBlock";
import { ReplySheet, useTick } from "@/features/sheets";
import { canOpen } from "@/nav/roles";
import { useTrash } from "@/features/useTrash";
import { TaskSheet, type TaskDraft } from "@/features/tasks/TaskSheet";
import { ModulePlaces } from "@/modules/ModulePlaces";
import { moduleLeadStep } from "@/modules/registry";
import { canSeeClientLink, canSeeClientLinkOf } from "@/features/estimateSign";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, ChoiceChips, TextField } from "@/ui/controls";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { useOpening } from "@/ui/heldSheet";
import { ContactRow } from "@/ui/contactRow";
import type { StatusMenuItem } from "@/ui/statusMenu";
import { mapsUrl, type ContactAction, type OS } from "@/ui/listCardLayout";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { Sheet, useToast } from "@/ui/overlays";
import { CardBar } from "@/ui/actionBar";
import { useFooterShown } from "@/ui/surfaces";
import { leadMainWithStep, routeAction } from "@/features/card/mainAction";
import { mainLabel, visitTodayOf } from "@/features/card/barStep";
import { useEnRoute } from "@/features/card/useEnRoute";
import { companyTz, lateAfterOf } from "@/features/scheduleSettings";
import { Icon, T } from "@/ui/primitives";
import { Empty, Grid, SectionTitle } from "@/ui/surfaces";
import { NowCard } from "@/ui/nowCard";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";
import { dayAtHour } from "./bookRules";
import { CloseSheet } from "./CloseSheet";
import { LeadEditSheets, LeadFacts, LeadHistory, LeadRequestCard, type LeadEdit } from "./LeadParts";
import { matchReason, reasonText } from "./matchReason";
import { UnsentEdits } from "@/features/estimate/UnsentEdits";
import { FoundClientRow } from "./matchQuestion";
import { useLeadMatch, useRefusedConfirm, type LeadMatchResult } from "./useLeadMatch";
import { BookSheet, CallResultSheet, LostOrWaitSheet, MissingBlock, NextStepSheet, SnoozeSheet } from "./LeadSheets";
import { fmtWait, type LeadStep } from "./leadRows";
import { SheetFooter } from "@/ui/sheetFooter";

import { PICS, proto, talk, poor } from "./protoData";
import { StatusNote } from "@/ui/statusNote";
import { ActionRow } from "@/ui/multiValueField";
import { PhotoStrip } from "@/features/PhotoStrip";

const QA = [["What type of project is this?", "Replace existing gutters"], ["Number of stories", "1 story"], ["Approximate length", "100 - 150 feet"], ["Gutter material", "Aluminum"], ["Do you need old gutters removed?", "Yes"], ["Type of property", "Single family home"]];
const protoPhotos = PICS.map((uri, i) => ({ id: `pp${i}`, uri, kind: "before", at: new Date().toISOString() })) as unknown as Photo[];
function ProtoRequest({ onAddress, onFiles, onBook }: { onAddress: () => void; onFiles: () => void; onBook: () => void }) {
  const few = poor();
  const qa = few ? QA.slice(0, 5) : QA;
  const ph = few ? protoPhotos.slice(0, 2) : protoPhotos;
  return (
    <View testID="p-request" style={{ gap: rhythm.blockGap }}>
      <ListGroup testID="p-facts">
        {few ? <GroupRow lead={{ icon: "pin" }} title="Glendale, CA 91205" subtitle="Улицу клиент не указал" chevron onPress={onAddress} /> : <GroupRow lead={{ icon: "pin" }} title="1423 Oak St" subtitle="Glendale, CA 91205" chevron onPress={onAddress} />}
        <GroupRow lead={{ icon: "calendar" }} title="Сб, 9 янв · 8:00 – 11:00 AM" subtitle="Удобно клиенту" chevron onPress={onBook} />
        {few ? <GroupRow lead={{ icon: "calendar" }} title="Вс, 10 янв · 1:00 – 4:00 PM" subtitle="Удобно клиенту" chevron onPress={onBook} /> : null}
      </ListGroup>
      <View style={{ gap: rhythm.headGap }}>
        <SectionTitle title="Фото клиента" right={<Button label={`Все ${ph.length}`} size="sm" variant="ghost" tone="acc" onPress={onFiles} />} />
        <PhotoStrip photos={ph} title="Фото клиента" caption="Thumbtack" />
        {few ? <StatusNote tone="warn" v="body" action={{ label: "Открыть в Thumbtack", onPress: () => {} }}>Ещё 1 фото не загрузилось</StatusNote> : null}
      </View>
      <ListGroup title="Ответы клиента" testID="p-qa" inset={space[4]}>
        {qa.map(([q, a]) => <GroupRow key={q} title={a} subtitle={q} whole />)}
        {few ? <ActionRow inGroup icon="chevronDown" label="Показать все 12" onPress={() => {}} /> : null}
      </ListGroup>
    </View>
  );
}
function ProtoChat({ name }: { name: string }) {
  const undo = (what: string) => [{ icon: "undo" as const, a11y: `Вернуть: ${what}`, testID: `p-undo-${what}`, onPress: () => {} }];
  return (
    <View style={{ gap: rhythm.blockGap }} testID="p-chat">
      <GroupedList>
        <ListGroup separate title="Сегодня">
          <GroupRow lead={{ initials: "ML" }} title="Great! 1423 Oak St, Glendale. My cell is 818-555-0162." subtitle={`${name} · Thumbtack · 11:54 AM`} whole />
        </ListGroup>
        <ListGroup title="Нашли в этом сообщении" testID="p-found">
          <GroupRow lead={{ icon: "pin" }} title="1423 Oak St" subtitle="Подставили в адрес" actions={undo("адрес")} />
          <GroupRow lead={{ icon: "phone" }} title="(818) 555-0162" subtitle="Сделали главным номером" actions={undo("телефон")} />
        </ListGroup>
        <ListGroup separate>
          <GroupRow lead={{ icon: "send" }} title="Hi Maria! I can come Saturday at 9 AM to measure. What is the address?" subtitle="Вы · SMS · 11:35 AM" whole />
          <GroupRow lead={{ initials: "ML" }} title="Need new gutters before the rain. The old ones leak at the corner by the garage." subtitle={`${name} · Thumbtack · 11:26 AM`} whole />
        </ListGroup>
      </GroupedList>
    </View>
  );
}

export type LeadSectionKey = "overview" | "chat" | "history" | "estimates" | "files";
/** #4692 (SPEC 18.12): Overview · Chat · Estimates · Files — the tasks moved into «Обзор» («Next task»), nothing removed */
export const LEAD_SECTIONS: readonly LeadSectionKey[] = proto() ? ["overview", "chat", "estimates", "files", "history"] : ["overview", "history", "estimates", "files"];
const SECTION_LABEL: Record<LeadSectionKey, DictKey> = {
  overview: "lead.tab.overview",
  chat: "lead.tab.conversation",
  history: "lead.tab.conversation",
  estimates: "lead.tab.estimates",
  files: "lead.tab.files",
};
/** `?tab=` of the address; an unknown one is the overview (an old `?tab=tasks` too: the tasks are in «Обзор» now, #4692) */
export const leadSectionOf = (s?: string): LeadSectionKey => (LEAD_SECTIONS.includes(s as LeadSectionKey) ? (s as LeadSectionKey) : "overview");

type SheetName = "won" | "close" | "reply" | "remind" | "call" | "next" | "book" | "snooze" | "low" | null;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "#";

/** the panel beside the list on 1280 (spec 06): the lead's own content — «⋯» in the panel's header row, then «Сейчас», the sections strip and the open section */
export type LeadFrame = (parts: { more: ReactNode; now: ReactNode; tabs: ReactNode; body: ReactNode }) => ReactElement;

export function LeadObject({ l, section, onSection, back, frame }: { l: Lead; section: LeadSectionKey; onSection: (k: LeadSectionKey) => void; back: () => void; frame?: LeadFrame }) {
  useTick();
  const store = useStore();
  const { db, role } = store;
  const { t, tn, day, time, moneyWhole } = useI18n();
  const help = useHelp("lead");
  const toast = useToast();
  const dial = useDialThenAsk();
  const [sheet, setSheet] = useState<SheetName>(null);
  // #4841: the lead's client is a hidden «prospect» (its card is this one): no «Open client» — nothing to open
  const own = db.customers.find((c) => c.id === l.customerId);
  const hiddenClient = !!own && !!leadOfProspect(db, own);
  // #4841: a lead without a client gets one with the visit and with «Сделать клиентом» — the question «Тот же клиент / Новый клиент» comes first
  const match = useLeadMatch();
  const waits = role !== "tech" && leadClientMatch(db, l).act === "ask";
  const [answer, setAnswer] = useState<LeadClientAnswer | undefined>();
  const withClient = async (next: "book" | "won") => {
    const r = await match.ask(l.id);
    if (!r.go) return;
    setAnswer(r.answer);
    setSheet(next);
  };
  /** a client came to the phone while the form was open: asked once more (the answer then writes what was filled in); null — no need */
  const unsure = (): Promise<LeadMatchResult> | null => {
    const not = answer && "not" in answer ? answer.not : [];
    if (role === "tech" || (answer && "link" in answer) || leadClientMatch(db, l, not).act !== "ask") return null;
    return match.ask(l.id, not).then((r) => { if (r.go) setAnswer(r.answer); return r; });
  };
  /** #4841: whose the visit or the win will be — seen by name in the form */
  const chosen = l.customerId || role === "tech" ? undefined : clientOfAnswer(db, l, answer);
  const [taskEdit, setTaskEdit] = useState<TaskDraft | null>(null);
  // a form starts fresh at each opening — a counter that grows at the opening, not a key that flips at the close (#1163)
  const openCall = useOpening(sheet === "call");
  const openBook = useOpening(sheet === "book");
  const openSnooze = useOpening(sheet === "snooze");
  const openClose = useOpening(sheet === "close");
  const [winReason, setWinReason] = useState<ManualWinReason>("paper");
  const [winText, setWinText] = useState("");
  const q = (msg: string) => (store.online ? msg : t("offline.queued"));
  const settings = leadSettingsOf(db.company);
  const office = role !== "tech";
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 and the 1280 list panel keep the content's step
  const barOn = useFooterShown() && !frame;
  const sv = leadStatusView[l.status];
  const turn = leadTurn(db, l, settings);
  const src = sourceOf(db, l.sourceId);
  const assignee = db.members.find((m) => m.id === l.assigneeId);
  const tel = cleanPhone(l.phone);
  const mail = mailtoHref(l.email);
  const place = leadPlace(l);
  const addr = place.full;
  const who = { role, mode: store.mode, me: db.me };
  // a tech: only the estimates the server shows him (canSeeEstimate, #1138); a new one only where he works (estimates_insert)
  const estimates = db.estimates.filter((e) => (e.leadId === l.id || (l.customerId && e.customerId === l.customerId)) && canSeeEstimate(db, who, e.id));
  const mayMakeEstimate = canMakeEstimateAt(db, who, leadEstimatePropertyId(db, l));
  const servable = canServe(db, l.customerId);
  const tasks = db.tasks.filter((x) => x.subjectType === "lead" && x.subjectId === l.id);
  const openTaskN = tasks.filter((x) => !x.doneAt).length;
  const visits = db.visits.filter((v) => v.leadId === l.id || (!!l.propertyId && visitPropertyId(db, v) === l.propertyId));
  const photos = visits.flatMap((v) => v.photos);
  const events = leadTimeline(db, l, db.me, t("acct.deletedName"));

  /* ---------- contact ---------- */
  const touch = (kind: "sms" | "email" | "marketplace", url?: string | null) => {
    if (url) Linking.openURL(url).catch(() => {});
    store.touchLead(l.id, kind);
  };
  const call = () => tel && dial(tel, () => setSheet("call"));
  const route = () => addr && Linking.openURL(mapsUrl(addr, Platform.OS as OS)).catch(() => {});
  // #4259 (founder via #4093 «на экране оставить только значки»): the row of four words-and-icons became the contact row, as the
  // client's — the phone (the name is the big title) and the circles ☎ · SMS · route; the mail, the people and the address are in «⌄»
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? setSheet("reply") : a.kind === "email" ? touch("email", a.url) : route());
  // #5105: «⌄» is a sheet over the page. One sheet at a time: a form (or another screen) opens once it has left; a form opened from
  // it to add gives the sheet back on the way out
  const [info, setInfoState] = useState(false);
  const infoOpen = useRef(false);
  const afterInfo = useRef<(() => void) | null>(null);
  const backToInfo = useRef(false);
  const setInfo = (v: boolean) => {
    infoOpen.current = v;
    setInfoState(v);
  };
  const leaveInfo = (then: () => void) => {
    if (!infoOpen.current) return then();
    afterInfo.current = then;
    setInfo(false);
  };
  const infoGone = () => {
    const then = afterInfo.current;
    afterInfo.current = null;
    then?.();
  };
  // «Связано» leads away: the panel does not stay over the page one comes back to
  useFocusEffect(useCallback(() => () => setInfo(false), []));
  // the lead's edit sheets — asked by «⌄», the card over the sections, the pencil, the bar and «Чего не хватает»
  const [edit, setEdit] = useState<LeadEdit>(null);
  // «Направление» is a choice made on the way through «⌄»: the panel comes back after it, as after «＋ Добавить»
  const open_ = (e: NonNullable<LeadEdit>) => {
    if (e.kind === "direction" && infoOpen.current) backToInfo.current = true;
    leaveInfo(() => setEdit(e));
  };
  const formGone = () => {
    if (!backToInfo.current) return;
    backToInfo.current = false;
    setInfo(true);
  };
  const leadClient = l.customerId ? db.customers.find((c) => c.id === l.customerId) : undefined;
  const canEditPeople = !l.customerId || (!!leadClient && canSeeLeadCost(role));
  const contact = (
    <ContactRow
      // the circles keep their names `lead-call`, `lead-sms` (+ `lead-map`) — the row itself is `lead`
      testID="lead"
      // no phone: the mail; neither — «Телефон не указан» (never the big title again)
      title={l.phone || l.email || t("proto.leads.noPhone")}
      initials={initials(l.name)}
      kind="person"
      mail
      contact={{ phone: tel || undefined, email: l.email || undefined, addr: addr || undefined }}
      onContact={onContact}
      onAddPhone={canEditPeople ? () => open_({ kind: "people", people: "phone" }) : undefined}
    />
  );
  // #4259 (DS §12.13.0 «Что в «⌄»») + #5105: the one panel — the lead's people (the client's, once it has one: `peopleForLead`),
  // the address, «Связано» (the client), «Сведения» (`LeadFacts`: who works it, the source and its price, the feeling, the direction)
  const people = peopleForLead(db, l);
  const onFoldContact = (a: ContactAction) => {
    if (a.kind === "call") return leaveInfo(() => dial(a.value, () => setSheet("call")));
    if (a.kind === "sms") return leaveInfo(() => setSheet("reply"));
  };
  const fold = (
    <ObjectFold
      testID="lead-fold"
      people={people}
      name={l.name}
      places={[{ id: "addr", title: (addr && place.title) || addr || t("lead.noAddress"), sub: addr ? place.sub : undefined, addr }]}
      onPlace={() => open_({ kind: "address" })}
      related={{ of: { type: "lead", id: l.id }, hide: ["lead"] }}
      onContact={onFoldContact}
      onMail={(url) => touch("email", url)}
      onEditPeople={canEditPeople ? () => open_({ kind: "people" }) : undefined}
      onAdd={canEditPeople ? (what) => { backToInfo.current = true; open_({ kind: "people", people: what }); } : undefined}
      facts={<LeadFacts l={l} inFold onEdit={open_} />}
    />
  );

  /* ---------- the one main step ---------- */
  const makeEstimate = () => {
    if (!mayMakeEstimate) return void toast.show(t("est.tech.notHere"), undefined, { tone: "bad" });
    // #1112: nothing is made by opening the builder — a lead without a client gets one when the estimate is saved
    const plan = store.leadEstimatePlan(l.id);
    if (plan) router.push(plan.pending ? `/estimate/new?leadId=${l.id}` : `/estimate/new?customerId=${plan.customerId}&propertyId=${plan.propertyId}&leadId=${l.id}`);
  };
  // #5142: the reminder goes through the same window as a reply — nothing is marked until the SMS / mail opened
  const remind = () => setSheet("remind");
  // #4473: the estimate's own steps — the module's («Сделать / Обновить смету» from its thing) for whom may make one here, then the
  // lead's newest draft to send («Отправить смету», its send sheet — as the client's card) for whom may send
  const modStep = mayMakeEstimate ? moduleLeadStep(db, l.id) : null;
  const { draft, other: draftOther } = canSeeClientLink(role) ? leadDraftOf(db, l, (e) => !e.moneyHidden && canSeeClientLinkOf(db, role, e)) : { draft: undefined, other: false };
  // #4810 part 2: ONE source of the bar's step — `leadMainWithStep` (features/card/mainAction): the turn's ladder of 16.12 + the template's table
  const todayVisit = visitTodayOf(visits, { me: db.me, members: db.members, now: Date.now(), tz: companyTz(db.company), lateAfterMin: lateAfterOf(db) });
  const wonJob = l.status === "won" ? db.jobs.find((j) => !!j.estimateId && estimates.some((e) => e.id === j.estimateId)) : undefined;
  // «Выезжаю»: the one handler of every card — the question, the visit's step, the SMS to the client (features/card/useEnRoute)
  const enRoute = useEnRoute(todayVisit ? visits.find((v) => v.id === todayVisit.id) : undefined);
  const res = leadMainWithStep({
    status: l.status,
    role,
    firstName: l.name.split(" ")[0],
    ...(todayVisit ? { visitToday: todayVisit } : {}),
    reachable: !!(l.phone || l.email),
    jobScheduled: !!wonJob && db.visits.some((v) => v.jobId === wonJob.id),
    hasJob: !!wonJob,
    canRemind: mayMakeEstimate,
    lead: l,
    turn,
    servable,
    ...(modStep ? { module: modStep.kind } : {}),
    draft: !!draft,
    draftEmpty: !!draft && draft.totalCents <= 0,
    draftOther,
    lostReason: !!l.lostReason,
  });
  const step = res.step;
  const main0 = res.action;
  // the reason a lead was lost, in words; a reason the dictionary does not know (an older / foreign value) is «Другое», never a raw key
  const lostWhy = (x: Lead): string => (x.lostReason === "other" && x.lostReasonText ? x.lostReasonText : (`lead.reason.${x.lostReason}` in ru ? t(`lead.reason.${x.lostReason}` as DictKey) : t("lead.reason.other")));
  const reasonOf = (s: LeadStep): string | undefined => {
    switch (s) {
      case "reply":
        // #4530: the client called and nobody took it — say how many times, the step is to call back
        if (turn.kind === "reply" && turn.missedIn) return tn("lead.call.missed", turn.missedIn);
        return turn.kind === "reply" ? t("proto.leads.why.reply", { time: fmtWait(turn.minutes, t), n: settings.replyBadMin }) : undefined;
      case "client":
        return t(servable ? "proto.leads.why.won" : "proto.leads.why.noService");
      case "next":
        return turn.kind === "wait" ? t("proto.leads.why.waitMessage") : t("proto.leads.why.next");
      case "lowOrWait":
        return t("proto.leads.why.low");
      case "remind":
        return turn.kind === "wait" ? t("proto.leads.why.remind", { n: turn.days }) : undefined;
      case "estimate":
        return turn.kind === "step" && turn.dueAt ? t("proto.leads.why.estimate", { date: day(turn.dueAt) }) : undefined;
      case "module":
        // #4493: the module says why its step («Замер готов — сметы по нему ещё нет», «Замер изменился после сметы»)
        return modStep?.reasonKey ? t(modStep.reasonKey) : undefined;
      case "send":
        // #4493: the draft's sum beside its number — what goes to the client (rule 31: whole dollars on a step)
        return draft ? t("lead.next.sendWhy", { n: (draftOther && draft.number && [draft.number, db.properties.find((p) => p.id === draft.propertyId)?.address].filter(Boolean).join(" · ")) || draft.number || draft.title || "", sum: moneyWhole(draft.totalCents) }) : undefined;
      case "tasks":
        return turn.kind === "step" ? [turn.title, turn.dueAt ? `${day(turn.dueAt)} ${time(turn.dueAt)}` : undefined].filter(Boolean).join(" · ") || undefined : undefined;
      case "unsnooze":
        return turn.kind === "snoozed" ? t("lead.turn.snoozed", { date: day(turn.until) }) : undefined;
      case "reopen":
        return l.lostReason ? t("proto.leads.why.closed", { r: lostWhy(l) }) : undefined;
    }
  };
  const mainFor = (a: NonNullable<typeof main0>): MainAction | undefined => {
    const label = mainLabel(t as never, a, moneyWhole);
    const reason = step ? reasonOf(step) : undefined;
    const base = { reason };
    switch (a.key) {
      case "book_visit":
        return { ...base, testID: "lead-next-book", label, onPress: () => void withClient("book") };
      case "reply":
        return { ...base, testID: "lead-next-reply", label, onPress: () => setSheet("reply") };
      case "call_back":
        // the call, then its outcome (CallResultSheet); «SMS» stays beside it
        // #5331: no phone to call — the letter
        return { ...base, testID: "lead-next-callback", label: tel ? label : t("inbox.reply"), onPress: tel ? call : () => setSheet("reply") };
      case "open_client":
        return { ...base, testID: "lead-next-client", label, onPress: () => (hiddenClient ? setSheet("next") : router.push(`/client/${l.customerId}`)) };
      case "next":
        return { ...base, testID: "lead-next-next", label, onPress: () => setSheet("next") };
      case "low_or_wait":
        return { ...base, testID: "lead-next-lowOrWait", label, onPress: () => setSheet("low") };
      case "remind":
        return { ...base, testID: "lead-next-remind", label: t("lead.remind"), onPress: remind };
      case "send":
        return { ...base, testID: "lead-next-send", label: t("cc.next.send"), onPress: () => draft && router.push(`/estimate/${draft.id}?send=1`) };
      case "on_my_way":
        return { ...base, testID: "lead-next-visit", label, onPress: () => enRoute.run(visits.find((v) => v.id === todayVisit?.id), { customerId: l.customerId, tel }) };
      case "start_measurement":
        // the visit's own screen holds the steps after «Выезжаю» (photos, signature gates): the word says what the button does
        return { ...base, testID: "lead-next-visit", label: t("proto.job.openVisit"), onPress: () => todayVisit && router.push(`/visit/${todayVisit.id}` as Href) };
      case "create_estimate":
        return step === "module" && modStep
          ? { ...base, testID: `lead-next-module-${modStep.kind}`, label: t(modStep.labelKey), onPress: () => router.push(modStep.href as Href) }
          : { ...base, testID: "lead-next-estimate", label, onPress: makeEstimate };
      case "schedule_job":
      case "open_job":
        return { ...base, testID: "lead-next-job", label, onPress: () => wonJob && router.push(`/job/${wonJob.id}` as Href) };
      case "tasks": {
        // on «Задачи» itself the step is the task: «Выполнено» (with «Отменить»), not a jump to where you already are
        const first = openTasks(db, l.id)[0];
        const tb = { ...base, testID: "lead-next-tasks" };
        if (section === "overview" && first)
          return { ...tb, label: t("w6.task.doneBtn"), onPress: () => toast.show(q(t("task.doneToast")), store.saveTask({ ...first, doneAt: new Date().toISOString() }).undo) };
        // crm review #4692: no open task — the step is the lead's estimate visit (the strip has no «Задачи» to jump to any more)
        const visit = first ? undefined : visits.find((v) => isOpenVisit(v));
        if (visit) return { ...tb, label: t("tday.open"), onPress: () => router.push(`/visit/${visit.id}` as Href) };
        return { ...tb, label, onPress: () => onSection("overview") };
      }
      case "unsnooze":
        return { ...base, testID: "lead-next-unsnooze", label, onPress: () => toast.show(q(t("lead.unsnoozed")), store.unsnoozeLead(l.id)) };
      default:
        return undefined;
    }
  };
  const bookFirst = main0?.key === "book_visit";
  const main: MainAction | undefined = main0 ? mainFor(main0) : undefined;
  // #2995 (crm + design review 27.11): the ONE step stands alone — «Потерян?» is in «⋯» (a rare, dangerous step)
  const second: MainAction | undefined = undefined;

  /* ---------- «＋» and «⋯» ---------- */
  const open = isOpenLead(l);
  const newTask = () => setTaskEdit({ subjectType: "lead", subjectId: l.id, title: "", assigneeId: db.me, dueAt: dayAtHour(1, 9) });
  const create = open
    ? {
        a11y: t("proto.leads.createFor", { name: l.name }),
        items: [
          ...(mayMakeEstimate ? [{ key: "estimate", label: t("lead.makeEstimateShort"), icon: "invoice" as const, testID: "lead-create-estimate" }] : []),
          { key: "task", label: t("task.new"), icon: "check" as const, testID: "lead-create-task" },
          ...(office ? [{ key: "book", label: t("lead.next.book"), icon: "calendar" as const, testID: "lead-create-book" }] : []),
        ],
      }
    : undefined;
  const onCreate = (k: string) => (k === "estimate" ? makeEstimate() : k === "task" ? newTask() : void withClient("book"));
  const trash = useTrash("lead", l.id, { after: back, testID: "lead-act-delete", way: (block) =>
      open
        ? { go: { label: t("lead.closeTitle"), onPress: () => setSheet("close") }, ...(block === "measured" ? { text: t("c5432.why.measured") } : {}) }
        : isClosedLead(l)
        ? { text: t("c5432.why.leadClosed") }
        : { text: t("c5432.why.leadWon"), ...(l.customerId && canOpen(role, `/client/${l.customerId}`) ? { go: { label: t("card.main.open_client"), onPress: () => router.push(`/client/${l.customerId}`) } } : {}) } });
  const more: MoreAction = [
    // #5381 (rule 34): what the status badge's menu does is not said again here; the list's panel at 1280 has no head, no badge
    ...(frame && open && office ? [{ key: "won", label: t("lead.makeClient"), icon: "userCheck" as const, testID: "lead-act-client" }] : []),
    ...(frame && open ? [isSnoozed(l) ? { key: "unsnooze", label: t("lead.unsnooze"), icon: "refresh" as const, testID: "lead-act-unsnooze" } : { key: "snooze", label: t("s5381.snooze"), icon: "clock" as const, testID: "lead-act-snooze" }] : []),
    // #4530: the client's call we missed — a mark (the phone's own call log is out of reach); «Ответить» comes first again
    { key: "missedIn", label: t("lead.call.inMissed"), icon: "phone" as const, testID: "lead-act-missed-call" },
    // #2995: «Ответил» (a mark, not a contact) left the icon row — beside «Ответить» it read as the same verb
    ...(src?.kind === "marketplace" ? [{ key: "answered", label: t("proto.leads.answered"), icon: "check" as const, testID: "lead-answered" }] : []),
    ...(main0?.key === "remind" ? [{ key: "low", label: t("proto.leads.lost"), icon: "close" as const, testID: "lead-next-lost" }] : []),
    // #5432 (founder 25.12): «Закрыть лид» is not red — the lead stays and opens again; red is «Удалить» alone, last (DS Б13 п.2)
    // lost / declined: «Вернуть в работу» is here (no main button — SPEC, design review #4851)
    ...(!open && isClosedLead(l) ? [{ key: "reopen", label: t("lead.reopen"), icon: "refresh" as const, testID: "lead-act-reopen" }] : []),
    ...(frame && open ? [{ key: "close", label: t("lead.closeTitle"), icon: "close" as const, testID: "lead-act-close" }] : []),
    ...trash.items,
  ];
  const onMore = (k: string) => {
    if (k === "answered" && src?.kind === "marketplace") {
      touch("marketplace");
      return toast.show(q(t("proto.leads.answeredToast", { source: src.name })));
    }
    if (k === "unsnooze") return toast.show(q(t("lead.unsnoozed")), store.unsnoozeLead(l.id));
    if (k === "reopen") return toast.show(q(t("lead.reopened", { name: l.name })), store.reopenLead(l.id));
    if (k === "missedIn") return toast.show(q(t("lead.call.inMissedToast")), store.logCall({ subjectType: "lead", subjectId: l.id, outcome: "no_answer", direction: "in" }));
    if (k === "won") return void withClient("won");
    if (k === "trash") return trash.run();
    setSheet(k as SheetName);
  };

  /* ---------- the status at the badge (#5381, DS §9 А10): the rare moves as verbs; the funnel moves by itself («?») ---------- */
  const statusItems: StatusMenuItem[] = open
    ? [
        ...(office ? [{ key: "won", title: t("lead.makeClient"), icon: "userCheck" as const, next: true, screen: true, onPress: () => void withClient("won") }] : []),
        isSnoozed(l)
          ? { key: "unsnooze", title: t("lead.unsnooze"), icon: "refresh" as const, done: q(t("lead.unsnoozed")), onPress: () => store.unsnoozeLead(l.id) }
          : { key: "snooze", title: t("s5381.snooze"), icon: "clock" as const, next: true, screen: true, onPress: () => setSheet("snooze") },
        { key: "close", title: t("s5381.close"), icon: "close" as const, next: true, screen: true, onPress: () => setSheet("close") },
      ]
    : [];

  /* ---------- the strip ---------- */
  const sections = useMemo(
    () =>
      LEAD_SECTIONS.map((k) => ({
        key: k,
        label: k === "chat" ? "Переписка" : t(SECTION_LABEL[k]),
        // a number only where it means something (object-cards: «Переписка 2 · Задачи 1»)
        count: k === "chat" ? 1 : proto() ? undefined : k === "history" && events.length ? events.length : k === "estimates" && estimates.length ? estimates.length : undefined,
      })),
    [t, events.length, estimates.length],
  );

  /* ---------- the header ---------- */
  const statusLabel = isClosedLead(l) && l.lostReason ? `${t(sv.label)}: ${lostWhy(l)}` : t(sv.label);
  const turnWord =
    turn.kind === "reply" ? t("proto.leads.turn.reply", { time: fmtWait(turn.minutes, t) })
    : turn.kind === "wait" ? t("lead.turn.wait", { n: turn.days })
    : turn.kind === "step" ? t(turn.status === "bad" ? "lead.turn.stepOverdue" : "lead.turn.step")
    : turn.kind === "noStep" ? t("lead.turn.noStep")
    : turn.kind === "snoozed" ? t("lead.turn.snoozed", { date: day(turn.until) })
    : null;

  const body =
    section === "chat" ? (
      <ProtoChat name={l.name.split(" ")[0]} />
    ) : section === "history" ? (
      <View style={{ gap: space[4] }}>
        <NotesBlock subjectType="lead" subjectId={l.id} composerOnly />
        <LeadHistory l={l} />
      </View>
    ) : section === "estimates" ? (
      <LeadEstimatesList list={estimates} onNew={open && mayMakeEstimate ? makeEstimate : undefined} />
    ) : section === "files" ? (
      (proto() ? <PhotoStrip grid photos={protoPhotos} title="Фото клиента" caption="Thumbtack" /> : <LeadFiles photos={photos} />)
    ) : (
      // #5113: the blocks of «Обзор» stand `rhythm.blockGap` apart, as on every card
      <View style={{ gap: rhythm.blockGap }}>
        {/* the list's panel at 1280 has no head: the request stands first in its body */}
        {frame ? <LeadRequestCard l={l} onPress={() => open_({ kind: "request" })} /> : null}
        {/* #5381: this lead's estimate edited after the send and left without «Готово» — the client may sign the old price */}
        <UnsentEdits list={estimates.filter((e) => e.leadId === l.id)} named />
        {/* #4692 (SPEC 18.12, design review): «Next task» first in «Обзор» — the strip has no «Задачи», «Сейчас» is the bar on a phone */}
        {/* #4841 (founder 23.12: «как мне к нему вернуться?»): while the question waits, its block stands first — above the tasks */}
        {waits ? <LeadDups l={l} /> : null}
        {proto() && l.id === "l1" ? <ProtoRequest onAddress={() => open_({ kind: "address" })} onFiles={() => onSection("files")} onBook={() => void withClient("book")} /> : null}
        <LeadTasks tasks={tasks} visitsOf={visits} onEdit={setTaskEdit} onNew={newTask} first={!frame && !waits && !proto()} />
        <MissingBlock l={l} onAdd={(k, m) => open_(k === "contact" && canEditPeople ? { kind: "people", people: "phone" } : { kind: k, zip: m === "zip" })} />
        {/* add-on modules' place (docs/specs/33 П15): nothing unless a module is switched on (#2990, founder 27.11: seen without scrolling) */}
        <ModulePlaces place="lead" ctx={{ leadId: l.id, customerId: l.customerId, propertyId: l.propertyId }} />
        {waits ? null : <LeadDups l={l} />}
        {/* the list's panel at 1280 has no head, so no «⌄»: the same panel stands in its body — every person, the address, «Сведения» */}
        {frame ? fold : null}
      </View>
    );

  // #4591 (DS §12.12 «Рамка срочности»): the frame says it with its icon and word too (rule 2) — «Ждёт ответа 4 мин», «Просрочено»
  const urgent = leadUrgency(turn, settings);
  const urgentWord = urgent ? { status: urgent, label: turn.kind === "reply" ? t("inbox.waiting", { m: fmtWait(turn.minutes, t) }) : t("st.overdue") } : undefined;
  const nowCard = (

          // «чей ход» once — the card's title (the step's reason, else the turn's word); the step inside without it
          // #4692: on a phone the bar says it (its hint) and holds the step — no «Сейчас» card twice
          !barOn && (main || turnWord) ? (
            <NowCard testID="lead-now" urgent={urgent} status={urgentWord} kicker={t("proto.client.now")} title={main?.reason ?? turnWord ?? statusLabel} main={main ? { ...main, reason: undefined } : undefined} second={second} />
          ) : undefined
        
  );
  /* ---------- #4692: the card's bottom bar on a phone — Call · Text · Route and the one step (the «Сейчас» card keeps the turn) ---------- */
  const where = routeAction(addr ? ["addr"] : []);
  // the news is the first part of the reason («Пропущенный звонок — перезвоните»): the bar says it in the status tone, the rest quiet (design review #4851)
  const hintOf = (text: string, tone?: "warn" | "bad") => {
    const at = text.indexOf(" — ");
    return at > 0 ? { strong: text.slice(0, at), text: text.slice(at + 3), ...(tone ? { tone } : {}) } : { text, ...(tone ? { tone } : {}) };
  };
  // the bare word «Шаг» over the button says nothing (orchestrator 24.12): with no reason and no lateness — no line
  const barTurn = turn.kind === "step" && turn.status !== "bad" ? undefined : turnWord;
  const barHint =
    step === "reply" && turn.kind === "reply" && !turn.missedIn
      ? { strong: t("card.hint.leadWaiting", { m: fmtWait(turn.minutes, t) }), text: bookFirst ? t("card.hint.leadBook") : t("card.hint.leadDecide", { n: settings.replyBadMin }), tone: urgent ?? "warn", icon: "warn" as const }
      : main?.reason || barTurn
        ? hintOf((main?.reason ?? barTurn)!, urgent ?? undefined)
        : undefined;
  const cardBar = (
    <CardBar
      testID="lead-bar"
      hint={barHint}
      side={[
        tel
          ? { icon: "phone", label: t("card.bar.call"), onPress: call, accessibilityLabel: t("card.bar.callWho", { name: l.name }), testID: "lead-call" }
          : { icon: "phone", label: t("card.bar.call"), onPress: () => (canEditPeople ? open_({ kind: "people", people: "phone" }) : toast.show(t("proto.leads.noPhone"), undefined, { tone: "bad" })), accessibilityLabel: t("card.bar.addPhone"), testID: "lead-call" },
        tel
          ? { icon: "text", label: t("card.bar.text"), onPress: () => setSheet("reply"), accessibilityLabel: t("card.bar.textWho", { name: l.name }), testID: "lead-sms" }
          : { icon: "text", label: t("card.bar.text"), onPress: () => (canEditPeople ? open_({ kind: "people", people: "phone" }) : toast.show(t("proto.leads.noPhone"), undefined, { tone: "bad" })), accessibilityLabel: t("card.bar.addPhone"), testID: "lead-sms" },
        where.kind === "go"
          ? { icon: "route", label: t("card.bar.route"), onPress: route, accessibilityLabel: t("card.bar.routeTo", { address: addr }), testID: "lead-map" }
          : { icon: "route", label: t("card.bar.route"), onPress: () => open_({ kind: "address" }), accessibilityLabel: t("card.bar.addAddress"), testID: "lead-map" },
      ]}
      main={main ? { label: main.label, onPress: main.onPress, testID: main.testID } : undefined}
    />
  );
  const sheets = (
    <>
      {enRoute.sheet}
      <ReplySheet leadId={sheet === "reply" || sheet === "remind" ? l.id : null} remind={sheet === "remind" ? estimates.find((x) => x.status === "sent")?.title ?? "" : undefined} onClose={() => setSheet(null)} />
      <CallResultSheet key={`call-${openCall}`} l={l} visible={sheet === "call"} onClose={() => setSheet(null)} onAnswered={() => (isOpenLead(l) ? setSheet("next") : undefined)} />
      <NextStepSheet office={office} l={l} visible={sheet === "next"} onClose={() => setSheet(null)} onBook={() => void withClient("book")} onEstimate={makeEstimate} onCloseLead={() => setSheet("close")} />
      <BookSheet key={`book-${openBook}`} l={l} visible={sheet === "book"} onClose={() => setSheet(null)} answer={answer} unsure={unsure} hidden={match.pending} />
      {match.sheet}
      <SnoozeSheet key={`snooze-${openSnooze}`} l={l} visible={sheet === "snooze"} onClose={() => setSheet(null)} />
      <LostOrWaitSheet l={l} visible={sheet === "low"} onClose={() => setSheet(null)} />
      {trash.sheet}
      <CloseSheet key={`close-${openClose}`} l={l} visible={sheet === "close"} onClose={() => setSheet(null)} />
      <Sheet visible={sheet === "won"} onClose={() => setSheet(null)} title={t("lead.makeClient")}>
        <T v="caption" tone="mut">{t("lead.makeClientHint")}</T>
        {chosen ? <View testID="lead-chosen-client"><T v="body">{t("leadMatch.client", { name: chosen.name })}</T></View> : null}
        <ChoiceChips value={winReason} onChange={setWinReason} items={MANUAL_WIN_REASONS.map((r) => ({ key: r, label: t(`lead.win.${r}` as DictKey) }))} />
        <TextField type="note" value={winText} onChangeText={setWinText} label={t("lead.winComment")} placeholder={t("lead.winComment")} />
        <SheetFooter>
          <Button
            label={t("lead.makeClient")}
           
            full
            testID="lead-make-client"
            onPress={() => {
              const text = `${t("lead.wonManualNote")}: ${t(`lead.win.${winReason}` as DictKey)}${winText.trim() ? ` — ${winText.trim()}` : ""}`;
              const win = (a?: LeadClientAnswer) => {
                // whose client he is now: said by the client's name when it is another one
                const to = l.customerId ? undefined : clientOfAnswer(db, l, a);
                const undo = store.convertLead(l.id, text, a);
                toast.show(undo === NO_UNDO ? t("leadMatch.refused") : q(to ? t("lead.linkedToast", { name: to.name }) : t("lead.convertedToast", { name: l.name })), undo === NO_UNDO ? undefined : undo, undo === NO_UNDO ? { tone: "bad" } : undefined);
              };
              setSheet(null);
              const asked = unsure();
              if (!asked) win(answer);
              else void asked.then((r) => { if (r.go) win(r.answer); });
            }}
          />
        </SheetFooter>
      </Sheet>
      <TaskSheet value={taskEdit} onClose={() => setTaskEdit(null)} />
      <LeadEditSheets l={l} edit={edit} onExited={formGone} onClose={() => setEdit(null)} />
    </>
  );
  if (frame)
    return (
      <>
        {frame({
          more: <MoreButton items={more} onMore={onMore} testID="lead-more" />,
          now: nowCard,
          tabs: <ViewTabs testID="lead-screen-sections" items={sections} value={section} onChange={onSection} label={t("proto.leads.sections")} />,
          body,
        })}
        {sheets}
      </>
    );
  return (
    <>
      <ObjectScreen<LeadSectionKey>
        testID="lead-screen"
        help={help}
        back={back}
        header={{
          testID: "lead-header",
          title: l.name || "—",
          // #3850: «LEA-0001» over the name — the number only, as the client (#3023: the kind word is not said twice — «‹ Лиды» says it)
          record: l.number?.trim() || undefined,
          avatar: initials(l.name),
          status: { name: sv.status, label: statusLabel, menu: { title: t("lead.status.title"), items: statusItems } },
          // #4259: one «⌄» on every object — the same panel in place and over the page; it says what it opens (founder 21.11)
          details: fold,
          open: info,
          onToggle: setInfo,
          detailsSheet: { title: t("c5105.contacts"), onExited: infoGone },
          labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("cw4.moreTags", { n }) },
        }}
        contact={barOn ? undefined : contact}
        cardBar={cardBar}
        // #4259 PR6 (design review): the status a line under the name, as the client's — the «⌄» by the name left no room for the
        // column right of the rule (390: «Смета отпра…»)
        statusLine
        // #5105 (lead1): the source, its price and who works it — one line under the name; the request — one card over the sections
        subtitle={[src?.name, office && l.costCents ? t("c5105.lead.cost", { v: moneyWhole(l.costCents) }) : undefined, assignee ? t("c5105.lead.works", { name: memberLabel(assignee, t) ?? "" }) : t("lead.unassigned")].filter(Boolean).join(" · ")}
        edit={{ a11y: t("common.edit"), icon: "pencil", testID: "lead-edit", onPress: () => open_({ kind: "request" }) }}
        // the step's card (820/1280), then the request — both over the sections, in the left column (not `summary`: at 1280 that
        // takes the right column with the person's row, and the number is cut)
        now={
          <View style={{ gap: space[3] }}>
            {nowCard}
            <LeadRequestCard l={l} onPress={() => open_({ kind: "request" })} />
          </View>
        }
        sections={sections}
        sectionsLook={proto() ? "fit" : undefined}
        section={section}
        onSection={onSection}
        sectionsLabel={t("proto.leads.sections")}
        more={more}
        onMore={onMore}
        create={create}
        onCreate={onCreate}
      >
        {body}
      </ObjectScreen>

      {sheets}
    </>
  );
}

const NO_MATCH: LeadClientMatch = { act: "none", found: [], ask: [], hints: [] };
/** clients / leads found by the same phone or email — first in the overview, when there are any (object-cards «Лид») */
function LeadDups({ l }: { l: Lead }) {
  const store = useStore();
  const { db, role } = store;
  const { t, day } = useI18n();
  const toast = useToast();
  const [dialog, confirmRefused] = useRefusedConfirm();
  // #4841 «Тот же клиент»: a lead with no client of its own goes to the existing one (with «Вернуть»; the people of the lead are not moved);
  // «не обслуживаем» — asked first
  const thisIsHim = (c: { id: string; name: string }) =>
    l.customerId || role === "tech"
      ? undefined
      : async () => {
          const his = db.customers.find((x) => x.id === c.id);
          const refused = his?.status === "do_not_service";
          if (his && refused && !(await confirmRefused(his))) return;
          const undo = store.linkLeadToClient(l.id, c.id);
          if (undo !== NO_UNDO) toast.show(t(refused ? "leadMatch.stopped" : his?.status === "archived" ? "leadMatch.linkedActive" : "lead.linkedToast", { name: c.name }), undo);
        };
  // a tech sees only the duplicate leads he may see (canSeeLead, review #442) — one rule, unit-tested
  const dups = leadDuplicatesFor(db, role, l);
  // «do not service» (04 §4, §12): the client of this lead, or a client with the same phone / email
  const own = l.customerId ? db.customers.find((c) => c.id === l.customerId) : undefined;
  const closed = notServed([...(own ? [own] : []), ...dups.customers.filter((c) => c.id !== l.customerId)]);
  const closedIds = new Set(closed.map((c) => c.id));
  const clients = dups.customers.filter((c) => c.id !== l.customerId && !closedIds.has(c.id));
  // #4841: the same rule that links or asks — here it says why, and the address or the name alone is only «Похоже на клиента …»
  const match = useMemo(() => (role === "tech" ? NO_MATCH : leadClientMatch(db, l)), [db, l, role]);
  const shown = new Set(dups.customers.map((c) => c.id));
  const like = [...match.ask, ...match.hints].filter((f) => !shown.has(f.customer.id));
  const foundOf = (c: Customer): FoundClient => [...match.found, ...match.ask].find((x) => x.customer.id === c.id) ?? { customer: c, signs: [] };
  // the question waits: its title and its reason over the same cards, each seen whole
  const reason = match.act === "ask" ? matchReason(l, match.ask) : undefined;
  const inAsk = (id: string) => match.ask.some((f) => f.customer.id === id);
  const shownAs = (id: string) => (inAsk(id) ? { whole: true, said: reason?.said } : {});
  return (
    <>
    <ListGroup title={t(reason ? "leadMatch.title" : "proto.leads.dups")} note={reason ? reasonText(reason, l.name, t) : undefined} testID="lead-dups">
      {closed.map((c) => <FoundClientRow key={c.id} f={foundOf(c)} whole said={shownAs(c.id).said} testID={`lead-noservice-${c.id}`} pickID={`lead-link-${c.id}`} onPick={thisIsHim(c)} onOpen={() => router.push(`/client/${c.id}`)} />)}
      {clients.map((c) => (
        <FoundClientRow
          key={c.id}
          f={foundOf(c)}
          {...shownAs(c.id)}
          note={match.act === "link" && match.customer?.id === c.id ? t("lead.alreadyClientHint") : undefined}
          testID={`lead-dup-client-${c.id}`}
          pickID={`lead-link-${c.id}`}
          onPick={thisIsHim(c)}
          onOpen={() => router.push(`/client/${c.id}`)}
        />
      ))}
      {like.map((f) => (
        <FoundClientRow key={f.customer.id} f={f} {...shownAs(f.customer.id)} testID={`lead-like-${f.customer.id}`} pickID={`lead-link-${f.customer.id}`} onPick={thisIsHim(f.customer)} onOpen={() => router.push(`/client/${f.customer.id}`)} />
      ))}
      {dups.leads.map((d) => (
        <GroupRow
          key={d.id}
          testID={`lead-dup-lead-${d.id}`}
          lead={{ initials: initials(d.name) }}
          title={t("lead.possibleDup", { date: day(d.receivedAt) })}
          // the date is at the end of the name — it takes a second line beside the status, never cut
          wrap
          subtitle={d.name}
          status={{ status: leadStatusView[d.status].status, label: t(leadStatusView[d.status].label) }}
          onPress={() => router.push(`/lead/${d.id}`)}
        />
      ))}
    </ListGroup>
    {dialog}
    </>
  );
}

/** «Задачи»: open first, then the done ones (5); a swipe right — «Готово» / «Вернуть» with «Отменить»; the estimate visits under them */
function LeadTasks({ tasks, visitsOf, onEdit, onNew, first }: { tasks: Task[]; visitsOf: Visit[]; onEdit: (x: Task) => void; onNew: () => void; first?: boolean }) {
  const store = useStore();
  const { db } = store;
  const { t, day, time } = useI18n();
  const toast = useToast();
  const open = tasks.filter((x) => !x.doneAt).sort((a, b) => (a.dueAt ?? "~").localeCompare(b.dueAt ?? "~"));
  const done = tasks.filter((x) => x.doneAt).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "")).slice(0, 5);
  const toggle = (x: Task) => toast.show(store.online ? t(x.doneAt ? "task.reopened" : "task.doneToast") : t("offline.queued"), store.saveTask({ ...x, doneAt: x.doneAt ? undefined : new Date().toISOString() }).undo);
  const row = (x: Task) => (
    <GroupRow
      key={x.id}
      testID={`lead-task-${x.id}`}
      lead={{ icon: x.doneAt ? "check" : "clock" }}
      title={x.title}
      subtitle={[x.dueAt ? `${day(x.dueAt)} ${time(x.dueAt)}` : t("task.noDate"), memberLabel(db.members.find((m) => m.id === x.assigneeId), t)].filter(Boolean).join(" · ")}
      status={isOverdueTask(x) ? { status: "bad", label: t("task.overdue") } : undefined}
      swipe={{ left: [{ key: "done", label: t(x.doneAt ? "swipe.reopen" : "swipe.done"), icon: x.doneAt ? "undo" : "check", tone: x.doneAt ? undefined : "ok", full: true, onPress: () => toggle(x), testID: `lead-task-done-${x.id}` }] }}
      onPress={() => onEdit(x)}
      chevron
    />
  );
  const visitRow = (v: Visit) => {
    const tech = db.members.find((m) => m.id === v.techId);
    const nobody = !liveAssignees(v, db.members).length;
    return (
      <GroupRow
        key={v.id}
        compact
        testID={`lead-visit-${v.id}`}
        lead={{ icon: "calendar" }}
        title={v.jobId ? db.jobs.find((j) => j.id === v.jobId)?.title || t("prop.h.visit") : t("st.inspection")}
        subtitle={[day(v.start), time(v.start), memberLabel(tech, t) ?? t("plan.unassigned")].filter(Boolean).join(" · ")}
        status={nobody ? { status: "warn", label: t("plan.unassigned") } : undefined}
        onPress={() => router.push(`/visit/${v.id}`)}
      />
    );
  };
  return (
    <GroupedList testID="lead-tasks">
      {/* #5105 (lead1): «Задачи · ＋ Задача», each task its own card; no open task — one quiet row (#4763) */}
      <View style={{ gap: rhythm.headGap }}>
        <SectionTitle under={first} title={t("task.title")} right={<Button testID="lead-task-new" label={t("c5105.lead.task")} accessibilityLabel={t("task.new")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={onNew} />} />
        <ListGroup separate testID="lead-tasks-open">
          {open.length ? open.map(row) : <GroupRow testID="lead-task-none" lead={{ icon: "check" }} title={t("task.none")} />}
        </ListGroup>
      </View>
      <ListGroup title={t("task.doneList")}>{done.map(row)}</ListGroup>
      {/* #5091 п.2: a job's visit is not an «estimate visit» — apart, under its own title */}
      <ListGroup separate title={t("lead.visits")} testID="lead-visits">{visitsOf.filter((v) => !v.jobId).map(visitRow)}</ListGroup>
      <ListGroup separate title={t("c5091.jobVisits")} testID="lead-job-visits">{visitsOf.filter((v) => !!v.jobId).map(visitRow)}</ListGroup>
    </GroupedList>
  );
}

/** «Сметы»: what each is for, «номер · отправлена · просмотрена», the sum (to who sees client money), its status */
function LeadEstimatesList({ list, onNew }: { list: Estimate[]; onNew?: () => void }) {
  const { role } = useStore();
  const { t, money, day } = useI18n();
  if (!list.length)
    return (
      <View testID="lead-estimates">
        <Empty icon="invoice" title={t("lead.noEstimates")} action={onNew ? <Button testID="lead-new-estimate" label={t("lead.makeEstimateShort")} icon="plus" variant="secondary" onPress={onNew} /> : undefined} />
      </View>
    );
  return (
    <View testID="lead-estimates">
      <ListGroup separate title={t("client.estimates")} all={onNew ? { label: t("lead.makeEstimateShort"), onPress: onNew, testID: "lead-new-estimate" } : undefined}>
        {list.map((e) => (
          <GroupRow
            key={e.id}
            testID={`lead-estimate-${e.id}`}
            lead={{ icon: "invoice" }}
            title={e.title || e.number || t("est.detail")}
            subtitle={[e.title ? e.number : undefined, e.sentAt ? `${t("st.sent")} ${day(e.sentAt)}` : undefined, e.viewedAt ? t("ue.viewed", { date: day(e.viewedAt) }) : undefined].filter(Boolean).join(" · ") || undefined}
            value={canSeeClientMoney(role) ? (isForeign(e) ? NO_MONEY : estimateSum(e, money, t)) : undefined}
            status={canSeeClientMoney(role) ? undefined : { status: estView(e).s, label: t(estView(e).l), draft: estView(e).d }}
            onPress={() => router.push(`/estimate/${e.id}`)}
          />
        ))}
      </ListGroup>
    </View>
  );
}

/** «Файлы»: the photos taken on the lead's visits */
function LeadFiles({ photos }: { photos: Photo[] }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { t } = useI18n();
  const { c } = useTheme();
  const urlOf = usePhotoUrls(); // #1080: a photo of another device — from the cloud
  if (!photos.length)
    return (
      <View testID="lead-files">
        <Empty icon="image" title={t("lead.noPhotos")} />
      </View>
    );
  return (
    <View testID="lead-files">
      <Grid>
        {photos.map((p) => (
          <View key={p.id} testID={`lead-photo-${p.id}`} style={{ height: component.mediaH, borderRadius: nestInner, overflow: "hidden", backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
            {/* a dead `blob:` of a page that is gone (web, after a reload) is the picture sign, never loaded (features/photoUri) */}
            {urlOf({ ...p, uri: liveUri(p.uri) }) ? <Image source={{ uri: urlOf({ ...p, uri: liveUri(p.uri) }) }} style={{ width: "100%", height: "100%" }} /> : <Icon name="image" s={size.iconLg} color={c.mut} />}
          </View>
        ))}
      </Grid>
    </View>
  );
}

