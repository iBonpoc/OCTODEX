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
import { isClientSigned, draftWentOut } from "@/features/estimateStatus";
import { useMemo, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { router, type Href } from "expo-router";
import { component, space, statusGlyph } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { peopleOf } from "@/data/people";
import { visitPropertyId } from "@/data/selectors";
import type { Customer, CustomerStatus, Person, Property } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { archiveOwes, canArchive, canServe, clientHistory, clientStatusChip, noLateCallsNow, statusChoices, tagLabel, tagsOf } from "@/features/clients";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { useDialThenAsk } from "@/features/comms/dial";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { callPlaceForClient } from "@/features/comms/comms";
import { PeopleSheet, StatusSheet, TagsSheet, type PeopleFocus } from "@/features/client/ClientSheets";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { centsIfAny, mainLabel } from "@/features/card/barStep";
import { invoiceSigns } from "@/features/listSigns";
import { remindersOf } from "@/features/invoiceRemind";
import { clientMain } from "@/features/card/mainAction";
import { useEnRoute } from "@/features/card/useEnRoute";
import { NotifySheet } from "@/features/VisitForm";
import { clientSectionKeys, jobChain, routeTargetOf, payHintOf, remindedWords, unpaidInvoices, type ClientMainStep, type ClientSectionKey } from "@/features/client/nextStep";
import { dayOffsetOf, isoDayKey } from "@/features/calendar";
import { clientMeasureActions, clientPlaceCtx } from "@/features/client/clientMeasure";
import { useModulePress } from "@/modules/ModulePlaces";
import { ClientDetails, ClientEstimates, ClientLog, ClientMoney, ClientOverview, ClientSum, ClientWork, clientStepOf, useClientFacts } from "@/features/client/ClientSections";
import { TaskSheet, type TaskDraft } from "@/features/tasks/TaskSheet";
import { ClientFiles } from "@/features/client/ClientFiles";
import { ClientLine, type ClientLinePanel } from "@/features/client/ClientLine";
import { lookAfterToggle, lookItems, useClientLook } from "@/features/client/clientLook";
import { cleanPhone, mailtoHref } from "@/features/contactLinks";
import { propertyMapQuery, propertyTitle } from "@/features/properties";
import { canOpen } from "@/nav/roles";
import { fabItems } from "@/nav/sections";
import type { StatusMenuItem } from "@/ui/statusMenu";
import { Sheet, useToast } from "@/ui/overlays";
import { useConfirm } from "@/ui/confirmDialog";
import { clientHas } from "@/features/trash";
import { CLIENT_HAS, useTrash } from "@/features/useTrash";
import { MetaTag } from "@/ui/controls";
import { Icon, Press } from "@/ui/primitives";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { ListRow, useFooterShown } from "@/ui/surfaces";
import { ContactRow } from "@/ui/contactRow";
import type { ContactAction } from "@/ui/listCardLayout";

const SECTION_LABEL: Record<ClientSectionKey, DictKey> = {
  overview: "client.tab.overview",
  work: "proto.client.sec.work",
  estimates: "cl6.tab.estimates",
  money: "cl6.tab.invoices",
  files: "c5105.files" as DictKey,
  log: "c5105.history",
};

const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** the testID of the main step: the old «Создать смету» keeps its id (e2e), the rest `client-next-<kind>` */
export const stepTestID = (s: ClientMainStep | null) => (s?.kind === "estimate" ? "client-make-estimate" : `client-next-${s?.kind ?? "none"}`);

export function ClientObject({ c, section, onSection, back }: { c: Customer; section: ClientSectionKey; onSection: (k: ClientSectionKey) => void; back: () => void }) {
  const store = useStore();
  const { db, role } = store;
  const { t, day, money, moneyWhole } = useI18n();
  const help = useHelp("client");
  const toast = useToast();
  const f = useClientFacts(c);
  const { r, office, status } = f;
  const dial = useDialThenAsk();
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 keep the «Сейчас» card's step
  const barOn = useFooterShown();
  const [sheet, setSheet] = useState<null | "tags" | "status" | "people">(null);
  const [calling, setCalling] = useState<CallPreset | null>(null);
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  const [taskEdit, setTaskEdit] = useState<TaskDraft | null>(null);
  const [newProp, setNewProp] = useState<Property | null>(null);
  const [addFocus, setAddFocus] = useState<PeopleFocus | undefined>();
  // #5105: «⌄» is a sheet over the page. One sheet at a time: a form (or another screen) opens once it has left; a form opened from
  // it gives the sheet back on the way out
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
  const formGone = () => {
    if (!backToInfo.current) return;
    backToInfo.current = false;
    setAddFocus(undefined);
    setInfo(true);
  };
  // #3124 В1: «Обычный» (the card as it is) or «Линия работы» — one value on the device, switched in «⋯»
  const [look, setLook] = useClientLook();
  const [panel, setPanel] = useState<ClientLinePanel>(null);
  const [main] = peopleOf(c);
  const chip = clientStatusChip[status];
  const tags = tagsOf(db, c);
  const tel = cleanPhone(c.phone);
  const mail = mailtoHref(c.email);
  // «Маршрут»: one address — that one; several — the nearest visit's one, none ahead — the question «which»
  // #5331: a place without an address has no route; the bar then says «Добавить адрес» and opens that very place, not a second one
  const routed = r.properties.filter((p) => propertyMapQuery(p));
  const bare = office ? r.properties.find((p) => !propertyMapQuery(p)) : undefined;
  const target = routeTargetOf(routed, f.nextVisit ? visitPropertyId(db, f.nextVisit) : undefined);
  const place = target === "ask" ? undefined : target;
  const [routing, setRouting] = useState(false);
  const goRoute = () => (place ? route(place) : target === "ask" ? setRouting(true) : undefined);
  // what the button says it leads to
  const routeTo = place ? propertyMapQuery(place) : target === "ask" ? t("c5105.routeWhich") : undefined;

  /* ---------- contact ---------- */
  const callDone = (p?: Person) => setCalling({ ...(callPlaceForClient(db, role, c.id) ?? {}), customerId: c.id, contactId: (p ?? main)?.id });
  const call = () => tel && dial(tel, () => callDone());
  const sms = (p?: Person) => (tel || p ? setWriting({ owner: { type: "customer", id: c.id }, person: p ?? main }) : mail ? Linking.openURL(mail).catch(() => {}) : undefined);
  const route = (p: Property) => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(propertyMapQuery(p))}`).catch(() => {});
  // #2996: «Замер» is the measuring module's measurement (never a new estimate); no such module — no icon
  // #3247: the icon presses the module's action as its row did (#2271): several addresses — their sheet on the card, none — a line
  const measureActs = canServe(db, c.id) ? clientMeasureActions(db, role, clientPlaceCtx(db, c.id, r.leadIds, r.properties)) : [];
  const measureAct = measureActs.find((a) => a.id === "measure");
  const measureNew = measureActs.find((a) => a.id === "measure-new"); // #5509: something is measured — «Чертёж» opens it, this one creates
  const measure = useModulePress(measureActs);
  // #4259 (founder via #4093 «на экране оставить только значки»): the row of five words-and-icons became the contact row — the phone
  // (the name is the big title) and the circles ☎ · SMS · route; the mail and the addresses are in «⌄», «Замер» is in «＋»
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : goRoute());
  const contact = (
    <ContactRow
      testID="client-contact"
      // no phone: the mail; neither — «Нет телефона» (never the big title again)
      title={c.phone || main?.phones[0]?.number || c.email || t("w2b.client.noPhone")}
      initials={initials(c.name)}
      kind="person"
      contact={{ phone: tel || undefined }}
      route={false}
      onContact={onContact}
      onAddPhone={office ? () => router.push(`/client/edit?id=${c.id}`) : undefined}
    />
  );

  /* ---------- status ---------- */
  const statusOptions = statusChoices(status, role);
  // #3044: a client who owes is not made inactive — the office sees the sum, the others only that a balance is open
  const owes = archiveOwes(db, c.id);
  const archiveWhy = owes > 0 ? (office ? t("oc.client.archiveOwes", { amount: money(owes) }) : t("oc.client.archiveOwesNoSum")) : undefined;
  // #5381 (DS §9 А10): the transitions as verbs at the badge — done at once with «Вернуть», «Не обслуживать ›» asks the reason
  // each verb wears the mark of the status it leads to (as the old picker's rows)
  const statusVerb: Record<CustomerStatus, DictKey> = {
    prospect: "client.st.prospect",
    active: "s5381.makeActive",
    archived: "s5381.makeInactive",
    do_not_service: "s5381.noService",
  };
  // «Сделать неактивным» says what it does before it is done (the reason's sheet says it for «Не обслуживать»)
  const [dialog, ask] = useConfirm();
  const archive = async () => {
    const key = await ask({
      title: t("s5381.makeInactive"),
      text: t("client.stHint.archived"),
      actions: [{ key: "back", label: t("common.cancel"), tone: "cancel", testID: "client-archive-back" }, { key: "go", label: t("s5381.makeInactive"), testID: "client-archive-yes" }],
      testID: "client-archive-ask",
    });
    if (key === "go") toast.show(t("client.statusSaved"), store.setCustomerStatus(c.id, "archived"));
  };
  const statusItems: StatusMenuItem[] = office
    ? statusOptions.filter((x) => x !== status).map((x) => ({
        key: x,
        title: t(statusVerb[x]),
        icon: statusGlyph(clientStatusChip[x].s),
        ...(x === "do_not_service"
          ? { next: true, screen: true, danger: true, onPress: () => setSheet("status") }
          : x === "archived"
          ? { next: true, screen: true, dim: canArchive(db, c.id) ? undefined : archiveWhy, onPress: () => void archive() }
          : { done: t("client.statusSaved"), onPress: () => store.setCustomerStatus(c.id, x) }),
      }))
    : [];

  /* ---------- the one main step ---------- */
  const estimateItem = fabItems("client", role, { customerId: c.id }).find((i) => i.id === "estimate");
  const step = clientStepOf(f, estimateItem && canServe(db, c.id) ? estimateItem.href : undefined);
  const docNo = (x: { number?: string; title?: string }) => x.number || x.title || "";
  // the job going now — the money card's and the «bill» step's «deposit paid»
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
  const debtId = f.now?.kind === "unpaid" || f.now?.kind === "overdue" ? f.now.invoice.id : undefined;
  const mainStep: MainAction | undefined = !step || !act
    ? undefined
    : (() => {
        const testID = stepTestID(step);
        // whole dollars, with cents only when there are some (the sum on the button is what is taken)
        const word = mainLabel(t as never, act, (cents) => centsIfAny(cents, money, moneyWhole));
        switch (step.kind) {
          case "pay":
            return { testID, label: word, reason: t("w2b.client.payWhy", { n: docNo(step.invoice) }), onPress: () => router.push(`${step.href}?pay=1` as Href) };
          case "bill":
            // v2 макет 3 «задаток оплачен, …»: the deposit of the «Сейчас» job paid — say so; else the plain reason
            return { testID, label: word, reason: depositPaid ? t("px2.cv.billWhyDeposit") : t(isClientSigned(step.estimate) ? "c5332.billWhy" : "w2b.client.billWhy"), onPress: () => router.push(step.href as Href) };
          case "send":
            // #5632: changed after it went — the same words as on the lead's card
            return draftWentOut(step.estimate)
              ? { testID, label: word, reason: t("c5632.changed", { n: docNo(step.estimate) }), onPress: () => router.push(step.href as Href) }
              : { testID, label: word, reason: t("cc.why.send", { n: docNo(step.estimate) }), onPress: () => router.push(step.href as Href) };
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
            { key: "property", label: "Адрес", icon: "home2" as const, testID: "client-create-property" },
            ...(measureNew ? [{ key: "measureNew", label: "Замер", icon: measureNew.icon, testID: "client-measure-new" }] : measureAct && !measureAct.opens ? [{ key: "measure", label: "Замер", icon: measureAct.icon, testID: "client-measure" }] : []),
          ],
        }
      : undefined
    : {
        a11y: t("proto.client.createFor", { name: c.name }),
        items: [
          // proto #5151: только новое, существительным, в порядке частоты; «Чертёж» (открыть) — в «Работах»
          ...made.map((i) => ({ key: i.id, label: i.id === "estimate" ? "Смета" : t(i.label), icon: i.icon, testID: `client-create-${i.id}` })),
          ...(measureNew ? [{ key: "measureNew", label: "Замер", icon: measureNew.icon, testID: "client-measure-new" }] : measureAct && !measureAct.opens ? [{ key: "measure", label: "Замер", icon: measureAct.icon, testID: "client-measure" }] : []),
          { key: "task", label: "Задача", icon: "check" as const, testID: "client-create-task" },
          { key: "note", label: t("proto.client.note"), icon: "note" as const, testID: "client-create-note" },
          { key: "property", label: "Адрес", icon: "home2" as const, testID: "client-create-property" },
          // #4259: «Замер» left the head's row of icons for «＋» (what is made for the client)
        ],
      };
  const onCreate = (k: string) => {
    const item = made.find((i) => i.id === k);
    if (item?.href) return router.push(item.href as Href);
    if (k === "task") return setTaskEdit({ subjectType: "customer", subjectId: c.id, title: "", assigneeId: db.me });
    if (k === "note") return look === "line" ? setPanel("log") : onSection("log");
    if (k === "property") return setNewProp(newProperty(c.id));
    if (k === "measure" && measureAct) return measure.press(measureAct);
    if (k === "measureNew" && measureNew) return measure.press(measureNew);
  };
  // #5432 (spec 38 §4.1): a client with nothing on him (a mistake, a double); else pale, the press says why
  const due = owes > 0 ? unpaidInvoices(r.invoices)[0]?.invoice : undefined;
  const trash = useTrash("customer", c.id, {
    after: back,
    testID: "client-act-delete",
    way: () => {
      const has = t("c5432.why.has", { list: clientHas(db, c.id).map((k) => t(CLIENT_HAS[k])).join(", ") });
      if (status === "archived") return { text: `${has} ${t("c5432.why.archived")}` };
      const text = `${has} ${t("c5432.why.archive")}`;
      if (owes > 0) return { text: `${text} ${archiveWhy}.`, ...(due && canOpen(role, `/invoice/${due.id}`) ? { go: { label: t("c5432.openInvoice"), onPress: () => router.push(`/invoice/${due.id}`) } } : {}) };
      return { text, ...(statusItems.some((x) => x.key === "archived") ? { go: { label: t("s5381.makeInactive"), onPress: () => void archive() } } : {}) };
    },
  });
  const more: MoreAction = [
    ...(office
      ? [
          // with tags the tag itself opens them (one action — one place, DS §12.2а)
          ...(tags.length ? [] : [{ key: "tags", label: t("proto.client.tags"), icon: "tag" as const, testID: "client-act-tags" }]),
        ]
      : []),
    ...(look === "line" ? [{ key: "history", label: t("line.history"), icon: "history" as const, testID: "client-act-history" }] : []),
    ...(look === "line" ? lookItems(look, t, "client") : []),
    ...trash.items,
  ];
  const onMore = (k: string) => {
    if (k === "look.toggle") return setLook(lookAfterToggle(look));
    if (k === "history") return setPanel("log");
    if (k === "trash") return trash.run();
    if (k === "tags" || k === "people") setSheet(k);
  };

  // #5105: the tag is drawn as a tag (MetaTag, «+N» for the rest), the office opens «Метки» by it; no tags — «не звонить поздно» is
  // said in the grey line
  const tagWords = tags.map((x) => tagLabel(x, t));
  const tagMarks = tagWords.length ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
      <MetaTag field icon="tag" label={tagWords[0]!} menu={office && tagWords.length === 1} />
      {tagWords.length > 1 ? <MetaTag field label={`+${tagWords.length - 1}`} menu={office} /> : null}
    </View>
  ) : null;
  const tagLead = !tagMarks ? null : office ? (
    <Press testID="client-tags" onPress={() => setSheet("tags")} visibleHeight={component.chip.h} accessibilityRole="button" accessibilityLabel={`${t("proto.client.tags")}: ${tagWords.join(", ")}`}>
      {tagMarks}
    </Press>
  ) : (
    <View testID="client-tags">{tagMarks}</View>
  );
  const lateCalls = !tagWords.length && noLateCallsNow(db, c) ? t("client.lateCalls") : null;

  /* ---------- the strip ---------- */
  const keys = clientSectionKeys(role, f.hasMoney);
  const current: ClientSectionKey = keys.includes(section) ? section : "overview";
  // #5644: how many are inside, on every tab that is a list (the row scrolls — five words need not be seen at once)
  const counts: Partial<Record<ClientSectionKey, number>> = {
    work: office ? r.jobs.length : f.visits.length,
    estimates: r.estimates.length,
    money: r.invoices.length,
  };
  const sections = useMemo(
    () => keys.map((k) => ({ key: k, label: k === "work" && !office ? t("jobs.visits") : t(SECTION_LABEL[k]), count: counts[k] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words and the numbers of the strip
    [keys.join(), Object.values(counts).join(), office, t],
  );

  // proto #5151: в коде список даёт модуль (место «client»), а не ядро
  const measures = measureAct ? ((db as never as { moduleData?: { gutters?: { measurements?: { id: string; propertyId: string | null; leadId: string | null; updatedAt?: string }[] } } }).moduleData?.gutters?.measurements ?? [])
    .filter((x) => (x.propertyId && r.properties.some((p) => p.id === x.propertyId)) || (x.leadId && r.leadIds.includes(x.leadId)))
    .map((x) => ({ key: x.id, where: (() => { const p = r.properties.find((y) => y.id === x.propertyId); return p ? propertyTitle(p) : undefined; })(), when: x.updatedAt ? day(x.updatedAt).replace(/^[^,]+, /, "") : undefined, href: `/module/gutters/view?m=${x.id}` })) : [];
  const body =
    look === "line" ? (
      <ClientLine c={c} f={f} panel={panel} onPanel={setPanel} onRoute={route} />
    ) : current === "work" ? (
      <ClientWork c={c} f={f} measure={measures} />
    ) : current === "estimates" ? (
      <ClientEstimates f={f} />
    ) : current === "money" ? (
      <ClientMoney c={c} f={f} />
    ) : current === "files" ? (
      <ClientFiles c={c} embedded />
    ) : current === "log" ? (
      <ClientLog c={c} f={f} />
    ) : (
      <ClientOverview c={c} f={f} onSection={onSection} onRoute={route} onAddPhone={() => { setAddFocus("phone"); setSheet("people"); }} />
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
      hint={(step?.kind === "pay" && f.overdue ? undefined : payHint) ?? (!mainStep && f.state === "noService" ? { text: t("card.hint.noService"), tone: "bad" as const } : null) ?? (step?.kind === "pay" ? (step.invoice.dueDate && !f.overdue ? { text: `Оплатить до ${day(step.invoice.dueDate)}`, tone: "info" as const } : undefined) : mainStep?.reason ? { text: mainStep.reason, tone: "info" as const } : undefined)}
      side={cardSide({
        t,
        id: "client-contact",
        name: c.name,
        phone: tel || undefined,
        address: routeTo,
        onCall: call,
        onText: () => sms(),
        onRoute: goRoute,
        onFixPhone: () => (office ? router.push(`/client/edit?id=${c.id}`) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
        onFixAddress: () => (canServe(db, c.id) ? setNewProp(bare ?? newProperty(c.id)) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
      }).map((x) => (target === "ask" && x.icon === "route" ? { ...x, accessibilityLabel: t("c5105.routeWhich") } : x))}
      main={mainStep ? { label: mainStep.label, onPress: mainStep.onPress, testID: mainStep.testID, outline: mainStep.outline } : undefined}
    />
  ) : undefined;
  const statusWord = status === "active" ? t("w2b.client.active") : t(chip.l);

  return (
    <>
      {enRoute.sheet}
      {dialog}
      {trash.sheet}
      <NotifySheet visitId={notifyId} onClose={() => setNotifyId(null)} />
      <ObjectScreen<ClientSectionKey>
        testID="client-screen"
        help={help}
        back={back}
        header={{
          testID: "client-header",
          title: c.name,
          // #3850 + #5124: «CLT-0001 · ◷ Активный» over the name (number · status); no kind word (#3023: «‹ Клиенты» says it)
          record: c.number?.trim() || undefined,
          avatar: initials(c.name),
          // v2 макет 3: «◷ Активный» — the clock for an active client
          // #3023: the status changes from here — the word with «⌄» (HeadStatus); an active client — the ok mark (the clock read «ждёт»)
          status: { name: chip.s, label: statusWord, menu: { title: t("client.statusTitle"), items: statusItems } },
          open: info,
          onToggle: setInfo,
          detailsSheet: { title: t("proto.client.contacts"), onExited: infoGone },
          details: (
            <ClientDetails
              c={c}
              f={f}
              onCall={(p) => leaveInfo(() => callDone(p))}
              onSms={(p) => leaveInfo(() => sms(p))}
              onRoute={route}
              onEditPeople={office ? () => leaveInfo(() => { backToInfo.current = true; setSheet("people"); }) : undefined}
              onOpen={(href) => leaveInfo(() => router.push(href))}
              // the tech has no «＋» here (his address — «＋» of the header, #4503)
              onAdd={office ? (what) => leaveInfo(() => { backToInfo.current = true; setAddFocus(what); setSheet("people"); }) : undefined}
              onAddAddress={office ? () => leaveInfo(() => { backToInfo.current = true; setNewProp(newProperty(c.id)); }) : undefined}
            />
          ),
          // #4259: one «⌄» on every object — the same panel in place and over the page (no separate contacts strip)
          // «⌄» says what it opens (the founder 21.11: «стрелочка вниз возле имени — не понимаю, что делает»)
          labels: { expand: t("proto.client.contacts"), collapse: t("c5105.contactsHide"), more: (n) => t("cw4.moreTags", { n }) },
        }}
        // the contact row stays in the line look too (crm review PR5: the call is one tap in both looks)
        contact={barOn ? undefined : contact}
        cardBar={cardBar}
        // #5124 / #5105: under the name one line — the tag, then «2 работы · 2 адреса» in grey
        statusLine
        factsLead={tagLead ?? null}
        subtitle={lateCalls ?? ""}
        // #5124 (founder 23.12): «Изменить» is the pencil of the top bar, left of «⋯» — no row of its own
        edit={office ? { icon: "pencil", a11y: t("ue.edit"), onPress: () => router.push(`/client/edit?id=${c.id}`), testID: "client-act-edit" } : undefined}
        // the line look: no «Сейчас» card — its job is a row of «Идут» (two answers about one job, design review); the money is a line
        // #3247: the «Замер» icon's line («add an address») and its sheet of addresses stand right under the header
        now={look === "line" ? (measureAct ? <>{measure.ui}</> : undefined) : <>{measure.ui}<ClientSum f={f} main={barOn ? undefined : mainStep} onMoney={() => onSection("money")} /></>}
        sections={look === "line" ? [] : sections}
        section={current}
        onSection={onSection}
        sectionsLabel={t("cl6.tabs")}
        create={create}
        onCreate={onCreate}
        more={more}
        onMore={onMore}
      >
        {body}
      </ObjectScreen>
      <Sheet visible={routing} onClose={() => setRouting(false)} title={t("c5105.routeWhich")}>
        <View testID="client-route-pick">
          {routed.map((p) => (
            <View key={p.id} testID={`client-route-pick-${p.id}`}>
              <ListRow title={propertyTitle(p)} subtitle={[p.city, p.label].filter(Boolean).join(" · ") || undefined} left={<Icon name="home2" />} onPress={() => { setRouting(false); route(p); }} />
            </View>
          ))}
        </View>
      </Sheet>
      <PeopleSheet visible={sheet === "people"} focus={addFocus} onExited={formGone} customer={c} onClose={() => setSheet(null)} />
      <TagsSheet visible={sheet === "tags"} customer={c} onClose={() => setSheet(null)} />
      <StatusSheet visible={sheet === "status"} customer={c} preset="do_not_service" onClose={() => setSheet(null)} />
      <CallSheet preset={calling} onClose={() => setCalling(null)} />
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
      <TaskSheet value={taskEdit} onClose={() => setTaskEdit(null)} />
      <PropertySheet value={newProp} onClose={() => setNewProp(null)} onExited={formGone} />
    </>
  );
}
