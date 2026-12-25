// #5358: the web's «Обновить» strip closed with «×» comes back — on a yet newer build of the site, or in 4 hours.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_FOR_MS, shouldCheck, stripReturns } from "../src/features/updateRules";

// the state is read through the app's own hook: outside React it is the store's snapshot
vi.mock("react", () => ({ useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("expo-updates", () => ({ isEnabled: false }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "" }));
vi.mock("@/config/version", () => ({ BUILD: 100, BUILT_AT: "2026-12-25T00:00:00Z" }));
vi.mock("@/data/persist", () => ({ flushAllWriters: () => {} }));
vi.mock("@/ui/dirtySheets", () => ({ settleDirtySheets: async () => true }));

let build = 101;
async function load() {
  vi.resetModules();
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ build, builtAt: `b${build}` }) }));
  const m = await import("../src/features/appUpdate");
  return { ...m, shown: () => m.useUpdateState().downloaded && !m.useUpdateState().hidden };
}

describe("the closed strip comes back (#5358)", () => {
  beforeEach(() => {
    build = 101;
    vi.useFakeTimers({ now: new Date("2026-12-25T12:00:00Z") });
  });

  it("stays closed while the site serves the same build", async () => {
    const u = await load();
    await u.checkForUpdate("manual");
    expect(u.shown()).toBe(true);
    u.hideStrip();
    await u.checkForUpdate("manual");
    expect(u.shown()).toBe(false);
  });

  it("comes back when the site serves a build newer than the closed one", async () => {
    const u = await load();
    await u.checkForUpdate("manual");
    u.hideStrip();
    build = 102;
    await u.checkForUpdate("manual");
    expect(u.shown()).toBe(true);
  });

  it("comes back in 4 hours", async () => {
    const u = await load();
    await u.checkForUpdate("manual");
    u.hideStrip();
    vi.advanceTimersByTime(HIDDEN_FOR_MS - 60_000);
    await u.checkForUpdate("manual");
    expect(u.shown()).toBe(false);
    vi.advanceTimersByTime(60_000);
    await u.checkForUpdate("manual");
    expect(u.shown()).toBe(true);
  });

  it("a tab back from the browser's cache looks at once", () => {
    expect(shouldCheck({ reason: "restored", now: 1000, lastAt: 999, web: true })).toBe(true);
  });

  it("the rule alone", () => {
    const v = (n: number) => ({ build: n, builtAt: "" });
    expect(stripReturns({ hiddenAt: 0, hidden: v(1), served: v(1), now: 1 })).toBe(false);
    expect(stripReturns({ hiddenAt: 0, hidden: v(1), served: null, now: 1 })).toBe(false);
    expect(stripReturns({ hiddenAt: 0, hidden: v(1), served: v(2), now: 1 })).toBe(true);
  });
});
