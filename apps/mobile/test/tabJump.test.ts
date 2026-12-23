/** #5132: a tab that is a screen of the root Stack changes at once — the order «flag → applied → navigate → ended → flag off». */
import { describe, expect, it } from "vitest";
import { createTabJump, movesStack } from "../src/nav/tabJump";

const GUARD = 1000;

/** the native side and the clock by hand; `log` — what happened, in order */
function rig() {
  const log: string[] = [];
  const waits: (() => void)[] = [];
  let timers: { cb: () => void; at: number }[] = [];
  let now = 0;
  const j = createTabJump({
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
    go: (name: string, stack = true) => j.jump(() => void log.push(`${name}${j.instant() ? "" : " (no flag)"}`), stack),
    applied: () => waits.shift()!(),
    tick: (ms: number) => {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      due.forEach((t) => t.cb());
    },
    timers: () => timers.length,
  };
}

describe("movesStack", () => {
  it("only a tab from the tabs leaves the root stack alone", () => {
    expect(movesStack(["(tabs)"], "/leads?tab=leads")).toBe(false);
    expect(movesStack(["client/[id]", "(tabs)"], "/clients")).toBe(false);
    expect(movesStack(["(tabs)"], "/invoice")).toBe(true);
    expect(movesStack(["(tabs)"], "/module/gutters/list")).toBe(true);
    expect(movesStack(["(tabs)", "invoice/index"], "/clients")).toBe(true);
    expect(movesStack(["(tabs)", "invoice/index"], "/module/gutters/list")).toBe(true);
    expect(movesStack([], "/clients")).toBe(true);
  });
});

describe("tab jump", () => {
  it("flag → applied → navigate → ended → flag off", () => {
    const r = rig();
    r.go("money");
    expect(r.log).toEqual(["on"]);
    r.applied();
    expect(r.log).toEqual(["on", "money"]);
    r.j.settled();
    expect(r.log).toEqual(["on", "money", "off"]);
    expect(r.timers()).toBe(0);
  });

  it("between two tabs of the Tabs navigator: at once, no flag", () => {
    const r = rig();
    r.go("clients", false);
    expect(r.log).toEqual(["clients (no flag)"]);
    expect(r.waits).toHaveLength(0);
  });

  it("fast presses before the flag is applied: only the last tab opens, once", () => {
    const r = rig();
    r.go("money");
    r.go("module");
    r.go("clients", false);
    expect(r.waits).toHaveLength(1);
    r.applied();
    expect(r.log).toEqual(["on", "clients"]);
    r.tick(GUARD);
    expect(r.log).toEqual(["on", "clients", "off"]);
  });

  it("a press while the change runs goes at once and keeps the flag for its own end", () => {
    const r = rig();
    r.go("money");
    r.applied();
    r.tick(GUARD - 1);
    r.go("clients");
    expect(r.log).toEqual(["on", "money", "clients"]);
    // the first press's guard is gone: the flag is not dropped under the second
    r.tick(1);
    expect(r.j.instant()).toBe(true);
    r.j.settled();
    expect(r.log).toEqual(["on", "money", "clients", "off"]);
  });

  it("the end of an earlier change does not drop the flag of a press still waiting", () => {
    const r = rig();
    r.go("money");
    r.j.settled();
    expect(r.log).toEqual(["on"]);
    r.applied();
    expect(r.log).toEqual(["on", "money"]);
  });

  it("guard: no answer from the native side — the press is not lost, a late answer opens nothing twice", () => {
    const r = rig();
    r.go("money");
    r.tick(GUARD);
    expect(r.log).toEqual(["on", "money"]);
    r.applied();
    expect(r.log).toEqual(["on", "money"]);
    r.j.settled();
    // a late answer of the first wait is not the answer of the next one
    const q = rig();
    q.go("money");
    q.tick(GUARD);
    q.j.settled();
    q.go("module");
    q.applied();
    expect(q.log).toEqual(["on", "money", "off", "on"]);
    q.applied();
    expect(q.log).toEqual(["on", "money", "off", "on", "module"]);
  });

  it("guard: no end of the change (the same screen) — the flag does not stick", () => {
    const r = rig();
    r.go("money");
    r.applied();
    r.tick(GUARD);
    expect(r.log).toEqual(["on", "money", "off"]);
  });

  it("a navigation that throws does not leave the flag on", () => {
    const r = rig();
    r.j.jump(() => {
      throw new Error("no route");
    }, true);
    expect(() => r.applied()).toThrow("no route");
    r.tick(GUARD);
    expect(r.j.instant()).toBe(false);
  });
});
