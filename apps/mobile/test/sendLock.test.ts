/**
 * #4367: the outbox is sent by one window at a time (Web Locks `ifAvailable`). The browser's lock manager is a stand-in
 * that behaves as the spec says: one holder per name; `ifAvailable` and held — the callback gets null at once; the lock
 * goes when the callback's promise settles, fulfilled or rejected.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearSent, hasSendLock, keepMarked, markSending, noteSent, resetSendLock, SEND_LOCK, SENDING_KEY, sendingElsewhere, SENDING_STALE_MS, sentOwed, withSendLock } from "../src/data/sendLock";

const held = new Set<string>();
const asked: { name: string; ifAvailable?: boolean }[] = [];
const locks = {
  request: async (name: string, opts: { ifAvailable?: boolean }, cb: (lock: unknown) => Promise<unknown>) => {
    asked.push({ name, ifAvailable: opts.ifAvailable });
    if (held.has(name)) return cb(null);
    held.add(name);
    try {
      return await cb({ name });
    } finally {
      held.delete(name);
    }
  },
};
const setNavigator = (v: unknown) => Object.defineProperty(globalThis, "navigator", { value: v, configurable: true, writable: true });

afterEach(() => {
  resetSendLock();
  vi.useRealTimers();
  delete (globalThis as Record<string, unknown>).localStorage;
  held.clear();
  asked.length = 0;
  setNavigator(undefined);
});

describe("unit:sendLock — one window sends at a time (#4367)", () => {
  it("runs under the site's lock, asked without waiting", async () => {
    setNavigator({ locks });
    let inside = false;
    expect(await withSendLock(async () => void (inside = held.has(SEND_LOCK)))).toBe(true);
    expect(inside).toBe(true);
    expect(asked).toEqual([{ name: SEND_LOCK, ifAvailable: true }]);
    expect(held.size).toBe(0);
  });

  it("the lock held by another window: nothing runs, false (the next round tries again)", async () => {
    setNavigator({ locks });
    held.add(SEND_LOCK);
    let ran = false;
    expect(await withSendLock(async () => void (ran = true))).toBe(false);
    expect(ran).toBe(false);
  });

  it("two rounds at once: one runs, the other skips", async () => {
    setNavigator({ locks });
    let n = 0;
    let open!: () => void;
    const first = withSendLock(() => new Promise<void>((r) => ((open = r), n++)));
    expect(await withSendLock(async () => void n++)).toBe(false);
    open();
    expect(await first).toBe(true);
    expect(n).toBe(1);
  });

  it("the send throws: the error comes out and the lock is let go — the next round runs", async () => {
    setNavigator({ locks });
    await expect(withSendLock(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(held.size).toBe(0);
    let ran = false;
    expect(await withSendLock(async () => void (ran = true))).toBe(true);
    expect(ran).toBe(true);
  });

  it("no Web Locks (the phone, an old Safari): runs as before, without a lock", async () => {
    setNavigator({});
    let ran = false;
    expect(await withSendLock(async () => void (ran = true))).toBe(true);
    expect(ran).toBe(true);
    setNavigator(undefined);
    expect(await withSendLock(async () => {})).toBe(true);
  });

  it("the browser refuses the lock itself (a sandboxed frame): sent as without Web Locks — never no send at all", async () => {
    setNavigator({ locks: { request: async () => Promise.reject(Object.assign(new Error("denied"), { name: "SecurityError" })) } });
    let ran = false;
    expect(await withSendLock(async () => void (ran = true))).toBe(true);
    expect(ran).toBe(true);
    // from then on: no lock in this window, so its outbox is not merged across windows either (review of #4422 №3)
    expect(hasSendLock()).toBe(false);
  });

  it("the mark of a send: seen by the other windows, cleared, old marks (a tab closed mid-send) not taken", async () => {
    const ls = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
    setNavigator({ locks });
    markSending("o1", 1000);
    expect(sendingElsewhere(1000)).toBe("o1");
    expect(sendingElsewhere(1000 + SENDING_STALE_MS + 1)).toBe(null);
    markSending(null);
    expect(sendingElsewhere(1000)).toBe(null);
    setNavigator({}); // no Web Locks: no marks at all (the phone)
    markSending("o2", 1000);
    expect(ls.size).toBe(0);
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  const withLs = () => {
    const ls = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
    setNavigator({ locks });
    return ls;
  };

  it("a send longer than SENDING_STALE_MS (a photo on a slow network): the mark is kept fresh — the other window still sees it (review of #4422 №2)", () => {
    vi.useFakeTimers();
    withLs();
    const stop = keepMarked("o1");
    vi.advanceTimersByTime(SENDING_STALE_MS + 60_000);
    expect(sendingElsewhere()).toBe("o1");
    stop();
    vi.advanceTimersByTime(SENDING_STALE_MS + 1);
    expect(sendingElsewhere()).toBe(null); // the sender's tab closed: not taken after the stale time
  });

  it("ops owed (the sender's outbox write refused): kept across marks, cleared once written", () => {
    const ls = withLs();
    noteSent(["o1"]);
    markSending("o2");
    markSending(null);
    noteSent(["o3", "o1"]);
    expect(sentOwed()).toEqual(["o1", "o3"]);
    expect(sendingElsewhere()).toBe(null);
    clearSent();
    expect(sentOwed()).toEqual([]);
    expect(ls.has(SENDING_KEY)).toBe(false);
  });
});

