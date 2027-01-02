/** «Отправить клиенту»: the ways to send, the live link, the check before it. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { EstimateHere, useEstimateGo } from "@/features/estimate/here";
import { isVersionRefusal } from "@/features/estimate/autosave";
import { APP_NAME } from "@/config/product";
import { companyForPortal } from "@/cloud/portal";
import { seeCosts } from "@/features/access";
import { useContext, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { rhythm, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { deliverThenMark } from "@/features/sendOrder";
import { useI18n, type DictKey } from "@/i18n";
import { identicalPair } from "@/features/estimate/compareOptions";
import { optionTotals, newToken } from "@/features/estimateDoc";
import { beforeSend, clientLink, copyText, estimateMessage, openEmail, openSms } from "@/features/sendEstimate";
import type { GuardedUndo } from "@/data/undo";
import { estimateNotes, softNotes } from "@/modules/registry";
import { estimateLanguage } from "@/data/people";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card } from "@/ui/surfaces";
import { isEstimateEditable } from "@/features/estimateStatus";
import { StatusNote } from "@/ui/statusNote";
import { cardOfEstimate } from "@/data/estimateConflict";
import { useRejectedEstimateChoice } from "@/features/RejectedEstimateChoice";
import { lossCheck, lossWords } from "@/features/estimate/lossCheck";
import { ClientView } from "@/features/estimate/ClientView";
import { sendAsNow } from "@/features/estimate/freshPages";
import { heldWhile, useRecountHold } from "@/features/recountHold";
import { docMoney } from "@/features/estimate/rowLine";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { GroupHead } from "@/ui/groupedList";
import { linesOrNotes, optionNameOf, chooseOf, SendCheck } from "@/features/estimate/send/SendCheck";

/**
 * Sending an estimate by SMS, email or its link (C5 first; «do not service» sends nothing; a taxed draft of a now tax-exempt client
 * is re-saved before it goes). The send sheet and the estimate screen's SMS · Почта · Ссылка icons share it. `force` — «Всё равно».
 */
function useSendGo(e: Estimate, force: boolean, liveToken?: string) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const customer = store.db.customers.find((c) => c.id === e.customerId);
  // the name the client knows, as on the document and the signed copy: the DBA, else the company's own (#5718)
  const company = companyForPortal(store.db, store.companyName ?? APP_NAME).name;
  /** to the client in the client's language (rule 7), whatever the app language is */
  const msg = (url: string) => estimateMessage(estimateLanguage(store.db, e), { company, name: customer?.name ?? "", totalCents: e.totalCents, number: e.number, link: url, options: e.doc?.options.length ?? 1 });
  // C5 (spec 33 П23.9): «Всё равно отправить» for a test price / a line not in the measurement; never for «нет цены»
  const check = beforeSend(store.db, e, { force });
  const notes = estimateNotes(store.db, e).filter((n) => !n.hold); // #5314: an open choice is the banner's; a price waiting for it stops the send by itself
  const issues = linesOrNotes(check, notes, force);
  /** may it go at all — «do not service» sends nothing (the toast says why), notes hold it until «Всё равно»; its token and link */
  const ready = (): { token: string; url: string; seen: string } | null => {
    const pre = beforeSend(store.db, e, { force });
    if (!pre.ok) return pre.reason === "no_service" ? (toast.show(t("client.noServiceHint"), undefined, { tone: "bad" }), null) : null;
    if (notes.length && !force) return null;
    // a revoked link is replaced by a new token — the same one in the message and in the store's send (store.sendEstimate)
    // #4828: the link the server made when the sheet opened (publish_estimate_link) — never one the server has not seen
    const token = liveToken ?? (!e.linkRevokedAt && e.token ? e.token : newToken());
    return { token, url: clientLink(token), seen: e.customerId };
  };
  /** the store's send — into the queue at once (rule 6), its undo (rule 5); a taxed draft of a client who became «Без налога» is
   *  re-saved first (04 §12) */
  const commit = (r: { token: string; seen: string }): GuardedUndo | null => sendAsNow(store, e.id, r);
  /** what goes to the client once the send is final: the SMS / mail with the link, or the link copied */
  const deliver = async (how: "sms" | "email" | "copy", url: string): Promise<boolean> => {
    try {
      if (how === "sms") await openSms(customer?.phone ?? "", msg(url).text);
      if (how === "email") await openEmail(customer?.email ?? "", msg(url).subject, msg(url).text);
      if (how === "copy") await copyText(url);
      return true;
    } catch {
      toast.show(t("err.linkSend"), undefined, { tone: "bad" });
      return false;
    }
  };
  /** true when it went (the caller clears its «Всё равно») */
  const go = async (how: "sms" | "email" | "copy"): Promise<boolean> => {
    // #1883 C-03: «отправлена» only once the SMS / mail window opened (or the link was copied — the client can sign only a sent
    // estimate, so a copied link must be live); a window that did not open sends nothing
    const q = await deliverThenMark(ready, (r) => deliver(how, r.url), (r) => ({ undo: commit(r), url: r.url }));
    if (!q) return false;
    if (!q.undo) {
      toast.show(t("estSend.sentToOther"), undefined, { tone: "bad" });
      return false;
    }
    // #2802: a sent estimate sent again by SMS / email is «Напомнить» — logged in the client's feed; «Без ответа» counts from it
    if (e.status === "sent" && how !== "copy") store.remindEstimate(e.id, how);
    // rule 6: without the network the send waits in the queue — the toast says so, not «Отправлено» (crm-reviewer, #3388)
    toast.show(how === "copy" ? t("est.linkCopiedSend") : store.online ? t("est.sentToast", { name: customer?.name ?? "" }) : t("offline.queued"), e.status === "draft" ? q.undo : undefined);
    return true;
  };
  return { customer, notes, issues, go, deliver };
}

/**
 * «Отправить клиенту» (#2218, #3388; DS §9в.3 `ActionList`): who; the check (C5) when something holds it — then no ways to send until
 * it is fixed or «Всё равно»; else the ways as rows of one list: «SMS · phone», «Email · address», «Копировать ссылку». A press sends at
 * once (MAP §13 п.1: no countdown, the press is the confirmation) and the sheet goes; the send's own toast carries «Вернуть» for a
 * draft (rule 5), so the rows carry no `done` of their own.
 */
type PublishFail = "offline" | "no_service" | "slow" | "stuck" | "server" | "client_changed" | "changed";

export function SendSheet({ e, visible, onClose }: { e: Estimate; visible: boolean; onClose: () => void }) {
  const toEditor = useEstimateGo();
  // over the draft's own editor another version is compared there, once it is read: the send closes by itself (#5571) — never a second question about it here
  const own = !!useContext(EstimateHere);
  const store = useStore();
  const { t } = useI18n();
  const [force, setForce] = useState(false);
  // #4828: the client's link is made LIVE on the server when the sheet opens; the ways to send wait for it (no dead link goes out)
  // #5505: refused edits, or edits not on the server yet — the live link opens another version than the one on the screen
  const hold = store.estimateSendHold(e.id);
  const card = hold === "card" ? cardOfEstimate(store.rejectedOps, e.id) : undefined;
  const choice = useRejectedEstimateChoice();
  const needsPublish = e.status === "draft" || !!e.linkRevokedAt || !e.token || !!hold;
  const [made, setLink] = useState<{ state: "making" | "ready" | PublishFail; token?: string; of?: string }>({ of: e.customerId, state: needsPublish && store.mode === "cloud" ? "making" : "ready", ...(needsPublish ? {} : { token: e.token }) });
  useEffect(() => {
    if (!visible || !needsPublish) return;
    let live = true;
    const of = e.customerId;
    setLink({ state: "making", of });
    void store.publishEstimateLink(e.id, of).then((r) => {
      if (!live) return;
      setLink(r.ok ? { state: "ready", token: r.token, of } : { state: r.reason, of });
      // #5243: another client on the server — read him, the sheet then makes his link
      if (!r.ok && r.reason === "client_changed") void store.refresh();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, e.id, e.customerId, store.online, !!card]);
  // #5243: a link is of the client it was made for — another one now: not ready, never his beside the other's name
  const link: typeof made = made.of !== e.customerId ? { state: "making" } : made.state === "ready" && hold ? { state: card ? "changed" : "making" } : made;
  const { customer, notes, issues, go: send } = useSendGo(e, force, link.state === "ready" ? link.token : undefined);
  const close = () => {
    setForce(false);
    onClose();
  };
  /** the row closes the sheet itself (ActionList); the send goes into the queue at once (rule 6) and its toast says what happened */
  const go = (how: "sms" | "email" | "copy") => {
    if (link.state !== "ready" || store.estimateSendHold(e.id)) return;
    // #5461: the sheet is closed by now, the SMS is not open yet — no draft is counted again until the estimate is marked sent
    void heldWhile(() => send(how));
  };
  // while the link is not ready (or could not be made) the ways are pale with the reason (ActionItem.dim)
  const why = link.state === "ready" ? undefined : t(`estSend.${link.state}` as DictKey);
  const lang = estimateLanguage(store.db, e);
  const loss = e.doc ? lossCheck(e.doc, seeCosts(store.db, store.role, store.mode)) : null;
  // #5146 (the picture v3): two variants the client cannot tell apart — a word, never a stop
  const twins = e.doc ? identicalPair(e.doc.options, Object.fromEntries(e.doc.options.map((o) => [o.id, optionTotals(e.doc!, o).total]))) : null;
  /** what the client gets (rule 7: the client's language), shown before the press — a draft has no link yet — the words say it comes with the send; three lines at most (the whole page is «Как увидит клиент») */
  const preview = estimateMessage(lang, { company: companyForPortal(store.db, store.companyName ?? APP_NAME).name, name: customer?.name ?? "", totalCents: e.totalCents, number: e.number, link: (link.state === "ready" ? link.token : e.token) ? clientLink((link.state === "ready" ? link.token : e.token)!) : t("ue.sendWays.linkLater"), options: e.doc?.options.length ?? 1 }).text;
  const ways: ActionItem[] = [
    ...(customer?.phone ? [{ key: "sms", title: `${t("ue.sendSms")} · ${customer.phone}`, subtitle: t("ue.sendWays.smsHint"), icon: "sms" as const, dim: why, onPress: () => go("sms") }] : []),
    ...(customer?.email ? [{ key: "email", title: `${t("ue.sendEmail")} · ${customer.email}`, subtitle: t("ue.sendWays.emailHint"), icon: "mail" as const, dim: why, onPress: () => go("email") }] : []),
    { key: "copy", title: t("est.menu.copyLink"), icon: "link", dim: why, onPress: () => go("copy") }, // one word with the «⋯» menu (design-reviewer, #3388)
  ];
  /** «Как увидит клиент ›» — a separate screen (the sheet closes first); only when there is a link (spec 35 §4д п.10). What goes out
   *  NOW (#5381): the editor's `ClientView` over the estimate as it stands — `/p/<token>` of one changed and not sent again says «being
   *  updated» to everyone, its owner too. An old estimate without a document — its `/p/` page */
  const [looking, setLooking] = useState(false);
  /** another window opens once this sheet has gone: iOS shows none over a leaving one (#5505) */
  const afterClose = useRef<(() => void) | null>(null);
  // #5461: what goes out is what was seen when «Отправить» was pressed
  useRecountHold(visible || looking);
  const look: ActionItem[] = link.state === "ready" && link.token ? [{ key: "look", title: t("ue.sendWays.preview"), icon: "eye", next: true, screen: true, onPress: () => (e.doc ? setLooking(true) : router.push(`/p/${link.token}`)) }] : [];
  return (
    <>
      {e.doc ? <ClientView visible={looking} estimateId={e.id} existing={e} doc={e.doc} title={e.title} customer={customer} property={store.db.properties.find((p) => p.id === e.propertyId)} leadId={e.leadId} onClose={() => setLooking(false)} /> : null}
      {choice.dialog}
      <Sheet
        visible={visible}
        onClose={close}
        onExited={() => {
          const then = afterClose.current;
          afterClose.current = null;
          then?.();
        }}
        title={t("ue.send")}
        help={{ body: t("c5280.sheet.sendEstimate") }}
      >
        <View style={{ gap: space[3] }}>
          <T v="caption" tone="mut">
            {[customer?.name, t(`ue.sendWays.lang.${lang}` as DictKey)].filter(Boolean).join(" · ")}
          </T>
          {/* #1832 (founder 02.12: «запрещать не надо, но нужно предупреждать»): the estimate in the red — a `warn` line here, never a second
              window at the send (DS Б3); only for who sees costs */}
          {loss ? (
            <View testID="send-loss">
              <StatusNote tone="warn">{t("est.loss.note", { what: lossWords(loss, t, docMoney) })}</StatusNote>
            </View>
          ) : null}
          {/* a module's word that holds nothing (#3557 «Длины по фото, примерно»): one line and its way out */}
          {softNotes(store.db, e).map((n) => (
            <StatusNote key={`${n.module}-${n.id}`} testID={`send-note-${n.id}`} tone="warn" action={n.action ? { label: t(n.action.labelKey), testID: `send-note-${n.id}-go`, onPress: () => { close(); toEditor(n.action!.href); } } : undefined}>
              {t(n.labelKey, n.params)}
            </StatusNote>
          ))}
          {twins ? (
            <StatusNote
              tone="warn"
              testID="send-same"
              action={
                isEstimateEditable(e.status)
                  ? {
                      label: t("ue.edit"),
                      testID: "send-same-edit",
                      onPress: () => {
                        close();
                        toEditor(`/estimate/new?id=${e.id}&option=${twins[1].id}`);
                      },
                    }
                  : undefined
              }
            >
              {t("est5146.var.twins", { a: twins[0].name, b: twins[1].name })}
            </StatusNote>
          ) : null}
          {card ? (
            <StatusNote
              tone="warn"
              testID="send-changed"
              action={own && isVersionRefusal(card) ? undefined : {
                label: choice.can(card) ? choice.label(card) : t("c5526.send.open"),
                testID: "send-changed-go",
                onPress: () => {
                  afterClose.current = () => {
                    if (choice.can(card)) void choice.choose(card);
                    else router.push("/triage" as never);
                  };
                  close();
                },
              }}
            >
              {t("c5526.send.card")}
            </StatusNote>
          ) : issues ? (
            <SendCheck
              id="send-check"
              onLeave={close}
              onChoose={chooseOf(estimateNotes(store.db, e), close)}
              issues={issues.issues}
              notes={notes}
              canForce={issues.canForce}
              optionName={optionNameOf(e.doc)}
              onEdit={
                isEstimateEditable(e.status)
                  ? () => {
                      close();
                      toEditor(`/estimate/new?id=${e.id}`);
                    }
                  : undefined
              }
              onForce={() => setForce(true)}
            />
          ) : (
            <>
              <View testID="send-preview">
                <Card>
                  <T v="body" numberOfLines={3}>{preview}</T>
                </Card>
              </View>
              {look.length ? <ActionList label={t("ue.sendWays.preview")} items={look} testID="send-look" /> : null}
              {/* the group's own head (DS §12 GroupedList; «Одна ДС» №4), not a free text line */}
              <View style={{ gap: rhythm.headGap }}>
                <GroupHead title={t("ue.sendWays.title")} />
                <ActionList label={t("ue.sendWays.title")} items={ways} testID="send" />
              </View>
            </>
          )}
          {store.mode === "demo" ? (
            <StatusNote tone="warn">{t("ue.demoLink")}</StatusNote>
          ) : null}
        </View>
      </Sheet>
    </>
  );
}
