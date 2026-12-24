/** #4841 PR 2 (черновик для картинки): «Не тот клиент?» — who it goes to (the one client picker), then what goes with it, one button. */
import { useRef, useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Lead } from "@/data/types";
import { leadMoveBlock, type LeadMoveTo } from "@/data/leadMove";
import { NO_UNDO } from "@/data/undo";
import { ClientPicker } from "@/features/estimatePickers";
import { REJECT_REASONS } from "@/data/outboxRejected";
import { useI18n } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";

export function MoveClientSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t, day, money } = useI18n();
  const toast = useToast();
  const [to, setTo] = useState<LeadMoveTo | undefined>(undefined);
  const [next, setNext] = useState<LeadMoveTo | undefined>(undefined);
  const from = db.customers.find((c) => c.id === l.customerId);
  const estimates = db.estimates.filter((e) => e.leadId === l.id);
  const visits = db.visits.filter((v) => v.leadId === l.id && !v.closed);
  // the reason that holds for every client — said at once, before anyone is chosen
  const stop = leadMoveBlock(db, l, "new");
  const sent = estimates.find((e) => e.status !== "draft");
  const target = to && to !== "new" ? db.customers.find((c) => c.id === to.customerId) : undefined;
  const block = to !== undefined ? leadMoveBlock(db, l, to) : null;
  const name = to === null ? "" : (target?.name ?? l.name);
  const goes = estimates.length + visits.length > 0;
  // the picker says onClose after a choice too: the choice goes on once it has slid away
  const picked = useRef(false);
  const choose = (x: LeadMoveTo) => { picked.current = true; setNext(x); };
  const close = () => { setTo(undefined); onClose(); };
  return (
    <>
      <ClientPicker visible={visible && !stop && to === undefined && next === undefined} title="Чей это лид?" onClose={() => { if (!picked.current) close(); picked.current = false; }} onPick={(id) => choose({ customerId: id })} onNew={() => choose("new")}
        onNone={goes ? undefined : () => choose(null)} onExited={() => { if (next !== undefined) { setTo(next); setNext(undefined); } }} exclude={l.customerId} />
      <Sheet visible={visible && !!stop} onClose={close} title="Клиента изменить нельзя">
        <View style={{ gap: space[4] }} testID="lead-move-stop">
          <T v="body">{stop ? t(REJECT_REASONS[stop]) : ""}</T>
          <ButtonPair second={{ label: t("common.cancel"), variant: "secondary", onPress: close }}
            main={sent ? { label: `Открыть ${sent.number ?? "смету"}`, onPress: () => { close(); router.push(`/estimate/${sent.id}`); } } : { label: "Понятно", onPress: close }} />
        </View>
      </Sheet>
      <Sheet visible={visible && to !== undefined} onClose={close} title={to === null ? "Оставить лид без клиента?" : to === "new" ? "Создать клиента из лида?" : `Перенести к клиенту ${name}?`}>
        <View style={{ gap: space[4] }} testID="lead-move-confirm">
          <T v="body" tone="mut">{block ? t(REJECT_REASONS[block]) : `Сейчас лид у клиента ${from?.name ?? "—"}. Из его карточки уйдут номера и email этого лида.`}</T>
          {goes && !block ? (
            <ListGroup title="Перейдёт вместе с лидом" testID="lead-move-goes">
              {estimates.map((e) => <GroupRow key={e.id} testID={`lead-move-est-${e.id}`} lead={{ icon: "estimate" }} title={`Смета ${e.number ?? ""}`} subtitle={money(e.totalCents)} status={{ status: "neutral", label: t("st.draft") }} />)}
              {visits.map((v) => <GroupRow key={v.id} testID={`lead-move-visit-${v.id}`} lead={{ icon: "calendar" }} title={`${t("st.inspection")} ${day(v.start)}`} subtitle="Время новому клиенту ещё не сообщали" />)}
            </ListGroup>
          ) : null}
          <ButtonPair second={{ label: t("common.cancel"), variant: "secondary", onPress: close }}
            main={{ label: to === null ? "Оставить без клиента" : to === "new" ? "Создать и перенести" : "Перенести", testID: "lead-move-go", onPress: () => {
              const undo = store.moveLeadClient(l.id, to!); close();
              if (undo !== NO_UNDO) toast.show(to === null ? "Лид без клиента" : `Лид у клиента ${name}`, undo);
            } }} />
        </View>
      </Sheet>
    </>
  );
}
