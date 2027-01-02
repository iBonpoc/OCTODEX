/**
 * #5646: every way to write or call a lead goes through here — the opening is written before the window (it survives the app being
 * killed, and works offline), and taken back when the window did not open at all.
 */
import { useStore } from "@/data/store";
import type { CallOutcome, ID, LeadOpen, OpenChannel } from "@/data/types";
import { openThen } from "@/features/sendOrder";
import { useI18n } from "@/i18n";
import { useToast } from "@/ui/overlays";

export function useOpenContact() {
  const { openContact, dropOpen, confirmOpen, online } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  return {
    /** write the opening, then `open` the window; `opened` / `failed` — what the screen does after */
    note: (leadId: ID, channel: OpenChannel, open: () => Promise<unknown>, x: { contactId?: ID; body?: string; remind?: boolean; opened?: () => void; failed?: () => void } = {}) => {
      const id = openContact(leadId, channel, { contactId: x.contactId, body: x.body, remind: x.remind });
      void openThen(open(), () => x.opened?.(), () => {
        if (id) dropOpen(id);
        x.failed?.();
      });
    },
    /** «Уже отправил», the call's outcome — with «Вернуть» */
    confirm: (o: LeadOpen, outcome?: CallOutcome) => {
      const key = o.channel !== "call" ? "c5646.saved" : outcome === "answered" ? "lead.call.savedYes" : "lead.call.savedNo";
      toast.show(online ? t(key) : t("offline.queued"), confirmOpen(o.id, outcome));
    },
  };
}
