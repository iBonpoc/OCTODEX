/**
 * nativeBuild — what the app on people's phones really has inside (#5455). An update over the air brings new code to an OLD build: `runtimeVersion` is
 * the SDK's, so nothing stops it. A package with a native part added after that build closes the app the moment it is loaded (Metro reports a failed
 * module as fatal; no catch sees it). So: a package that is not in the build is never imported at the top, only by `require` in the files below, each after a check.
 * A NEW TESTFLIGHT BUILD: move the packages of LATER into IN_BUILD and put its commit here.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const APP = path.resolve(__dirname, "..");
/** the build of 25.11.2026, commit 542903e3f: `git show 542903e3f:apps/mobile/package.json` (JS-only packages too) */
const IN_BUILD = new Set([
  "expo", "expo-blur", "expo-clipboard", "expo-constants", "expo-crypto", "expo-document-picker", "expo-file-system", "expo-font", "expo-glass-effect", "expo-haptics",
  "expo-image-manipulator", "expo-image-picker", "expo-linking", "expo-localization", "expo-location", "expo-notifications", "expo-print", "expo-router",
  "expo-secure-store", "expo-sharing", "expo-splash-screen", "expo-status-bar", "expo-updates",
  "@react-native-async-storage/async-storage", "react-native", "react-native-gesture-handler", "react-native-reanimated", "react-native-safe-area-context",
  "react-native-screens", "react-native-svg", "react-native-url-polyfill", "react-native-web", "react-native-worklets",
]);
/** added later → the files that may load it, and the check that stands before it */
const LATER: Record<string, { files: string[]; check: RegExp }> = {
  "expo-web-browser": { files: ["src/cloud/socialAuth.ts", "src/features/openPage.ts"], check: /if \(!hasGoogleWindow\(\)\) throw[^\n]*\n[^\n]*require\("expo-web-browser"\)/ },
  // its own code loads without the native part (requireOptionalNativeModule) and answers «not available»: no button — no sheet
  "expo-apple-authentication": { files: ["src/app/auth/sign-in.tsx", "src/cloud/socialAuth.ts", "src/features/SocialButtons.tsx"], check: /require\("expo-apple-authentication"\)/ },
};

export const notInBuild = (deps: string[]): string[] =>
  deps.filter((d) => /^(expo($|-)|react-native($|-)|@react-native)/.test(d) && !IN_BUILD.has(d) && !LATER[d]);
/** a load of the package: an import that stays in the bundle, or a `require` (a type — `typeof import(…)` — is not) */
export const loads = (src: string, pkg: string): { top: boolean; lazy: boolean } => ({
  top: new RegExp(`^\\s*(import|export)\\s+(?!type\\b)[^;]*?["']${pkg}["']`, "m").test(src),
  lazy: new RegExp(`(?<!\\w)require\\(["']${pkg}["']\\)|(?<!typeof )\\bimport\\(["']${pkg}["']\\)`).test(src),
});

const files = (dir: string): string[] =>
  fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));

describe("nativeBuild (#5455)", () => {
  it("every native package is in the TestFlight build or named as added later", () => {
    const deps = Object.keys((JSON.parse(fs.readFileSync(path.join(APP, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies);
    expect(notInBuild(deps)).toEqual([]);
    expect(notInBuild(["expo-camera", "expo-font", "zod"])).toEqual(["expo-camera"]);
  });
  it("one added later is loaded only where it is checked first", () => {
    const bad: string[] = [];
    for (const f of files("src")) {
      const src = fs.readFileSync(path.join(APP, f), "utf8");
      for (const [pkg, rule] of Object.entries(LATER)) {
        const l = loads(src, pkg);
        if (l.top || (l.lazy && !(rule.files.includes(f) && rule.check.test(src)))) bad.push(`${f}: ${pkg}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("the guard sees a top import and a require, not a type", () => {
    expect(loads('import * as W from "expo-web-browser";', "expo-web-browser")).toEqual({ top: true, lazy: false });
    expect(loads('const W = require("expo-web-browser") as X;', "expo-web-browser").lazy).toBe(true);
    expect(loads('import type { A } from "expo-web-browser";\ntype B = typeof import("expo-web-browser");', "expo-web-browser")).toEqual({ top: false, lazy: false });
  });
});
