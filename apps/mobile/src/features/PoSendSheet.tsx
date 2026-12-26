import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { APP_NAME } from "@/config/product";
import { companyForPortal } from "@/cloud/portal";
import { useStore } from "@/data/store";
import { NO_UNDO } from "@/data/undo";
import type { PoStatus, PurchaseOrder } from "@/data/types";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { poHtml } from "@/features/poPdf";
import { poAnswer, poAsSending, poMark, poMessage, poWays, type PoSendStep, type PoWay } from "@/features/poSend";
import { openEmail, openSms } from "@/features/sendEstimate";
import { openThen } from "@/features/sendOrder";
import { useDraftToast } from "@/features/useDraftToast";
import { router } from "expo-router";
import { useI18n } from "@/i18n";
import { ChoiceGroup } from "@/ui/choiceList";
import { ChoiceRow } from "@/ui/choiceRow";
import { choiceLeadSlot } from "@/ui/choiceRowRule";
import { Sheet } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T, type IconKey } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { toastArmed } from "@/ui/toastArm";

const WAY_ICON: Record<PoWay, IconKey> = { email: "mail", sms: "sms", pdf: "invoice", phone: "phone" };

/**
 * #5411: the sheet «Отправить поставщику» (the logic — poSend.ts). `order` — the stored one (the screen saves its form before
 * `open`). `check` — the screen's own checks before a sending, said by it; false — the sheet closes. `onMarked` — the order is
 * marked sent; `onClosed` — closed with nothing marked.
 */
export function usePoSend({ order, prices, check, gone, onMarked, onClosed }: {
  order: PurchaseOrder | undefined;
  prices: boolean;
  check: () => boolean;
  /** the order left the status the sheet was opened on (another phone): said in these words */
  gone: (status: PoStatus) => string;
  onMarked: () => void;
  onClosed: () => void;
}) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useDraftToast();
  const [step, setStep] = useState<PoSendStep | null>(null);
  // the step as of this moment: two presses before a re-render must not mark twice
  const live = useRef<PoSendStep | null>(null);
  const openedAs = useRef<PoStatus>("draft");
  const openedRevision = useRef(0);
  // one step — one number: the window of a step already left asks nothing
  const session = useRef(0);
  const opening = useRef(false);
  // the second tap of a double tap lands on a row or on «Да» of the step that has just come: not a choice (as «Вернуть», toastArm.ts)
  const since = useRef(0);
  const [armed, setArmed] = useState(false);
  const put = (s: PoSendStep | null) => {
    live.current = s;
    session.current++;
    opening.current = false;
    since.current = Date.now();
    setArmed(false);
    setStep(s);
  };
  useEffect(() => {
    if (!step) return;
    const id = setInterval(() => {
      if (!toastArmed(since.current, Date.now())) return;
      setArmed(true);
      clearInterval(id);
    }, 50);
    return () => clearInterval(id);
  }, [step]);

  const sup = order?.supplierId ? (db.suppliers ?? []).find((s) => s.id === order.supplierId) : undefined;
  const company = companyForPortal(db, store.companyName ?? APP_NAME);
  const close = () => {
    if (!live.current) return;
    put(null);
    onClosed();
  };
  /** the checks of this moment; false — closed, the screen has said why */
  const still = (): boolean => {
    if (!order || !sup || !order.lines.length) {
      close();
      return false;
    }
    if (order.status !== openedAs.current && order.status !== "draft") {
      put(null);
      toast.show(gone(order.status), undefined, "bad");
      return false;
    }
    if (!check()) {
      put(null);
      return false;
    }
    // sent once more, or taken back, on another phone meanwhile: said, never one more marking without a word
    if (order.revision !== openedRevision.current) {
      openedRevision.current = order.revision;
      openedAs.current = order.status;
      put({ at: "pick", note: "changed" });
      return false;
    }
    return true;
  };
  const mark = () => {
    if (!order) return;
    const sent = store.sendPurchaseOrder(order.id);
    // the store did not take it: never closed as if it were marked
    if (!sent) {
      put({ at: "pick", note: "changed" });
      return;
    }
    put(null);
    // «Вернуть» only for the first sending (po_unsend): a «version N» the supplier may already hold
    const undo = sent.revision > 1 ? NO_UNDO : store.unsendPurchaseOrder(sent);
    // NO_UNDO — nothing to take back: no button that does nothing
    toast.show(t(store.online ? "po5411.marked" : "po5411.markedOffline"), undo === NO_UNDO ? undefined : undo);
    onMarked();
  };
  const choose = (way: PoWay) => {
    if (opening.current || live.current?.at !== "pick" || !toastArmed(since.current, Date.now()) || !still() || !order || !sup) return;
    if (way === "phone") {
      mark();
      return;
    }
    const going = poAsSending(order, sup, new Date().toISOString(), db.catalog);
    const asked = poMark(db, order, sup, company.name, prices);
    const message = poMessage(db, going, company.name, prices);
    const mine = session.current;
    opening.current = true;
    // the phone's window is opened at once, in the press (the web blocks a later one)
    const open = way === "email" ? openEmail(sup.email ?? "", message.subject, message.body)
      : way === "sms" ? openSms(sup.phone ?? "", message.body)
      : saveEstimatePdf(poHtml(db, going, company, { lang: "en", prices }), `PO ${order.number ?? ""}`.trim());
    void openThen(open,
      () => { if (mine === session.current) put({ at: "ask", mark: asked }); },
      () => { if (mine === session.current) put({ at: "pick", note: { failed: way } }); },
    );
  };
  const reply = (yes: boolean) => {
    const s = live.current;
    if (!s || !toastArmed(since.current, Date.now())) return;
    if (yes && (!still() || !order || !sup)) return;
    const a = poAnswer(s, yes, order && sup ? poMark(db, order, sup, company.name, prices) : "");
    if (a.mark) mark();
    else put(a.step);
  };

  const retry = (way: PoWay) => ({ label: t("po5411.retry"), testID: "po-way-retry", onPress: () => choose(way) });
  const ways = sup ? poWays(sup) : [];
  const slot = choiceLeadSlot(ways.map((w) => ({ icon: WAY_ICON[w] })));
  const asked = step?.at === "ask";
  const sheet = (
    <Sheet
      visible={!!step && !!order && !!sup}
      onClose={close}
      title={t(asked ? "po5411.ask" : "po.send")}
      footer={asked ? (
        <ButtonPair
          fill
          ids={{ main: "po-way-yes", second: "po-way-no" }}
          main={{ label: t("po5411.yes"), icon: "check", onPress: () => reply(true) }}
          second={{ label: t("po5411.no"), variant: "secondary", onPress: () => reply(false) }}
        />
      ) : null}
    >
      {step && order && sup ? (
        // busy until the step takes a press (a screen reader and the e2e know when)
        <View testID={asked ? "po-way-ask" : "po-way-pick"} aria-busy={!armed} style={{ gap: space[3] }}>
          {step.at === "ask" ? (
            <T v="body" w="semibold">{`${sup.name} · ${order.number ?? t("po5411.order")}`}</T>
          ) : (
            <>
              {/* rule 33: what is wrong and the one way out — look at the order, or try the same way again */}
              {step.note === "changed" ? (
                <StatusNote tone="warn" testID="po-way-note" action={{ label: t("stock90.openOrder"), onPress: close }}>{t("po5411.changed")}</StatusNote>
              ) : step.note ? (
                <StatusNote tone="bad" testID="po-way-note" action={retry(step.note.failed)}>{t(`po5411.fail.${step.note.failed}`)}</StatusNote>
              ) : null}
              {ways.includes("email") || ways.includes("sms") ? null : (
                <StatusNote
                  tone="info"
                  testID="po-way-nocontact"
                  action={{
                    label: t("po5411.openSupplier"),
                    onPress: () => {
                      close();
                      router.push(`/suppliers/${sup.id}`);
                    },
                  }}
                >
                  {t("po5411.noContact")}
                </StatusNote>
              )}
              {/* rows, not ActionList: that one closes the sheet after an action, and here the question comes next (as EndSheet) */}
              <View {...({ role: "group" } as object)} accessibilityLabel={t("po.send")}>
                <ChoiceGroup leadSlot={slot}>
                  {ways.map((w) => (
                    <ChoiceRow key={w} kind="action" testID={`po-way-${w}`} title={t(`po5411.way.${w}`)} lead={{ icon: WAY_ICON[w] }} leadSlot={slot} onPress={() => choose(w)} />
                  ))}
                </ChoiceGroup>
              </View>
            </>
          )}
        </View>
      ) : null}
    </Sheet>
  );
  return {
    open: () => {
      if (live.current) return;
      openedAs.current = order?.status ?? "draft";
      openedRevision.current = order?.revision ?? 0;
      put({ at: "pick" });
    },
    sheet,
  };
}
