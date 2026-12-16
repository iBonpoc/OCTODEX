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

/** the browser refused the lock itself once (a sandboxed frame — SecurityError): no lock in this window from then on,
 *  so the outbox is not merged across windows either (review of #4422 №3) */
let refused = false;

/** `run` under the lock; `false` — another window holds it now (nothing run: try again on the next round) */
export async function withSendLock(run: () => Promise<void>): Promise<boolean> {
  const l = locks();
  if (!l || refused) {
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
    // the browser refused the lock itself: the send runs as without Web Locks — never no send at all (review №М1)
    refused = true;
    await run();
    return true;
  }
  return ran;
}

/** this platform has the lock (the web of today): only then is the outbox merged across windows — without it both windows
 *  would send each other's ops (review of #4367 №3) */
export const hasSendLock = (): boolean => !refused && locks() !== null;
/** tests: a new window */
export const resetSendLock = () => void (refused = false);

/**
 * The mark of the window holding the lock, on the device: `id` — the op it is sending now (review of #4367 №1, №2):
 * another window must not take it back («Убрать», «Отменить») nor fold a newer write into it — its own `inFlight` says
 * nothing of the other window's send; older than SENDING_STALE_MS (the sender's tab closed mid-send) — not taken, and a
 * send that lasts longer keeps it fresh (keepMarked, review of #4422 №2). `sent` — ops sent whose removal the device
 * refused (full storage, review of #4422 №1): the next window that takes the lock drops them, never sends them again.
 */
export const SENDING_KEY = "octo.outbox.sending.v1";
export const SENDING_STALE_MS = 120_000;
export const SENDING_BEAT_MS = 30_000;
type Ls = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void };
type Mark = { id: string | null; at: number; sent?: string[] };
function ls(): Ls | null {
  const l = (globalThis as { localStorage?: Partial<Ls> }).localStorage;
  return l && typeof l.getItem === "function" && typeof l.setItem === "function" && typeof l.removeItem === "function" ? (l as Ls) : null;
}
function readMark(): Mark | null {
  const l = ls();
  if (!l || !hasSendLock()) return null;
  try {
    const v = JSON.parse(l.getItem(SENDING_KEY) ?? "null") as Partial<Mark> | null;
    if (!v || typeof v.at !== "number") return null;
    const sent = Array.isArray(v.sent) ? v.sent.filter((x): x is string => typeof x === "string") : [];
    return { id: typeof v.id === "string" ? v.id : null, at: v.at, ...(sent.length ? { sent } : {}) };
  } catch {
    return null;
  }
}
function writeMark(m: Mark): void {
  const l = ls();
  if (!l || !hasSendLock()) return;
  try {
    if (!m.id && !m.sent?.length) l.removeItem(SENDING_KEY);
    else l.setItem(SENDING_KEY, JSON.stringify(m));
  } catch {
    /* the device refuses: the guards fall back to this window's own `inFlight` */
  }
}
/** the sender: `id` is on its way (null — nothing now); the ops owed (`sent`) stay; synchronous, the web only */
export function markSending(id: string | null, now = Date.now()): void {
  const sent = readMark()?.sent;
  writeMark({ id, at: now, ...(sent ? { sent } : {}) });
}
/** marks `id` now and again every SENDING_BEAT_MS until the returned stop (a send that takes minutes — a photo) */
export function keepMarked(id: string): () => void {
  markSending(id);
  const t = setInterval(() => markSending(id), SENDING_BEAT_MS);
  return () => clearInterval(t);
}
/** the op another window is sending now (or null) */
export function sendingElsewhere(now = Date.now()): string | null {
  const m = readMark();
  return m && m.id && now - m.at <= SENDING_STALE_MS ? m.id : null;
}
/** ops sent whose removal is not on the device yet (any age: they were sent — dropping them is always right) */
export const sentOwed = (): string[] => readMark()?.sent ?? [];
/** the outbox write that removes them was refused: kept in the mark */
export function noteSent(ids: string[], now = Date.now()): void {
  if (!ids.length) return;
  const m = readMark();
  writeMark({ id: m?.id ?? null, at: m?.at ?? now, sent: [...new Set([...(m?.sent ?? []), ...ids])] });
}
/** the outbox is on the device without them: nothing owed */
export function clearSent(): void {
  const m = readMark();
  if (m?.sent) writeMark({ id: m.id, at: m.at });
}
