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
    await runPullRefresh("read", { refresh, offline, wait: vi.fn(() => Promise.resolve()) });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(done).toBe(true);
    expect(offline).not.toHaveBeenCalled();
  });
  it("a failed read stops the pull without throwing (the store says its own errors)", async () => {
    const refresh = vi.fn(() => Promise.reject(new Error("500")));
    await expect(runPullRefresh("read", { refresh, offline: vi.fn(), wait: vi.fn(() => Promise.resolve()) })).resolves.toBeUndefined();
  });
  it("offline says so and reads nothing — the screen keeps what it shows (rule 6)", async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const offline = vi.fn();
    await runPullRefresh("offline", { refresh, offline, wait: vi.fn(() => Promise.resolve()) });
    expect(offline).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("the demo: the gesture is there and touches nothing", async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const offline = vi.fn();
    const wait = vi.fn(() => Promise.resolve());
    await runPullRefresh("demo", { refresh, offline, wait });
    expect(wait).toHaveBeenCalledTimes(1); // the indicator is seen to answer (motion.durSlow)
    expect(refresh).not.toHaveBeenCalled();
    expect(offline).not.toHaveBeenCalled();
  });
});
