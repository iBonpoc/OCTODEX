/**
 * #4367: the outbox is sent by one window at a time (Web Locks `ifAvailable`). The browser's lock manager is a stand-in
 * that behaves as the spec says: one holder per name; `ifAvailable` and held — the callback gets null at once; the lock
 * goes when the callback's promise settles, fulfilled or rejected.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SEND_LOCK, withSendLock } from "../src/data/sendLock";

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
});
