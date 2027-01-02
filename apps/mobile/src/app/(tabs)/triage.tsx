import { joinAddress } from "@/features/addressLine";
import { useRef, useState, type ComponentProps, type ComponentRef } from "react";
import { useClientResave } from "@/features/client/ClientResave";
import { useTrashResend } from "@/features/TrashResend";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Linking } from "react-native";
import { useStore, visitContext } from "@/data/store";
import { useI18n } from "@/i18n";
import { attentionHref, buildAttention, pinFirst, type AttentionItem } from "@/features/attention";
import { canOpen } from "@/nav/roles";
import { AttentionRows, useAttentionVerbs } from "@/features/AttentionCards";
import { remindHref } from "@/features/attentionRemind";
import { ExpenseRejected } from "@/features/ExpenseRejected";
import { useRejectedEstimateChoice } from "@/features/RejectedEstimateChoice";
import { subjectOf, withoutName } from "@/features/attentionPeople";
import { telHref } from "@/features/contactLinks";
import { AssignSheet, ReplySheet, useTick } from "@/features/sheets";
import { Button, StatusChip } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Menu, useToast } from "@/ui/overlays";
import { Card, CardList, Divider, Empty, ListRow, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { View } from "react-native";
import { SNOOZE_DAYS, canSnoozeTo, snoozeDay, snoozeUntil } from "@/features/attentionSnooze";
import { PickDaySheet } from "@/features/PickDaySheet";
import type { DayKey } from "@/features/zone";
import { waitParams } from "@/features/shortTime";
import { useHelp } from "@/features/help/useHelp";

/** Dispatcher home: one item at a time, most urgent first; resolve with one tap or snooze. */
export default function Triage() {
  useTick();
  const { t, monthDay, moneyWhole, dayOf, day } = useI18n();
  const help = useHelp("triage");
  const { db, role, rejectedOps, dismissRejected, online, reviewVisitMissed, mode, snoozeAttention } = useStore();
  const toast = useToast();
  const rejChoice = useRejectedEstimateChoice();
  const { verb } = useAttentionVerbs();
  const [reply, setReply] = useState<string | null>(null);
  const [assign, setAssign] = useState<string | null>(null);
  // #5505: the reason whose card on the Home was pressed stands on top, with its own buttons
  const { id: asked } = useLocalSearchParams<{ id?: string }>();
  const all = pinFirst(buildAttention(db, role, undefined, { rejected: rejectedOps, mode }), asked);
  const cur = all[0];
  // #4601 C: the top card is a refused client edit — what the other phone changed and «Сохранить мои» (a hook: worked out once here)
  const curRej = cur?.kind === "rejected" ? rejectedOps.find((x) => x.id === cur.refId) : undefined;
  // its one step when nothing else leads the card (no estimate choice): yellow here (crm-review)
  const resave = useClientResave(curRej, !!curRej && !rejChoice.can(curRej));
  const resend = useTrashResend(curRej, !!curRej && !rejChoice.can(curRej));
  // the top card also shows how to reach the client and how many other reasons this client has (spec 06, PR7)
  const curSubject = cur ? subjectOf(db, cur) : {};
  const curC = curSubject.customerId ? db.customers.find((c) => c.id === curSubject.customerId) : undefined;
  const curL = curSubject.leadId ? db.leads.find((l) => l.id === curSubject.leadId) : undefined;
  const curProp = curC ? db.properties.find((x) => x.customerId === curC.id) : undefined;
  const curWho = cur && (curC || curL) ? { phone: curC?.phone ?? curL?.phone, addr: curProp ? joinAddress(curProp.address, curProp.city) : curL?.address } : undefined;
  const curMore = cur ? all.filter((x) => x !== cur && JSON.stringify(subjectOf(db, x)) === JSON.stringify(curSubject) && (curSubject.customerId || curSubject.leadId)).length : 0;

  // #2097: «Позже» — put the reason off until a day, for the whole company (the server keeps it; back by itself that day)
  const laterRef = useRef<ComponentRef<typeof View>>(null);
  const [laterAt, setLaterAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // #2123: «Выбрать дату…» — a day of one's own in a sheet (DateField, DS А7); only a day after the company's today
  const [pickFor, setPickFor] = useState<AttentionItem | null>(null);
  const later = (it: AttentionItem, day: DayKey) => {
    if (!canSnoozeTo(day)) return;
    const undo = snoozeAttention(it.id, snoozeUntil(day));
    toast.show(online ? t("triage.laterSaved", { date: dayOf(day) }) : t("offline.queued"), undo);
  };
  const actions = (it: AttentionItem) => {
    switch (it.kind) {
      case "lead":
        return <Button label={t("inbox.reply")} icon="reply" onPress={() => setReply(it.refId)} />;
      case "leadIdle":
        return <Button label={t("lead.open")} icon="chevronRight" onPress={() => router.push(`/lead/${it.refId}`)} />;
      case "leadOrphan":
        return <Button label={t("fr7.handOver")} icon="user" onPress={() => router.push(attentionHref(it))} />;
      case "taskOrphan":
      // #3867: a credit note waits — open it, where «Вернуть или зачесть» is
      case "creditNote":
        return <Button label={t("lead.open")} icon="chevronRight" onPress={() => router.push(attentionHref(it))} />;
      // #2048: the job done with money not invoiced — open the job, where its «Выставить остаток» is
      case "jobNotInvoiced":
        return <Button label={t("att.notInvoicedOpen")} icon="invoice" onPress={() => router.push(attentionHref(it))} />;
      case "schedule":
        return <Button label={t("sch.title")} icon="calendar" onPress={() => router.push(`/job/schedule?jobId=${it.refId}`)} />;
      // #2066 «Клиента не было дома»: plan the visit again (a job — its planning; an inspection — its lead)
      // #5505 «Понятно» (a replaced price) puts the card away for good; the price opens by the row «›» above
      case "visitNoShow":
      case "priceRecalc": {
        const v = verb(it);
        const seen = it.kind === "priceRecalc";
        return v ? <Button testID={seen ? "triage-ack" : undefined} label={v.label} icon={seen ? "check" : "calendar"} onPress={v.onPress} /> : null;
      }
      case "unassigned":
        return <Button label={t("triage.assign")} icon="userCheck" onPress={() => setAssign(it.refId)} />;
      // a money change the server refused (docs/specs/23 §3): open the record it was about
      // and «Понятно» takes it away (docs/specs/23 §3; the toast's «Отменить» puts it back, rule 5)
      case "rejected": {
        // worked out once (#2826): the main step and «Открыть» cannot disagree — two yellow buttons, or none
        const rej = rejectedOps.find((x) => x.id === it.refId);
        const choose = !!rej && rejChoice.can(rej);
        // #2674 Б3: the edits are kept on this card — «Понятно» would throw them away without a word: it says «Сбросить»
        // #4601 C (crm-review): a client's edit is kept on the card too — «Сбросить правки», not «Понятно»
        const kept = !!rej?.estimateEdit || !!rej?.clientEdit || !!rej?.again;
        const dismiss: ComponentProps<typeof Button> = {
          label: t(kept ? "est.rej.choice.reset" : "sync.rejected.ok"),
          icon: kept ? "trash" : "check",
          variant: "secondary",
          onPress: () => toast.show(t(kept ? "est.rej.choice.resetDone" : "sync.rejected.dismissed"), dismissRejected(it.refId)),
        };
        // #5432: two buttons — one row, never one under another
        if (it.id === cur?.id && resend) return <View style={{ width: "100%" }}><ButtonPair keepRow fill main={resend} second={dismiss} /></View>;
        return (
          <>
            {/* #2715 Ж5: the main step is what to do with the edits (the estimate it opens is signed and has none of them) */}
            {rej && choose ? <Button testID={`rejected-choose-${rej.id}`} label={rejChoice.label(rej)} onPress={() => void rejChoice.choose(rej)} /> : null}
            {/* #4601 C: «Сохранить мои» — the card's step when no estimate choice leads it (one yellow, DS §3.1 п.4) */}
            {it.id === cur?.id ? resave.button : null}
            {/* #3064/#3065 (DS §7.5, no column of buttons): «Открыть» is the row «›» above (rejectedOpenRow), not a third button */}
            {/* #5505: two versions — the choice has both ways out, here only it and «Позже» (one row) */}
            {rej && rejChoice.two(rej) ? null : <Button {...dismiss} variant="secondary" />}
          </>
        );
      }
      // «Не сделано» on a finished visit (docs/specs/08 §8): open it, or «Просмотрено» with «Отменить» 5 s
      case "visitMissed":
        return (
          <>
            <ButtonPair
              equal
              main={{ label: t("lead.open"), icon: "chevronRight", onPress: () => router.push(attentionHref(it) as Href) }}
              second={{ label: t("chk2b.reviewed"), icon: "check", variant: "secondary", onPress: () => toast.show(online ? t("chk2b.reviewedToast") : t("offline.queued"), reviewVisitMissed(it.refId)) }}
            />
          </>
        );
      // #4989 п.3 (code review): «депозит не оплачен — свяжитесь» — the same call as its row (one action — one place, rule 34)
      case "late":
      case "deposit": {
        const v = it.kind === "late" ? db.visits.find((x) => x.id === it.refId) : undefined;
        const e = it.kind === "deposit" ? db.estimates.find((x) => x.id === it.refId) : undefined;
        const href = telHref(v ? visitContext(db, v).customer?.phone : e ? db.customers.find((x) => x.id === e.customerId)?.phone : undefined);
        // #5126: «Мастер опаздывает» names the crew member, the call goes to the client — the button says so
        return href ? <Button label={t(v ? "tr5126.callClient" : "visit.call")} icon="phone" onPress={() => Linking.openURL(href)} /> : null;
      }
      // #5126: «Напомнить» opens the send window of the record (nothing is said «sent» until it is); nothing to send — «Открыть»
      default: {
        const remind = remindHref(db, role, it);
        const href = remind ?? attentionHref(it);
        if (!remind && !canOpen(role, href)) return null;
        return <Button testID={remind ? "triage-remind" : "triage-open"} label={t(remind ? "triage.remind" : "lead.open")} icon={remind ? "bell" : "chevronRight"} onPress={() => router.push(href as Href)} />;
      }
    }
  };

  return (
    <Screen title={t("triage.title")} help={help} hintKey="triage" fab="home" home>
      {rejChoice.dialog}
      {!cur ? (
        <Empty icon="check" title={t("triage.done")} hint={t("triage.doneHint")} />
      ) : (
        <Card status={cur.status}>
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="caption" tone="mut" tabular>
              {t("triage.of", { i: 1, n: all.length })}
            </T>
            <StatusChip status={cur.status} label={t(cur.chip, waitParams(cur.params, t, monthDay, moneyWhole))} />
          </RowView>
          {/* a reason with no client or lead (a refused money change): its own words as the title */}
          <View testID={`triage-top-${cur.id}`}>
            <T v="title">{cur.name || t(cur.label, waitParams(cur.params, t, monthDay, moneyWhole))}</T>
          </View>
          <T v="body" tone="mut">
            {cur.name ? withoutName(t(cur.label, waitParams(cur.params, t, monthDay, moneyWhole)), cur.name) : cur.kind === "rejected" ? `${t(resave.button ? "client.rej.changedMeanwhileWhyResave" : (cur.hint ?? "sync.rejected.hint"))}${cur.hintUntil != null ? ` ${t("est.rej.choice.keepUntil", { date: day(new Date(cur.hintUntil).toISOString()) })}` : ""}` : ""}
          </T>
          {cur.kind === "priceRecalc" ? (
            <T v="body" tone="mut">
              {t(cur.params.who ? "price.recalc.whyWho" : "price.recalc.why", cur.params)}
            </T>
          ) : null}
          {curWho ? (
            <T v="body" tone="mut">
              {[curWho.phone, curWho.addr, curMore ? t("card.moreReasons", { n: curMore }) : ""].filter(Boolean).join(" · ")}
            </T>
          ) : null}
          {cur.amountCents ? (
            <T v="heading" tabular>
              {/* #3574 (rule 31, DS §4.5): whole dollars on the overview; a refused change says both exact sums in its words */}
              {moneyWhole(cur.amountCents)}
            </T>
          ) : null}
          {cur.kind === "rejected" ? resave.info : null}
          <ExpenseRejected r={curRej} />
          {/* #3064/#3065 (DS §7.5): a refused change opens its record by a row «›», the buttons keep one main + «Сбросить» */}
          {cur.kind === "rejected" && canOpen(role, attentionHref(cur)) ? (
            <View testID={`rejected-open-${cur.refId}`}>
              <ListRow title={t("sync.rejected.open")} onPress={() => router.push(attentionHref(cur) as Href)} />
            </View>
          ) : null}
          {cur.kind === "priceRecalc" ? (
            <View testID="triage-price-open">
              <ListRow title={t("att5505.openPrice")} onPress={() => router.push(attentionHref(cur) as Href)} />
            </View>
          ) : null}
          <RowView style={{ flexWrap: "wrap" }}>
            {actions(cur)}
            <View ref={laterRef} collapsable={false} testID="triage-later">
              <Button
                label={t("triage.later")}
                variant="secondary"
                onPress={() => laterRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setLaterAt({ x, y, w, h }))}
              />
            </View>
          </RowView>
        </Card>
      )}
      {all.length > 1 ? (
        <>
          <SectionTitle title={t("rw3519.more", { n: all.length - 1 })} />
          {/* the rest of the queue: one reason per card, each opens its record (spec 06: the triage queue stays «one at a time») */}
          <AttentionRows items={all.slice(1)} />
        </>
      ) : null}
      <Menu
        visible={!!laterAt && !!cur}
        anchor={laterAt}
        title={t("triage.laterTitle")}
        items={[
          ...SNOOZE_DAYS.map((x) => ({ key: x.key as string, label: t(`triage.later.${x.key}`, { date: dayOf(snoozeDay(x.days)) }), testID: `triage-later-${x.key}` })),
          { key: "pick", label: t("triage.later.pick"), testID: "triage-later-pick" },
        ]}
        onSelect={(k) => {
          setLaterAt(null);
          if (!cur) return;
          if (k === "pick") {
            setPickFor(cur);
            return;
          }
          later(cur, snoozeDay(SNOOZE_DAYS.find((x) => x.key === k)!.days));
        }}
        onClose={() => setLaterAt(null)}
      />
      <PickDaySheet
        open={!!pickFor}
        onClose={() => setPickFor(null)}
        onPick={(day) => {
          if (pickFor) later(pickFor, day);
          setPickFor(null);
        }}
      />
      <ReplySheet leadId={reply} onClose={() => setReply(null)} />
      <AssignSheet visitId={assign} onClose={() => setAssign(null)} />
    </Screen>
  );
}
