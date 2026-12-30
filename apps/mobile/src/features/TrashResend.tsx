/**
 * #5432: a change made for a client or a lead that is in «Корзина» was refused — its card («Профиль и аккаунт», «Разобрать») brings him back
 * and sends the change again (store.resendAfterTrash). No button when he is not in this person's «Корзина»: the words say who can.
 */
import { useStore } from "@/data/store";
import type { RejectedOp } from "@/data/outboxRejected";
import { useI18n } from "@/i18n";
import type { ComponentProps } from "react";
import type { Button } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { trashChain, trashShown } from "./trash";

export function useTrashResend(r: RejectedOp | undefined, main = false): ComponentProps<typeof Button> | null {
  const { db, role, resendAfterTrash, online } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  if (!r?.again) return null;
  const { kind, id } = r.again.parent;
  const chain = trashChain({ ...db, trash: trashShown(db, role, Date.now()) }, { kind, id });
  if (!chain) return null;
  return {
    testID: `rejected-resend-${r.id}`,
    label: t(!chain.length ? "c5432.rej.resend" : kind === "lead" ? "c5432.rej.back.lead" : "c5432.rej.back.customer"),
    icon: chain.length ? "undo" : "refresh",
    variant: main ? "primary" : "secondary",
    onPress: () => {
      if (resendAfterTrash(r.id)) toast.show(t(!online ? "offline.queued" : chain.length ? "c5432.rej.resent" : "c5432.rej.resentOnly"));
    },
  };
}
