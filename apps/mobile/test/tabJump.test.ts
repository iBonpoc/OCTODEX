/** #5132: a tab that is a screen of the root Stack changes at once — the order «flag → applied → navigate → ended → flag off». */
import { describe, expect, it } from "vitest";
import { appearedTop, createTabJump, landsOn, movesStack, type StackRoute } from "../src/nav/tabJump";

const GUARD = 1000;
const TABS: StackRoute = { name: "(tabs)" };
const MONEY: StackRoute = { name: "invoice/index" };
const module = (screen: string): StackRoute => ({ name: "module/[key]/[screen]", params: { key: "gutters", screen } });
const LIST = module("list");
const CLIENT: StackRoute = { name: "client/[id]", params: { id: "c1" } };
const HREF = { money: "/invoice", module: "/module/gutters/list", clients: "/clients", leads: "/leads?tab=leads" } as const;

/** the native side, the clock and the stack by hand; `log` — what happened, in order */
function rig(start: StackRoute = TABS) {
  const log: string[] = [];
  const waits: (() => void)[] = [];
  let top = start;
  let timers: { cb: () => void; at: number }[] = [];
  let now = 0;
  const j = createTabJump({
    top: () => top,
    afterApplied: (cb) => void waits.push(cb),
    later: (cb, ms) => {
      const t = { cb, at: now + ms };
      timers.push(t);
      return () => void (timers = timers.filter((x) => x !== t));
    },
    guardMs: GUARD,
  });
  j.subscribe(() => log.push(j.instant() ? "on" : "off"));
  return {
    j,
    log,
    waits,
    press: (tab: keyof typeof HREF) =>
      j.jump({ href: HREF[tab], how: () => (top.name === "(tabs)" ? "navigate" : "dismissTo"), run: () => void log.push(`${tab}${j.instant() ? "" : " (no flag)"}`) }),
    applied: () => waits.shift()!(),
    /** the navigation reached the state we read */
    at: (r: StackRoute) => void (top = r),
    /** … and its screen has appeared */
    ended: (r: StackRoute) => {
      top = r;
      j.settled(r);
    },
    tick: (ms: number) => {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      due.forEach((t) => t.cb());
    },
    timers: () => timers.length,
  };
}

describe("landsOn / movesStack", () => {
  it("the place on top, by the path and its params; the query does not count", () => {
    expect(landsOn(TABS, "/leads?tab=leads")).toBe(true);
    expect(landsOn(TABS, "/invoice")).toBe(false);
    expect(landsOn(MONEY, "/invoice?from=x")).toBe(true);
    expect(landsOn({ name: "invoice/[id]", params: { id: "i1" } }, "/invoice")).toBe(false);
    expect(landsOn(LIST, "/module/gutters/list")).toBe(true);
    expect(landsOn(module("draw"), "/module/gutters/list")).toBe(false);
    expect(landsOn({ name: "settings/profile" }, "/settings/profile")).toBe(true);
    expect(landsOn(undefined, "/clients")).toBe(false);
  });
  it("the same place never moves the stack, another one does", () => {
    for (const how of ["navigate", "dismissTo"] as const) {
      expect(movesStack(MONEY, "/invoice", how)).toBe(false);
      expect(movesStack(MONEY, "/clients", how)).toBe(true);
      expect(movesStack(MONEY, "/module/gutters/list", how)).toBe(true);
      expect(movesStack(undefined, "/clients", how)).toBe(true);
    }
    expect(movesStack(TABS, "/clients", "navigate")).toBe(false);
    expect(movesStack(TABS, "/invoice", "navigate")).toBe(true);
  });
  it("the same route with other params: navigate pushes a screen, dismissTo changes it in place", () => {
    expect(movesStack(module("draw"), "/module/gutters/list", "navigate")).toBe(true);
    expect(movesStack(module("draw"), "/module/gutters/list", "dismissTo")).toBe(false);
  });
});

describe("appearedTop: whose end it is", () => {
  const state = { index: 1, routes: [{ name: "(tabs)", key: "a" }, { name: "invoice/index", key: "b" }] };
  it("only the screen on top, only appearing", () => {
    expect(appearedTop({ data: { closing: false } }, "b", state)).toBe(state.routes[1]);
    expect(appearedTop({ data: { closing: true } }, "b", state)).toBeUndefined();
    expect(appearedTop({ data: { closing: false } }, "a", state)).toBeUndefined();
    expect(appearedTop({ data: { closing: false } }, "b", undefined)).toBeUndefined();
  });
});

describe("tab jump", () => {
  it("flag → applied → navigate → ended → flag off", () => {
    const r = rig();
    r.press("money");
    expect(r.log).toEqual(["on"]);
    r.applied();
    expect(r.log).toEqual(["on", "money"]);
    r.ended(MONEY);
    expect(r.log).toEqual(["on", "money", "off"]);
    expect(r.timers()).toBe(0);
  });

  it("between two tabs of the Tabs navigator: at once, no flag", () => {
    const r = rig();
    r.press("clients");
    expect(r.log).toEqual(["clients (no flag)"]);
    expect(r.waits).toHaveLength(0);
  });

  it("to the place we are at: no flag, nothing hangs", () => {
    const r = rig(MONEY);
    r.press("money");
    expect(r.log).toEqual(["money (no flag)"]);
    expect(r.timers()).toBe(0);
  });

  it("fast presses before the flag is applied: only the last tab opens, once", () => {
    const r = rig();
    r.press("money");
    r.press("module");
    expect(r.waits).toHaveLength(1);
    r.applied();
    expect(r.log).toEqual(["on", "module"]);
    r.ended(LIST);
    expect(r.log).toEqual(["on", "module", "off"]);
  });

  it("the last of the fast presses does not move the stack: it goes at once, the flag is off at once", () => {
    const r = rig();
    r.press("money");
    r.press("clients");
    expect(r.log).toEqual(["on", "off", "clients (no flag)"]);
    expect(r.timers()).toBe(0);
    // the native side answers late: «Деньги» does not open
    r.applied();
    expect(r.log).toHaveLength(3);
  });

  it("busy — a pressed tab has not opened yet", () => {
    const r = rig();
    expect(r.j.busy()).toBe(false);
    r.press("money");
    expect(r.j.busy()).toBe(true);
    r.applied();
    expect(r.j.busy()).toBe(true);
    r.at(MONEY);
    expect(r.j.busy()).toBe(false);
  });

  it("a press before the stack knows of the first one waits for it and then goes from the new place", () => {
    const r = rig();
    r.press("money");
    r.applied();
    r.press("clients");
    expect(r.log).toEqual(["on", "money"]);
    r.ended(MONEY);
    expect(r.log).toEqual(["on", "money", "off", "on"]);
    r.applied();
    expect(r.log).toEqual(["on", "money", "off", "on", "clients"]);
  });

  it("a press while the change still runs goes at once and keeps the flag for its own end", () => {
    const r = rig();
    r.press("money");
    r.applied();
    r.at(MONEY);
    r.tick(GUARD - 1);
    r.press("clients");
    expect(r.log).toEqual(["on", "money", "clients"]);
    // the first press's guard is gone: the flag is not dropped under the second
    r.tick(1);
    expect(r.j.instant()).toBe(true);
    r.ended(TABS);
    expect(r.log).toEqual(["on", "money", "clients", "off"]);
  });

  it("the end of an earlier change does not drop our flag: neither before we navigate nor before our screen is on top", () => {
    const r = rig(CLIENT);
    r.press("money");
    r.j.settled(CLIENT);
    // even the end of «Деньги» itself, just left by «Назад»: ours has not been sent
    r.j.settled(MONEY);
    expect(r.log).toEqual(["on"]);
    r.applied();
    r.j.settled(CLIENT);
    expect(r.log).toEqual(["on", "money"]);
    r.ended(MONEY);
    expect(r.log).toEqual(["on", "money", "off"]);
  });

  it("guard: no answer from the native side — the press is not lost, a late answer is not the next press's answer", () => {
    const r = rig();
    r.press("money");
    r.tick(GUARD);
    expect(r.log).toEqual(["on", "money"]);
    r.ended(MONEY);
    r.press("module");
    r.applied();
    expect(r.log).toEqual(["on", "money", "off", "on"]);
    r.applied();
    expect(r.log).toEqual(["on", "money", "off", "on", "module"]);
  });

  it("guard: the end never comes — the flag does not stick and the press that waited goes", () => {
    const r = rig();
    r.press("money");
    r.applied();
    r.press("clients");
    r.tick(GUARD);
    expect(r.log).toEqual(["on", "money", "off", "clients (no flag)"]);
  });

  it("a navigation that throws does not leave the flag on", () => {
    const r = rig();
    r.j.jump({ href: "/invoice", how: () => "navigate", run: () => { throw new Error("no route"); } });
    expect(() => r.applied()).toThrow("no route");
    r.tick(GUARD);
    expect(r.j.instant()).toBe(false);
  });
});
