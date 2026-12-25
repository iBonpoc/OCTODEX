/**
 * #1662 (audit decision 15.11, the director's review of #1693): what the sign-out window says. Two kinds of «unsent», two lines:
 * the queue («Не отправлено: N» — it goes out when the network is there, and it stays on the phone through a sign-out: only its
 * owner sends it) and the estimate drafts («Черновики: M» — only on this device; a sign-out erases them if the person says so).
 * A line only when its number is above zero; nothing above zero — no window. The one destructive button, «Выйти и стереть»,
 * is about the drafts: with none there is nothing to erase and the exit is a plain «Выйти».
 * #5152: a third line — the changes the server refused (also only on this device), erased by the same choice.
 * #786 Ф-1б: the queue line says how many of it are photos («Не отправлено: N, из них фото: K») — never more than N.
 */
export interface SignOutPlan {
  /** the window is shown */
  ask: boolean;
  queue: number;
  /** of `queue`, the photos (0 — the line names none) */
  photos: number;
  drafts: number;
  /** the changes the server refused, still on this device */
  refused: number;
  /** what the exit button does: erase the drafts too, or only sign out */
  exit: "wipe" | "leave";
}
export function signOutPlan(queue: number, drafts: number, photos = 0, refused = 0): SignOutPlan {
  const q = Math.max(0, Math.floor(queue));
  const d = Math.max(0, Math.floor(drafts));
  const p = Math.min(q, Math.max(0, Math.floor(photos)));
  const r = Math.max(0, Math.floor(refused));
  return { ask: q + d + r > 0, queue: q, photos: p, drafts: d, refused: r, exit: d + r > 0 ? "wipe" : "leave" };
}

/** the words of the queue line: a device that refuses to write the queue is not promised to keep it (#5362) */
export function queueWords(plan: Pick<SignOutPlan, "photos">, notSaved: boolean) {
  if (notSaved) return plan.photos > 0 ? ("signout.queuePhotosUnsaved" as const) : ("signout.queueUnsaved" as const);
  return plan.photos > 0 ? ("signout.queuePhotos" as const) : ("signout.queue" as const);
}
