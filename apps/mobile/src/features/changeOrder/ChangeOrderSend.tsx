/**
 * #5522: «Отправить клиенту» of a change order — the same way an estimate's link goes: SMS / e-mail from this phone, or the link copied. The link is the
 * server's (send_change_order made it, change_order_link reads it): the rows wait for it and say why. «Отправлено» is said only once the window opened (or
 * the link was copied); closed without it — the card says the link is ready and not sent (linkIdle.ts).
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { rhythm, space } from "@octo/design-tokens";
import { APP_NAME } from "@/config/product";
import { companyForPortal } from "@/cloud/portal";
import { useStore } from "@/data/store";
import type { ChangeOrder, ID } from "@/data/types";
import { clientLink, copyText, openEmail, openSms } from "@/features/sendEstimate";
import { useI18n, type DictKey } from "@/i18n";
import type { DocLang } from "@/i18n/translate";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { GroupHead } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card } from "@/ui/surfaces";
import { linkGone, takeUndo } from "./linkIdle";
import { answerText, linkMessage } from "./signedChangeWords";

/** the send itself goes through the queue: the link is asked again until the server has it */
const TRIES = 12;
const EVERY_MS = 1000;

export function ChangeOrderSend({ co, customerId, lang, visible, onClose }: { co: ChangeOrder; customerId: ID; lang: DocLang; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pressed = useRef(false);
  const { changeOrderLink } = store;
  useEffect(() => {
    if (!visible || co.status !== "sent") return;
    let live = true, n = 0, timer: ReturnType<typeof setTimeout> | undefined;
    setToken(null);
    setFailed(false);
    const askLink = async () => {
      const got = await changeOrderLink(co.id).catch(() => null);
      if (!live) return;
      if (got) return setToken(got);
      if (++n >= TRIES) return setFailed(true);
      timer = setTimeout(() => void askLink(), EVERY_MS);
    };
    if (store.online) void askLink();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // (the store's functions are new on every render: the change order, the network and «Повторить» ask again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, co.id, co.status, store.online, attempt]);
  const customer = store.db.customers.find((c) => c.id === customerId);
  const url = token ? clientLink(token) : undefined;
  const msg = url ? linkMessage(lang, co, companyForPortal(store.db, store.companyName ?? APP_NAME).name, url) : undefined;
  const why = url ? undefined : t(store.online ? "chg.link.making" : "chg.link.offline");
  const go = (how: () => Promise<void>, copied?: boolean) => () => {
    if (!url) return;
    pressed.current = true;
    void how().then(
      () => {
        void linkGone(co.id);
        toast.show(t(copied ? "ue.linkCopied" : answerText(t, co) ? "chg.sig.sent" : "chg.link.sent"), takeUndo(co.id));
      },
      () => toast.show(t(copied ? "chg.copyFail" : "err.linkSend"), undefined, { tone: "bad" }),
    );
  };
  const ways: ActionItem[] = [
    ...(customer?.phone ? [{ key: "sms", title: `${t("ue.sendSms")} · ${customer.phone}`, subtitle: t("ue.sendWays.smsHint"), icon: "sms" as const, dim: why, onPress: go(() => openSms(customer.phone, msg!.text)) }] : []),
    ...(customer?.email ? [{ key: "email", title: `${t("ue.sendEmail")} · ${customer.email}`, subtitle: t("ue.sendWays.emailHint"), icon: "mail" as const, dim: why, onPress: go(() => openEmail(customer.email!, msg!.subject, msg!.text)) }] : []),
    { key: "copy", title: t("est.menu.copyLink"), icon: "link", dim: why, onPress: go(() => copyText(url!), true) },
  ];
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onExited={() => {
        // closed and nothing went: what was made can be taken back (a way pressed says its own, with the same «Вернуть»)
        const undo = pressed.current ? undefined : takeUndo(co.id);
        pressed.current = false;
        if (undo) toast.show(t(store.online ? "chg.link.ready" : "offline.queued"), undo);
      }}
      title={t("chg.sendMenu")}>
      <View testID="co-send-sheet" style={{ gap: space[3] }}>
        <T v="caption" tone="mut">
          {[customer?.name, t(`ue.sendWays.lang.${lang}` as DictKey)].filter(Boolean).join(" · ")}
        </T>
        {failed ? (
          <StatusNote testID="co-send-failed" tone="warn" action={{ label: t("load.failed.retry"), onPress: () => setAttempt((n) => n + 1), testID: "co-send-retry" }}>
            {t("chg.link.failed")}
          </StatusNote>
        ) : (
          <>
            {msg ? (
              <View testID="co-send-preview">
                <Card>
                  <T v="body" numberOfLines={3}>
                    {msg.text}
                  </T>
                </Card>
              </View>
            ) : null}
            <View style={{ gap: rhythm.headGap }}>
              <GroupHead title={t("ue.sendWays.title")} />
              <ActionList label={t("ue.sendWays.title")} items={ways} testID="co-send" />
            </View>
          </>
        )}
        {store.mode === "demo" ? <StatusNote tone="info">{t("ue.demoLink")}</StatusNote> : null}
      </View>
    </Sheet>
  );
}
