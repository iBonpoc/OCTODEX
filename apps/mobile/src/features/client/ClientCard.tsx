/**
 * The client — template «Объект», by DS §12.12 «Объект — Клиент» (design/gorix-ds/GORIX-DS.md §12.12, #2350):
 * the one header «Sarah Mitchell ⌄ | VIP · Постоянный / ◷ Активный» («⌄» or a swipe down opens the panel: contacts by person with
 * types and ★, addresses, facts, «✎ Изменить»); the quick actions — five icons 44 with their words «Позвонить · SMS · Маршрут · Почта ·
 * Замер»; the «Сейчас» card with its three figures and the ONE main step inside it (the chain «Новая смета → Отправить → Выставить
 * счёт → Взять оплату», plus «Сообщить время», «В путь» and «Вернуть в активные» — features/client/nextStep.ts); then one strip of
 * sections «Обзор · Работы · Сметы · Счета · Объекты · Журнал» that scrolls sideways (the tech: «Обзор · Выезды · Объекты · Журнал»).
 * Nothing twice: the address and the phone live in the panel (and in «Маршрут» / «Позвонить»), the sum once — in the card's figures.
 * «＋» makes from the client (estimate, job, task, property, note); «⋯» holds the rare: «Изменить», status, tags, people.
 * Built on `ObjectScreen` (src/ui/templates) — nothing of its own. Business rules are only called.
 */
import { useMemo, useState } from "react";
import { Linking } from "react-native";
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { peopleOf } from "@/data/people";
import type { Customer, CustomerStatus, Person, Property } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { archiveOwes, canArchive, canServe, clientStatusChip, noLateCallsNow, statusChoices, tagLabel, tagsOf } from "@/features/clients";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { useDialThenAsk } from "@/features/comms/dial";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { callPlaceForClient } from "@/features/comms/comms";
import { PeopleSheet, StatusSheet, TagsSheet } from "@/features/client/ClientSheets";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { centsIfAny, mainLabel } from "@/features/card/barStep";
import { invoiceSigns } from "@/features/listSigns";
import { remindersOf } from "@/features/invoiceRemind";
import { clientMain } from "@/features/card/mainAction";
import { useEnRoute } from "@/features/card/useEnRoute";
import { NotifySheet } from "@/features/VisitForm";
import { clientSectionKeys, jobChain, payHintOf, remindedWords, type ClientMainStep, type ClientSectionKey } from "@/features/client/nextStep";
import { dayOffsetOf, isoDayKey } from "@/features/calendar";
import { clientMeasureAction, clientPlaceCtx } from "@/features/client/clientMeasure";
import { useModulePress } from "@/modules/ModulePlaces";
import { ClientDetails, ClientEstimates, ClientLog, ClientMoney, ClientNowCard, ClientOverview, ClientPlaces, ClientVisits, ClientWork, clientStepOf, useClientFacts } from "@/features/client/ClientSections";
import { TaskSheet, type TaskDraft } from "@/features/tasks/TaskSheet";
import { ClientLine, type ClientLinePanel } from "@/features/client/ClientLine";
import { lookAfterToggle, lookItems, useClientLook } from "@/features/client/clientLook";
import { cleanPhone, mailtoHref } from "@/features/contactLinks";
import { propertyMapQuery } from "@/features/properties";
import { fabItems } from "@/nav/sections";
import { StatusPicker } from "@/ui/listCard";
import { useToast } from "@/ui/overlays";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { useFooterShown } from "@/ui/surfaces";
import { ContactRow } from "@/ui/contactRow";
import type { ContactAction } from "@/ui/listCardLayout";

const SECTION_LABEL: Record<ClientSectionKey, DictKey> = {
  overview: "client.tab.overview",
  work: "proto.client.sec.work",
  estimates: "cl6.tab.estimates",
  money: "cl6.tab.invoices",
  visits: "jobs.visits",
  places: "proto.client.sec.places",
  log: "proto.client.sec.log",
};

const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** the header's tags: the first one, the rest as «+N» */
export const headTags = (all: { id: string; label: string }[]) => (all.length > 1 ? [all[0]!, { id: "more", label: `+${all.length - 1}` }] : all);

/** the testID of the main step: the old «Создать смету» keeps its id (e2e), the rest `client-next-<kind>` */
export const stepTestID = (s: ClientMainStep | null) => (s?.kind === "estimate" ? "client-make-estimate" : `client-next-${s?.kind ?? "none"}`);

export function ClientObject({ c, section, onSection, back }: { c: Customer; section: ClientSectionKey; onSection: (k: ClientSectionKey) => void; back: () => void }) {
  const store = useStore();
  const { db, role } = store;
  const { t, money, moneyWhole } = useI18n();
  const help = useHelp("client");
  const toast = useToast();
  const f = useClientFacts(c);
  const { r, office, status } = f;
  const dial = useDialThenAsk();
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 keep the «Сейчас» card's step
  const barOn = useFooterShown();
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<null | "tags" | "status" | "people">(null);
  const [calling, setCalling] = useState<CallPreset | null>(null);
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  const [taskEdit, setTaskEdit] = useState<TaskDraft | null>(null);
  const [newProp, setNewProp] = useState<Property | null>(null);
  // #3124 В1: «Обычный» (the card as it is) or «Линия работы» — one value on the device, switched in «⋯»
  const [look, setLook] = useClientLook();
  const [panel, setPanel] = useState<ClientLinePanel>(null);
  const [main] = peopleOf(c);
  const chip = clientStatusChip[status];
  const tags = tagsOf(db, c);
  const tel = cleanPhone(c.phone);
  const mail = mailtoHref(c.email);
  const place = r.properties[0];

  /* ---------- contact ---------- */
  const callDone = (p?: Person) => setCalling({ ...(callPlaceForClient(db, role, c.id) ?? {}), customerId: c.id, contactId: (p ?? main)?.id });
  const call = () => tel && dial(tel, () => callDone());
  const sms = (p?: Person) => (tel || p ? setWriting({ owner: { type: "customer", id: c.id }, person: p ?? main }) : mail ? Linking.openURL(mail).catch(() => {}) : undefined);
  const route = (p: Property) => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(propertyMapQuery(p))}`).catch(() => {});
  // #2996: «Замер» is the measuring module's measurement (never a new estimate); no such module — no icon
  // #3247: the icon presses the module's action as its row did (#2271): several addresses — their sheet on the card, none — a line
  const measureAct = canServe(db, c.id) ? clientMeasureAction(db, role, clientPlaceCtx(db, c.id, r.leadIds, r.properties)) : undefined;
  const measureActs = measureAct ? [measureAct] : [];
  const measure = useModulePress(measureActs);
  // #4259 (founder via #4093 «на экране оставить только значки»): the row of five words-and-icons became the contact row — the phone
  // (the name is the big title) and the circles ☎ · SMS · route; the mail and the addresses are in «⌄», «Замер» is in «＋»
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : place ? route(place) : undefined);
  const contact = (
    <ContactRow
      testID="client-contact"
      // no phone: the mail; neither — «Нет телефона» (never the big title again)
      title={c.phone || main?.phones[0]?.number || c.email || t("w2b.client.noPhone")}
      initials={initials(c.name)}
      kind="person"
      contact={{ phone: tel || undefined, addr: place ? propertyMapQuery(place) : undefined }}
      onContact={onContact}
      onAddPhone={office ? () => router.push(`/client/edit?id=${c.id}`) : undefined}
    />
  );

  /* ---------- status ---------- */
  const statusOptions = statusChoices(status, role);
  // #3044: a client who owes is not made inactive — the office sees the sum, the others only that a balance is open
  const owes = archiveOwes(db, c.id);
  const archiveWhy = owes > 0 ? (office ? t("oc.client.archiveOwes", { amount: money(owes) }) : t("oc.client.archiveOwesNoSum")) : undefined;
  const chooseStatus = (st: CustomerStatus) => {
    setPicking(false);
    if (st === status) return;
    if (st === "do_not_service") return setSheet("status"); // needs a reason
    toast.show(t("client.statusSaved"), store.setCustomerStatus(c.id, st));
  };

  /* ---------- the one main step ---------- */
  const estimateItem = fabItems("client", role, { customerId: c.id }).find((i) => i.id === "estimate");
  const step = clientStepOf(f, estimateItem && canServe(db, c.id) ? estimateItem.href : undefined);
  const docNo = (x: { number?: string; title?: string }) => x.number || x.title || "";
  const nowJob = f.now && (f.now.kind === "working" || f.now.kind === "scheduled") ? f.now.job : undefined;
  const nowEst = nowJob ? r.estimates.find((e) => e.id === nowJob.estimateId) : undefined;
  const depositPaid = !!nowJob && jobChain(nowJob, nowEst, r.invoices).some((x) => x.key === "deposit" && x.done);
  // «Выезжаю» — the one handler of every card (features/card/useEnRoute): the question, the visit's step, the SMS to the client
  const tripVisit = step?.kind === "trip" ? db.visits.find((v) => v.id === step.visitId) : undefined;
  const enRoute = useEnRoute(tripVisit);
  // «Сообщить время»: the visit's own sheet (SMS / email to the client, marks the visit as told), not an empty message
  const [notifyId, setNotifyId] = useState<string | null>(null);
  // ONE source of the step's kind (clientMain: the ladder → the template's action); the words are the template's (card.main.*)
  const act = clientMain(step);
  // #3400: the invoice the «Сейчас» card already names — the step that pays it needs no line of reason. #5053: «Линия работы»
  // has no such card, so there the line stays
  const debtId = f.now?.kind === "unpaid" || f.now?.kind === "overdue" ? f.now.invoice.id : undefined;
  const paysCard = look !== "line" && step?.kind === "pay" && step.invoice.id === debtId;
  const mainStep: MainAction | undefined = !step || !act
    ? undefined
    : (() => {
        const testID = stepTestID(step);
        // whole dollars, with cents only when there are some (the sum on the button is what is taken)
        const word = mainLabel(t as never, act, (cents) => centsIfAny(cents, money, moneyWhole));
        switch (step.kind) {
          case "pay":
            return { testID, label: word, reason: paysCard ? undefined : t("w2b.client.payWhy", { n: docNo(step.invoice) }), onPress: () => router.push(`${step.href}?pay=1` as Href) };
          case "bill":
            // v2 макет 3 «задаток оплачен, …»: the deposit of the «Сейчас» job paid — say so; else the plain reason
            return { testID, label: word, reason: depositPaid ? t("px2.cv.billWhyDeposit") : t("w2b.client.billWhy"), onPress: () => router.push(step.href as Href) };
          case "send":
            return { testID, label: word, reason: t("cc.why.send", { n: docNo(step.estimate) }), onPress: () => router.push(step.href as Href) };
          case "estimate":
            // under a debt «Новая смета» says it is not about it
            return { testID, label: word, reason: !r.estimates.length ? t("cc.why.estimate") : debtId ? t("c3400.newWork") : undefined, onPress: () => router.push(step.href as Href) };
          case "restore":
            return { testID, outline: true, label: word, reason: t("proto.client.restoreWhy"), onPress: () => toast.show(t("client.statusSaved"), store.setCustomerStatus(c.id, "active")) };
          case "trip":
            return step.go
              ? { testID, label: word, reason: tel ? t("proto.client.tripWhy") : t("proto.client.tripWhyNoTel"), onPress: () => enRoute.run(tripVisit, { customerId: c.id, tel }) }
              : { testID, label: t("proto.job.openVisit"), onPress: () => router.push(`/visit/${step.visitId}` as Href) };
          case "remind":
            return { testID, label: word, reason: t("proto.client.remindWhy", { n: docNo(step.estimate) }), onPress: () => router.push(`/estimate/${step.estimate.id}`) };
          case "tellTime":
            return { testID, label: word, reason: t("proto.client.tellTimeWhy"), onPress: () => setNotifyId(step.visit.id) };
        }
      })();

  /* ---------- «＋» and «⋯» ---------- */
  // «Не обслуживаем» (04 §12): no new estimate or job for the client — «＋» keeps the task, the note and the property
  const made = canServe(db, c.id) ? fabItems("client", role, { customerId: c.id }) : [];
  // #4259 (crm review PR5): «Замер» left the head's row for «＋» — the technician measures too (the module gives him the action), so
  // he gets «＋» with that one item
  // #4503 (founder 16.12, #4440): and «Адрес» — the tech adds an address (add_property)
  const create = !office
    ? canServe(db, c.id)
      ? {
          a11y: t("proto.client.createFor", { name: c.name }),
          items: [
            { key: "property", label: t("prop.add"), icon: "home2" as const, testID: "client-create-property" },
            ...(measureAct ? [{ key: "measure", label: t("w2b.client.measure"), icon: "measure" as const, testID: "client-measure" }] : []),
          ],
        }
      : undefined
    : {
        a11y: t("proto.client.createFor", { name: c.name }),
        items: [
          ...made.map((i) => ({ key: i.id, label: t(i.label), icon: i.icon, testID: `client-create-${i.id}` })),
          { key: "task", label: t("task.new"), icon: "check" as const, testID: "client-create-task" },
          { key: "note", label: t("proto.client.note"), icon: "note" as const, testID: "client-create-note" },
          { key: "property", label: t("prop.add"), icon: "home2" as const, testID: "client-create-property" },
          // #4259: «Замер» left the head's row of icons for «＋» (what is made for the client)
          ...(measureAct ? [{ key: "measure", label: t("w2b.client.measure"), icon: "measure" as const, testID: "client-measure" }] : []),
        ],
      };
  const onCreate = (k: string) => {
    const item = made.find((i) => i.id === k);
    if (item?.href) return router.push(item.href as Href);
    if (k === "task") return setTaskEdit({ subjectType: "customer", subjectId: c.id, title: "", assigneeId: db.me });
    if (k === "note") return look === "line" ? setPanel("log") : onSection("log");
    if (k === "property") return setNewProp(newProperty(c.id));
    if (k === "measure" && measureAct) return measure.press(measureAct);
  };
  const more: MoreAction = [
    ...(office
      ? [
          { key: "edit", label: t("ue.edit"), icon: "pencil" as const, testID: "client-act-edit" },
          ...(statusOptions.length ? [{ key: "status", label: t("client.statusTitle"), icon: "flag" as const, testID: "client-act-status" }] : []),
          { key: "tags", label: t("proto.client.tags"), icon: "tag" as const, testID: "client-act-tags" },
          { key: "people", label: t("client.people"), icon: "users" as const, testID: "client-act-people" },
        ]
      : []),
    ...(look === "line" ? [{ key: "history", label: t("line.history"), icon: "history" as const, testID: "client-act-history" }] : []),
    ...lookItems(look, t, "client"),
  ];
  const onMore = (k: string) => {
    if (k === "look.toggle") return setLook(lookAfterToggle(look));
    if (k === "history") return setPanel("log");
    if (k === "edit") router.push(`/client/edit?id=${c.id}`);
    else if (k === "status") setPicking(true);
    else if (k === "tags" || k === "people") setSheet(k);
  };

  /* ---------- the strip ---------- */
  const keys = clientSectionKeys(role, f.hasMoney, r.properties.length);
  // a tech has no «Выезды» of their own: an address `?tab=visits` opens «Работы», where the visits are (#3060 п.3)
  const current: ClientSectionKey = keys.includes(section) ? section : section === "visits" && keys.includes("work") ? "work" : "overview";
  const workN = office ? r.jobs.length : f.visits.length;
  const sections = useMemo(
    () =>
      keys.map((k) => ({
        key: k,
        label: k === "work" && !office ? t("jobs.visits") : t(SECTION_LABEL[k]),
        // a number only where it means something (DS: «Работы 2 · Сметы 1 · Счета 2»)
        count: k === "work" ? workN || undefined : k === "estimates" ? r.estimates.length || undefined : k === "money" ? r.invoices.length || undefined : k === "visits" ? f.visits.length || undefined : k === "places" ? r.properties.length : undefined,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words of the strip
    [keys.join(), office, workN, r.estimates.length, r.invoices.length, f.visits.length, r.properties.length, t],
  );

  const body =
    look === "line" ? (
      <ClientLine c={c} f={f} panel={panel} onPanel={setPanel} onRoute={route} />
    ) : current === "work" ? (
      <ClientWork c={c} f={f} />
    ) : current === "estimates" ? (
      <ClientEstimates f={f} />
    ) : current === "money" ? (
      <ClientMoney c={c} f={f} />
    ) : current === "visits" ? (
      <ClientVisits f={f} customerId={c.id} />
    ) : current === "places" ? (
      <ClientPlaces c={c} f={f} onRoute={route} onCall={(p) => callDone(p)} onSms={(p) => sms(p)} />
    ) : current === "log" ? (
      <ClientLog c={c} f={f} />
    ) : (
      <ClientOverview c={c} f={f} onSection={onSection} nowShown />
    );
  // the header's status: «◷ Активный» (DS) — not «Клиент» on a client's own card; the others say their own word
  // #4692: the bottom bar on a phone — why this step (hint), Call · Text · Route of the client, the one step
  const paySign = step?.kind === "pay" ? invoiceSigns(step.invoice)[0] : undefined;
  const payReminder = step?.kind === "pay" ? remindersOf(db, step.invoice.id)[0] : undefined;
  const payFacts = payHintOf(paySign, payReminder ? -dayOffsetOf(isoDayKey(payReminder.at)) : undefined);
  const payWords = payFacts?.reminderDaysAgo != null ? remindedWords(payFacts.reminderDaysAgo) : undefined;
  const payHint = payFacts
    ? {
        strong: payFacts.sign ? t(payFacts.sign.key as never, payFacts.sign.params as never) : mainStep?.reason,
        ...(payWords ? { text: t(payWords.key, payWords.params) } : {}),
        tone: payFacts.tone,
      }
    : undefined;
  const cardBar = barOn ? (
    <CardBar
      testID="client-bar"
      // the one fact of what next, with the status tone's icon (a debt — warn, the rest — info)
      // a debt: the news is «Просрочен N дн» (bad) with the last reminder — not the «Сейчас» card's words again; the rest — the plain reason
      hint={paysCard ? undefined : payHint ?? (!mainStep && f.state === "noService" ? { text: t("card.hint.noService"), tone: "bad" as const } : null) ?? (mainStep?.reason ? { text: mainStep.reason, tone: "info" as const } : undefined)}
      side={cardSide({
        t,
        id: "client-contact",
        name: c.name,
        phone: tel || undefined,
        address: place ? propertyMapQuery(place) : undefined,
        onCall: call,
        onText: () => sms(),
        onRoute: () => (place ? route(place) : undefined),
        onFixPhone: () => (office ? router.push(`/client/edit?id=${c.id}`) : toast.show(t("w2b.client.noPhone"))),
        onFixAddress: () => (canServe(db, c.id) ? setNewProp(newProperty(c.id)) : toast.show(t("w2b.client.noPhone"))),
      })}
      main={mainStep ? { label: mainStep.label, onPress: mainStep.onPress, testID: mainStep.testID, outline: mainStep.outline } : undefined}
    />
  ) : undefined;
  const statusWord = status === "active" ? t("w2b.client.active") : t(chip.l);

  return (
    <>
      {enRoute.sheet}
      <NotifySheet visitId={notifyId} onClose={() => setNotifyId(null)} />
      <ObjectScreen<ClientSectionKey>
        testID="client-screen"
        help={help}
        back={back}
        header={{
          testID: "client-header",
          title: c.name,
          // #3850: «CLT-0001» over the name — the number only: no kind word (#3023, founder: «дублируется слово клиент» — «‹ Клиенты» says it)
          record: c.number?.trim() || undefined,
          avatar: initials(c.name),
          // v2 макет 3: «◷ Активный» — the clock for an active client
          // #3023: the status changes from here — the word with «⌄» (HeadStatus); an active client — the ok mark (the clock read «ждёт»)
          status: { name: chip.s, label: statusWord, onPress: office && statusOptions.length ? () => setPicking(true) : undefined },
          // the line right of the rule (DS «Клиент · VIP», the founder 21.11 «нет разделения Клиент · VIP»): what it is and its first
          // tag — never «VIP · Постоя…»; all of them are in «⋯ Метки»
          // #3023 (founder: «дублируется слово клиент»): no kind word — «‹ Клиенты» says it; the first tag only
          meta: headTags([...tags.map((x) => ({ id: x.id, label: tagLabel(x, t) })), ...(noLateCallsNow(db, c) ? [{ id: "late", label: t("client.lateCalls") }] : [])]).slice(0, 1),
          details: <ClientDetails c={c} f={f} onCall={(p) => callDone(p)} onSms={(p) => sms(p)} onRoute={route} />,
          // #4259: one «⌄» on every object — the same panel in place and over the page (no separate contacts strip)
          // «⌄» says what it opens (the founder 21.11: «стрелочка вниз возле имени — не понимаю, что делает»)
          labels: { expand: t("hdr.contacts"), collapse: t("hdr.contactsHide"), more: (n) => t("cw4.moreTags", { n }) },
        }}
        // the contact row stays in the line look too (crm review PR5: the call is one tap in both looks)
        contact={barOn ? undefined : contact}
        cardBar={cardBar}
        // #4259: the status a line under the name (no column right of the rule) — «◷ Активный · VIP»: the first tag after it
        statusLine
        subtitle={headTags([...tags.map((x) => ({ id: x.id, label: tagLabel(x, t) })), ...(noLateCallsNow(db, c) ? [{ id: "late", label: t("client.lateCalls") }] : [])]).slice(0, 1)[0]?.label}
        // the line look: no «Сейчас» card — its job is a row of «Идут» (two answers about one job, design review); the money is a line
        // #3247: the «Замер» icon's line («add an address») and its sheet of addresses stand right under the row of actions
        now={look === "line" ? (measureAct ? <>{measure.ui}</> : undefined) : <>{measure.ui}<ClientNowCard f={f} main={barOn ? undefined : mainStep} /></>}
        sections={look === "line" ? [] : sections}
        section={current}
        onSection={onSection}
        sectionsLabel={t("cl6.tabs")}
        sectionsLook="chips"
        create={create}
        onCreate={onCreate}
        more={more}
        onMore={onMore}
      >
        {body}
      </ObjectScreen>
      <StatusPicker
        visible={picking}
        onClose={() => setPicking(false)}
        title={t("client.statusTitle")}
        options={statusOptions.map((x) => ({ key: x, tone: clientStatusChip[x].s, label: t(clientStatusChip[x].l), current: x === status, enabled: x !== "archived" || canArchive(db, c.id), reason: x === "archived" ? archiveWhy : undefined, form: x === "do_not_service", hint: t(`client.stHint.${x}` as DictKey) }))}
        onPick={(k) => chooseStatus(k as CustomerStatus)}
      />
      <PeopleSheet visible={sheet === "people"} customer={c} onClose={() => setSheet(null)} />
      <TagsSheet visible={sheet === "tags"} customer={c} onClose={() => setSheet(null)} />
      <StatusSheet visible={sheet === "status"} customer={c} preset="do_not_service" onClose={() => setSheet(null)} />
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
      <TaskSheet value={taskEdit} onClose={() => setTaskEdit(null)} />
      <PropertySheet value={newProp} onClose={() => setNewProp(null)} />
    </>
  );
}
