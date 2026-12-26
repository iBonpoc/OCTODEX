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
import { size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { ContactWay, Lead, LostReason, Person, Task, Timeframe } from "@/data/types";
import { peopleForLead } from "@/data/people";
import { PeopleEditSheet, type PeopleFocus } from "@/features/client/ClientSheets";
import { useAgo } from "@/features/client/ClientSections";
import { useNoteActions } from "@/features/NotesBlock";
import { ServiceCategoryRow, ServiceCategorySheet } from "@/features/ServiceCategoryPicker";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n, type DictKey } from "@/i18n";
import { Labeled, MoneyField } from "@/features/fields";
import { CatalogPicker } from "@/features/estimatePickers";
import {
  canSeeLeadCost, isClosedLead, isOverdueTask, leadTimeline, openTasks, reasonsFor, sourceName, sourceOf, type TimelineEntry,
  timelineText,
} from "@/features/leads";
import { SourceSheet, sourceKindLabel } from "./SourcePicker";
import { InterestPicker } from "./LeadSheets";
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
export type LeadEditKind = "contact" | "address" | "request" | "cost" | "source" | "assignee" | "people" | "direction";
/** what an edit sheet opens on: `people` — the phone, the email or a new person; `zip` — the address sheet in its ZIP (#4493) */
export type LeadEdit = { kind: LeadEditKind; people?: PeopleFocus; zip?: boolean } | null;

/**
 * The lead's edit sheets, held by the card: a row of «⌄» asks for one, and it opens in place of the panel (never a sheet in a
 * sheet). Every edit has «Отменить».
 */
export function LeadEditSheets({ l, edit, onExited, onClose }: { l: Lead; edit: LeadEdit; onExited?: () => void; onClose: () => void }) {
  const store = useStore();
  const { db } = store;
  const kind = edit?.kind;
  // a form starts fresh at each opening — a counter that grows at the opening, not a key that flips at the close (#1163)
  const openContact = useOpening(kind === "contact");
  const openAddress = useOpening(kind === "address");
  const openRequest = useOpening(kind === "request");
  const openCost = useOpening(kind === "cost");
  const toast = useToast();
  const { t } = useI18n();
  return (
    <>
      <ContactSheet key={`ContactSheet-${openContact}`} l={l} visible={kind === "contact"} onClose={onClose} />
      <AddressSheet key={`AddressSheet-${openAddress}`} l={l} focus={edit?.zip ? "zip" : undefined} visible={kind === "address"} onClose={onClose} />
      <RequestSheet key={`RequestSheet-${openRequest}`} l={l} visible={kind === "request"} onClose={onClose} />
      <PeopleEditSheet visible={kind === "people"} focus={edit?.people} onExited={onExited} mainName={l.name} people={peopleForLead(db, l)} clientLang={l.customerId ? undefined : l.language} onSave={(p, base) => store.saveLeadPeople(l.id, p, base)} onClose={onClose} />
      <CostSheet key={`CostSheet-${openCost}`} l={l} visible={kind === "cost"} onClose={onClose} />
      <ServiceCategorySheet value={l.serviceCategoryId} visible={kind === "direction"} onExited={onExited} onClose={onClose} onChange={(id) => toast.show(t("dir.changed"), store.updateLead(l.id, { serviceCategoryId: id }))} />
      <AssigneeSheet l={l} visible={kind === "assignee"} onClose={onClose} />
      <SourceSheet
        visible={kind === "source"}
        value={l.sourceId}
        onClose={onClose}
        onPick={(id) => {
          onClose();
          if (id !== l.sourceId) store.updateLead(l.id, { sourceId: id });
        }}
      />
    </>
  );
}

/**
 * #5105 (lead1 / lead2): the request — the one card over the sections: what is asked, when and how much, the client's own words
 * whole and where they were written. A press opens «Что нужно».
 */
export function LeadRequestCard({ l, onPress }: { l: Lead; onPress: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t, moneyWhole, day, time } = useI18n();
  const { c } = useTheme();
  const ago = useAgo();
  const src = sourceOf(db, l.sourceId);
  const item = db.catalog.find((x) => x.id === l.serviceItemId);
  // the client wrote but no service is chosen — the words below say what is needed; the title does not deny it
  const what = item?.name ?? l.service ?? (l.message ? t("c5105.lead.noService") : t("lead.noRequest"));
  const when = l.timeframe ? (l.timeframe === "date" && l.timeframeDate ? day(l.timeframeDate) : t(`lead.tf.${l.timeframe}` as DictKey)) : undefined;
  // a closed lead has nothing to hurry to: the word stays, the status colour goes
  const urgent = l.timeframe === "asap" && !isClosedLead(l) ? when : undefined;
  const rest = [item && l.service ? l.service : undefined, urgent ? undefined : when, l.budgetCents ? t("proto.leads.upTo", { amount: moneyWhole(l.budgetCents) }) : undefined].filter(Boolean).join(" · ");
  const minutes = Math.floor((Date.now() - Date.parse(l.receivedAt)) / 60000);
  const at = minutes >= 1 && minutes < 60 ? t("c5105.lead.minAgo", { n: minutes }) : `${ago(l.receivedAt, true)} ${time(l.receivedAt)}`;
  const quote = l.message ? t("c5105.lead.quote", { text: l.message }) : undefined;
  const wrote = l.message ? `${t("proto.leads.wroteIn", { source: src?.name ?? "—" })} · ${at}` : undefined;
  return (
    <View testID="lead-request">
      <Card onPress={onPress} accessibilityLabel={[what, urgent, rest, quote, wrote].filter(Boolean).join(". ")}>
        <View testID="lead-request-row" style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="heading">{what}</T>
            {urgent || rest ? (
              <T v="caption" tone="mut">
                {urgent ? <T v="caption" w="semibold" style={{ color: c.status.warn.text }}>{urgent}</T> : null}
                {urgent && rest ? " · " : ""}
                {rest}
              </T>
            ) : null}
          </View>
          <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
        </View>
        {quote ? (
          // the client's own words — whole, not cut to a row
          <View testID="lead-quote" style={{ gap: space[2] }}>
            <T v="body">{quote}</T>
            <T v="caption" tone="mut">{wrote}</T>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

/**
 * What stood in «Обзор» and lives in «⌄» now (#5105): how the client likes to be reached, who works the lead, the source and its
 * price (not to a tech), the gut feeling and the direction. On the list's panel at 1280 (no head, no «⌄») — in its body.
 */
export function LeadFacts({ l, inFold, onEdit }: { l: Lead; inFold?: boolean; onEdit: (e: NonNullable<LeadEdit>) => void }) {
  const store = useStore();
  const { db, role } = store;
  const { t, money } = useI18n();
  const src = sourceOf(db, l.sourceId);
  const assignee = db.members.find((m) => m.id === l.assigneeId);
  const staff = canSeeLeadCost(role);
  // the client's language for estimates and messages: the main person's (people sheet), else the lead's from before
  const lang = peopleForLead(db, l)[0]?.language ?? l.language;
  const client = l.customerId ? db.customers.find((c) => c.id === l.customerId) : undefined;
  const canEditPeople = !l.customerId || (!!client && staff);
  const ways = [l.preferredContact ? t("lead.prefers", { way: t(`lead.way.${l.preferredContact}` as DictKey) }) : "", lang ? t("lead.lang", { lang: lang.toUpperCase() }) : "", l.customerId ? t("lead.peopleOfClient") : ""].filter(Boolean).join(" · ");
  return (
    <View style={{ gap: space[2] }}>
      <ListGroup title={inFold ? undefined : t("lead.assignee")} testID="lead-work">
        <GroupRow
          lead={assignee ? { initials: assignee.initials } : { icon: "user" }}
          title={assignee ? t("lead.worksOn", { name: memberLabel(assignee, t) ?? "" }) : t("lead.unassigned")}
          onPress={staff ? () => onEdit({ kind: "assignee" }) : undefined}
          testID="lead-assignee-row"
        />
        <GroupRow
          lead={{ icon: "star" }}
          // #4368, rule 33 (DS §13.2): no source — what is wrong and the step right there («Указать» opens the source sheet)
          title={src?.name ?? t("lead4368.noSource")}
          subtitle={src ? t(sourceKindLabel(src.kind)) : undefined}
          onPress={staff ? () => onEdit({ kind: "source" }) : undefined}
          verb={!src && staff ? { label: t("lead4368.set"), a11y: `${t("lead4368.set")}: ${t("lead.source")}`, onPress: () => onEdit({ kind: "source" }), testID: "lead-source-set" } : undefined}
          testID="lead-source-row"
        />
        {staff ? <GroupRow lead={{ icon: "wallet" }} title={t("lead.cost")} subtitle={t("lead.costHint")} subtitleLines={2} value={money(l.costCents ?? 0)} onPress={() => onEdit({ kind: "cost" })} testID="lead-cost-row" /> : null}
        <GroupRow
          lead={{ icon: "sms" }}
          title={t("lead.prefersLabel")}
          subtitle={ways || t("lead.any")}
          onPress={() => onEdit({ kind: "contact" })}
          testID="lead-prefers-row"
        />
      </ListGroup>
      <InterestPicker l={l} />
      {/* the list opens in place of «⌄», never over it (#743) */}
      <ServiceCategoryRow value={l.serviceCategoryId} onChange={(id) => store.updateLead(l.id, { serviceCategoryId: id })} onOpen={() => onEdit({ kind: "direction" })} />
    </View>
  );
}

/** who the lead is and how they like to be reached; phones, emails and language are in the people sheet */
function ContactSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  // a lead with a client: the office renames the client, never the lead apart from it
  const named = !l.customerId || !canSeeLeadCost(store.role);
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
      {named ? (
        <Labeled label={t("lead.name")}>
          <TextField type="name" value={d.name} onChangeText={(v) => set({ name: v })} label={t("lead.name")} placeholder={t("lead.name")} icon="user" required />
        </Labeled>
      ) : null}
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
        <TextField type="street" value={d.address} onChangeText={(v) => set({ address: v })} label={t("co.street")} placeholder={t("co.street")} icon="pin" />
      </Labeled>
      <Labeled label={t("co.city")}>
        <TextField type="city" value={d.city} onChangeText={(v) => set({ city: v })} label="Pasadena" placeholder="Pasadena" />
      </Labeled>
      <RowView>
        <Labeled label={t("co.state")}>
          <TextField type="state" value={d.state} onChangeText={(v) => set({ state: v })} placeholder="CA" />
        </Labeled>
        <Labeled label="ZIP">
          <TextField type="zip" value={d.zip} onChangeText={(v) => set({ zip: v })} label="91103" placeholder="91103" autoFocus={focus === "zip"} testID="lead-address-zip" />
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
        <TextField type="text" value={d.service} onChangeText={(v) => set({ service: v })} label={t("lead.servicePh")} placeholder={t("lead.servicePh")} />
      </Labeled>
      {/* #2991 (founder 27.11: «полотна из чипов мне не нравится»; design-review): one row-menu with the label over it, as the
          other fields of the sheet — «В этом месяце ⌄»; «К дате» opens the date field under it */}
      <View testID="lead-when">
        <SelectField<Timeframe | "any">
          label={t("lead.when")}
          labelOnBorder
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
        <TextField type="note" value={d.message} onChangeText={(v) => set({ message: v })} label={t("lead.messagePh")} placeholder={t("lead.messagePh")} />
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
      <MoneyField cents={c} onChange={setC} onBad={setBad} place={form.field("cost")} label={t("ue.depositUsd")} float testID="lead-cost-field" />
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
      {r === "other" ? <TextField type="note" value={text} onChangeText={setText} label={t("lead.reasonText")} placeholder={t("lead.reasonText")} field={form.field("closeReasonText")} /> : null}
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
  const ago = useAgo();
  const notes = useNoteActions();
  const items = leadTimeline(db, l, db.me, t("acct.deletedName"));
  if (!items.length) return <Empty icon="clock" title={t("tl.empty")} />;
  // #5381: the pinned notes first, then the events by day: «Сегодня», «18 нояб.»
  const days: [string, TimelineEntry[]][] = [];
  const pinned = items.filter((e) => e.pinned);
  if (pinned.length) days.push([t("s5381.pinned"), pinned]);
  for (const e of items.filter((x) => !x.pinned)) {
    const k = ago(e.at) === t("common.today") ? t("common.today") : day(e.at);
    const last = days[days.length - 1];
    if (last && last[0] === k) last[1].push(e);
    else days.push([k, [e]]);
  }
  const row = (e: TimelineEntry) => {
    const note = e.icon === "note";
    const href = e.doc?.href;
    const line = (
      <GroupRow
        testID={`lead-event-${e.id}`}
        lead={{ icon: e.icon }}
        // a note is its own words, its kind is said quietly under them
        title={note ? (e.body ?? "") : timelineText(e, t)}
        // a pinned note stands out of its day — it says the day itself
        subtitle={[note ? timelineText(e, t) : e.doc?.number, e.pinned ? day(e.at) : null, time(e.at), memberName(db, e.actorId, t)].filter(Boolean).join(" · ")}
        lines={!note && e.body ? e.body.split("\n").map((text) => ({ text, wrap: true })) : undefined}
        whole
        chevron={!!href}
        onPress={href ? () => router.push(href as never) : undefined}
        actions={note ? [{ icon: "more", a11y: `${t("lead.more")}: ${(e.body ?? "").slice(0, 40)}`, testID: `note-more-${e.id}`, onPress: () => notes.open(e.id) }] : undefined}
      />
    );
    return note ? (
      <View key={e.id} ref={notes.anchor(e.id)} collapsable={false}>
        {line}
      </View>
    ) : (
      <View key={e.id}>{line}</View>
    );
  };
  return (
    <>
      <GroupedList testID="lead-feed">
        {days.map(([k, es]) => (
          <ListGroup separate key={k} title={k}>
            {es.map(row)}
          </ListGroup>
        ))}
      </GroupedList>
      {notes.menu}
    </>
  );
}

export { smsWithBody } from "@/features/sms";
export { sourceName };
export const goLead = (id: string) => router.push(`/lead/${id}`);
