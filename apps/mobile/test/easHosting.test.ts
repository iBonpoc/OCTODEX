/**
 * Old site addresses (word of the founder 02.12.2026): eas-hosting.yml lists the Expo Hosting aliases and deletes only the
 * named ones. The production site gorix.expo.app is never deleted; a typo deletes nothing.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseTargets, refuseReason, parseDeployment, parseFind, entryOf, refuseDeployment } = require("../../../scripts/easHosting.cjs");

const wf = readFileSync(join(__dirname, "..", "..", "..", ".github", "workflows", "eas-hosting.yml"), "utf8");

describe("EAS hosting: which aliases may go", () => {
  it("reads «@owner/slug:alias» items, several at once", () => {
    expect(parseTargets("@octodex-team/octodex:pr-1, @octodex-team/octodex:stand")).toEqual([
      { app: "@octodex-team/octodex", alias: "pr-1" },
      { app: "@octodex-team/octodex", alias: "stand" },
    ]);
  });
  it("a bad item stops everything (nothing is deleted on a typo)", () => {
    expect(() => parseTargets("")).toThrow();
    expect(() => parseTargets("pr-1")).toThrow();
    expect(() => parseTargets("@octodex-team/octodex:")).toThrow();
    expect(() => parseTargets("@octodex-team/octodex:PR 1")).toThrow();
    expect(() => parseTargets("@octodex-team/octodex:pr-1, oops")).toThrow();
  });
  it("production gorix.expo.app and an alias without a name are refused", () => {
    expect(refuseReason({ aliasName: "prod", url: "https://gorix.expo.app" })).toMatch(/production/);
    expect(refuseReason({ aliasName: "", url: "https://octodex.expo.app" })).toMatch(/production/);
    expect(refuseReason({ aliasName: null, url: "https://x.expo.app" })).toMatch(/production/);
    expect(refuseReason({ aliasName: "pr-1", url: "https://octodex--pr-1.expo.app" })).toBeNull();
  });
});

describe("EAS hosting: which deployment may go (#3377)", () => {
  const live = "_expo/static/js/web/entry-fdf3.js";
  const old = { deploymentIdentifier: "abc123", aliases: [] };
  it("reads «@owner/slug:id»; anything else stops", () => {
    expect(parseDeployment("@octodex-team/octodex:abc123")).toEqual({ app: "@octodex-team/octodex", id: "abc123" });
    expect(() => parseDeployment("abc123")).toThrow();
    expect(() => parseDeployment("@octodex-team/octodex:")).toThrow();
    expect(() => parseDeployment("@octodex-team/octodex:a,b")).toThrow();
  });
  it("finds the app bundle in a page", () => {
    expect(entryOf('<script src="/_expo/static/js/web/entry-20dfb534.js">')).toBe("_expo/static/js/web/entry-20dfb534.js");
    expect(entryOf("<html></html>")).toBeNull();
  });
  it("an old copy with another bundle may go", () => {
    expect(refuseDeployment(old, { newest: false, liveEntry: live, depEntry: "_expo/static/js/web/entry-20df.js" })).toBeNull();
  });
  it("never the live site: its alias, the newest deployment, the same bundle, or an unknown live bundle", () => {
    expect(refuseDeployment({ ...old, aliases: [{ aliasName: null, url: "https://gorix.expo.app" }] }, { newest: false, liveEntry: live, depEntry: null })).toMatch(/production/);
    expect(refuseDeployment(old, { newest: true, liveEntry: live, depEntry: "x" })).toMatch(/newest/);
    expect(refuseDeployment(old, { newest: false, liveEntry: live, depEntry: live })).toMatch(/live site/);
    expect(refuseDeployment(old, { newest: false, liveEntry: null, depEntry: "x" })).toMatch(/unknown/);
  });
});

describe("EAS hosting: finding an old deployment (#3377)", () => {
  it("reads «YYYY-MM-DD https://<name>.expo.app»; anything else stops", () => {
    expect(parseFind("2026-11-14 https://octodex.expo.app")).toEqual({ day: "2026-11-14", url: "https://octodex.expo.app" });
    expect(() => parseFind("")).toThrow();
    expect(() => parseFind("14.11 https://octodex.expo.app")).toThrow();
    expect(() => parseFind("2026-11-14 http://octodex.expo.app")).toThrow();
    expect(() => parseFind("2026-11-14 https://evil.example.com")).toThrow();
    expect(() => parseFind("2026-11-14 https://octodex.expo.app; rm -rf")).toThrow();
  });
});

describe("eas-hosting.yml", () => {
  it("runs only by hand from main, with the release environment's key", () => {
    expect(wf).toMatch(/on:\s*\n\s*workflow_dispatch:/);
    expect(wf).not.toMatch(/\n\s*(push|pull_request|schedule):/);
    expect(wf).toMatch(/if: github\.ref == 'refs\/heads\/main'/);
    expect(wf).toMatch(/environment: release/);
  });
  it("always lists first; deletes only in the delete modes, then lists again and checks the live site", () => {
    const list = wf.indexOf("scripts/easHosting.cjs list");
    const del = wf.indexOf('scripts/easHosting.cjs "$MODE"');
    expect(list).toBeGreaterThan(0);
    expect(del).toBeGreaterThan(list);
    expect(wf.slice(list, del)).toMatch(/if: inputs\.mode == 'delete' \|\| inputs\.mode == 'delete-deployment'/);
    expect(wf.lastIndexOf("scripts/easHosting.cjs list")).toBeGreaterThan(del);
    expect(wf).toMatch(/options: \[list, delete, delete-deployment, find-deployment\]/);
    // find-deployment only reads: the delete step never runs for it
    expect(wf).toMatch(/if: inputs\.mode == 'find-deployment'\n.*\n.*\n.*run: node scripts\/easHosting\.cjs find-deployment "\$TARGET"/);
    expect(wf).toMatch(/gorix\.expo\.app → \$code/);
  });
  it("the inputs reach the script through env, never pasted into the shell", () => {
    expect(wf).toMatch(/TARGET: \$\{\{ inputs\.target \}\}/);
    expect(wf).toMatch(/MODE: \$\{\{ inputs\.mode \}\}/);
    expect(wf).not.toMatch(/run:.*\$\{\{ inputs\./);
  });
});
