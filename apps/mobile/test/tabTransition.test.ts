/** Founder's decision #3215, #3383 (DS §14.1; #5132): the bottom tabs change at once — no fade, no slide. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tabTransition } from "../src/nav/tabTransition";

const src = (f: string) => readFileSync(join(__dirname, "../src", f), "utf8");

describe("tab change", () => {
  it("has no animation", () => {
    expect(tabTransition).toEqual({ animation: "none" });
  });
  it("the tabs navigator uses it", () => {
    expect(src("app/(tabs)/_layout.tsx")).toMatch(/\.\.\.tabTransition \}/);
  });
  it("the bottom bar and the side menu go through the instant jump, never the router itself", () => {
    expect(src("nav/TabBar.tsx")).toMatch(/else jumpToTab\(href\)/);
    expect(src("nav/TabBar.tsx")).not.toMatch(/router\.(navigate|dismissTo|push|replace)\(/);
    expect(src("nav/SideNav.tsx")).toMatch(/jumpToSection\(sectionHref\(id, role\)\)/);
    expect(src("nav/SideNav.tsx")).not.toMatch(/openSection\(/);
    // the menu opened over the screen: the side menu from 820, the slide on a phone
    expect(src("nav/NavMenu.tsx")).toMatch(/const openFromMenu = wide \? jumpToSection : openSection;/);
    expect(src("nav/NavMenu.tsx")).not.toMatch(/openSection\(/);
  });
  it("the lit tab pressed while another one is opening goes back, not «to the top»", () => {
    expect(src("nav/TabBar.tsx")).toMatch(/how !== "top" \|\| tabJump\.busy\(\) \|\| !emitTabReselect\(\)\) goHref\(href\)/);
  });
  it("the root stack drops its slide only by the jump's flag; a tile of «Ещё» keeps it", () => {
    expect(src("nav/RootStack.tsx")).toMatch(/instant \? \{ animation: "none" as const \} : null/);
    expect(src("nav/RootStack.tsx")).toMatch(/const top = appearedTop\(e, route\.key, navigation\.getState\(\)\);\s+if \(top\) tabJump\.settled\(top\);/);
    expect(src("app/_layout.tsx")).toMatch(/<RootStack \/>/);
    expect(src("app/(tabs)/more.tsx")).toMatch(/openSection\(moreHref/);
    expect(src("nav/go.ts")).not.toMatch(/from "\.\/(sectionJump|tabJump)"/);
  });
});
