/**
 * #4367 (К1): one window sends the outbox at a time. On the web two windows of the site (two tabs, a tab and the
 * home-screen app) share one outbox on the device (persist.ts merges it by id); without a lock both would send the same
 * ops — an insert or an RPC twice. The browser's Web Locks: one holder per site; a window that does not get it at once
 * skips this round (its next round comes by the usual schedule — the store's tick); the browser lets the lock go when the
 * holder's tab closes or the callback ends, thrown or not. No Web Locks (the phone — one app, one window; an old Safari
 * before 15.4) — the send runs as before, without a lock.
 */
export const SEND_LOCK = "octo.outbox.send";

interface Locks {
  request: (name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => Promise<unknown>) => Promise<unknown>;
}
function locks(): Locks | null {
  const l = (globalThis as { navigator?: { locks?: { request?: unknown } } }).navigator?.locks;
  return l && typeof l.request === "function" ? (l as Locks) : null;
}

/** `run` under the lock; `false` — another window holds it now (nothing run: try again on the next round) */
export async function withSendLock(run: () => Promise<void>): Promise<boolean> {
  const l = locks();
  if (!l) {
    await run();
    return true;
  }
  let ran = false;
  await l.request(SEND_LOCK, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    ran = true;
    await run();
  });
  return ran;
}
