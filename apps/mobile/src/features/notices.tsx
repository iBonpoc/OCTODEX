import { joinAddress } from "@/features/addressLine";
import { useEffect, useRef } from "react";
import { Linking, View } from "react-native";
import { router, usePathname, type Href } from "expo-router";
import { noticeHref } from "@/nav/notices";
import { useStore } from "@/data/store";
import type { Notice } from "@/data/types";
import { useI18n } from "@/i18n";
import { NOTICE_ICON, noticeText } from "./noticeText";
import { Button } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { SectionTitle } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { telHref } from "./contactLinks";
import { lateNotices, noticeTime } from "./lateNotice";
import { companyTz } from "./scheduleSettings";
import { cashOr, noticeCents, noticeForeign } from "./foreignDeal";

export function useNoticeText() {
  const { t, money, time } = useI18n();
  const { db } = useStore();
  const tz = companyTz(db.company);
  // #4986 PR-3: a notice about another person's deal of a salesman — its sum reads «—» (never the $0 it came with)
  return (n: Notice) => noticeText(n, { t, money: (c) => cashOr(noticeForeign(db, n), c, money), time: (iso) => noticeTime(n, iso, tz, time) });
}

/** Toast when a new notice arrives (client opened / approved an estimate). Office roles only. */
export function NoticeWatcher() {
  const { db, role } = useStore();
  const toast = useToast();
  const text = useNoticeText();
  const seen = useRef<Set<string> | null>(null);
  const path = usePathname();
  const onClientPage = path.startsWith("/p/") || path.startsWith("/f/"); // a homeowner's pages: no team toasts
  useEffect(() => {
    const ids = db.notices.map((n) => n.id);
    if (!seen.current) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = db.notices.filter((n) => !seen.current!.has(n.id) && !n.read);
    ids.forEach((id) => seen.current!.add(id));
    if (role !== "tech" && !onClientPage && fresh[0]) toast.show(text(fresh[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.notices]);
  return null;
}


/**
 * One notice as a row of its own frame (rule 12, #3519 В1; DS §5.5) — «Сегодня» and the bell's screen (/notifications) draw the
 * same row; the caller puts the rows in a `ListGroup separate`. As a reason of «Требует внимания» (review of #3566): the title says
 * what happened and to whom («Смета одобрена · James O'Connor»), then each fact its own line — the phone, the estimate and the day,
 * the address (the town never cut) — and the last line the sum (whole dollars, rule 31) and the StatusPill (its icon beside its word).
 * «Запланировать работу» settles it — a word (`verb`); «Позвонить» is a contact way — an icon. A late visit: «Alex Petrov → Sarah
 * Mitchell», «не выехал · начало 8:30 AM», «Опаздывает». The wrapper keeps `notice-card` round the row AND its buttons.
 */
export function useNoticeCard() {
  const { db } = useStore();
  const { t, day, moneyWhole, time } = useI18n();
  const tz = companyTz(db.company);
  const go = (n: Notice) => {
    const href = noticeHref(n);
    return href ? () => router.push(href as Href) : undefined;
  };
  const lateCard = (n: Notice) => {
    const at = n.lateAt ? noticeTime(n, n.lateAt, tz, time) : "";
    const how = n.late === "not_left" ? t("rw3519.notLeft", { time: at }) : at ? t("rw3519.enRoute", { time: at }) : t("rw3519.enRouteNoTime");
    return (
      <View key={n.id} testID="notice-card">
        <GroupRow
          title={t("rw3519.lateWho", { tech: n.tech ?? "", client: n.customer })}
          subtitle={how}
          lead={{ icon: NOTICE_ICON[n.kind] }}
          status={{ status: "warn", label: t("rw3519.late") }}
          statusBelow
          wrap
          // DS §5.5: a row that only opens its screen shows «›»
          chevron={!!noticeHref(n)}
          onPress={go(n)}
        />
      </View>
    );
  };
  // #3867 (spec 82 §15.7): a credit note's notice — what happened and to whom, its number and day, the sum, the status (icon + word)
  const creditCard = (n: Notice) => {
    const head = { "credit_note.created": "cn.head.created", "credit_note.applied": "cn.head.applied", "credit_note.refund_failed": "cn.head.refundFailed" } as const;
    const chip = { "credit_note.created": { status: "warn", label: t("cn.st.waiting") }, "credit_note.applied": { status: "ok", label: t("cn.st.applied") }, "credit_note.refund_failed": { status: "bad", label: t("cn.st.refundFailed") } } as const;
    const kind = n.kind as keyof typeof head;
    const name = n.customer || "—";
    return (
      <View key={n.id} testID="notice-card">
        <GroupRow
          title={t(head[kind], { name })}
          wrap
          lines={[{ text: [n.number, n.invoiceNumber, day(n.at)].filter(Boolean).join(" · ") }]}
          lead={{ icon: NOTICE_ICON[n.kind] }}
          value={noticeCents(db, n, n.totalCents) ? moneyWhole(n.totalCents!) : undefined}
          status={chip[kind]}
          statusBelow
          chevron={!!noticeHref(n)}
          onPress={go(n)}
        />
      </View>
    );
  };
  return (n: Notice) => {
    if (n.kind === "visit.late") return lateCard(n);
    if (n.kind === "credit_note.created" || n.kind === "credit_note.applied" || n.kind === "credit_note.refund_failed") return creditCard(n);
    const est = n.estimateId ? db.estimates.find((e) => e.id === n.estimateId) : undefined;
    const c = est ? db.customers.find((x) => x.id === est.customerId) : undefined;
    const prop = est ? db.properties.find((x) => x.id === est.propertyId) : undefined;
    const addr = joinAddress(prop?.address, prop?.city);
    const viewed = n.kind === "estimate.viewed";
    const clientSigned = n.kind === "estimate.client_signed";
    const paid = n.kind === "deposit.paid" || n.kind === "invoice.paid";
    const cents = n.kind === "estimate.approved" || clientSigned ? n.totalCents : paid ? (n.depositCents ?? n.totalCents) : undefined;
    const needsDate = n.kind === "estimate.approved" && !!n.jobId && !db.visits.some((v) => v.jobId === n.jobId);
    const name = n.customer || c?.name || "—";
    const tel = telHref(c?.phone);
    const head = { "estimate.approved": "rw3519.approved", "estimate.viewed": "rw3519.viewed", "estimate.client_signed": "rw3519.clientSigned", "deposit.paid": "rw3519.deposit", "invoice.paid": "rw3519.invoicePaid" } as const;
    return (
      <View key={n.id} testID="notice-card">
        <GroupRow
          title={t(head[n.kind], { name })}
          wrap
          lines={[
            ...(c?.phone ? [{ text: c.phone }] : []),
            ...([est?.number, est?.title, day(n.at)].some(Boolean) ? [{ text: [est?.number, est?.title, day(n.at)].filter(Boolean).join(" · ") }] : []),
            ...(addr ? [{ text: addr, address: true }] : []),
          ]}
          lead={{ icon: NOTICE_ICON[n.kind] }}
          value={noticeCents(db, n, cents) ? moneyWhole(cents!) : undefined}
          // read only: the notice tells what the client did, nothing to move by hand. #5332: the server raises «estimate.approved» only
          // after the signatures (app.execute_estimate) — the event is the fact of the signature
          status={clientSigned ? { status: "warn", label: t("est.awaitingCountersign") } : { status: viewed ? "info" : "ok", label: viewed ? t("notice.viewedChip") : paid ? t("money.paid") : t("c5332.signed") }}
          statusBelow
          actions={tel ? [{ icon: "phone", a11y: `${t("visit.call")} ${name}`, onPress: () => void Linking.openURL(tel).catch(() => undefined), testID: `notice-call-${n.id}` }] : []}
          verb={needsDate ? { label: t("sch.title"), a11y: `${t("sch.title")} ${name}`, onPress: () => router.push(`/job/schedule?jobId=${n.jobId}`), testID: `notice-schedule-${n.id}` } : undefined}
          chevron={!tel && !needsDate && !!noticeHref(n)}
          onPress={go(n)}
        />
      </View>
    );
  };
}

/** Unread notices on the office «Today» (spec 06, PR9): one row per event, each its own frame; «Pick a date» the word of the row. */
export function NoticesCard() {
  const { db, readNotices, role } = useStore();
  const { t } = useI18n();
  const card = useNoticeCard();
  // П3c: «running late» first — computed, not read by «Понятно», gone when the tech is on site (docs/specs/03)
  const late = lateNotices(db, role);
  const server = db.notices.filter((n) => !n.read).slice(0, 5);
  const unread = [...late, ...server];
  // amounts and client events are for the office only (spec 06 §7.6)
  if (role === "tech" || !unread.length) return null;
  return (
    <View>
      <SectionTitle title={`${t("notice.title")} · ${unread.length}`} right={server.length ? <Button label={t("common.gotIt")} variant="ghost" size="sm" onPress={readNotices} /> : undefined} />
      <ListGroup separate>{unread.map(card)}</ListGroup>
    </View>
  );
}
