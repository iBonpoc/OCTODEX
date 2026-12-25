/**
 * #4601 часть C: on the card «Клиента изменили на другом телефоне» (StuckOps `RejectedCard`, «Разобрать») — what the other phone
 * changed («Изменили на другом телефоне: Имя: Sarah Mitchel (у вас — Sarah Mitchell)») and «Сохранить мои»: the same edit queued
 * again against what the server has now, knowingly over the other phone's change (store.resaveRejectedClient, #4640); the card goes,
 * the toast «Вернуть» takes it back (rule 5). Nothing until the server's client has come (clientConflict null — no loop, #4640).
 */
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { clientConflict } from "@/data/rejectedClientEdit";
import type { RejectedOp } from "@/data/outboxRejected";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { conflictLines } from "./clientResaveLines";

type ButtonProps = ComponentProps<typeof Button>;

export function useClientResave(r: RejectedOp | undefined, main = false): { info: ReactNode; button: ReactNode; action: ButtonProps | null } {
  const { db, resaveRejectedClient, online } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const customerId = /^\/client\/(.+)$/.exec(r?.href ?? "")?.[1];
  const conflict = r?.clientEdit && r.reason === "client_changed_meanwhile" && customerId ? clientConflict(db, customerId, r.clientEdit) : null;
  if (!r || !conflict) return { info: null, button: null, action: null };
  const lines = conflictLines(conflict, db, t);
  const action: ButtonProps = {
    testID: `rejected-keep-mine-${r.id}`,
    label: t("client.rej.keepMine"),
    icon: "check",
    accessibilityLabel: t("client.rej.keepMineA11y"),
    // «Разобрать» — the card's one step (yellow); the sync sheet lists cards — grey (one yellow on a screen, DS §3.1 п.4)
    variant: main ? "primary" : "secondary",
    onPress: () => {
      const undo = resaveRejectedClient(r.id);
      // rule 6: without the network the edit waits in the queue — the toast says so, not «saved»
      if (undo) toast.show(online ? t("client.rej.keptMine") : t("offline.queued"), undo);
    },
  };
  return {
    info: lines.length ? (
      <View testID={`rejected-theirs-${r.id}`} style={{ gap: space[1] }}>
        <T v="caption" w="semibold">
          {t("client.rej.theirsTitle")}
        </T>
        {lines.map((l, i) => (
          <T key={i} v="caption" tone="mut">
            {l}
          </T>
        ))}
      </View>
    ) : null,
    button: <Button {...action} />,
    action,
  };
}
