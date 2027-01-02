import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Invoice } from "@/data/types";
import { useDialThenAsk } from "@/features/comms/dial";
import { useI18n } from "@/i18n";
import { invoiceBalance } from "@/features/invoiceStatus";
import { answer, opened, settle, skip, startRun, type RemindChannel, type RemindRun } from "@/features/invoice/remindQueue";
import { useInvoiceRemind } from "@/features/invoice/useRemind";
import { remindedToday } from "@/features/invoiceReminders";
import { Button } from "@/ui/controls";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";

/**
 * «Напомнить всем · N» (#5374): one sheet, the invoices one by one (the logic — remindQueue.ts). `start` takes the list as it is at
 * the press; «✕» at any moment keeps what was confirmed and records nothing else.
 */
export function useRemindQueue() {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useToast();
  const remind = useInvoiceRemind();
  const dial = useDialThenAsk();
  const [run, setRun] = useState<RemindRun | null>(null);
  // the run as of this moment: two presses before a re-render must not record one reminder twice
  const live = useRef<RemindRun | null>(null);
  const put = (r: RemindRun | null) => {
    live.current = r;
    setRun(r);
  };
  // one start — one number: the window of a closed run that opens late asks nothing
  const session = useRef(0);
  /** #5646: the opening of the client on the sheet */
  const opening = useRef("");
  const { openDoc, dropDocOpen, confirmDocOpen } = store;
  const invoice = (id: string | undefined) => db.invoices.find((i) => i.id === id);
  const eligible = (id: string) => {
    const i = invoice(id);
    // reminded today while the sheet stands (a colleague's one came by sync) — no second one (`remindedToday`)
    return !!i && i.status !== "void" && invoiceBalance(i).owesCents > 0 && remind.reachable(i.customerId) && !remindedToday(db, id);
  };
  const there = (id: string) => !!invoice(id);
  const view = run ? settle(run, eligible, there) : null;
  const ended = !!view && view.i >= view.ids.length;
  useEffect(() => {
    if (!view || !ended) return;
    if (view.sent) toast.show(store.online ? t("r5374.done", { n: view.sent }) : t("offline.queued"));
    put(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);

  const inv: Invoice | undefined = view && !ended ? invoice(view.ids[view.i]) : undefined;
  const client = db.customers.find((c) => c.id === inv?.customerId);
  const current = () => (live.current ? settle(live.current, eligible, there) : null);
  const send = (channel: RemindChannel) => {
    if (!inv) return;
    const mine = session.current;
    const id = inv.id;
    const ask = () => {
      const r = current();
      if (mine === session.current && r) put(opened(r, id, channel));
    };
    // #5646: written before the window — the sheet closed or the app killed, the card still asks
    opening.current = openDoc("invoice", id, channel);
    const drop = () => dropDocOpen(opening.current);
    if (channel !== "call") remind.open(inv, channel, ask, drop);
    else if (client?.phone) dial(client.phone, ask, () => {
      drop();
      toast.show(t("err.linkSend"), undefined, { tone: "bad" });
    });
  };
  const reply = (yes: boolean) => {
    const r = current();
    if (!r) return;
    const a = answer(r, yes);
    put(a.run);
    if (a.mark) confirmDocOpen(opening.current);
    else dropDocOpen(opening.current);
  };
  const pass = () => {
    const r = current();
    if (r) put(skip(r));
  };

  const who = [client?.name, inv?.number].filter(Boolean).join(" · ");
  const asked = !!view?.asked;
  const call = { testID: "remind-queue-call", label: t("r5374.call"), icon: "phone" as const, variant: "secondary" as const, onPress: () => send("call") };
  const mail = { testID: "remind-queue-email", label: t("r5374.email"), icon: "mail" as const, variant: "secondary" as const, onPress: () => send("email") };
  const sms = { testID: "remind-queue-sms", label: t("r5374.sms"), icon: "sms" as const, onPress: () => send("sms") };
  const sheet = (
    <Sheet
      visible={!!inv}
      onClose={() => {
        session.current++;
        put(null);
      }}
      title={asked ? t(view?.asked === "call" ? "r5374.askCall" : "r5374.ask") : view ? t("r5374.title", { i: view.i + 1, n: view.ids.length }) : undefined}
      footer={
        !inv ? null : asked ? (
          <ButtonPair
            fill
            main={{ testID: "remind-queue-yes", label: t("r5374.yes"), onPress: () => reply(true) }}
            second={{ testID: "remind-queue-no", label: t("r5374.no"), variant: "secondary", onPress: () => reply(false) }}
          />
        ) : client?.phone && client.email ? (
          // #5374 (founder 25.12): three ways in one row; what the client has no phone or email for is not there
          <ButtonPair keepRow fill first={call} second={mail} main={sms} />
        ) : client?.phone ? (
          <ButtonPair keepRow fill second={call} main={sms} />
        ) : client?.email ? (
          <ButtonPair fill main={{ ...mail, variant: "primary" }} />
        ) : null
      }
    >
      {inv ? (
        <View testID={asked ? "remind-queue-ask" : "remind-queue-pick"} style={{ gap: space[3] }}>
          <RowView gap={space[2]}>
            <View testID="remind-queue-who" style={{ flex: 1 }}>
              <T v="body" w="semibold">{who}</T>
            </View>
            {asked ? null : <Button testID="remind-queue-skip" label={t("r5374.skip")} variant="ghost" onPress={pass} />}
          </RowView>
          {asked ? null : (
            <View testID="remind-queue-text">
              <T v="body">{remind.text(inv).text}</T>
            </View>
          )}
        </View>
      ) : null}
    </Sheet>
  );
  return {
    start: (ids: string[]) => {
      session.current++;
      put(startRun(ids));
    },
    sheet,
  };
}
