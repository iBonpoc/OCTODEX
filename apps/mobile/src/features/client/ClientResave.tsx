/**
 * #4601 часть C: on the card «Клиента изменили на другом телефоне» (StuckOps `RejectedCard`, «Разобрать») — what the other phone
 * changed («Изменили на другом телефоне: Имя: Sarah Mitchel (у вас — Sarah Mitchell)») and «Сохранить мои»: the same edit queued
 * again against what the server has now, knowingly over the other phone's change (store.resaveRejectedClient, #4640); the card goes,
 * the toast «Вернуть» takes it back (rule 5). Nothing until the server's client has come (clientConflict null — no loop, #4640).
 */
import type { ReactNode } from "react";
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

export function useClientResave(r: RejectedOp | undefined): { info: ReactNode; button: ReactNode } {
  const { db, resaveRejectedClient } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const customerId = /^\/client\/(.+)$/.exec(r?.href ?? "")?.[1];
  const conflict = r?.clientEdit && r.reason === "client_changed_meanwhile" && customerId ? clientConflict(db, customerId, r.clientEdit) : null;
  if (!r || !conflict) return { info: null, button: null };
  const lines = conflictLines(conflict, db, t);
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
    button: (
      <Button
        testID={`rejected-keep-mine-${r.id}`}
        label={t("client.rej.keepMine")}
        icon="check"
        variant="secondary"
        onPress={() => {
          const undo = resaveRejectedClient(r.id);
          if (undo) toast.show(t("client.rej.keptMine"), undo);
        }}
      />
    ),
  };
}
