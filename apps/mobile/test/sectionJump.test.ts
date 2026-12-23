/** #5132: the wiring of a tab press — a frame, then the UI thread, then the router; dismissTo or navigate; the web goes straight. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ log: [] as string[], frames: [] as (() => void)[], ui: [] as (() => void)[], platform: { OS: "ios" } }));
vi.mock("react-native", () => ({ Platform: h.platform }));
vi.mock("expo-router", () => ({
  router: { navigate: (x: string) => void h.log.push(`navigate ${x}`), dismissTo: (x: string) => void h.log.push(`dismissTo ${x}`) },
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnUI: (fn: (...a: unknown[]) => void, ...a: unknown[]) => {
    h.log.push("ui");
    h.ui.push(() => fn(...a));
  },
  scheduleOnRN: (fn: () => void) => {
    h.log.push("rn");
    fn();
  },
}));

const TABS = { name: "(tabs)" };
const MONEY = { name: "invoice/index" };
const LIST = { name: "module/[key]/[screen]", params: { key: "gutters", screen: "list" } };
const CLIENT = { name: "client/[id]", params: { id: "c1" } };

async function load(...routes: { name: string; params?: object }[]) {
  const { setNavState } = await import("../src/nav/go");
  const at = (...r: typeof routes) => setNavState({ routeNames: ["(tabs)"], routes: r, index: r.length - 1 });
  at(...routes);
  return { at, ...(await import("../src/nav/sectionJump")) };
}
/** the frame and then the UI thread answer */
const native = () => {
  h.frames.shift()!();
  h.ui.shift()!();
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    h.log.push("frame");
    h.frames.push(cb);
  });
  h.log.length = h.frames.length = h.ui.length = 0;
  h.platform.OS = "ios";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("jumpToTab", () => {
  it("the flag, a frame, the UI thread — and only then the router", async () => {
    const m = await load(TABS);
    m.jumpToTab("/invoice");
    expect(m.tabJump.instant()).toBe(true);
    expect(h.log).toEqual(["frame"]);
    h.frames.shift()!();
    expect(h.log).toEqual(["frame", "ui"]);
    h.ui.shift()!();
    expect(h.log).toEqual(["frame", "ui", "rn", "navigate /invoice"]);
    m.at(TABS, MONEY);
    m.tabJump.settled(MONEY);
    expect(m.tabJump.instant()).toBe(false);
  });
  it("from a card — dismissTo", async () => {
    const m = await load(TABS, CLIENT);
    m.jumpToTab("/clients");
    native();
    expect(h.log.at(-1)).toBe("dismissTo /clients");
  });
  it("the stack is read when it goes, not when the tab was pressed", async () => {
    const m = await load(TABS);
    m.jumpToTab("/invoice");
    m.at(TABS, CLIENT);
    native();
    expect(h.log.at(-1)).toBe("dismissTo /invoice");
  });
  it("a tab from a tab, or the tab we are on — at once, no flag", async () => {
    const m = await load(TABS);
    m.jumpToTab("/clients");
    m.at(TABS, MONEY);
    m.jumpToTab("/invoice");
    expect(h.log).toEqual(["navigate /clients", "dismissTo /invoice"]);
    expect(m.tabJump.instant()).toBe(false);
  });
  it("«Клиенты» → «Деньги» → «Клиенты» in a row: «Клиенты» stays, «Деньги» never opens", async () => {
    const m = await load(TABS);
    m.jumpToTab("/invoice");
    expect(m.tabJump.busy()).toBe(true);
    m.jumpToTab("/clients");
    native();
    expect(h.log.filter((x) => /navigate|dismissTo/.test(x))).toEqual(["navigate /clients"]);
    expect(m.tabJump.instant()).toBe(false);
  });
  it("the native side is silent: the guard of the token opens the tab and drops the flag", async () => {
    const { motion } = await import("@octo/design-tokens");
    const m = await load(TABS);
    m.jumpToTab("/invoice");
    vi.advanceTimersByTime(motion.tabJumpGuardMs - 1);
    expect(h.log).toEqual(["frame"]);
    vi.advanceTimersByTime(1);
    expect(h.log).toEqual(["frame", "navigate /invoice"]);
    vi.advanceTimersByTime(motion.tabJumpGuardMs);
    expect(m.tabJump.instant()).toBe(false);
  });
});

describe("jumpToSection (the side menu)", () => {
  it("always navigate — back returns to where the menu was pressed", async () => {
    const m = await load(TABS, CLIENT);
    m.jumpToSection("/invoice");
    native();
    expect(h.log.at(-1)).toBe("navigate /invoice");
  });
  it("another screen of the same route is a push: with the flag; the same screen — without", async () => {
    const m = await load(TABS, LIST);
    m.jumpToSection("/module/gutters/list");
    expect(h.log).toEqual(["navigate /module/gutters/list"]);
    m.jumpToSection("/module/gutters/prices");
    expect(m.tabJump.instant()).toBe(true);
  });
});

describe("the web", () => {
  it("straight to the router: no flag, no wait", async () => {
    h.platform.OS = "web";
    const m = await load(TABS);
    m.jumpToTab("/invoice");
    m.jumpToSection("/jobs");
    expect(h.log).toEqual(["navigate /invoice", "navigate /jobs"]);
    expect(m.tabJump.instant()).toBe(false);
  });
});
