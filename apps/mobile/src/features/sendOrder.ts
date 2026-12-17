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
