/**
 * #5505 п.1: two versions of one estimate — who changed it and when, both totals, the lines that differ, what becomes of the other one, then
 * the choice: two buttons in a row (`ButtonPair keepRow`), «✕» is «Позже» (the card stays). The words — estimateConflict.ts (pure).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { deviceKind } from "@/data/deviceKind";
import type { RejectedOp } from "@/data/outboxRejected";
import { useI18n } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { keepCosts } from "./access";
import { rejectedKeepUntil } from "./attention";
import { conflictView } from "./estimateConflict";
import { companyToday, dayKeyIn } from "./zone";

export function EstimateConflictSheet({ r, visible, onClose, onExited, onCopy }: { r: RejectedOp | null; visible: boolean; onClose: () => void; onExited: () => void; onCopy: (r: RejectedOp) => void }) {
  const { t, money, time, day } = useI18n();
  const { db, dismissRejected, takeRejectedEstimate, online } = useStore();
  const toast = useToast();
  const v = r ? conflictView(db, r, deviceKind(), keepCosts(db), { t, money, time, day, today: (iso) => dayKeyIn(iso) === companyToday() }) : null;
  const until = r ? rejectedKeepUntil(r.at) : null;
  const keep = () => {
    if (!r) return;
    onClose();
    toast.show(t("c5526.kept"), dismissRejected(r.id));
  };
  const take = () => {
    if (!r || !v) return;
    if (!v.takes) return (onClose(), onCopy(r));
    const undo = takeRejectedEstimate(r.id, v.e.serverVersion!);
    // another version came at this very moment: the sheet shows it now, the person chooses again
    if (!undo) return void toast.show(t("c5526.moved"), undefined, { tone: "bad" });
    onClose();
    toast.show(online ? t("c5526.taken") : t("offline.queued"), undo);
  };
  return (
    <Sheet
      visible={visible && !!v}
      onClose={onClose}
      onExited={onExited}
      title={v?.title}
      footer={v ? <ButtonPair keepRow testID="conflict-choice" ids={{ main: "conflict-keep", second: "conflict-take" }} main={{ label: v.keep, onPress: keep }} second={{ label: v.take, onPress: take }} /> : undefined}
    >
      {v ? (
        <View testID="estimate-conflict" style={{ gap: space[4] }}>
          <ListGroup testID="conflict-sums">
            <GroupRow title={v.theirs.name} value={v.theirs.sum} testID="conflict-theirs" />
            <GroupRow title={v.mine.name} value={v.mine.sum} testID="conflict-mine" />
          </ListGroup>
          {v.rows.length ? (
            <ListGroup title={t("c5526.diff")} testID="conflict-lines">
              {v.rows.map((x, i) => <GroupRow key={i} title={x.name} subtitle={x.text} whole />)}
            </ListGroup>
          ) : null}
          {v.more || v.other ? (
            <T v="body" tone="mut">
              {[v.more ? t("c5526.more", { n: v.more }) : "", v.other ?? ""].filter(Boolean).join(" ")}
            </T>
          ) : null}
          <T v="body" tone="mut">
            {v.after}
            {until != null ? ` ${t("c5526.later", { date: day(new Date(until).toISOString()) })}` : ""}
          </T>
        </View>
      ) : null}
    </Sheet>
  );
}
