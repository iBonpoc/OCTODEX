/**
 * #5161: «Вернём деньгами» — the office's mark on credit notes: what is left of them is given back as money, never taken off the next
 * invoice. One switch and one handler of the credit note's card and of the invoice about to go out (`NextInvoiceCredit`); several notes —
 * one answer for all. The mark is the server's (rule 6): no network — no change. A server that does not know it (`payBack` absent) — no switch.
 */
import { useState } from "react";
import { creditNotePayBack } from "@/cloud/creditNote";
import { useStore } from "@/data/store";
import type { CreditNote } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { ToggleRow } from "@/ui/toggleRow";
import { useToast } from "@/ui/overlays";

function usePayBack(notes: readonly CreditNote[]) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const online = store.mode === "demo" || store.online;
  const set = async (on: boolean) => {
    const change = notes.filter((n) => n.payBack !== on);
    if (store.mode === "demo") {
      for (const n of change) {
        const error = store.creditNoteDemo(n.id, { kind: "payBack", on });
        if (error) return toast.show(t(`cn.err.${error}` as DictKey), undefined, { tone: "bad" });
      }
      return;
    }
    setSaving(true);
    let done = false;
    for (const n of change) {
      const r = await creditNotePayBack({ creditNoteId: n.id, on, online: store.online });
      if (!r.ok) {
        toast.show(t(`cn.err.${r.error}` as DictKey), undefined, { tone: "bad" });
        break;
      }
      done = true;
    }
    // one of several refused — the ones the server took are shown as it has them
    if (done) await store.refresh();
    setSaving(false);
  };
  return { online, saving, set, on: notes.length > 0 && notes.every((n) => n.payBack === true) };
}

export function PayBackToggle({ notes, testID, variant = "row" }: { notes: readonly CreditNote[]; testID: string; variant?: "row" | "field" }) {
  const { t } = useI18n();
  const mark = usePayBack(notes);
  if (!notes.length || notes.some((n) => n.payBack === undefined)) return null;
  return (
    <ToggleRow
      variant={variant}
      testID={testID}
      label={t("c5161.payBack")}
      caption={mark.online ? t(mark.on ? "c5161.payBackSub" : "c5161.payBackSubOff") : t("c5161.payBackOffline")}
      value={mark.on}
      disabled={!mark.online || mark.saving}
      onChange={(on) => void mark.set(on)}
    />
  );
}
