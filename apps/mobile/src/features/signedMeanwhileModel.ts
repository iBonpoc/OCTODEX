/**
 * #2657 (хвост #2478, спека 65 §3.5, С7): the window over a refused «клиент подписал, пока правки ждали сети» — pure, no React.
 * The signature stays; the edits wait as a card: «Сделать копию» (a new draft, store.copyRejectedEstimate) or «Сбросить»
 * (store.dismissRejected, the toast's «Вернуть» puts it back). A ConfirmDialog (DS Б3), the step chosen on purpose is `primary`.
 */
import type { ConfirmAsk } from "@/ui/confirmLayout";
import type { RejectedOp } from "@/data/outboxRejected";
import type { GuardedUndo } from "@/data/undo";

export const SIGNED_MEANWHILE_KEYS = { copy: "copy", reset: "reset", later: "later" } as const;

/** the window is for a refused save that kept its edits; «Не подписывать — изменить» (estimate.reopen) has none to copy.
 *  `mayMake`: the person may make an estimate at that place (a tech — only where assigned): else a copy would be refused by the
 *  store and the edits lost — no window then, the card keeps only «Сбросить» (#2674 Б2) */
export const canChooseSignedMeanwhile = (r: RejectedOp, mayMake: boolean): boolean =>
  (r.reason === "estimate_signed_meanwhile" || r.reason === "estimate_changed_meanwhile" || r.reason === "estimate_not_saved") && !!r.estimateEdit && mayMake;


/** the question; `signedOn` is the day the client signed (formatted by the caller; none known — the title says it without a day) */
export function signedMeanwhileAsk(t: (key: string, params?: Record<string, unknown>) => string, signedOn: string, changed = false, notSaved?: { name: string; address: string; edits: boolean }): ConfirmAsk {
  return {
    testID: "rej-choice",
    // #5152: not on the server at all — the window names the client and the address the new draft goes to (it may be another one)
    // #795: another phone saved or sent it first — not the client's signature
    title: notSaved ? t(notSaved.edits ? "est.rej.editsNotSaved" : "est.rej.notSaved") : changed ? t("est.rej.changed.title") : signedOn ? t("est.rej.choice.title", { date: signedOn }) : t("est.rej.choice.titleNoDate"),
    text: notSaved ? t(notSaved.edits ? "est.rej.editsNotSaved.text" : "est.rej.notSaved.text", { name: notSaved.name, address: notSaved.address }) : t(changed ? "est.rej.changed.text" : "est.rej.choice.text"),
    actions: [
      { key: SIGNED_MEANWHILE_KEYS.copy, label: t(notSaved && !notSaved.edits ? "est.rej.notSaved.copy" : "est.rej.choice.copy"), tone: "primary", testID: "rej-choice-copy" },
      { key: SIGNED_MEANWHILE_KEYS.reset, label: t("est.rej.choice.reset"), testID: "rej-choice-reset" },
      { key: SIGNED_MEANWHILE_KEYS.later, label: t("est.rej.choice.later"), tone: "cancel", testID: "rej-choice-later" },
    ],
  };
}

type Toast = (text: string, undo?: GuardedUndo) => void;
export interface ChoiceDeps {
  copyRejectedEstimate: (rejectedId: string) => { estimateId: string; undo: GuardedUndo } | null;
  dismissRejected: (rejectedId: string) => GuardedUndo;
  toast: Toast;
  /** the editor of the new draft */
  open: (estimateId: string) => void;
  online: boolean;
  t: (key: string, params?: Record<string, unknown>) => string;
  /** #2715 Ж7: the number of the signed estimate — the copy's toast says what it is a copy of and what to do next */
  signedNumber?: string;
}

/** what a press in the window does (pure, unit-tested). «Позже» (or the way back) — nothing. */
export function runSignedMeanwhileChoice(key: string | null, r: RejectedOp, d: ChoiceDeps): void {
  if (key === SIGNED_MEANWHILE_KEYS.copy) {
    const made = d.copyRejectedEstimate(r.id);
    // the store made nothing (no right here, no edits): no «copy is ready» and no empty editor
    if (!made) return;
    // «Сделать копию» destroys nothing — a draft appears, the edits are kept in it: no «Вернуть» (rule 5 is for what is lost) and
    // online the copy is on the server at once, where the store's undo is too late. Taking the draft away is #2419 (delete a draft).
    // A second press finds no card (the store took it) → null above: one copy only
    // #795: a copy of an estimate changed elsewhere is no «send it to the client» — just the draft
    const ofSigned = d.signedNumber && r.reason !== "estimate_changed_meanwhile" && r.reason !== "estimate_not_saved";
    d.toast(d.online ? (ofSigned ? d.t("est.rej.choice.copiedOf", { n: d.signedNumber }) : d.t("est.rej.choice.copied")) : d.t("offline.queued"));
    d.open(made.estimateId);
  } else if (key === SIGNED_MEANWHILE_KEYS.reset) {
    d.toast(d.t("est.rej.choice.resetDone"), d.dismissRejected(r.id));
  }
}

/**
 * #2715 М4: the press as a whole — the window, then what was chosen. What it acts on is read AFTER the answer (`deps()`), not
 * from the render that opened the window: the network may come or go and the card may change while the window is open.
 */
export async function chooseSignedMeanwhile(ask: (q: ConfirmAsk) => Promise<string | null>, q: ConfirmAsk, r: RejectedOp, deps: () => ChoiceDeps): Promise<void> {
  const key = await ask(q);
  runSignedMeanwhileChoice(key, r, deps());
}
