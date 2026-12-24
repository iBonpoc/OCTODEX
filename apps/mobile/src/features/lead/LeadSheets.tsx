/**
 * Lead card sheets of wave L2 (docs/14-leads-spec.md §7.3): call result, "what next?", estimate visit booking,
 * snooze, status, "lost or wait?". Every action goes through the store (undo toast, offline queue).
 */
import { scheduleSettingsOf } from "@/features/scheduleSettings";
import { VisitFormSheet } from "@/features/VisitForm";
import { uid } from "@/features/estimateDoc";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { NO_UNDO } from "@/data/undo";
import { leadOfProspect } from "@/features/clients";
import { useStore } from "@/data/store";
import { LEAD_FUNNEL, LEAD_INTERESTS, type CallOutcome, type Lead, type LeadInterest } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { space } from "@octo/design-tokens";
import { Labeled } from "@/features/fields";
import { SelectField } from "@/ui/selectField";
import { ActionRow } from "@/ui/multiValueField";
import { isClosedLead, isOpenLead, isSnoozed, leadStatusView, missingForEstimate, clientOfAnswer, type LeadClientAnswer, type MissingItem } from "@/features/leads";
import { leadSettingsOf } from "@/features/leadSettings";
import type { LeadMatchResult } from "./useLeadMatch";
import { bookStart, dayAtHour, snoozeUntil, SNOOZE_MONTHS, BOOK_DAYS } from "@/features/lead/bookRules";
import { Button, ChoiceChips, IconButton, Stepper, Steps, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { ListGroup } from "@/ui/groupedList";
import { ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { openSms } from "@/features/sendEstimate";
import { openThen } from "@/features/sendOrder";

const useQ = () => {
  const store = useStore();
  const { t } = useI18n();
  return (msg: string) => (store.online ? msg : t("offline.queued"));
};

/** After a call from the card: did you get through? Only "yes" stops the reply timer (Р13). */
export function CallResultSheet({ l, visible, onClose, onAnswered, onExited }: { l: Lead; visible: boolean; onClose: () => void; onAnswered: () => void; onExited?: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const q = useQ();
  const done = (o: CallOutcome) => {
    toast.show(q(t(o === "answered" ? "lead.call.savedYes" : "lead.call.savedNo")), store.callResult(l.id, o));
    onClose();
    if (o === "answered") onAnswered();
  };
  const sms = () => {
    store.callResult(l.id, "no_answer");
    // #5142: the SMS goes into the lead's history only when it opened; else it says so
    void openThen(openSms(l.phone, t("lead.call.missedText", { name: l.name.split(" ")[0] ?? l.name })), () => store.touchLead(l.id, "sms"), () => toast.show(t("w6.msg.noApp")));
    onClose();
  };
  // closed without an answer: the call still counts as an attempt (never lost from the history)
  const dismiss = () => done("no_answer");
  return (
    <Sheet visible={visible} onExited={onExited} onClose={dismiss} title={t("lead.call.title")}>
      <Button label={t("lead.call.yes")} icon="check" full onPress={() => done("answered")} />
      <RowView style={{ flexWrap: "wrap" }}>
        <Button label={t("lead.call.no")} variant="secondary" onPress={() => done("no_answer")} />
        <Button label={t("lead.call.vm")} variant="secondary" onPress={() => done("voicemail")} />
      </RowView>
      {(l.callAttempts ?? 0) > 0 ? <T v="caption" tone="mut">{t("lead.turn.attempts", { n: l.callAttempts ?? 0 })}</T> : null}
      <Button label={t("lead.call.sms")} icon="sms" variant="ghost" onPress={sms} />
    </Sheet>
  );
}

/** "What next?" — the step is set when the person thinks about it, so "no step" rarely happens. */
export function NextStepSheet({
  l, visible, onClose, onBook, onEstimate, onCloseLead, office,
}: { l: Lead; visible: boolean; onClose: () => void; onBook: () => void; onEstimate: () => void; onCloseLead: () => void; office: boolean }) {
  const store = useStore();
  const { t, day, time } = useI18n();
  const toast = useToast();
  const q = useQ();
  const remindIn = (days: number) => {
    // 9:00 of the company's day (П4b)
    const r = store.saveTask({ subjectType: "lead", subjectId: l.id, title: t("lead.next.remindTask", { name: l.name }), assigneeId: l.assigneeId ?? store.db.me, dueAt: dayAtHour(days, 9) });
    toast.show(q(t("task.saved")), r.undo);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.next.title")}>
      {office ? (
        <ButtonPair
          main={{ label: t("lead.next.book"), icon: "calendar", onPress: () => { onClose(); onBook(); } }}
          second={{ label: t("lead.next.estimate"), icon: "invoice", variant: "secondary", onPress: () => { onClose(); onEstimate(); } }}
        />
      ) : null}
      <Labeled label={t("lead.next.remind")}>
        {/* DS §7.5: the three terms are rows of one choice, not a row of buttons */}
        <View testID="lead-next-remind">
          {[1, 3, 7].map((n) => (
            <View key={n} testID={`lead-next-remind-${n}`}>
              <ListRow title={t("lead.next.inDays", { n })} left={<Icon name="clock" />} right={<T v="caption" tone="mut">{`${day(dayAtHour(n, 9))} · ${time(dayAtHour(n, 9))}`}</T>} chevron={false} onPress={() => remindIn(n)} />
            </View>
          ))}
        </View>
      </Labeled>
      <RowView style={{ flexWrap: "wrap" }}>
        <Button label={t("lead.next.close")} icon="close" variant="ghost" size="sm" onPress={() => { onClose(); onCloseLead(); }} />
        <Button label={t("lead.next.skip")} variant="ghost" size="sm" onPress={onClose} />
      </RowView>
    </Sheet>
  );
}

/** Estimate visit: date, start, length, tech, note. No "tomorrow 10:00" by default — the person picks. */
export function BookSheet({ l, visible, onClose, answer, unsure, hidden }: { l: Lead; visible: boolean; onClose: () => void; /** #4841: «Тот же клиент» / «Новый клиент», asked before the form */ answer?: LeadClientAnswer; /** another client came while the form was open: the question (null — none); closed, the form stands as it was filled in */ unsure?: () => Promise<LeadMatchResult> | null; /** the question stands instead of the form */ hidden?: boolean }) {
  // the visit form (docs/specs/03 §7.1): date → person with the day's load → free slots → length → note
  const store = useStore();
  const { db } = store;
  const { t, day, time } = useI18n();
  const toast = useToast();
  const q = useQ();
  const techs = db.members.filter((m) => m.roles.includes("tech") && !m.pending);
  const initialTech = l.assigneeId && techs.some((m) => m.id === l.assigneeId) ? l.assigneeId : null;
  // whose the visit will be
  const chosen = l.customerId || store.role === "tech" ? undefined : clientOfAnswer(db, l, answer);
  return (
    <VisitFormSheet
      visible={visible}
      hidden={hidden}
      note={chosen ? <View testID="lead-chosen-client"><T v="body">{t("leadMatch.client", { name: chosen.name })}</T></View> : null}
      onClose={onClose}
      title={t("lead.next.book")}
      saveLabel={t("lead.next.book")}
      init={{ durationMin: scheduleSettingsOf(db.company).inspectionMin, techId: initialTech, propertyId: l.propertyId }}
      onSave={(v) => {
        const visitId = uid();
        const book = (a?: LeadClientAnswer) => {
          const to = l.customerId || store.role === "tech" ? undefined : clientOfAnswer(db, l, a);
          const undo = store.bookLead(l.id, { ...v, visitId }, a);
          // «не обслуживаем» set while the form was open: nothing is booked
          if (undo === NO_UNDO && a && "link" in a) return toast.show(t("leadMatch.refused")), null;
          const saved = t("lead.book.saved", { date: day(v.start), time: time(v.start) });
          toast.show(q(to ? `${saved} · ${t("lead.linkedToast", { name: to.name })}` : saved), undo);
          return visitId;
        };
        const asked = unsure?.();
        if (!asked) return book(answer);
        // closed, or linked meanwhile: the form comes back with its date and tech; «не обслуживаем» linked — it goes, nothing is booked
        return asked.then((r) => (r.go ? book(r.answer) : r.said ? null : "keep"));
      }}
    />
  );
}

/** "Call me in 3 months": hidden until the date, the funnel stage stays (Р10). */
export function SnoozeSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t, day } = useI18n();
  const toast = useToast();
  const q = useQ();
  const [months, setMonths] = useState<string>("3");
  const [reason, setReason] = useState("");
  const until = snoozeUntil(Number(months));
  const save = () => {
    toast.show(q(t("lead.snooze.saved", { date: day(until) })), store.snoozeLead(l.id, until, reason));
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.snooze.title")} dirty={reason.trim().length > 0} onSave={save}>
      <ChoiceChips value={months} onChange={setMonths} items={SNOOZE_MONTHS.map((m) => ({ key: String(m), label: t("lead.snooze.months", { n: m }) }))} />
      <T v="caption" tone="mut">{t("lead.snoozedUntil", { date: day(until) })}</T>
      <Labeled label={t("lead.snooze.reason")}>
        <TextField type="note" value={reason} onChangeText={setReason} placeholder={t("lead.snooze.reasonPh")} />
      </Labeled>
      <Button label={t("lead.snooze.title")} icon="clock" full onPress={save} />
    </Sheet>
  );
}

/** Tapping the status chip: where the lead is in the funnel and the rare status actions. */
export function StatusSheet({
  l, visible, onClose, onMakeClient, onCloseLead, onSnooze,
}: { l: Lead; visible: boolean; onClose: () => void; onMakeClient?: () => void; onCloseLead: () => void; onSnooze: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const q = useQ();
  // #4841: a hidden «prospect» client is this lead itself — nothing to open
  const own = store.db.customers.find((c) => c.id === l.customerId);
  const isHiddenClient = !!own && !!leadOfProspect(store.db, own);
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.status.title")}>
      {isOpenLead(l) || l.status === "won" ? (
        <Steps labels={LEAD_FUNNEL.map((s) => t(leadStatusView[s].label))} current={LEAD_FUNNEL.indexOf(l.status)} />
      ) : null}
      <T v="caption" tone="mut">{t("lead.status.auto")}</T>
      {isOpenLead(l) ? (
        // DS §7.5: the rare status actions are rows of the sheet's menu (rule 12), not a column of buttons
        <View testID="lead-status-actions">
          {onMakeClient ? <ListRow title={t("lead.makeClient")} left={<Icon name="check" />} onPress={() => { onClose(); onMakeClient(); }} /> : null}
          {isSnoozed(l) ? (
            <ListRow title={t("lead.unsnooze")} left={<Icon name="refresh" />} chevron={false} onPress={() => { toast.show(q(t("lead.unsnoozed")), store.unsnoozeLead(l.id)); onClose(); }} />
          ) : (
            <ListRow title={t("lead.snooze.title")} left={<Icon name="clock" />} onPress={() => { onClose(); onSnooze(); }} />
          )}
          {/* the dangerous one — last, a red word (DS §7.5), as iOS Contacts' red row */}
          <ActionRow testID="lead-status-close" label={t("lead.closeTitle")} tone="bad" onPress={() => { onClose(); onCloseLead(); }} />
        </View>
      ) : isClosedLead(l) ? (
        <Button label={t("lead.reopen")} icon="refresh" full onPress={() => { toast.show(q(t("lead.reopened", { name: l.name })), store.reopenLead(l.id)); onClose(); }} />
      ) : l.customerId && !isHiddenClient ? (
        <Button label={t("lead.openClient")} icon="user" variant="secondary" full onPress={() => { onClose(); router.push(`/client/${l.customerId}`); }} />
      ) : null}
    </Sheet>
  );
}

/** 14 days of silence after the reminder: the app asks, it never closes the lead by itself (Р1). */
export function LostOrWaitSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const q = useQ();
  const wait = leadSettingsOf(store.db.company).waitMoreDays;
  return (
    <Sheet visible={visible} onClose={onClose} title={t("lead.low.title")}>
      <T v="body" tone="mut">{t("lead.low.hint")}</T>
      <Button
        label={t("lead.low.lost")}
        icon="close"
        variant="secondary"
        full
        onPress={() => { toast.show(q(t("lead.closed", { name: l.name })), store.closeLead(l.id, "lost", "no_response")); onClose(); }}
      />
      <Button label={t("lead.low.wait", { n: wait })} icon="clock" full onPress={() => { toast.show(q(t("lead.low.waiting", { n: wait })), store.waitMore(l.id, wait)); onClose(); }} />
    </Sheet>
  );
}

const INTEREST_KEYS: Record<LeadInterest, DictKey> = { hot: "lead.interest.hot", warm: "lead.interest.warm", cold: "lead.interest.cold" };

/** Owner's gut feeling after the talk (Р9): one tap, tap again to clear. */
export function InterestPicker({ l }: { l: Lead }) {
  const store = useStore();
  const { t } = useI18n();
  return (
    // #3576 (DS §20/А2, «Одна ДС» №4): one value of four — the menu at the field, «Не отмечен» first as its own group (§9б.2 `top`); words without colour (not a status)
    <SelectField<string>
      testID="lead-interest"
      label={t("lead.interest")}
      value={l.interest ?? "none"}
      onChange={(k) => store.setLeadInterest(l.id, k === "none" ? undefined : (k as LeadInterest))}
      items={[{ key: "none", label: t("lead.interest.none"), top: true }, ...LEAD_INTERESTS.map((k) => ({ key: k, label: t(INTEREST_KEYS[k]) }))]}
    />
  );
}

const MISSING_KEYS: Record<MissingItem, DictKey> = {
  phone: "lead.missing.phone", email: "lead.missing.email", address: "lead.missing.address", zip: "lead.missing.zip", request: "lead.missing.request",
};
/** What the lead still needs for an estimate (Р8) — each item opens the sheet that fills it. */
/** `item` — what was pressed: «＋ Email» opens the people sheet on a new email, not on the phone (#4369) */
export function MissingBlock({ l, onAdd }: { l: Lead; onAdd: (what: "contact" | "address" | "request", item: MissingItem) => void }) {
  const { t } = useI18n();
  const missing = missingForEstimate(l);
  if (!missing.length || !isOpenLead(l)) return null;
  const sheetOf = (m: MissingItem) => (m === "phone" || m === "email" ? "contact" : m === "request" ? "request" : "address");
  return (
    <View style={{ gap: space[2] }}>
      <SectionTitle title={t("lead.missing.title")} />
      {/* DS §7.5, §9 А14а: each missing item is an action row «＋ …» (iOS Contacts «add phone») that opens its sheet (#5105: the one way to add on a card) */}
      <ListGroup testID="lead-missing">
        {missing.map((m) => (
          <View key={m} testID={`lead-missing-${m}`}>
            <ActionRow label={t(MISSING_KEYS[m])} icon="plus" tone="acc" inGroup onPress={() => onAdd(sheetOf(m), m)} />
          </View>
        ))}
      </ListGroup>
    </View>
  );
}
