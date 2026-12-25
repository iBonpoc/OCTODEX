/**
 * The one sheet of the sync line (#5362, DS §15.3б): what the server refused or keeps refusing (the cards of StuckOps, with their
 * choices and confirmations) on top, then what simply waits — a row per change with whom it is about, when, and its sum; a tap opens its record when there is one. Mounted once
 * by the shell, so it never closes under the hand when the line goes; it also tells the line when the sending has stalled.
 * What waits for the plan or a module stands apart («Уйдёт после оплаты»): the network does not send it.
 */
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { router, usePathname, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { stuckKindKey } from "@/data/syncLink";
import { rejectedOpens } from "@/features/attention";
import { StuckOps } from "@/features/StuckOps";
import { useI18n, type DictKey } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { SectionTitle } from "@/ui/surfaces";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useQueueLine } from "@/ui/queueLine";
import { queueLineKey, SLOW_MS, waitingSince } from "@/ui/queueLineRules";
import { closeSyncSheet, setSyncStalled, useSyncSheetOpen, useSyncStalled } from "@/ui/syncState";

/** «nothing has gone for half a minute»: a change left the queue = a sending. The count starts over at the app's start and when the
 *  network comes back — a change made long before is not «slow» the moment it may go again */
function useStallWatch() {
  const { queue, online } = useStore();
  const going = queue.filter((q) => !q.afterPay);
  const seen = useRef<string[]>([]);
  const from = useRef(Date.now());
  const wasOnline = useRef(online);
  const ids = going.map((q) => q.id).join(" ");
  useEffect(() => {
    const now = queue.map((q) => q.id);
    if (seen.current.some((id) => !now.includes(id)) || (online && !wasOnline.current)) from.current = Date.now();
    seen.current = now;
    wasOnline.current = online;
    const since = online ? waitingSince(going, from.current) : null;
    if (since === null) return setSyncStalled(false);
    const left = since + SLOW_MS - Date.now();
    setSyncStalled(left <= 0);
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setSyncStalled(true), left);
    return () => clearTimeout(timer);
    // the ids are the queue's identity: a new array with the same changes starts nothing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, online]);
}

export function SyncSheet() {
  useStallWatch();
  const open = useSyncSheetOpen();
  const say = useQueueLine();
  const { queue } = useStore();
  const { t } = useI18n();
  const path = usePathname();
  // «Открыть», «Сделать копию» lead to a record: the sheet gets out of the way
  const from = useRef(path);
  useEffect(() => {
    if (from.current === path) return;
    from.current = path;
    closeSyncSheet();
  }, [path]);
  return (
    <Sheet visible={open} onClose={closeSyncSheet} title={say ? t(queueLineKey(say) as DictKey, { n: say.n }) : t(queue.some((q) => q.afterPay) ? "ql.afterPayTitle" : "ql.done")}>
      {open ? <SyncBody /> : null}
    </Sheet>
  );
}

/** «Понятно», «Сбросить», «Сохранить мои» take a card away with a toast «Вернуть» (rule 5): the toast stands under an open sheet, so the
 *  sheet gets out of its way */
function useCloseOnTaken() {
  const { rejectedOps } = useStore();
  const n = useRef(rejectedOps.length);
  useEffect(() => {
    if (rejectedOps.length < n.current) closeSyncSheet();
    n.current = rejectedOps.length;
  }, [rejectedOps.length]);
}

function SyncBody() {
  const { queue, stuckOps, rejectedOps, notSavedOnDevice, online, role } = useStore();
  const say = useQueueLine();
  const path = usePathname();
  const stalled = useSyncStalled();
  const { t, day, time, moneyWhole } = useI18n();
  useCloseOnTaken();
  // a stuck one has its own card above
  const own = queue.filter((q) => !stuckOps.some((s) => s.id === q.id));
  const waiting = own.filter((q) => !q.afterPay);
  const afterPay = own.filter((q) => q.afterPay);
  // a heading that would repeat the sheet's own title is not said (the first section); «Ждёт отправки» — only under other sections
  const under = rejectedOps.length > 0 || stuckOps.length > 0 || notSavedOnDevice;
  const open = (href: string) => () => {
    closeSyncSheet();
    if (href !== path) router.push(href as Href);
  };
  const row = (q: (typeof queue)[number]) => {
    const kind = t(stuckKindKey(q.label));
    const href = q.href && rejectedOpens({ href: q.href }, role) ? q.href : undefined;
    return (
      <GroupRow
        key={q.id}
        testID={`queue-item-${q.id}`}
        title={q.of ?? kind}
        subtitle={`${q.of ? `${kind} · ` : ""}${day(q.at)} ${time(q.at)}`}
        value={q.amountCents != null ? moneyWhole(q.amountCents) : undefined}
        wrap
        chevron={!!href}
        onPress={href ? open(href) : undefined}
      />
    );
  };
  return (
    <>
      {notSavedOnDevice ? (
        <View testID="sync-not-saved">
          <T v="body">{t("ql.notSavedHint")}</T>
        </View>
      ) : null}
      <StuckOps titled={{ rejected: say?.state !== "rejected", stuck: say?.state !== "stuck" }} />
      {under && waiting.length ? <SectionTitle title={t("ql.waitingTitle")} /> : null}
      {waiting.length || (!online && !stuckOps.length && !rejectedOps.length && !afterPay.length) ? (
        <T v="body" tone="mut">
          {online && stalled ? `${t("ql.hintSlow")} ${t("ql.hint")}` : t("ql.hint")}
        </T>
      ) : null}
      <ListGroup separate testID="sync-waiting">
        {waiting.map(row)}
      </ListGroup>
      {afterPay.length && (say || under || waiting.length) ? <SectionTitle title={t("ql.afterPayTitle")} /> : null}
      <ListGroup separate testID="sync-after-pay">
        {afterPay.map(row)}
      </ListGroup>
    </>
  );
}
