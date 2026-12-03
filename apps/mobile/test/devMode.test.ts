import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canSeeShowcase } from "../src/features/showcase/access";
import { DEV_MODE_KEY, DEV_TAPS, DEV_TAP_GAP_MS, devModeAvailable, devModeDefault, NO_TAPS, parseDevMode, resolveDevMode, tapBuild, type TapCount } from "../src/features/devModeCore";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");

/** #3379 (founder 02.12.2026: «Витрина дизайн-системы. Показывать владельцам компании. Нет, не показывать, только разработчикам.») */
describe("the developer mode and the design showcase (#3379, was #1093: the director and the demo)", () => {
  it("the showcase: only the developer mode — not a role, not the demo", () => {
    expect(canSeeShowcase(true)).toBe(true);
    expect(canSeeShowcase(false)).toBe(false);
  });

  it("on by default only where a developer works: the own build, Expo Go, the PR preview site", () => {
    expect(devModeDefault({ dev: true })).toBe(true);
    expect(devModeDefault({ dev: false, executionEnvironment: "storeClient" })).toBe(true);
    expect(devModeDefault({ dev: false, flag: "1" })).toBe(true);
    // TestFlight / the App Store (a standalone build) and the main site: off
    expect(devModeDefault({ dev: false, executionEnvironment: "standalone" })).toBe(false);
    expect(devModeDefault({ dev: false, executionEnvironment: "bare" })).toBe(false);
    expect(devModeDefault({ dev: false })).toBe(false);
    expect(devModeDefault({ dev: false, flag: "0" })).toBe(false);
  });

  it("the stored value wins over the default; junk — the default", () => {
    expect(parseDevMode("true", false)).toBe(true);
    expect(parseDevMode("false", true)).toBe(false);
    expect(parseDevMode(null, true)).toBe(true);
    expect(parseDevMode(undefined, false)).toBe(false);
    expect(parseDevMode("yes", false)).toBe(false);
  });

  it("7 taps in a row switch it; the 6th does not; a pause starts the count again", () => {
    let c: TapCount = NO_TAPS;
    const fired: boolean[] = [];
    for (let i = 0; i < DEV_TAPS; i++) {
      const r = tapBuild(c, 1000 + i * 300);
      c = r.count;
      fired.push(r.fire);
    }
    expect(fired).toEqual([false, false, false, false, false, false, true]);
    expect(c).toEqual(NO_TAPS); // after the 7th the count starts again: 7 more switch it back
    // six taps, a pause, then one: no switch
    c = NO_TAPS;
    for (let i = 0; i < DEV_TAPS - 1; i++) c = tapBuild(c, i * 100).count;
    const late = tapBuild(c, 500 + DEV_TAP_GAP_MS + 1);
    expect(late.fire).toBe(false);
    expect(late.count.n).toBe(1);
  });

  it("the App Store build (EXPO_PUBLIC_APP_ENV=production): 7 taps do nothing; stored on — still off (#2546 (a), Apple 2.3.1)", () => {
    expect(devModeAvailable("production")).toBe(false);
    const avail = devModeAvailable("production");
    let c: TapCount = NO_TAPS;
    for (let i = 0; i < DEV_TAPS * 2; i++) {
      const r = tapBuild(c, 1000 + i * 100, avail);
      expect(r.fire).toBe(false);
      expect(r.count).toEqual(NO_TAPS); // no counting at all
      c = r.count;
    }
    expect(resolveDevMode(avail, "true", true)).toBe(false);
    expect(resolveDevMode(avail, null, true)).toBe(false);
    expect(canSeeShowcase(resolveDevMode(avail, "true", true))).toBe(false);
  });

  it("TestFlight / preview / own build / the sites: works as before", () => {
    for (const env of ["preview", undefined, ""]) {
      const avail = devModeAvailable(env);
      expect(avail, String(env)).toBe(true);
      let c: TapCount = NO_TAPS;
      let fired = false;
      for (let i = 0; i < DEV_TAPS; i++) {
        const r = tapBuild(c, 1000 + i * 100, avail);
        c = r.count;
        fired = r.fire;
      }
      expect(fired).toBe(true);
      expect(resolveDevMode(avail, "true", false)).toBe(true);
      expect(resolveDevMode(avail, "false", true)).toBe(false);
      expect(resolveDevMode(avail, null, true)).toBe(true);
    }
  });

  it("eas.json: only the App Store profile is `production`; the env is read in one place", () => {
    const eas = JSON.parse(read("eas.json")) as { build: Record<string, { env?: Record<string, string> }> };
    expect(eas.build.production.env?.EXPO_PUBLIC_APP_ENV).toBe("production");
    expect(eas.build.testflight.env?.EXPO_PUBLIC_APP_ENV).toBe("preview");
    expect(eas.build.preview.env?.EXPO_PUBLIC_APP_ENV).toBe("preview");
    expect(read("src", "features", "devMode.ts")).toContain("devModeAvailable(process.env.EXPO_PUBLIC_APP_ENV)");
    const settings = read("src", "app", "settings", "index.tsx");
    expect(settings).toContain("tapBuild(taps.current, Date.now(), dev.available)");
    // the build number reads as itself: no hint that tells the secret; the touch zone 44 (rule 3)
    expect(settings).not.toMatch(/devmode\.a11y|accessibilityHint=\{t\("devmode/);
    expect(settings).toMatch(/testID="about-build"[^>]*minHeight: component\.button\.hit/);
  });

  it("the routes are «Страницы нет» without the mode (not a redirect, not a crash); the Settings row asks the same function", () => {
    for (const f of ["index.tsx", "[section].tsx"]) {
      const src = read("src", "app", "settings", "design-system", f);
      expect(src, f).toMatch(/useDevMode\(\)/);
      expect(src, f).toMatch(/if \(!canSeeShowcase\(dev\.on\)\)[\s\S]{0,120}<PageNotFound/);
      expect(src, f).not.toMatch(/useStore\(\)/);
    }
    const settings = read("src", "app", "settings", "index.tsx");
    expect(settings).toContain("canSeeShowcase(dev.on)");
    // the 7 taps: on the build number in «О приложении», the toast with «Вернуть»
    expect(settings).toMatch(/testID="about-build" onPress=\{tapBuildNumber\}/);
    expect(settings).toMatch(/toast\.show\(t\(was \? "devmode\.off" : "devmode\.on"\), localUndo\(/);
  });

  it("e2e: every spec starts with the mode on (one key in run.cjs), a spec can switch it off", () => {
    const run = read("e2e", "run.cjs");
    expect(run).toContain(`localStorage.setItem("${DEV_MODE_KEY}", JSON.stringify(o.devMode))`);
    expect(run).toMatch(/devMode: true, \.\.\.\(spec\.init \|\| \{\}\)/);
  });

  it("the PR preview site is built with the mode on; the main site and the store builds are not", () => {
    expect(read("..", "..", ".github", "workflows", "preview.yml")).toMatch(/EXPO_PUBLIC_DEV_MODE: "1"/);
    for (const f of ["release.yml", "eas-hosting.yml", "eas-build.yml"]) expect(read("..", "..", ".github", "workflows", f), f).not.toContain("EXPO_PUBLIC_DEV_MODE");
    expect(read("eas.json")).not.toContain("EXPO_PUBLIC_DEV_MODE");
  });
});
