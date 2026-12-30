/**
 * #2657: «Клиент подписал смету {дата}. Ваши правки: Сделать копию · Сбросить» — one hook for both places a refused
 * «клиент подписал, пока ждали сети» shows (the card in «Профиль и аккаунт» and in «Требует внимания»). Only the store's methods
 * (#2659): the copy opens the editor of the new draft (a toast without «Вернуть»: it destroys nothing — director's call D, #2674); «Сбросить»
 * takes the card away, with the toast's «Вернуть» (rule 5: the edits are lost).
 * #5505: «изменили, пока ваши правки ждали» of an estimate that is here is a choice between two versions — its own sheet (EstimateConflictSheet).
 * What each press does — features/signedMeanwhileModel.ts (pure, unit-tested). One hook (one window) per screen (#2715 М3).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { copyMoves, type RejectedOp } from "@/data/outboxRejected";
import { copyPlaceOf } from "@/data/rejectedEstimateCopy";
import { keepCosts, mayCopyRejected } from "@/features/access";
import { useI18n } from "@/i18n";
import { useConfirm } from "@/ui/confirmDialog";
import { useToast } from "@/ui/overlays";
import { useHeldSheet } from "@/ui/heldSheet";
import { conflictOf, sameEstimate, unreadVersion } from "@/data/estimateConflict";
import { EstimateConflictSheet } from "./EstimateConflictSheet";
import { canChooseSignedMeanwhile, chooseSignedMeanwhile, runSignedMeanwhileChoice, SIGNED_MEANWHILE_KEYS, signedMeanwhileAsk, type ChoiceDeps } from "./signedMeanwhileModel";

export function useRejectedEstimateChoice(): { dialog: ReactNode; can: (r: RejectedOp) => boolean; mayCopy: (r: RejectedOp) => boolean; /** #5505: two versions to choose from: the sheet has every way out, the card one button */ two: (r: RejectedOp) => boolean; /** the button that opens the window */ label: (r: RejectedOp) => string; choose: (r: RejectedOp) => Promise<void> } {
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
  const [open, setOpen] = useState<RejectedOp | null>(null);
  const sheet = useHeldSheet(open);
  /** pressed before the server's version was read: read now, the sheet opens on it (never on the version the edits were made from) */
  const waits = useRef<RejectedOp | null>(null);
  useEffect(() => {
    const r = waits.current;
    if (!r || unreadVersion(db, r)) return;
    waits.current = null;
    if (two(r)) setOpen(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);
  const readThenOpen = async (r: RejectedOp) => {
    waits.current = r;
    await store.refresh();
    await new Promise((done) => setTimeout(done, 300)); // the read's own render
    if (waits.current !== r) return;
    waits.current = null;
    toast.show(t("c5526.unread"), undefined, { tone: "bad" });
  };
  const two = (r: RejectedOp) => {
    if (can(r) && unreadVersion(db, r)) return true;
    const c = can(r) ? conflictOf(db, r, keepCosts(db)) : null;
    return !!c && !sameEstimate(c.diff);
  };
  const choose = (r: RejectedOp) => {
    if (unreadVersion(db, r)) return readThenOpen(r);
    if (two(r)) return Promise.resolve(setOpen(r));
    // the estimate the card is about (href `/estimate/<id>`): the day the client signed, and its number for the copy's toast (Ж7)
    const est = db.estimates.find((e) => r.href.endsWith(`/${e.id}`));
    const at = est?.approval?.at;
    const to = copyMoves(r) && r.estimateEdit ? copyPlaceOf(db, r.estimateEdit) : null;
    const q = signedMeanwhileAsk((k, p) => t(k as never, p as never), at ? day(at) : "", r.reason === "estimate_changed_meanwhile", to ? { ...to, edits: r.labelKey === "est.rej.editsNotSaved" } : undefined);
    return chooseSignedMeanwhile(ask, q, r, () => ({ ...latest.current(), signedNumber: est?.number }));
  };
  const label = (r: RejectedOp) => two(r) ? t("c5526.choose") : t(r.labelKey === "est.rej.notSaved" ? "est.rej.notSaved.open" : "est.rej.choice.open");
  // a sent one: the edits become a copy at once — the sheet has already said what differs
  const copy = (r: RejectedOp) => runSignedMeanwhileChoice(SIGNED_MEANWHILE_KEYS.copy, r, latest.current());
  const windows = (
    <>
      {dialog}
      <EstimateConflictSheet r={sheet.value} visible={sheet.visible} onExited={sheet.onExited} onClose={() => setOpen(null)} onCopy={copy} />
    </>
  );
  return { dialog: windows, two, can, mayCopy, label, choose };
}
