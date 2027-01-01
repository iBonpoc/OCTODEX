/**
 * unit:actionBar — the pinned panel (DS §8.9, РС-7c1, review of #1277): the autoscroll and the visible window count the bar; the toast stands
 * above it; only screens without the tab bar pin one.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { NO_TAB_BAR } from "../src/nav/tabBarRule";
import { coveredBottomOf } from "../src/ui/requiredLogic";
import { toastBottom } from "../src/ui/footerInset";

const APP = join(__dirname, "..", "src", "app");
const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : n.endsWith(".tsx") ? [join(d, n)] : []));
const routeOf = (f: string) => relative(APP, f).replace(/\.tsx$/, "").replace(/\(.*?\)\//g, "").replace(/\/index$/, "");

describe("unit:actionBar — the bottom the page cannot reach", () => {
  it("counts the pinned bar: the held row's autoscroll and the visible window end ABOVE it", () => {
    const base = { keyboard: false, keyboardMargin: 24, navBottom: 0, fab: 0, footer: 0 };
    expect(coveredBottomOf(base)).toBe(0);
    expect(coveredBottomOf({ ...base, footer: 150 })).toBe(150);
    expect(coveredBottomOf({ ...base, navBottom: 34, fab: 60, footer: 150 })).toBe(244);
  });
  it("under the keyboard the bar is away: only the small margin", () => {
    expect(coveredBottomOf({ keyboard: true, keyboardMargin: 24, navBottom: 34, fab: 60, footer: 150 })).toBe(24);
  });
});

describe("unit:actionBar — the toast stands above the bar", () => {
  it("no bar: the usual place; a bar: above it by the gap (never lower than usual)", () => {
    expect(toastBottom(110, 0, 12)).toBe(110);
    expect(toastBottom(110, 150, 12)).toBe(162);
    expect(toastBottom(110, 40, 12)).toBe(110);
  });
});

describe("unit:actionBar — only a screen without the tab bar pins one", () => {
  it("every screen that passes `footer=` is in NO_TAB_BAR, or pins it only where its own route has no tab bar (else the bar and the tab bar would meet)", () => {
    // the client card (redesign #2348): `footer={pinBar ? bar : undefined}` with `pinBar = !showsTabBar("client/[id]")` — the bar waits for the route to lose the tab bar
    const guarded = (f: string) => readFileSync(f, "utf8").includes(`!showsTabBar("${routeOf(f)}")`);
    const bad = files(APP).filter((f) => /\bfooter=\{/.test(readFileSync(f, "utf8"))).filter((f) => !(NO_TAB_BAR as readonly string[]).includes(routeOf(f)) && !guarded(f));
    expect(bad.map((f) => routeOf(f))).toEqual([]);
    // #5571: the estimate's editor pins its own — every route that opens it is without the tab bar
    const editor = files(APP).filter((f) => /EstimateBuilder"/.test(readFileSync(f, "utf8"))).map(routeOf);
    expect(editor).toContain("estimate/new");
    expect(editor.filter((r) => !(NO_TAB_BAR as readonly string[]).includes(r))).toEqual([]);
  });
  it("the screen itself ignores a footer where the tab bar shows", () => {
    // DS §12.11: one rule for the Screen and the templates (useFooterShown) — a phone, and a route without the tab bar (or a screen that took the bar away: a module's full-screen step)
    const src = readFileSync(join(__dirname, "..", "src", "ui", "surfaces.tsx"), "utf8");
    expect(src).toMatch(/const footerShown = \(wide: boolean, routeName: string, barAway = false\) => !wide && \(barAway \|\| !showsTabBar\(routeName\)\)/);
    // DS Б14: the panel «Выбрано» alone stands from 820 too (ListScreen `selection`)
    expect(src).toMatch(/const footerOn = !!footer && \(footerShown\(wide, routeName, barAway\) \|\| \(wide && !!footerWide\)\);/);
    expect(files(join(__dirname, "..", "src")).filter((f) => /\bfooterWide=/.test(readFileSync(f, "utf8"))).map((f) => f.split("/").pop())).toEqual(["ListScreen.tsx"]);
  });
});
