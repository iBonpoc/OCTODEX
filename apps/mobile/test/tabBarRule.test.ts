/**
 * The phone's bottom bar (docs/specs/28): every screen of src/app is put in «with the bar» or «without» — a new screen
 * that is in neither fails here, so nobody forgets it (the founder's complaint 07.11: Jobs, Tasks, Invoices… had none).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NO_TAB_BAR, NOT_A_FORM, WITH_TAB_BAR, appStackRoutes, litSection, tabUnder, formsAbove, goAction, tabLeave, tabRouteKey, showsTabBar } from "../src/nav/tabBarRule";

const APP = path.resolve(__dirname, "../src/app");
function routes(dir = APP, base = ""): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return routes(path.join(dir, e.name), e.name.startsWith("(") ? base : `${base}${e.name}/`);
    if (!e.name.endsWith(".tsx") || e.name.startsWith("_")) return [];
    return [tabRouteKey(`${base}${e.name.replace(/\.tsx$/, "")}`)];
  });
}

describe("unit:tabBarRule — the bottom bar on the phone", () => {
  const all = routes();
  for (const r of all) {
    it(r, () => {
      const inNo = (NO_TAB_BAR as readonly string[]).includes(r);
      const inWith = (WITH_TAB_BAR as readonly string[]).includes(r);
      expect(inNo !== inWith, `put "${r}" in exactly one list of src/nav/tabBarRule.ts`).toBe(true);
    });
  }
  it("the lists name only real screens", () => {
    for (const r of [...NO_TAB_BAR, ...WITH_TAB_BAR]) expect(all, `no screen "${r}"`).toContain(r);
  });
  it("the founder's screens (07.11) have it; forms and the signature do not", () => {
    for (const r of ["jobs", "tasks", "invoice", "catalog", "team", "company", "settings", "calls", "leads", "plan", "clients"])
      expect(showsTabBar(r), r).toBe(true);
    for (const r of ["lead/new", "estimate/signature", "client/edit", "p/[token]", "auth/sign-in", "catalog/[id]"]) expect(showsTabBar(r), r).toBe(false);
    // founder 21.11 (#2350): an object's card keeps the tab bar — no pinned slab; its next step sits in the «Сейчас» card
    for (const r of ["property/[id]"]) expect(showsTabBar(r), r).toBe(true);
    // #4692 (SPEC 18.12): the lead's, the client's and the job's cards have their own bottom bar (CardBar) — no tab bar, and not a form (nothing typed to lose)
    for (const r of ["lead/[id]", "client/[id]", "job/[id]", "visit/[id]"]) expect(showsTabBar(r), r).toBe(false);
    expect(formsAbove(["(tabs)", "lead/[id]"])).toEqual([]);
  });
  it("route names and segments are read the same", () => {
    expect(tabRouteKey("(tabs)/clients")).toBe("clients");
    expect(tabRouteKey("company/index")).toBe("company");
    expect(tabRouteKey("")).toBe("index");
    expect(tabRouteKey("(tabs)")).toBe("index");
    expect(showsTabBar("(tabs)/plan")).toBe(true);
  });
  it("a tab asks first when a form lies under the card (review #274: a new lead → its client → «Главная»)", () => {
    expect(formsAbove(["(tabs)", "lead/new", "client/[id]"])).toEqual(["lead/new"]);
    expect(formsAbove(["(tabs)", "client/[id]", "job/[id]"])).toEqual([]);
    // a deep link with no tabs under it: every form counts
    expect(formsAbove(["estimate/new", "client/[id]"])).toEqual(["estimate/new"]);
    // only above the last copy of the tabs
    expect(formsAbove(["lead/new", "(tabs)", "client/[id]"])).toEqual([]);
    // a module's screen keeps the bar (#1426: its lists and cards; the canvas hides it itself) — so it is never «a form above»
    expect(showsTabBar("module/[key]/[screen]")).toBe(true);
    expect(formsAbove(["(tabs)", "company/modules", "module/[key]/[screen]", "company/modules"])).toEqual([]);
    expect(formsAbove(["(tabs)", "module/[key]/[screen]", "estimate/new", "client/[id]"])).toEqual(["estimate/new"]);
    // still without the bar: «not a form» never brings it back
    for (const r of NOT_A_FORM) expect(showsTabBar(r)).toBe(false);
  });
  it("a tab on the tabs switches the tab, over a card closes it (e2e 134: role change from settings, TestFlight 288)", () => {
    expect(tabLeave(["(tabs)"])).toBe("navigate");
    expect(tabLeave(["(tabs)", "client/[id]"])).toBe("dismissTo");
    // navigate from /settings pushed a second copy of the tabs: on top already — dismissTo was a no-op, the tab did nothing
    expect(tabLeave(["(tabs)", "settings/index", "(tabs)"])).toBe("navigate");
    // a deep link to /settings, then its role change: [settings, (tabs)]
    expect(tabLeave(["settings/index", "(tabs)"])).toBe("navigate");
    // a card opened by a link (a push), then a tab: [card, (tabs)] — the next tab was a no-op too (e2e 134)
    expect(tabLeave(["client/[id]", "(tabs)"])).toBe("navigate");
    // no tabs in the stack (a deep link to a card) or no state yet
    expect(tabLeave(["client/[id]", "job/[id]"])).toBe("navigate");
    expect(tabLeave([])).toBe("navigate");
  });
  it("goTo (the screen's «‹ up», the role change): navigate when the tabs are on top over a card (e2e 134)", () => {
    // a card opened by a link → «Ещё» → «Лиды» → «‹ Ещё»: dismissTo did nothing, the button was dead
    expect(goAction(["client/[id]", "(tabs)"], true)).toBe("navigate");
    // as before: a card over the tabs → down to them; alone → replace
    expect(goAction(["(tabs)", "settings/profile"], true)).toBe("dismissTo");
    expect(goAction(["(tabs)", "client/[id]", "job/[id]"], true)).toBe("dismissTo");
    expect(goAction(["client/[id]"], false)).toBe("replace");
    expect(goAction(["(tabs)"], false)).toBe("replace");
    expect(goAction([], false)).toBe("replace");
    expect(goAction(["settings/index", "client/[id]"], true)).toBe("dismissTo");
  });
  it("the app's stack is found under expo-router's «__root»", () => {
    const st = { routeNames: ["__root"], index: 0, routes: [{ name: "__root", state: { routeNames: ["(tabs)", "client/[id]"], index: 1, routes: [{ name: "client/[id]" }, { name: "(tabs)" }] } }] };
    expect(appStackRoutes(st)).toEqual(["client/[id]", "(tabs)"]);
    expect(appStackRoutes(undefined)).toEqual([]);
  });
});

/**
 * Prototype audit 12 §1 «Подсветка вкладки»: a Job, a Visit, an Estimate opened from the Plan or «Главная» lit «Клиенты» (their place
 * in the hierarchy), «Поиск» lit «Главная». Now a card lights the tab it was opened from (the tab under the cards); a search lights none;
 * a deep link with no tabs under it keeps the hierarchy's section.
 */
describe("unit:tabBarRule — which tab is lit (by the source)", () => {
  const stack = (tab: string, ...cards: string[]) => ({
    routeNames: ["__root"],
    index: 0,
    routes: [{ name: "__root", state: { routeNames: ["(tabs)", ...cards], index: cards.length, routes: [{ name: "(tabs)", state: { index: 1, routes: [{ name: "today" }, { name: tab }] } }, ...cards.map((name) => ({ name }))] } }],
  });
  it("the tab under the cards", () => {
    expect(tabUnder(stack("plan", "visit/[id]"))).toBe("plan");
    expect(tabUnder(stack("today", "job/[id]", "visit/[id]"))).toBe("today");
    // the tabs on top: nothing lies over them
    expect(tabUnder(stack("plan"))).toBeUndefined();
    expect(tabUnder(undefined)).toBeUndefined();
  });
  it("a visit or a job from the Plan lights «План», from «Главная» — «Главная» (was: «Клиенты»)", () => {
    expect(litSection("visit/[id]", "clients", "plan")).toBe("plan");
    expect(litSection("job/[id]", "clients", "today")).toBe("home");
    expect(litSection("job/[id]", "clients", "index")).toBe("home");
    expect(litSection("estimate/[id]", "estimates", "leads")).toBe("leads");
  });
  it("«Деньги» is a card over the tabs, not a tab: it and its lists light «Деньги», not the tab it was pressed from (was: «Клиенты»)", () => {
    expect(litSection("finance", "finance", "clients")).toBe("finance");
    expect(litSection("estimates", "estimates", "clients")).toBe("estimates");
    // #3197 (founder 29.11: «нажимаю на „Деньги“, то она не желтеет»): since #3025 the tab opens /invoice, and its segment switches
    // «Сметы · Счета · Оплаты» — each of the three lists lights «Деньги» (its own section), not the tab it was pressed from
    expect(litSection("invoice", "invoices", "clients")).toBe("invoices");
    expect(litSection("payments", "payments", "plan")).toBe("payments");
    expect(litSection("invoice", "invoices", "index")).toBe("invoices");
    // the card of one estimate still lights the tab it was opened from (above)
    expect(litSection("estimate/[id]", "estimates", "clients")).toBe("clients");
  });
  it("a search lights no tab (was: «Главная»)", () => {
    expect(litSection("search", "home", "today")).toBeUndefined();
    expect(litSection("search", "home", undefined)).toBeUndefined();
  });
  it("a tab screen lights itself; a card opened by a link (no tabs under it) — its own section", () => {
    expect(litSection("plan", "plan", undefined)).toBe("plan");
    expect(litSection("visit/[id]", "clients", undefined)).toBe("clients");
  });
});

/** #4679: a card opened from a module's own tab (a stack screen, not in «(tabs)») lights that tab, not the tab under it. */
describe("a module's tab lights the cards opened from it", () => {
  const tabs = [{ tabId: "module-m-list", href: "/module/m/list" }];
  const stack = (...cards: { name: string; params?: object }[]) => ({
    routeNames: ["__root"],
    index: 0,
    routes: [{ name: "__root", state: { routeNames: ["(tabs)"], index: cards.length, routes: [{ name: "(tabs)", state: { index: 0, routes: [{ name: "index" }] } }, ...cards] } }],
  });
  const list = { name: "module/[key]/[screen]", params: { key: "m", screen: "list" } };
  it("the module's list first over the tabs: its tab, for the card on it and the cards after", async () => {
    const { moduleTabUnder } = await import("../src/nav/tabBarRule");
    expect(moduleTabUnder(stack(list, { name: "module/[key]/[screen]", params: { key: "m", screen: "view" } }), tabs)).toBe("module-m-list");
    expect(moduleTabUnder(stack(list, { name: "module/[key]/[screen]", params: { key: "m", screen: "view" } }, { name: "client/[id]" }), tabs)).toBe("module-m-list");
  });
  it("opened from a core tab (no module list first): none — the core rule lights its tab", async () => {
    const { moduleTabUnder } = await import("../src/nav/tabBarRule");
    expect(moduleTabUnder(stack({ name: "client/[id]" }, { name: "module/[key]/[screen]", params: { key: "m", screen: "view" } }), tabs)).toBeUndefined();
    expect(moduleTabUnder(stack(list), tabs)).toBeUndefined(); // the list itself is on top: its own path lights it
    expect(moduleTabUnder(stack({ name: "module/[key]/[screen]", params: { key: "m", screen: "draw" } }, { name: "x" }), tabs)).toBeUndefined();
    expect(moduleTabUnder(undefined, tabs)).toBeUndefined();
  });
});
