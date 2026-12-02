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

export function useNoticeText() {
  const { t, money, time } = useI18n();
  const tz = companyTz(useStore().db.company);
  return (n: Notice) => noticeText(n, { t, money, time: (iso) => noticeTime(n, iso, tz, time) });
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
 * same row; the caller puts the rows in a `ListGroup separate`. The wrapper keeps `notice-card` round the row AND its quick
 * actions (they are the row's neighbours, not its children): «Запланировать работу» and «Позвонить» are icons named for VoiceOver.
 */
export function useNoticeCard() {
  const { db } = useStore();
  const { t, day, money } = useI18n();
  const text = useNoticeText();
  const go = (n: Notice) => {
    const href = noticeHref(n);
    return href ? () => router.push(href as Href) : undefined;
  };
  const lateCard = (n: Notice) => {
    const word = t(n.late === "en_route" ? "late.enRoute" : "late.notLeft");
    return (
      <View key={n.id} testID="notice-card">
        {/* the status word is the title, its icon on the right (rule 2: icon + word); the sentence — the tech, the client, the
            start — two lines under it */}
        <GroupRow title={word} subtitle={text(n)} lead={{ icon: NOTICE_ICON[n.kind] }} status={{ status: "warn", label: word, iconOnly: true }} wrap onPress={go(n)} />
      </View>
    );
  };
  return (n: Notice) => {
    if (n.kind === "visit.late") return lateCard(n);
    const est = n.estimateId ? db.estimates.find((e) => e.id === n.estimateId) : undefined;
    const c = est ? db.customers.find((x) => x.id === est.customerId) : undefined;
    const prop = est ? db.properties.find((x) => x.id === est.propertyId) : undefined;
    const addr = prop ? `${prop.address}, ${prop.city}` : undefined;
    const viewed = n.kind === "estimate.viewed";
    const clientSigned = n.kind === "estimate.client_signed";
    const paid = n.kind === "deposit.paid" || n.kind === "invoice.paid";
    const cents = n.kind === "estimate.approved" || clientSigned ? n.totalCents : paid ? (n.depositCents ?? n.totalCents) : undefined;
    const needsDate = n.kind === "estimate.approved" && !!n.jobId && !db.visits.some((v) => v.jobId === n.jobId);
    const name = n.customer || c?.name || "—";
    const tel = telHref(c?.phone);
    const what = cents && n.kind === "deposit.paid" ? t("card.val.deposit") : undefined;
    return (
      <View key={n.id} testID="notice-card">
        <GroupRow
          // #3017 (as clients and leads): the phone beside the name; line 2 (two lines) — which estimate, when, where; line 3 — the
          // sum and the StatusPill; the right side keeps only the icons
          title={name}
          titleNote={c?.phone}
          subtitle={[est?.number, est?.title, what, day(n.at), addr].filter(Boolean).join(" · ")}
          wrap
          lead={{ icon: NOTICE_ICON[n.kind] }}
          value={cents ? money(cents) : undefined}
          // read only: the notice tells what the client did, nothing to move by hand
          status={clientSigned ? { status: "warn", label: t("est.awaitingCountersign") } : { status: viewed ? "info" : "ok", label: viewed ? t("notice.viewedChip") : paid ? t("money.paid") : t("st.approved") }}
          actions={[
            ...(needsDate ? [{ icon: "calendar" as const, a11y: t("sch.title"), onPress: () => router.push(`/job/schedule?jobId=${n.jobId}`), testID: `notice-schedule-${n.id}` }] : []),
            ...(tel ? [{ icon: "phone" as const, a11y: `${t("visit.call")} ${name}`, onPress: () => void Linking.openURL(tel).catch(() => undefined), testID: `notice-call-${n.id}` }] : []),
          ]}
          onPress={go(n)}
        />
      </View>
    );
  };
}

/** Unread notices on the office «Today» (spec 06, PR9): one row per event, each its own frame; «Pick a date» an icon of the row. */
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
