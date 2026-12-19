/**
 * #1883 (C-03, C-18): what goes to the client by the phone's own SMS / mail is marked only once that window opened — the
 * phone never learns whether the message was really sent (iOS tells nothing), but a window that did not open sent nothing.
 * Pure order of the steps; the screens give the steps (EstimateCard useSendGo, useRemind, InvoiceCard). Unit: test/sendOrder.test.ts.
 */
export async function deliverThenMark<R, U>(ready: () => R | null, deliver: (r: R) => Promise<boolean>, mark: (r: R) => U): Promise<U | null> {
  const r = ready();
  if (r === null) return null;
  if (!(await deliver(r))) return null;
  return mark(r);
}

/** an opening of SMS / mail: on success `done` (log it, say so), on failure `failed` (say the window did not open) */
export function openThen(open: Promise<unknown>, done: () => void, failed: () => void): Promise<void> {
  return open.then(done, failed);
}

/**
 * #4828 (founder 19.12: a link sent by SMS opened as «Ссылка больше не действует», the same link copied later worked): a NEW link must
 * be on the server before it leaves the phone — Safari on an iPhone freezes the page the moment «Messages» opens, so the queue
 * never reached the server while the client already tapped the link. The order is publish → open → mark:
 *   needsPublish — the token is new (a draft, a revoked link): the send goes to the queue and we WAIT for the server (`confirm`);
 *   no network / no answer in time / refused — the window is NOT opened and the send is taken back (`undo`), the person is told why;
 *   the window did not open — the send is taken back too (#1883 C-03: «sent» only once the window opened);
 *   the token is already live (a sent estimate sent again) — as before: window, then mark.
 * Pure order of the steps; the screen gives the steps. Unit: test/sendOrder.test.ts.
 */
export type SendResult<U> =
  | { status: "sent"; undo: U }
  | { status: "none" } // it may not go (do not service, notes) or a repeat's window did not open — said by the caller
  | { status: "offline" | "slow" | "refused" | "windowFailed" };

export async function publishDeliverMark<R, U extends () => void>(o: {
  ready: () => R | null;
  needsPublish: (r: R) => boolean;
  online: () => boolean;
  /** puts the send into the queue (store.sendEstimate); its undo takes it back */
  commit: (r: R) => U;
  /** waits for the server: «done» it has the link, «waiting» no answer in time, «refused» it said no */
  confirm: (r: R) => Promise<"done" | "waiting" | "refused">;
  deliver: (r: R) => Promise<boolean>;
}): Promise<SendResult<U>> {
  const r = o.ready();
  if (r === null) return { status: "none" };
  if (!o.needsPublish(r)) {
    if (!(await o.deliver(r))) return { status: "none" };
    return { status: "sent", undo: o.commit(r) };
  }
  if (!o.online()) return { status: "offline" };
  const undo = o.commit(r);
  const state = await o.confirm(r);
  if (state !== "done") {
    undo();
    return { status: state === "refused" ? "refused" : "slow" };
  }
  if (!(await o.deliver(r))) {
    undo();
    return { status: "windowFailed" };
  }
  return { status: "sent", undo };
}
