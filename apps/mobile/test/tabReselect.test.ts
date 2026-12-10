/**
 * DS §7.3 (З35): the lit tab pressed again — from a card back to the tab's root, on the root the page goes to its top
 * (UITabBarController). The rule is pure (nav/tabReselect.ts); the TabBar and Screen are wired to it (source checks below).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emitTabReselect, onTabReselect, reselectAction } from "../src/nav/tabReselect";

const base = { pressed: "clients", current: "clients", path: "/clients", params: {}, href: "/clients" };

describe("reselectAction (DS §7.3, З35)", () => {
  it("the lit tab on its root → to the top", () => {
    expect(reselectAction(base)).toBe("top");
  });
  it("another tab → the usual way", () => {
    expect(reselectAction({ ...base, pressed: "leads" })).toBe("go");
  });
  it("a card opened from the tab → back to the root first, no scroll", () => {
    expect(reselectAction({ ...base, path: "/client/c1" })).toBe("go");
  });
  it("«Деньги» (/invoice lies above the tabs in the stack) on its root → top", () => {
    expect(reselectAction({ ...base, pressed: "finance", current: "finance", path: "/invoice", href: "/invoice" })).toBe("top");
  });
  it("the tab's address has a query: the root chip → top, another chip → go (brings the root chip back)", () => {
    const leads = { ...base, pressed: "leads", current: "leads", path: "/leads", href: "/leads?tab=leads" };
    expect(reselectAction({ ...leads, params: { tab: "leads" } })).toBe("top");
    expect(reselectAction({ ...leads, params: { tab: "clients" } })).toBe("go");
  });
  it("a deeper address under the tab → go", () => {
    expect(reselectAction({ ...base, path: "/clients/archive" })).toBe("go");
  });
});

describe("onTabReselect / emitTabReselect", () => {
  it("only the last focused screen answers; after unsubscribe — the one before", () => {
    const hits: string[] = [];
    const offA = onTabReselect(() => hits.push("a"));
    const offB = onTabReselect(() => hits.push("b"));
    expect(emitTabReselect()).toBe(true);
    offB();
    emitTabReselect();
    offA();
    expect(emitTabReselect()).toBe(false);
    expect(hits).toEqual(["b", "a"]);
  });
});

describe("wiring", () => {
  const bar = readFileSync(join(__dirname, "../src/nav/TabBar.tsx"), "utf8");
  const screen = readFileSync(join(__dirname, "../src/ui/surfaces.tsx"), "utf8");
  it("TabBar: the lit tab pressed again asks reselectAction, «top» emits", () => {
    expect(bar).toMatch(/reselectAction\(/);
    expect(bar).toMatch(/emitTabReselect\(\)/);
  });
  it("Screen: listens while focused and goes to its top, at once under reduced motion", () => {
    expect(screen).toMatch(/useFocusEffect\(\s*useCallback\(\(\) => onTabReselect\(\(\) => screenScroll\.toTop\?\.\(!reduce\)\)/);
  });
});
