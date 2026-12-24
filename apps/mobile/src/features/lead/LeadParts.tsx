/**
 * Parts of the lead card (app/lead/[id].tsx): overview sections with edit sheets, close / reopen, tasks, history.
 * Every edit is a store mutation with "Undo" (rule 5) and works offline (rule 6).
 */
import { foreignLead } from "@/features/foreignDeal";
import { leadPlace } from "@/features/addressLine";
import { useOpening } from "@/ui/heldSheet";
import { useState } from "react";
import { Linking, View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { ContactWay, Lead, LostReason, Person, Task, Timeframe } from "@/data/types";
import { peopleForLead } from "@/data/people";
import { PeopleEditSheet } from "@/features/client/ClientSheets";
import { useI18n, type DictKey } from "@/i18n";
import { Labeled, MoneyField } from "@/features/fields";
import { CatalogPicker } from "@/features/estimatePickers";
import {
  canSeeLeadCost, isOverdueTask, leadTimeline, openTasks, reasonsFor, sourceName, sourceOf, type TimelineEntry,
  timelineText,
} from "@/features/leads";
import { SourceSheet, sourceKindLabel } from "./SourcePicker";
import { InterestPicker, MissingBlock } from "./LeadSheets";
import { SelectField } from "@/ui/selectField";
import { Avatar, Button, ChoiceChips, IconButton, Segmented, StatusChip, TextField } from "@/ui/controls";
import { ChoiceList } from "@/ui/choiceList";
import { Anchored, useRequiredForm } from "@/ui/requiredForm";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, Divider, Empty, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { mailtoHref, smsHref } from "@/features/contactLinks";
import { dayAtHour } from "./bookRules";
import { TaskSheet } from "@/features/tasks/TaskSheet";
import { memberLabel, memberName, roleLabelKey } from "@/features/team";
import { useDialThenAsk } from "@/features/comms/dial";
import { type GuardedUndo } from "@/data/undo";
import { SHEET_REQUIRED } from "@/features/requiredFields";

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
const tel = (p?: string) => (p ?? "").replace(/[^\d+]/g, "");

/** Saved toast with Undo; offline it says "queued". */
function useSaved() {
  const store = useStore();
  const toast = useToast();
  const { t } = useI18n();
  return (undo: GuardedUndo, msg?: string) => toast.show(store.online ? msg ?? t("co.saved") : t("offline.queued"), undo);
}

/* ======================= contact actions (call / SMS / email / route / marketplace) ======================= */
/** Call / SMS / email / route / marketplace. A call does not count as a reply by itself: onCall asks "did you get through?" (Р13). */
export function ContactActions({ l, onCall }: { l: Lead; onCall: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const dial = useDialThenAsk();
  const src = sourceOf(store.db, l.sourceId);
  const place = leadPlace(l);
  const addr = place.full;
  const touch = (kind: "sms" | "email" | "marketplace", url?: string) => {
    if (url) Linking.openURL(url).catch(() => {});
    store.touchLead(l.id, kind);
  };
  return (
    <RowView style={{ flexWrap: "wrap" }}>
      <IconButton
        icon="phone"
        label={t("visit.call")}
        // a call always asks «Чем кончился?» — after the call, not under the system dialer (20 §3)
        onPress={() => dial(tel(l.phone), onCall)}
      />
      <IconButton icon="sms" label={t("visit.message")} onPress={() => touch("sms", smsHref(l.phone) ?? undefined)} />
      {mailtoHref(l.email) ? <IconButton icon="mail" label={t("lead.emailTo")} onPress={() => touch("email", mailtoHref(l.email) ?? undefined)} /> : null}
      {addr ? <IconButton icon="navigate" label={t("visit.navigate")} onPress={() => Linking.openURL(`https://maps.apple.com/?daddr=${encodeURIComponent(addr)}`).catch(() => {})} /> : null}
      {src?.kind === "marketplace" ? (
        <Button label={t("lead.answeredIn", { source: src.name })} icon="send" size="sm" variant="secondary" onPress={() => touch("marketplace")} />
      ) : null}
    </RowView>
  );
}

/* ======================= overview ======================= */
type EditKind = "contact" | "address" | "request" | "cost" | "source" | "assignee" | null;

/**
 * The lead's overview (DS §12.11, object-cards «Лид» → Обзор): what is missing for an estimate, «Что нужно» with the client's
 * own words, «Контакт» (people, phones, the address), «Кто ведёт» (who works it, the source and the lead's price — not to a tech),
 * the owner's gut feeling. Grouped rows (GroupedList); «Изменить ›» of a group opens its sheet; every edit has «Отменить».
 */
export function LeadOverview({ l }: { l: Lead }) {
  const store = useStore();
  const { db, role } = store;
  const { t, money, day, time } = useI18n();
  const [edit, setEdit] = useState<EditKind>(null);
  // a form starts fresh at each opening — a counter that grows at the opening, not a key that flips at the close (#1163)
  const openContact = useOpening(edit === "contact");
  const openAddress = useOpening(edit === "address");
  const openRequest = useOpening(edit === "request");
  const [peopleOpen, setPeopleOpen] = useState(false);
  // #4369: «＋ Email» of «Не хватает» opens the people sheet on a new email field (the plain open — on the phones, as before)
  const [peopleFocus, setPeopleFocus] = useState<"email" | undefined>();
  const openPeople = (focus?: "email") => {
    setPeopleFocus(focus);
    setPeopleOpen(true);
  };
  // #4493 (DS §13.2, rule 33): «⊕ ZIP» of «Не хватает» opens the address sheet with the keyboard in the ZIP field, not on the street
  const [addrFocus, setAddrFocus] = useState<"zip" | undefined>();
  // the lead's people, or the client's once the lead has one (S3); a tech who cannot open the client does not edit them
  const people = peopleForLead(db, l);
  const main = people[0];
  const others = people.slice(1);
  // the client's language for estimates and messages: the main person's (people sheet), else the lead's from before
  const lang = main?.language ?? l.language;
  const client = l.customerId ? db.customers.find((c) => c.id === l.customerId) : undefined;
  const canEditPeople = !l.customerId || (!!client && canSeeLeadCost(role));
  const src = sourceOf(db, l.sourceId);
  const item = db.catalog.find((x) => x.id === l.serviceItemId);
  const edit_ = (k: EditKind, label = t("common.edit")) => ({ label, onPress: () => setEdit(k), testID: `lead-edit-${k}` });
  const what = item?.name ?? l.service;
  const when = l.timeframe ? (l.timeframe === "date" && l.timeframeDate ? day(l.timeframeDate) : t(`lead.tf.${l.timeframe}` as DictKey)) : undefined;
  const phonesOf = (p?: Person) => (p ? [...p.phones.map((x) => x.number), ...p.emails.map((x) => x.address)].join(" · ") : "");
  const ways = [l.preferredContact ? t("lead.prefers", { way: t(`lead.way.${l.preferredContact}` as DictKey) }) : "", lang ? t("lead.lang", { lang: lang.toUpperCase() }) : ""].filter(Boolean).join(" · ");
  const ini = (n: string) => n.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "#";

  return (
    <View style={{ gap: space[6] }}>
      <MissingBlock l={l} onAdd={(k, m) => (k === "contact" && canEditPeople ? openPeople(m === "email" ? "email" : undefined) : (setAddrFocus(m === "zip" ? "zip" : undefined), setEdit(k)))} />
      <View style={{ gap: space[2] }}>
        <ListGroup title={t("lead.sec.request")} all={edit_("request")} testID="lead-request">
          <GroupRow
            lead={{ icon: "wrench" }}
            title={what || t("lead.noRequest")}
            subtitle={[item && l.service ? l.service : undefined, when, l.budgetCents ? t("proto.leads.upTo", { amount: money(l.budgetCents) }) : undefined].filter(Boolean).join(" · ") || undefined}
            onPress={() => setEdit("request")}
            testID="lead-request-row"
          />
        </ListGroup>
        {l.message ? (
          // the client's own words — whole, not cut to a row (object-cards: «Что нужно» с цитатой)
          <View testID="lead-quote">
            <Card inner>
              <T v="body">“{l.message}”</T>
              <T v="caption" tone="mut">
                {[t("proto.leads.wroteIn", { source: src?.name ?? "—" }), `${day(l.receivedAt)} ${time(l.receivedAt)}`].join(" · ")}
              </T>
            </Card>
          </View>
        ) : null}
      </View>

      <ListGroup title={t("lead.sec.contact")} all={canEditPeople ? { label: t("lead.addPerson"), onPress: () => setPeopleOpen(true), testID: "lead-add-person" } : undefined} testID="lead-contact">
        <GroupRow
          // the name is the header's: the row starts with how to reach him (#2350 «ничего не повторять», audit 2.4)
          lead={{ icon: "phone" }}
          title={phonesOf(main) || l.name}
          subtitle={[ways, l.customerId ? t("lead.peopleOfClient") : ""].filter(Boolean).join(" · ") || undefined}
          onPress={() => (canEditPeople ? setPeopleOpen(true) : setEdit("contact"))}
          testID="lead-person-main"
        />
        {others.map((p) => (
          <GroupRow
            key={p.id}
            lead={{ initials: ini(p.name || "—") }}
            title={p.name || "—"}
            subtitle={[t(`person.role.${p.role}` as DictKey), phonesOf(p)].filter(Boolean).join(" · ")}
            onPress={canEditPeople ? () => setPeopleOpen(true) : undefined}
            testID={`lead-person-${p.id}`}
          />
        ))}
        <GroupRow
          lead={{ icon: "pin" }}
          title={l.address || l.city || t("lead.noAddress")}
          subtitle={leadPlace(l).sub}
          onPress={() => (setAddrFocus(undefined), setEdit("address"))}
          testID="lead-address-row"
        />
      </ListGroup>

      <InterestPicker l={l} />

      <ContactSheet key={`ContactSheet-${openContact}`} l={l} visible={edit === "contact"} onClose={() => setEdit(null)} />
      <AddressSheet key={`AddressSheet-${openAddress}`} l={l} focus={addrFocus} visible={edit === "address"} onClose={() => setEdit(null)} />
      <RequestSheet key={`RequestSheet-${openRequest}`} l={l} visible={edit === "request"} onClose={() => setEdit(null)} />
      <PeopleEditSheet visible={peopleOpen} focus={peopleFocus} mainName={l.name} people={people} clientLang={l.customerId ? undefined : l.language} onSave={(p, base) => store.saveLeadPeople(l.id, p, base)} onClose={() => setPeopleOpen(false)} />
    </View>
  );
}

/** who the lead is and how they like to be reached; phones, emails and language are in the people sheet */
function ContactSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const [d, setD] = useState({ name: l.name, preferredContact: l.preferredContact });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const [d0] = useState(d);
  const ok = d.name.trim().length > 1;
  const save = () => {
    saved(store.updateLead(l.id, { ...d, name: d.name.trim() }));
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.sec.contact")} dirty={JSON.stringify(d) !== JSON.stringify(d0)} onSave={ok ? save : undefined}>
      <Labeled label={t("lead.name")}>
        <TextField type="name" value={d.name} onChangeText={(v) => set({ name: v })} placeholder={t("lead.name")} icon="user" required />
      </Labeled>
      <Labeled label={t("lead.prefersLabel")}>
        <ChoiceChips<ContactWay | "">
          value={d.preferredContact ?? ""}
          onChange={(v) => set({ preferredContact: v || undefined })}
          items={[{ key: "", label: t("lead.any") }, ...(["call", "sms", "email"] as const).map((k) => ({ key: k, label: t(`lead.way.${k}` as DictKey) }))]}
        />
      </Labeled>
      <Button label={t("ue.save")} icon="check" full disabled={!ok} onPress={save} />
    </Sheet>
  );
}

export function AddressSheet({ l, focus, visible, onClose }: { l: Lead; focus?: "zip"; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const [d, setD] = useState({ address: l.address ?? "", city: l.city, state: l.state ?? "CA", zip: l.zip ?? "" });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const [d0] = useState(d);
  const save = () => {
    saved(store.updateLead(l.id, { address: d.address.trim() || undefined, city: d.city.trim(), state: d.state || undefined, zip: d.zip || undefined }));
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.sec.address")} dirty={JSON.stringify(d) !== JSON.stringify(d0)} onSave={save}>
      <Labeled label={t("co.street")}>
        <TextField type="street" value={d.address} onChangeText={(v) => set({ address: v })} placeholder={t("co.street")} icon="pin" />
      </Labeled>
      <Labeled label={t("co.city")}>
        <TextField type="city" value={d.city} onChangeText={(v) => set({ city: v })} placeholder="Pasadena" />
      </Labeled>
      <RowView>
        <Labeled label={t("co.state")}>
          <TextField type="state" value={d.state} onChangeText={(v) => set({ state: v })} placeholder="CA" />
        </Labeled>
        <Labeled label="ZIP">
          <TextField type="zip" value={d.zip} onChangeText={(v) => set({ zip: v })} placeholder="91103" autoFocus={focus === "zip"} testID="lead-address-zip" />
        </Labeled>
      </RowView>
      <Button
        label={t("ue.save")}
        icon="check"
        full
        onPress={save}
      />
    </Sheet>
  );
}

const TIMEFRAMES: Timeframe[] = ["asap", "this_week", "this_month", "flexible", "date"];
function RequestSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const [pick, setPick] = useState(false);
  // #4994: another salesman's lead — its budget is not his (the server gives none and drops his edit): no field, nothing sent
  const noBudget = foreignLead(l, store.db.me, store.role);
  const [d, setD] = useState({ serviceItemId: l.serviceItemId, service: l.service ?? "", timeframe: l.timeframe, timeframeDate: l.timeframeDate ?? "", budgetCents: l.budgetCents ?? 0, message: l.message });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const item = store.db.catalog.find((x) => x.id === d.serviceItemId);
  const dateOk = d.timeframe !== "date" || /^\d{2}\/\d{2}\/\d{4}$/.test(d.timeframeDate);
  const [d0] = useState(d);
  // #5051: the budget's text is not a sum — nothing is saved on the one that stood before (the field says why)
  const [badBudget, setBadBudget] = useState(false);
  const form = useRequiredForm();
  const save = () => {
    // DS §11 п.3: the button is on — the press leads to the field
    if (badBudget) return void form.submit([{ id: "budget", text: t("num.bad.money") }], () => {});
    saved(
      store.updateLead(l.id, {
        serviceItemId: d.serviceItemId, service: d.service.trim() || undefined, timeframe: d.timeframe,
        timeframeDate: d.timeframe === "date" ? usToIso(d.timeframeDate) : undefined, ...(noBudget ? {} : { budgetCents: d.budgetCents || undefined }), message: d.message.trim(),
      }),
    );
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.sec.request")} dirty={JSON.stringify(d) !== JSON.stringify(d0)} onSave={dateOk ? save : undefined}>
      <Labeled label={t("lead.service")}>
        <ListRow
          title={item?.name ?? t("lead.fromCatalog")}
          subtitle={item ? t("lead.fromCatalogHint") : undefined}
          left={<Icon name="wrench" />}
          right={item ? <IconButton icon="close" label={t("common.clear")} onPress={() => set({ serviceItemId: undefined })} /> : undefined}
          onPress={() => setPick(true)}
        />
      </Labeled>
      <Labeled label={t("lead.serviceText")}>
        <TextField type="text" value={d.service} onChangeText={(v) => set({ service: v })} placeholder={t("lead.servicePh")} />
      </Labeled>
      {/* #2991 (founder 27.11: «полотна из чипов мне не нравится»; design-review): one row-menu with the label over it, as the
          other fields of the sheet — «В этом месяце ⌄»; «К дате» opens the date field under it */}
      <View testID="lead-when">
        <SelectField<Timeframe | "any">
          label={t("lead.when")}
          labelAbove
          value={d.timeframe ?? "any"}
          onChange={(v) => set({ timeframe: v === "any" ? undefined : v })}
          items={[{ key: "any", label: t("lead.any") }, ...TIMEFRAMES.map((k) => ({ key: k, label: t(`lead.tf.${k}` as DictKey) }))]}
          testID="lead-when-field"
        />
      </View>
      {d.timeframe === "date" ? (
        <TextField type="date" value={d.timeframeDate} onChangeText={(v) => set({ timeframeDate: v })} placeholder="MM/DD/YYYY" label={t("lead.date")} icon="calendar" />
      ) : null}
      {noBudget ? null : (
        <View testID="lead-budget">
          <Labeled label={t("lead.budget")}>
            <MoneyField cents={d.budgetCents} onBad={setBadBudget} place={form.field("budget")} testID="lead-budget-field" onChange={(c) => set({ budgetCents: c })} />
          </Labeled>
        </View>
      )}
      <Labeled label={t("lead.clientWrote")}>
        <TextField type="note" value={d.message} onChangeText={(v) => set({ message: v })} placeholder={t("lead.messagePh")} />
      </Labeled>
      <Button
        label={t("ue.save")}
        icon="check"
        full
        disabled={!dateOk}
        onPress={save}
      />
      <CatalogPicker visible={pick} onClose={() => setPick(false)} exclude={["material"]} onPick={(it) => { set({ serviceItemId: it.id }); setPick(false); }} />
    </Sheet>
  );
}
/** MM/DD/YYYY → YYYY-MM-DD */
const usToIso = (s: string) => {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1]}-${m[2]}` : undefined;
};

/**
 * «Кто ведёт» — who works the lead, where it came from, what it cost (the office's: the server refuses the source and the cost to a
 * tech, #2075). #4259 (DS §12.13.0 «Что в «⌄»»): the lead's «Сведения» — the group moved from «Обзор» into the one «⌄» panel whole,
 * with its sheets, not repeated in the body (as the visit's «Когда и кто», PR3).
 */
/** `inFold` — the panel says «Сведения» over it: the group has no title of its own (one heading, not two) */
export function LeadWho({ l, inFold }: { l: Lead; inFold?: boolean }) {
  const store = useStore();
  const { db, role } = store;
  const { t, money } = useI18n();
  const [edit, setEdit] = useState<EditKind>(null);
  const openCost = useOpening(edit === "cost");
  const src = sourceOf(db, l.sourceId);
  const assignee = db.members.find((m) => m.id === l.assigneeId);
  const staff = canSeeLeadCost(role);
  return (
    <>
      <ListGroup title={inFold ? undefined : t("lead.assignee")} testID="lead-work">
        <GroupRow
          lead={assignee ? { initials: assignee.initials } : { icon: "user" }}
          title={assignee ? t("lead.worksOn", { name: memberLabel(assignee, t) ?? "" }) : t("lead.unassigned")}
          onPress={staff ? () => setEdit("assignee") : undefined}
          testID="lead-assignee-row"
        />
        <GroupRow
          lead={{ icon: "star" }}
          // #4368, rule 33 (DS §13.2): no source — what is wrong and the step right there («Указать» opens the source sheet)
          title={src?.name ?? t("lead4368.noSource")}
          subtitle={src ? t(sourceKindLabel(src.kind)) : undefined}
          onPress={staff ? () => setEdit("source") : undefined}
          verb={!src && staff ? { label: t("lead4368.set"), a11y: `${t("lead4368.set")}: ${t("lead.source")}`, onPress: () => setEdit("source"), testID: "lead-source-set" } : undefined}
          testID="lead-source-row"
        />
        {staff ? <GroupRow lead={{ icon: "wallet" }} title={t("lead.cost")} subtitle={t("lead.costHint")} value={money(l.costCents ?? 0)} onPress={() => setEdit("cost")} testID="lead-cost-row" /> : null}
      </ListGroup>

      <CostSheet key={`CostSheet-${openCost}`} l={l} visible={edit === "cost"} onClose={() => setEdit(null)} />
      <AssigneeSheet l={l} visible={edit === "assignee"} onClose={() => setEdit(null)} />
      <SourceSheet
        visible={edit === "source"}
        value={l.sourceId}
        onClose={() => setEdit(null)}
        onPick={(id) => {
          setEdit(null);
          if (id !== l.sourceId) store.updateLead(l.id, { sourceId: id });
        }}
      />
    </>
  );
}

function CostSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const [c, setC] = useState(l.costCents ?? 0);
  const [bad, setBad] = useState(false);
  const form = useRequiredForm();
  const save = () => {
    // #5051, DS §11 п.3: the button is on — with a text that is not a sum the press leads to the field, nothing is saved
    if (bad) return void form.submit([{ id: "cost", text: t("num.bad.money") }], () => {});
    saved(store.setLeadCost(l.id, c));
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.cost")}>
      <T v="caption" tone="mut">{t("lead.costLong")}</T>
      <MoneyField cents={c} onChange={setC} onBad={setBad} place={form.field("cost")} testID="lead-cost-field" />
      <Button label={t("ue.save")} icon="check" full onPress={save} testID="lead-cost-save" />
    </Sheet>
  );
}

function AssigneeSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const people = store.db.members.filter((m) => !m.pending);
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.assignee")}>
      <View>
        {people.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              title={m.name}
              subtitle={m.roles.map((r) => t(roleLabelKey(r, m))).join(" · ")}
              left={<Avatar initials={m.initials} sub={m.kind === "sub"} />}
              right={m.id === l.assigneeId ? <Icon name="check" /> : undefined}
              onPress={() => {
                if (m.id !== l.assigneeId) saved(store.assignLead(l.id, m.id), t("lead.assignedTo", { name: m.name }));
                onClose();
              }}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/* ======================= close (lost / declined) ======================= */
export function CloseSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const form = useRequiredForm(SHEET_REQUIRED.leadClose);
  const [close, setClose] = useState<"lost" | "declined">("lost");
  // #3603 (DS §9в, А1в; «Одна ДС» №4 02.12): the reason is chosen in a ChoiceList, none chosen at first; the red button stays
  // pressable and says what is missing under the group (§11 п.3); «своими словами» stands under the list only for «Другое» (§11 п.19)
  const [reason, setReason] = useState<LostReason | null>(null);
  const [text, setText] = useState("");
  const list = reasonsFor(close);
  const r = reason && list.includes(reason) ? reason : null;
  const missing = [
    ...(r ? [] : [{ id: "closeReason", text: t("form.req.reason") }]),
    ...(r === "other" && text.trim().length <= 2 ? [{ id: "closeReasonText", text: t("form.req.reasonText") }] : []),
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.closeTitle")}>
      <Segmented
        full
        value={close}
        onChange={(v) => setClose(v)}
        items={[
          { key: "lost", label: t("lead.st.lost") },
          { key: "declined", label: t("lead.st.declined") },
        ]}
      />
      <T v="caption" tone="mut">{close === "lost" ? t("lead.lostHint") : t("lead.declinedHint")}</T>
      <Anchored field={form.field("closeReason")} label={t("lead.closeReason")}>
        <ChoiceList<LostReason>
          testID="lead-close-reason"
          label={t("lead.closeReason")}
          value={r}
          onChange={(k) => {
            setReason(k);
            form.field("closeReason").clear();
          }}
          items={list.map((x) => ({ key: x, title: t(`lead.reason.${x}` as DictKey) }))}
        />
      </Anchored>
      {r === "other" ? <TextField type="note" value={text} onChangeText={setText} placeholder={t("lead.reasonText")} field={form.field("closeReasonText")} /> : null}
      <Button
        label={close === "lost" ? t("lead.markLost") : t("lead.markDeclined")}
        icon="close"
        variant="danger"
        full
        testID="lead-close-confirm"
        onPress={() =>
          form.submit(missing, () => {
            if (!r) return;
            saved(store.closeLead(l.id, close, r, r === "other" ? text.trim() : undefined), t(close === "lost" ? "lead.lostToast" : "lead.declinedToast", { name: l.name }));
            onClose();
          })
        }
      />
    </Sheet>
  );
}

/* ======================= tasks ======================= */
export function TasksBlock({ subjectType, subjectId }: { subjectType: Task["subjectType"]; subjectId: string }) {
  const store = useStore();
  const { db } = store;
  const { t, day, time } = useI18n();
  const saved = useSaved();
  const [edit, setEdit] = useState<(Omit<Task, "id"> & { id?: string }) | null>(null);
  const open = openTasks(db, subjectId);
  const done = db.tasks.filter((x) => x.subjectId === subjectId && x.doneAt).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  const toggle = (x: Task) => saved(store.saveTask({ ...x, doneAt: x.doneAt ? undefined : new Date().toISOString() }).undo, x.doneAt ? t("task.reopened") : t("task.doneToast"));
  // rule 12 (#3519 В1), as «Задачи» (app/tasks.tsx): each task its own frame; the DoneCircle on the left closes / reopens it (undo in
  // the toast), the row opens the form; a swipe right — «Готово» / «Вернуть»
  const row = (x: Task) => {
    const who = db.members.find((m) => m.id === x.assigneeId);
    return (
      <GroupRow
        key={x.id}
        testID={`${subjectType}-task-${x.id}`}
        lead={{ done: !!x.doneAt, onToggle: () => toggle(x), label: `${x.doneAt ? t("task.undo") : t("task.done")}: ${x.title}`, testID: `${subjectType}-task-check-${x.id}` }}
        title={x.title}
        subtitle={[x.dueAt ? `${day(x.dueAt)} ${time(x.dueAt)}` : t("task.noDate"), memberLabel(who, t)].filter(Boolean).join(" · ")}
        // «Просрочено» in the line under the date, not alone at the top right (review of #3566)
        status={isOverdueTask(x) ? { status: "bad", label: t("task.overdue") } : undefined}
        statusBelow
        swipe={{ left: [{ key: "done", label: t(x.doneAt ? "swipe.reopen" : "swipe.done"), icon: x.doneAt ? "undo" : "check", tone: x.doneAt ? undefined : "ok", full: true, onPress: () => toggle(x), testID: `${subjectType}-task-done-${x.id}` }] }}
        wrap
        onPress={() => setEdit(x)}
      />
    );
  };
  const onNew = () => setEdit({ subjectType, subjectId, title: "", assigneeId: db.me, dueAt: at(1, 9) });
  // the screen is «Задачи» already: no second «Задачи» over the list — «Новая задача» stands at the group's right (as the lead's tasks)
  return (
    <>
      <GroupedList>
        {open.length ? (
          <ListGroup separate all={{ label: t("task.new"), onPress: onNew, testID: `${subjectType}-task-new` }} testID={`${subjectType}-tasks-open`}>
            {open.map(row)}
          </ListGroup>
        ) : (
          <Empty icon="check" title={t("task.none")} action={<Button testID={`${subjectType}-task-new`} label={t("task.new")} icon="plus" variant="secondary" onPress={onNew} />} />
        )}
        <ListGroup separate title={t("task.doneList")} testID={`${subjectType}-tasks-done`}>{done.slice(0, 5).map(row)}</ListGroup>
      </GroupedList>
      <TaskSheet value={edit} onClose={() => setEdit(null)} />
    </>
  );
}
/** today of the company + n days at h:00 of its clock (П4b) */
const at = (n: number, h: number) => dayAtHour(n, h);
/* ======================= history ======================= */
export function LeadHistory({ l }: { l: Lead }) {
  const { db } = useStore();
  const { t, day, time } = useI18n();
  const items = leadTimeline(db, l, db.me, t("acct.deletedName"));
  const text = (e: TimelineEntry) => timelineText(e, t);
  if (!items.length) return <Empty icon="clock" title={t("tl.empty")} />;
  return (
    <Card>
      {items.map((e, i) => (
        <View key={e.id} style={{ gap: space[1] }}>
          {i > 0 ? <Divider /> : null}
          <RowView gap={space[2]} style={{ alignItems: "flex-start" }}>
            <Icon name={e.icon} />
            <View style={{ flex: 1, gap: space[1] }}>
              <T v="body" w="medium">{text(e)}</T>
              {e.body ? <T v="body" tone="mut">{e.body}</T> : null}
              <T v="micro" tone="mut">
                {[`${day(e.at)} ${time(e.at)}`, memberName(db, e.actorId, t)].filter(Boolean).join(" · ")}
              </T>
            </View>
          </RowView>
        </View>
      ))}
    </Card>
  );
}

export { smsWithBody } from "@/features/sms";
export { sourceName };
export const goLead = (id: string) => router.push(`/lead/${id}`);
