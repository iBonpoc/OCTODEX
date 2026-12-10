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
import { Linking, View } from "react-native";
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { peopleOf } from "@/data/people";
import type { Customer, CustomerStatus, Person, Property } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { archiveOwes, canArchive, canSeeClientMoney, canServe, clientStatusChip, noLateCallsNow, statusChoices, tagLabel, tagsOf } from "@/features/clients";
import { CallSheet, type CallPreset } from "@/features/comms/CallSheet";
import { useDialThenAsk } from "@/features/comms/dial";
import { MessageSheet, type MessagePreset } from "@/features/comms/MessageSheet";
import { callPlaceForClient } from "@/features/comms/comms";
import { PeopleSheet, StatusSheet, TagsSheet } from "@/features/client/ClientSheets";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { clientSectionKeys, jobChain, type ClientMainStep, type ClientSectionKey } from "@/features/client/nextStep";
import { clientMeasureAction, clientPlaceCtx } from "@/features/client/clientMeasure";
import { useModulePress } from "@/modules/ModulePlaces";
import { ClientContacts } from "@/features/client/ClientContacts";
import { ClientEstimates, ClientLog, ClientMoney, ClientOverview, ClientPlaces, ClientVisits, ClientWork, clientStepOf, useClientFacts } from "@/features/client/ClientSections";
import { TaskSheet, type TaskDraft } from "@/features/tasks/TaskSheet";
import { ClientLine, type ClientLinePanel } from "@/features/client/ClientLine";
import { lookItems, useClientLook } from "@/features/client/clientLook";
import { cleanPhone, mailtoHref } from "@/features/contactLinks";
import { propertyMapQuery } from "@/features/properties";
import { fabItems } from "@/nav/sections";
import { StatusPicker } from "@/ui/listCard";
import { space } from "@octo/design-tokens";
import { T } from "@/ui/primitives";
import { ContactRow } from "@/ui/contactRow";
import type { ContactAction } from "@/ui/listCardLayout";
import { HeadSummary } from "@/ui/headSummary";
import { Sheet } from "@/ui/overlays";
import { clientContactLine, clientHeadFigure } from "@/features/client/clientHead";
import { useToast } from "@/ui/overlays";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";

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
  const toast = useToast();
  const f = useClientFacts(c);
  const { r, office, status } = f;
  const dial = useDialThenAsk();
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<null | "tags" | "status" | "people" | "contacts">(null);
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
  // DS §12.13.0 part 3 (#4015 PR 8): no row of quick icons — ☎ · SMS · route are the contact row's circles, «Почта» is in «⋯»,
  // «Замер» in «＋» (as the job, #4085). The row's tap opens the contacts by person (the «⌄» panel is gone, part 2)
  const line = clientContactLine({ phone: c.phone?.trim() || undefined, email: c.email?.trim() || undefined, address: place?.address });
  const onContact = (a: ContactAction) => (a.kind === "call" ? call() : a.kind === "sms" ? sms() : place ? route(place) : undefined);
  const contact = line ? (
    <ContactRow
      testID="client-contact"
      title={line.title}
      subtitle={line.subtitle}
      kind="person"
      route
      contact={{ phone: tel || undefined, addr: place ? propertyMapQuery(place) : undefined }}
      onContact={onContact}
      onOpen={() => setSheet("contacts")}
      onAddPhone={office ? () => router.push(`/client/edit?id=${c.id}`) : undefined}
    />
  ) : null;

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
  const mainStep: MainAction | undefined = !step
    ? undefined
    : (() => {
        const testID = stepTestID(step);
        switch (step.kind) {
          case "pay":
            return { testID, label: t("w2b.client.pay"), reason: t("w2b.client.payWhy", { n: docNo(step.invoice) }), onPress: () => router.push(step.href as Href) };
          case "bill":
            // v2 макет 3 «задаток оплачен, …»: the deposit of the «Сейчас» job paid — say so; else the plain reason
            return { testID, label: t("inv.issue"), reason: depositPaid ? t("px2.cv.billWhyDeposit") : t("w2b.client.billWhy"), onPress: () => router.push(step.href as Href) };
          case "send":
            return { testID, label: t("cc.next.send"), reason: t("cc.why.send", { n: docNo(step.estimate) }), onPress: () => router.push(step.href as Href) };
          case "estimate":
            return { testID, label: t("est.new"), reason: r.estimates.length ? undefined : t("cc.why.estimate"), onPress: () => router.push(step.href as Href) };
          case "restore":
            return { testID, outline: true, label: t("proto.client.restore"), reason: t("proto.client.restoreWhy"), onPress: () => toast.show(t("client.statusSaved"), store.setCustomerStatus(c.id, "active")) };
          case "trip":
            return { testID, label: t("proto.client.trip"), reason: t("proto.client.tripWhy"), onPress: () => router.push(`/visit/${step.visitId}`) };
          case "remind":
            return { testID, label: t("proto.client.remindEstimate"), reason: t("proto.client.remindWhy", { n: docNo(step.estimate) }), onPress: () => router.push(`/estimate/${step.estimate.id}`) };
          case "tellTime":
            return { testID, label: t("proto.client.tellTime"), reason: t("proto.client.tellTimeWhy"), onPress: () => sms() };
        }
      })();

  // DS §12.13.0 part 4: the sum only when the client owes (whole dollars, an overview), its quiet line — why this step; the step
  // the whole width; no debt — the step alone, no card. The «Сейчас» card stands in «Обзор» now, without the step (nothing twice)
  const owesNow = clientHeadFigure(archiveOwes(db, c.id), canSeeClientMoney(role));
  const summary =
    mainStep || owesNow !== undefined ? (
      <HeadSummary
        testID="client-summary"
        label={owesNow !== undefined ? t("client.owes") : undefined}
        figure={owesNow !== undefined ? moneyWhole(owesNow) : undefined}
        note={owesNow !== undefined ? mainStep?.reason : undefined}
        main={mainStep ? { label: mainStep.label, outline: mainStep.outline, onPress: mainStep.onPress, testID: mainStep.testID } : null}
      />
    ) : null;
  // without a sum the step's reason stands under it as a quiet line (the «Сейчас» card that said it is in «Обзор» now)
  const stepWhy = owesNow === undefined && mainStep?.reason ? mainStep.reason : undefined;
  const head4 =
    summary && stepWhy ? (
      <View style={{ gap: space[1] }}>
        {summary}
        <View testID="client-summary-why">
          <T v="caption" tone="mut" numberOfLines={2}>
            {stepWhy}
          </T>
        </View>
      </View>
    ) : (
      summary
    );

  /* ---------- «＋» and «⋯» ---------- */
  // «Не обслуживаем» (04 §12): no new estimate or job for the client — «＋» keeps the task, the note and the property
  const made = canServe(db, c.id) ? fabItems("client", role, { customerId: c.id }) : [];
  const measureItem = measureAct ? [{ key: "measure", label: t("w2b.client.measure"), icon: "measure" as const, testID: "client-create-measure" }] : [];
  const create = office
    ? {
        a11y: t("proto.client.createFor", { name: c.name }),
        items: [
          ...made.map((i) => ({ key: i.id, label: t(i.label), icon: i.icon, testID: `client-create-${i.id}` })),
          ...measureItem,
          { key: "task", label: t("task.new"), icon: "check" as const, testID: "client-create-task" },
          { key: "note", label: t("proto.client.note"), icon: "note" as const, testID: "client-create-note" },
          { key: "property", label: t("prop.add"), icon: "home2" as const, testID: "client-create-property" },
        ],
      }
    : measureAct
      ? { a11y: t("proto.client.createFor", { name: c.name }), items: measureItem }
      : undefined;
  const onCreate = (k: string) => {
    if (k === "measure" && measureAct) return measure.press(measureAct);
    const item = made.find((i) => i.id === k);
    if (item?.href) return router.push(item.href as Href);
    if (k === "task") return setTaskEdit({ subjectType: "customer", subjectId: c.id, title: "", assigneeId: db.me });
    if (k === "note") return look === "line" ? setPanel("log") : onSection("log");
    if (k === "property") return setNewProp(newProperty(c.id));
  };
  const more: MoreAction = [
    ...(office
      ? [
          { key: "edit", label: t("ue.edit"), icon: "pencil" as const, testID: "client-act-edit" },
          ...(statusOptions.length ? [{ key: "status", label: t("client.statusTitle"), icon: "tag" as const, testID: "client-act-status" }] : []),
          { key: "tags", label: t("proto.client.tags"), icon: "tag" as const, testID: "client-act-tags" },
          { key: "people", label: t("client.people"), icon: "users" as const, testID: "client-act-people" },
        ]
      : []),
    ...(mail ? [{ key: "mail", label: t("cl6.writeMail"), icon: "mail" as const, testID: "client-act-mail" }] : []),
    ...(look === "line" ? [{ key: "history", label: t("line.history"), icon: "history" as const, testID: "client-act-history" }] : []),
    ...lookItems(look, t, "client"),
  ];
  const onMore = (k: string) => {
    if (k === "look.plain" || k === "look.line") return setLook(k === "look.line" ? "line" : "plain");
    if (k === "history") return setPanel("log");
    if (k === "mail") return mail && Linking.openURL(mail).catch(() => {});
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
      <ClientOverview c={c} f={f} onSection={onSection} withNow />
    );
  // the header's status: «◷ Активный» (DS) — not «Клиент» on a client's own card; the others say their own word
  const statusWord = status === "active" ? t("w2b.client.active") : t(chip.l);

  // DS §12.13.0 part 2: one line under the name — the status (its colour, pressed — the choice) · the first tag; no column right
  const tagLine = headTags([...tags.map((x) => ({ id: x.id, label: tagLabel(x, t) })), ...(noLateCallsNow(db, c) ? [{ id: "late", label: t("client.lateCalls") }] : [])]).slice(0, 1)[0]?.label;
  return (
    <>
      <ObjectScreen<ClientSectionKey>
        testID="client-screen"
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
          onEdit: office ? () => router.push(`/client/edit?id=${c.id}`) : undefined,
          // «⌄» says what it opens (the founder 21.11: «стрелочка вниз возле имени — не понимаю, что делает»)
          labels: { expand: t("hdr.contacts"), collapse: t("hdr.contactsHide"), more: (n) => t("cw4.moreTags", { n }), edit: t("ue.edit") },
        }}
        subtitle={tagLine}
        statusLine
        contact={contact}
        summary={head4}
        // the line look: no «Сейчас» card — its job is a row of «Идут» (two answers about one job, design review); the money is a line
        // #3247: the «Замер» icon's line («add an address») and its sheet of addresses stand right under the row of actions
        // the module's measuring sheet (opened from «＋ → Замер»); the «Сейчас» card is in «Обзор» now (#4015 PR 8)
        now={measureAct ? <>{measure.ui}</> : undefined}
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
      {/* the contact row's tap: every person's phones, the mail, the addresses (it was the «⌄» panel under the name, #4015 PR 8) */}
      <Sheet visible={sheet === "contacts"} onClose={() => setSheet(null)} title={t("hdr.contacts")}>
        <ClientContacts c={c} f={f} onCall={(p) => { setSheet(null); callDone(p); }} onSms={(p) => { setSheet(null); sms(p); }} onRoute={route} />
      </Sheet>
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
