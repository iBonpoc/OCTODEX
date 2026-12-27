/** unit:useSyncSay — #5509: «Ждёт отправки» comes by itself when a change has waited 30 s: nothing else draws the screen again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
const store = { online: true, link: "ok", queue: [] as { at: string }[], stuckOps: [] as unknown[], queueMovedAt: 0 };
vi.mock("@/data/store", () => ({ useStore: () => store }));

import { render, type Root } from "./support/miniReact";
import { useSyncSay } from "../src/data/useSyncSay";

let root: Root<object>;
const said = () => (root.out as ReturnType<typeof useSyncSay>).state;
const flush = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
beforeEach(() => void (store.queueMovedAt = 0));
beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-26T20:00:00.000Z") }));
afterEach(() => { root.unmount(); vi.useRealTimers(); });

describe("unit:useSyncSay", () => {
  it("quiet for 30 s, then said without a new render from outside; sent — gone", async () => {
    store.queue = [{ at: new Date().toISOString() }];
    root = render(useSyncSay as unknown as (p: object) => unknown, {});
    expect(said()).toBeNull();
    await flush(29_999);
    expect(said()).toBeNull();
    await flush(1);
    expect(said()).toBe("sending");
    store.queue = [];
    root.rerender({});
    expect(said()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("counted from the oldest one left: that one gone, the next has its own 30 s", async () => {
    const old = { at: new Date(Date.now() - 20_000).toISOString() };
    const next = { at: new Date().toISOString() };
    store.queue = [old, next];
    root = render(useSyncSay as unknown as (p: object) => unknown, {});
    await flush(5000);
    store.queue = [next];
    root.rerender({});
    await flush(10_000);
    expect(said()).toBeNull();
    await flush(15_000);
    expect(said()).toBe("sending");
  });
  it("after an hour without the network: quiet when it is back and while the queue goes; it stops for 30 s — said (review №3)", async () => {
    const hour = { at: new Date(Date.now() - 3_600_000).toISOString() };
    Object.assign(store, { online: false, link: "offline", queue: [hour, hour, hour] });
    root = render(useSyncSay as unknown as (p: object) => unknown, {});
    expect(said()).toBe("offline");
    Object.assign(store, { online: true, link: "ok", queueMovedAt: Date.now() });
    root.rerender({});
    expect(said()).toBeNull();
    await flush(20_000);
    Object.assign(store, { queue: [hour, hour], queueMovedAt: Date.now() }); // one went
    root.rerender({});
    await flush(29_999);
    expect(said()).toBeNull();
    await flush(1);
    expect(said()).toBe("sending");
  });
});
