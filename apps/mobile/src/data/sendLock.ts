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
  try {
    await l.request(SEND_LOCK, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      ran = true;
      await run();
    });
  } catch (e) {
    // the send itself threw: the error comes out (the lock is gone already)
    if (ran) throw e;
    // the browser refused the lock itself (a sandboxed frame — SecurityError): the send runs as without Web Locks —
    // never no send at all (review №М1)
    await run();
    return true;
  }
  return ran;
}

/** this platform has the lock (the web of today): only then is the outbox merged across windows — without it both windows
 *  would send each other's ops (review of #4367 №3) */
export const hasSendLock = (): boolean => locks() !== null;

/**
 * The op the window holding the lock is sending now, on the device (review of #4367 №1, №2): another window must not
 * take it back («Убрать», «Отменить») nor fold a newer write into it — its own `inFlight` says nothing of the other
 * window's send. `{ id, at }`; older than SENDING_STALE_MS (the sender's tab closed mid-send) — not taken; the next
 * window that takes the lock clears it.
 */
export const SENDING_KEY = "octo.outbox.sending.v1";
export const SENDING_STALE_MS = 120_000;
type Ls = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void };
function ls(): Ls | null {
  const l = (globalThis as { localStorage?: Partial<Ls> }).localStorage;
  return l && typeof l.getItem === "function" && typeof l.setItem === "function" && typeof l.removeItem === "function" ? (l as Ls) : null;
}
/** the sender: `id` is on its way (null — nothing now); synchronous, the web only */
export function markSending(id: string | null, now = Date.now()): void {
  const l = ls();
  if (!l || !hasSendLock()) return;
  try {
    if (id) l.setItem(SENDING_KEY, JSON.stringify({ id, at: now }));
    else l.removeItem(SENDING_KEY);
  } catch {
    /* the device refuses: the guards fall back to this window's own `inFlight` */
  }
}
/** the op another window is sending now (or null) */
export function sendingElsewhere(now = Date.now()): string | null {
  const l = ls();
  if (!l || !hasSendLock()) return null;
  try {
    const v = JSON.parse(l.getItem(SENDING_KEY) ?? "null") as { id?: unknown; at?: unknown } | null;
    if (!v || typeof v.id !== "string" || typeof v.at !== "number" || now - v.at > SENDING_STALE_MS) return null;
    return v.id;
  } catch {
    return null;
  }
}
