/**
 * The office's choice of a credit note with its doors (#3867, spec 82 §15.7): `CreditNoteSheet` + who may (owner/admin refund,
 * the office credits), the server's doors in the cloud (cloud/creditNote.ts; online only, rule 6) or the demo's store, then the
 * toast and a refresh. One place for the credit note's card and for the job right after the approval (crm review п.1: the sheet
 * opens by itself once the approval's toast is gone).
 */
import { useAuth } from "@/cloud/auth";
import { creditNoteApply, creditNoteAuto, creditNoteRefund, creditNoteRefundStripe } from "@/cloud/creditNote";
import { useStore } from "@/data/store";
import type { CreditNote } from "@/data/types";
import { useI18n } from "@/i18n";
import { haptics } from "@/ui/haptics";
import { useToast } from "@/ui/overlays";
import { creditChoiceOf, mayCredit, mayRefundCredit } from "./creditNote";
import { CreditNoteSheet, type CreditAnswer, type CreditChoice } from "./CreditNoteSheet";

/** who may choose and whether there is anything to choose — no main step that leads nowhere (crm review п.2) */
export function useCreditChoice(n: CreditNote | undefined) {
  const store = useStore();
  const auth = useAuth();
  const canCredit = mayCredit(auth.company?.role, store.mode, store.role);
  const canRefund = mayRefundCredit(auth.company?.role, store.mode, store.role);
  return { canCredit, canRefund, ...creditChoiceOf(store.db, n, { canCredit, canRefund }) };
}

export function CreditNoteChoice({ note, visible, onClose, only }: { note: CreditNote; visible: boolean; onClose: () => void; only?: "apply" }) {
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  const { canCredit, canRefund } = useCreditChoice(note);
  const send = async (c: CreditChoice): Promise<CreditAnswer> => {
    if (store.mode === "demo") {
      const e = store.creditNoteDemo(note.id, c.kind === "refund" ? { kind: "refund", paymentId: c.paymentId, amountCents: c.amountCents } : c);
      return e ? { ok: false, error: e } : { ok: true };
    }
    if (c.kind === "refund") {
      const a = { creditNoteId: note.id, paymentId: c.paymentId, amountCents: c.amountCents, reason: null, key: c.key, online: store.online };
      if (c.stripe) {
        const r = await creditNoteRefundStripe(a);
        return r.ok ? { ok: true } : r;
      }
      const r = await creditNoteRefund(a);
      return r.ok ? { ok: true } : r;
    }
    const r =
      c.kind === "apply"
        ? await creditNoteApply({ creditNoteId: note.id, invoiceId: c.invoiceId, amountCents: c.amountCents, online: store.online })
        : await creditNoteAuto({ creditNoteId: note.id, on: true, online: store.online });
    return r.ok ? { ok: true } : r;
  };
  const done = (c: CreditChoice) => {
    onClose();
    haptics.success();
    if (store.mode === "cloud") void store.refresh();
    const text =
      c.kind === "refund"
        ? // #5161: through Stripe the money is «sent» whatever its status says; a record — handed over
          t(c.stripe ? "c5161.done.sent" : "cn.done.refund", { amount: money(c.amountCents) })
        : c.kind === "apply"
          ? t("cn.done.apply", { amount: money(c.amountCents) })
          : t("cn.done.next");
    toast.show(store.mode === "demo" ? `${text} · ${t("cn.demo")}` : text);
  };
  if (!canCredit && !canRefund) return null;
  return (
    <CreditNoteSheet
      visible={visible}
      onClose={onClose}
      note={note}
      db={store.db}
      online={store.mode === "demo" || store.online}
      canRefund={canRefund}
      canCredit={canCredit}
      only={only}
      send={send}
      onDone={done}
    />
  );
}
