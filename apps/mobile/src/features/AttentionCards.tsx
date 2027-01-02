/**
 * «Требует внимания»: «people» rows 56 for the Overviews (DS §12.11, template OverviewScreen) and one-reason cards for
 * the «Triage» queue (docs/specs/06-list-cards.md). Also the shared parts of the two Overviews — the header icons, «＋», the
 * greeting and «В пути» (today.tsx — the office's «Главная», visits.tsx — the tech's «Мой день»). Reasons come from attention.ts (shared, read only); grouping — attentionPeople.
 * Verbs only for reasons that have an existing action (reply, assign, call, schedule); every row opens its own record.
 */
import { useState } from "react";
import { Linking, View } from "react-native";
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { useSyncSay } from "@/data/useSyncSay";
import { visitContext } from "@/data/selectors";
import { canRetry } from "@/data/photoUpload";
import { useI18n } from "@/i18n";
import { attentionHref, type AttentionItem } from "./attention";
import { ACKED_UNTIL } from "./attentionSnooze";
import { attentionPeople, subjectOf } from "./attentionPeople";
import { AssignSheet, ReplySheet } from "./sheets";
import { cleanPhone, telHref } from "./contactLinks";
import { enRouteSms, lateSms } from "./jobHistory";
import { useConsentQuestion } from "./LocationParts";
import { smsWithBody } from "./sms";
import { formatDayKey, minuteIn } from "./zone";
import { greetingFor } from "./greeting";
import { headDay, todayKey } from "./calendar";
import { useFabItems } from "@/nav/Fab";
import { useSearchIcon } from "@/nav/HeaderIcons";
import { unreadCount } from "@/nav/notices";
import type { Visit } from "@/data/types";
import { useDevice } from "@/theme/ThemeProvider";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { haptics } from "@/ui/haptics";
import { useToast } from "@/ui/overlays";
import type { IconKey } from "@/ui/primitives";
import type { CreateAction, IconAction } from "@/ui/templates/types";
import { waitParams } from "./shortTime";
import { colleagueOpen, pendingOpen } from "./comms/openAsk";
import { useOpenContact, useOpenDoc } from "./comms/useOpenContact";
import { pendingDocOpen } from "./comms/docAsk";

const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

export function useAttentionVerbs() {
  const { db, online, reviewVisitMissed, retryPhoto, undoTogether, snoozeAttention } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [reply, setReply] = useState<string | null>(null);
  const [assign, setAssign] = useState<string | null>(null);
  const contact = useOpenContact();
  const doc = useOpenDoc();
  const docAskedOf = (it: AttentionItem) => pendingDocOpen(db, it.id.startsWith("inv-") ? "invoice" : "estimate", it.refId, db.me);
  const askedOf = (it: AttentionItem) => {
    const l = db.leads.find((x) => x.id === it.refId);
    return l ? pendingOpen(db, l, db.me) ?? colleagueOpen(db, l, db.me) : undefined;
  };
  /** the verb of a reason, only where an action already exists; otherwise the row itself opens the record */
  const verb = (it: AttentionItem): { label: string; onPress: () => void } | undefined => {
    switch (it.kind) {
      case "lead":
        return { label: t("inbox.reply"), onPress: () => setReply(it.refId) };
      case "leadAsk": {
        // #5646: my own opening is confirmed here; a colleague's is theirs — I may only write myself
        const o = askedOf(it);
        if (!o || o.memberId !== db.me) return { label: t("inbox.reply"), onPress: () => setReply(it.refId) };
        if (o.channel !== "call") return { label: t(o.channel === "marketplace" ? "c5646.answeredIn" : "c5646.sent"), onPress: () => contact.confirm(o) };
        // «Да, поговорили» — then «Что дальше?» on the lead, as the window of a call does
        return { label: t("lead.call.yes"), onPress: () => { contact.confirm(o, "answered"); router.push(`/lead/${it.refId}?next=1`); } };
      }
      case "docAsk": {
        // #5646 §7: «Уже отправил» / «Да, поговорили» writes the reminder with the opening's time
        const o = docAskedOf(it);
        return o ? { label: t(o.channel === "call" ? "lead.call.yes" : "c5646.sent"), onPress: () => doc.confirm(o) } : undefined;
      }
      case "unassigned":
        return { label: t("triage.assign"), onPress: () => setAssign(it.refId) };
      case "schedule":
        return { label: t("sch.title"), onPress: () => router.push(`/job/schedule?jobId=${it.refId}`) };
      // #2066 «Клиента не было дома»: plan it again (a job — its planning; an inspection — its lead)
      case "visitNoShow":
        return { label: t("sch.title"), onPress: () => router.push(attentionHref(it)) };
      case "late": {
        const v = db.visits.find((x) => x.id === it.refId);
        const phone = v ? visitContext(db, v).customer?.phone?.replace(/[^\d+]/g, "") : undefined;
        return phone ? { label: t("tr5126.callClient"), onPress: () => void Linking.openURL(`tel:${phone}`).catch(() => undefined) } : undefined;
      }
      // #5505 «Понятно»: the replaced price is seen — the card goes for good; «Вернуть» 5 s
      case "priceRecalc":
        return { label: t("sync.rejected.ok"), onPress: () => toast.show(online ? t("att5505.recalcSeen") : t("offline.queued"), snoozeAttention(it.id, ACKED_UNTIL)) };
      // #4989 п.3: «депозит не оплачен — свяжитесь» — a call to the estimate's client (no phone — the row opens the estimate)
      case "deposit": {
        const e = db.estimates.find((x) => x.id === it.refId);
        const phone = e ? db.customers.find((x) => x.id === e.customerId)?.phone?.replace(/[^\d+]/g, "") : undefined;
        return phone ? { label: t("visit.call"), onPress: () => void Linking.openURL(`tel:${phone}`).catch(() => undefined) } : undefined;
      }
      // «Просмотрено» (docs/specs/08 §8): the card goes, the items stay «not done» in the visit's history; «Отменить» 5 s
      case "visitMissed":
        return { label: t("chk2b.reviewed"), onPress: () => toast.show(online ? t("chk2b.reviewedToast") : t("offline.queued"), reviewVisitMissed(it.refId)) };
      // #1431: the photos of the visit whose file is still on this phone are sent again (another phone's — nothing to send)
      case "photoFailed": {
        const ps = db.visits.find((x) => x.id === it.refId)?.photos.filter(canRetry) ?? [];
        return ps.length
          ? { label: t("photoUp.retry"), onPress: () => toast.show(online ? t("photoUp.retried") : t("offline.queued"), undoTogether(ps.map((p) => retryPhoto(it.refId, p.id)))) }
          : undefined;
      }
      default:
        return undefined;
    }
  };
  const sheets = (
    <>
      <ReplySheet leadId={reply} onClose={() => setReply(null)} />
      <AssignSheet visitId={assign} onClose={() => setAssign(null)} />
    </>
  );
  return { verb, sheets, askedOf, docAskedOf, confirm: contact.confirm, reply: setReply };
}

/** the icon of a reason's verb on a 56 row (П6: an icon with its words for VoiceOver, the words also in the row's line) */
const VERB_ICON: Partial<Record<AttentionItem["kind"], IconKey>> = {
  lead: "reply",
  leadAsk: "check",
  docAsk: "check",
  unassigned: "userCheck",
  schedule: "calendar",
  visitNoShow: "calendar",
  late: "phone",
  deposit: "phone",
  visitMissed: "check",
  photoFailed: "refresh",
  priceRecalc: "check",
};

/** one person of «Требует действия» as it stands on the Overview: who, the worst reason, the debt; the verb */
export interface AttentionLine {
  key: string;
  /** the worst reason's kind (#4894: the Home's «Сейчас» takes the urgent ones first) */
  kind: AttentionItem["kind"];
  /** the worst reason's record (a late visit: the visit) — #4894: my own late visit is not the office's urgent card */
  refId: string;
  name: string;
  /** the worst reason in words (icon + word: the row's StatusPill) */
  reason: string;
  status: AttentionItem["status"];
  chip: string;
  debt?: string;
  lead: boolean;
  verb?: { label: string; onPress: () => void };
  open: () => void;
}

/**
 * «Требует действия» of the Overview (template OverviewScreen, BUILD-SPEC §2.1; LAYOUT-RULES §3): one 56 row per person — the
 * initials, the name, the worst reason, on the right the debt or the reason's StatusPill and its verb as an icon. The template
 * shows three; `lines` also gives the NowCard its step when the day has no visits («Ответить Kevin»).
 */
export function useAttentionNow(items: AttentionItem[]) {
  const { db, role } = useStore();
  const { t, monthDay, day, moneyWhole } = useI18n();
  const { verb, sheets } = useAttentionVerbs();
  const office = role !== "tech";
  const lines: AttentionLine[] = attentionPeople(db, items).map((p) => {
    const c = p.customerId ? db.customers.find((x) => x.id === p.customerId) : undefined;
    const l = p.leadId ? db.leads.find((x) => x.id === p.leadId) : undefined;
    const worst = p.items[0]!;
    const name = c?.name ?? l?.name ?? (worst.name || t(worst.label, waitParams(worst.params, t, monthDay, moneyWhole)));
    const more = p.items.length > 1 ? ` · ${t("card.reasons", { n: p.items.length })}` : "";
    return {
      key: p.key,
      kind: worst.kind,
      refId: worst.refId,
      name,
      // the chip's short words («Ждёт ответа 22 мин»), not the sentence that names the person again (П7)
      reason: `${t(worst.chip, waitParams(worst.params, t, monthDay, moneyWhole))}${more}`,
      status: worst.status,
      chip: t(worst.chip, waitParams(worst.params, t, monthDay, moneyWhole)),
      debt: office && p.debtCents > 0 ? moneyWhole(p.debtCents) : undefined,
      lead: !!l,
      verb: verb(worst),
      open: () => router.push(c ? `/client/${c.id}` : l ? `/lead/${l.id}` : attentionHref(worst)),
    };
  });
  const iconOf = (k: string) => VERB_ICON[attentionPeople(db, items).find((p) => p.key === k)?.items[0]?.kind ?? "overdue"];
  const rows = lines.map((x, i) => {
    const icon = iconOf(x.key);
    return (
      <GroupRow
        key={x.key}
        testID={`attention-now-${i}`}
        title={x.name}
        subtitle={x.reason}
        lead={{ initials: initials(x.name) }}
        // the reason is the line under the name (words, rule 2 — no colour alone); a pill beside it would say it twice (П7)
        // and leave the name four letters on 390
        value={x.debt}
        actions={x.verb && icon ? [{ icon, a11y: `${x.verb.label} ${x.name}`, onPress: x.verb.onPress, testID: `attention-now-${i}-verb` }] : []}
        onPress={x.open}
      />
    );
  });
  return { lines, rows, sheets };
}

/** «В пути» from the Overview — the same step as on the visit (BUILD-SPEC §2.6, #2352): the location question first, then
 *  the step (with «Отменить», rule 5) and the SMS to the client with the time; offline — the queue says so */
export function useEnRoute(v: Visit | undefined) {
  const store = useStore();
  const { t, time } = useI18n();
  const toast = useToast();
  const consent = useConsentQuestion(v);
  const go = () => {
    if (!v) return;
    consent.ask(() => {
      haptics.medium();
      toast.show(store.online ? t("proto.visit.enRouteDone") : t("offline.queued"), store.advanceVisit(v.id));
      const tel = cleanPhone(visitContext(store.db, v).customer?.phone);
      if (tel) Linking.openURL(smsWithBody(tel, enRouteSms(store.db, visitContext(store.db, v).customer?.id, time(v.start)))).catch(() => {});
    });
  };
  return { go, sheet: consent.sheet };
}

/** the header of an Overview (BUILD-SPEC §1 HeaderActions, Greeting): sync (no network or something waits too long — useSyncSay; the queue
 *  as its badge) · search · the bell (the office; unread as its badge); the profile is the Greeting's avatar on 390 (→ «Ещё»), on
 *  820/1280 it is at the bottom of the side menu; «＋» — the role's «Главная» set as a Menu at the button */
export function useHomeHeader() {
  const { db, role, online } = useStore();
  const { state: sync, queued } = useSyncSay();
  const { t, lang } = useI18n();
  const search = useSearchIcon();
  const { wide } = useDevice();
  const n = unreadCount(db, role);
  const icons: IconAction[] = [
    ...(sync
      ? [
          {
            icon: (online ? "cloudUp" : "wifiOff") as IconKey,
            a11y: online ? t("proto.home.sync", { n: queued }) : t("proto.home.offline", { n: queued }),
            onPress: () => router.push("/settings/profile"),
            testID: "home-sync",
            badge: queued ? { n: queued, tone: "warn" as const } : undefined,
          },
        ]
      : []),
    search,
    ...(role !== "tech" ? [{ icon: "bell" as IconKey, a11y: n ? t("nav.bellNew", { n }) : t("nav.bell"), onPress: () => router.push("/notifications"), testID: "home-bell", badge: n ? { n, dot: true } : undefined }] : []),
  ];
  const me = db.members.find((m) => m.id === db.me);
  const loc = lang === "en" ? "en-US" : lang === "es" ? "es-US" : "ru-RU";
  const greeting = {
    initials: initials(me?.name ?? "") || "·",
    text: useGreeting(),
    date: headDay(todayKey(), lang), // #2363 F27: «Пт, 20 ноября» — one date line with the Plan
    // the folded header's small title (design/gorix-ds/GORIX-DS.md §12.12 «Корень вкладки — Главная», кадр 3): «Сегодня, 20 нояб.»
    mini: t("hdr.today", { d: formatDayKey(todayKey(), { day: "numeric", month: "short" }, loc) }),
    // 820/1280: the profile is at the bottom of the side menu — the avatar there is not a second door
    onAvatar: wide ? undefined : () => router.push("/more"),
    avatarLabel: t("nav.profile"),
  };
  // the home set AND what the company's usable modules add (a module's quick action, docs/specs/33 П15.2) — as the old «＋» (Fab.tsx)
  const items = useFabItems({ set: "home" }).filter((x) => x.href);
  const create: CreateAction | undefined = items.length
    ? { a11y: t("nav.create"), items: items.map((x) => ({ key: x.id, label: t(x.label), icon: x.icon, testID: `fab-${x.id}` })) }
    : undefined;
  const onCreate = (key: string) => {
    const href = items.find((x) => x.id === key)?.href;
    if (href) router.push(href as Href);
  };
  return { icons, create, onCreate, greeting };
}

/** «через 10 мин» on the NowCard: only while the start is less than two hours away */
export function startsIn(start: string, now: number, t: (k: "proto.home.inMin" | "proto.home.inH", p: { n: number }) => string): string | undefined {
  const m = Math.round((Date.parse(start) - now) / 60_000);
  if (m <= 0 || m >= 120) return undefined;
  return m < 60 ? t("proto.home.inMin", { n: m }) : t("proto.home.inH", { n: Math.round(m / 60) });
}

/** «Доброе утро, Алекс»: the part of the company's day and the first name (Greeting, BUILD-SPEC §1) */
export function useGreeting() {
  const { db } = useStore();
  const { t } = useI18n();
  const me = db.members.find((m) => m.id === db.me);
  return greetingFor(me?.name ?? "", minuteIn(Date.now()), t);
}

/**
 * «Triage»: the rest of the queue — one reason per row, each its own frame (rule 12, #3519 В1; DS §5.5), every row opens its record.
 * The reason is the title (two lines) with the phone beside it, the person under it (when the reason does not name them already),
 * the sum and the reason's StatusPill the last line of every row (`statusBelow`: one look for all). The step that settles the reason
 * is a WORD (`verb`: «Ответить», «Назначить мастера», «Просмотрено»…; DS §5.5 «глагол решения — словом»), the contact ways are
 * icons: «Позвонить», and for «Мастер опаздывает» also an SMS to the client in the client's language. The wrapper keeps `list-card`
 * round the row AND its buttons (they are the row's neighbours, not its children).
 */
export function AttentionRows({ items }: { items: AttentionItem[] }) {
  const { db, role } = useStore();
  const { t, monthDay, day, moneyWhole } = useI18n();
  const { verb, sheets } = useAttentionVerbs();
  const office = role !== "tech";
  return (
    <>
      <ListGroup separate testID="triage-rest">
        {items.map((it) => {
          const s = subjectOf(db, it);
          const who = s.customerId ? db.customers.find((c) => c.id === s.customerId) : undefined;
          const lead = s.leadId ? db.leads.find((x) => x.id === s.leadId) : undefined;
          // a reason with no client or lead (a refused money change): its status word, not empty initials
          const name = who?.name ?? lead?.name ?? (it.name || t(it.chip, waitParams(it.params, t, monthDay, moneyWhole)));
          const label = t(it.label, waitParams(it.params, t, monthDay, moneyWhole));
          // «Мастер опаздывает»: its «verb» is a call — a contact way, so an icon with the visit's client, and an SMS beside it
          const visit = it.kind === "late" ? db.visits.find((x) => x.id === it.refId) : undefined;
          const client = visit ? visitContext(db, visit).customer : undefined;
          const phone = visit ? client?.phone : (who?.phone ?? lead?.phone);
          const tel = telHref(phone);
          const sms = visit && cleanPhone(phone) ? smsWithBody(cleanPhone(phone)!, lateSms(db, client?.id)) : "";
          // #4989 п.3: the deposit's «Позвонить» is the row's own phone (the estimate's client) — not a second button beside it (rule 34)
          const v = it.kind === "late" || it.kind === "deposit" ? undefined : verb(it);
          const actions: IconAction[] = [
            ...(tel ? [{ icon: "phone" as IconKey, a11y: `${t("visit.call")} ${client?.name ?? name}`, onPress: () => void Linking.openURL(tel).catch(() => undefined), testID: `triage-call-${it.id}` }] : []),
            ...(sms ? [{ icon: "sms" as IconKey, a11y: `${t("contact.sms")} ${client?.name ?? name}`, onPress: () => void Linking.openURL(sms).catch(() => undefined), testID: `triage-sms-${it.id}` }] : []),
          ];
          return (
            <View key={it.id} testID="list-card">
              <GroupRow
                title={label}
                titleNote={phone}
                // the reason mostly names the person already («Просрочен счёт · David Kim») — then the name is not said twice
                subtitle={label.includes(name) ? undefined : name}
                // #5505: a material is not a person — its icon, not «O·» of its name
                lead={it.kind === "priceRecalc" ? { icon: "box" } : { initials: initials(name) }}
                // a refused change is the person's own money: its amount for every role, as on top of «Разобрать» (review #263 №8);
                // an overview's sum — whole dollars (rule 31)
                value={(office || it.kind === "rejected") && it.amountCents ? moneyWhole(it.amountCents) : undefined}
                status={{ status: it.status, label: t(it.chip, waitParams(it.params, t, monthDay, moneyWhole)) }}
                statusBelow
                actions={actions}
                verb={v ? { label: v.label, onPress: v.onPress, a11y: `${v.label} ${name}`, testID: `triage-verb-${it.id}` } : undefined}
                // DS §5.5: a row that only opens its screen shows «›»; #5505: the price's row opens the price beside «Понятно»
                chevron={it.kind === "priceRecalc" || (!v && !actions.length)}
                wrap
                onPress={() => router.push(attentionHref(it))}
              />
            </View>
          );
        })}
      </ListGroup>
      {sheets}
    </>
  );
}
