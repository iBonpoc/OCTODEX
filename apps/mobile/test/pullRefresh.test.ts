/** #4557 (DS §14.6 «Потянуть, чтобы обновить»): what the lists' pull does — ui/pullRefreshRule.ts. */
import { describe, expect, it, vi } from "vitest";
import { pullRefreshPlan, runPullRefresh } from "../src/ui/pullRefreshRule";

describe("pull to refresh", () => {
  it("cloud and online — read the server; offline — the toast; the demo — nothing", () => {
    expect(pullRefreshPlan({ mode: "cloud", online: true })).toBe("read");
    expect(pullRefreshPlan({ mode: "cloud", online: false })).toBe("offline");
    expect(pullRefreshPlan({ mode: "demo", online: true })).toBe("demo");
    expect(pullRefreshPlan({ mode: "demo", online: false })).toBe("demo");
  });
  it("«read» waits for the store's refresh (the indicator spins until the answer)", async () => {
    let done = false;
    const refresh = vi.fn(() => new Promise<void>((r) => setTimeout(() => ((done = true), r()), 5)));
    const offline = vi.fn();
    await runPullRefresh("read", { send: vi.fn(() => Promise.resolve()), refresh, offline, wait: vi.fn(() => Promise.resolve()) });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(done).toBe(true);
    expect(offline).not.toHaveBeenCalled();
  });
  it("a failed read stops the pull without throwing (the store says its own errors)", async () => {
    const refresh = vi.fn(() => Promise.reject(new Error("500")));
    await expect(runPullRefresh("read", { send: vi.fn(() => Promise.resolve()), refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) })).resolves.toBeUndefined();
  });
  it("offline says so and reads nothing — the screen keeps what it shows (rule 6)", async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const offline = vi.fn();
    await runPullRefresh("offline", { send: vi.fn(() => Promise.resolve()), refresh, offline, wait: vi.fn(() => Promise.resolve()) });
    expect(offline).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("the demo: the gesture is there and touches nothing", async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const offline = vi.fn();
    const wait = vi.fn(() => Promise.resolve());
    await runPullRefresh("demo", { send: vi.fn(() => Promise.resolve()), refresh, offline, wait });
    expect(wait).toHaveBeenCalledTimes(1); // the indicator is seen to answer (motion.durSlow)
    expect(refresh).not.toHaveBeenCalled();
    expect(offline).not.toHaveBeenCalled();
  });
  it("«read» sends my waiting changes first, then reads the server (flush → refresh)", async () => {
    const order: string[] = [];
    const send = vi.fn(() => new Promise<void>((r) => setTimeout(() => (order.push("send"), r()), 5)));
    const refresh = vi.fn(() => (order.push("refresh"), Promise.resolve()));
    await runPullRefresh("read", { send, refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) });
    expect(order).toEqual(["send", "refresh"]);
  });
  it("a failed send still reads the server; offline and the demo send nothing", async () => {
    const refresh = vi.fn(() => Promise.resolve());
    await runPullRefresh("read", { send: vi.fn(() => Promise.reject(new Error("net"))), refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) });
    expect(refresh).toHaveBeenCalledTimes(1);
    const send = vi.fn(() => Promise.resolve());
    await runPullRefresh("offline", { send, refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) });
    await runPullRefresh("demo", { send, refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) });
    expect(send).not.toHaveBeenCalled();
  });
});
