/**
 * #2657: «Клиент подписал смету {дата}. Ваши правки: Сделать копию · Сбросить» — one hook for both places a refused
 * «клиент подписал, пока ждали сети» shows (the card in «Профиль и аккаунт» and in «Требует внимания»). Only the store's methods
 * (#2659): the copy opens the editor of the new draft (a toast without «Вернуть»: it destroys nothing — director's call D, #2674); «Сбросить»
 * takes the card away, with the toast's «Вернуть» (rule 5: the edits are lost).
 * What each press does — features/signedMeanwhileModel.ts (pure, unit-tested). One hook (one window) per screen (#2715 М3).
 */
import { useRef, type ReactNode } from "react";
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import type { RejectedOp } from "@/data/outboxRejected";
import { copyPlaceOf } from "@/data/rejectedEstimateCopy";
import { mayCopyRejected } from "@/features/access";
import { useI18n } from "@/i18n";
import { useConfirm } from "@/ui/confirmDialog";
import { useToast } from "@/ui/overlays";
import { canChooseSignedMeanwhile, chooseSignedMeanwhile, signedMeanwhileAsk, type ChoiceDeps } from "./signedMeanwhileModel";

export function useRejectedEstimateChoice(): { dialog: ReactNode; can: (r: RejectedOp) => boolean; mayCopy: (r: RejectedOp) => boolean; /** the button that opens the window */ label: (r: RejectedOp) => string; choose: (r: RejectedOp) => Promise<void> } {
  const { t, day } = useI18n();
  const store = useStore();
  const { db, copyRejectedEstimate, dismissRejected, online } = store;
  const toast = useToast();
  const [dialog, ask] = useConfirm();
  const who = { role: store.role, mode: store.mode, me: db.me };
  const mayCopy = (r: RejectedOp) => mayCopyRejected(db, who, r);
  const can = (r: RejectedOp) => canChooseSignedMeanwhile(r, mayCopy(r));
  // #2715 М4: what the answer acts on is read after it (the latest render), not from the render that opened the window
  const latest = useRef<() => ChoiceDeps>(null!); // set on every render, before any `choose`
  latest.current = () => ({
    copyRejectedEstimate,
    dismissRejected,
    toast: (text, undo) => toast.show(text, undo),
    open: (id) => router.push(`/estimate/new?id=${id}` as Href),
    online,
    t: (k, p) => t(k as never, p as never),
  });
  const choose = (r: RejectedOp) => {
    // the estimate the card is about (href `/estimate/<id>`): the day the client signed, and its number for the copy's toast (Ж7)
    const est = db.estimates.find((e) => r.href.endsWith(`/${e.id}`));
    const at = est?.approval?.at;
    const to = r.reason === "estimate_not_saved" && r.estimateEdit ? copyPlaceOf(db, r.estimateEdit) : null;
    const q = signedMeanwhileAsk((k, p) => t(k as never, p as never), at ? day(at) : "", r.reason === "estimate_changed_meanwhile", to ? { ...to, edits: r.labelKey === "est.rej.editsNotSaved" } : undefined);
    return chooseSignedMeanwhile(ask, q, r, () => ({ ...latest.current(), signedNumber: est?.number }));
  };
  const label = (r: RejectedOp) => t(r.labelKey === "est.rej.notSaved" ? "est.rej.notSaved.open" : "est.rej.choice.open");
  return { dialog, can, mayCopy, label, choose };
}
