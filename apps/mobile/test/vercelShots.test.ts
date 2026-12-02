/**
 * #3257: Vercel built every branch from apps/mobile/vercel.json, and the founder got «Preview deployment failed» mails for the
 * branches of snapshots (shots/<N>, claude/…-shots — PNG only). Such branches are not built: `git.deploymentEnabled` (minimatch:
 * `*` does not cross «/», so a prefixed …-shots needs `**\/*-shots`) and, if a pattern ever misses, `ignoreCommand` (exit 0 = skip).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cfg = JSON.parse(readFileSync(join(__dirname, "..", "vercel.json"), "utf8")) as {
  git?: { deploymentEnabled?: Record<string, boolean> };
  ignoreCommand?: string;
  buildCommand?: string;
};
/** exit code of the ignoreCommand for a branch: 0 — Vercel skips the build, 1 — it builds */
const ignore = (branch: string) => {
  try {
    execFileSync("sh", ["-c", cfg.ignoreCommand ?? "exit 1"], { env: { ...process.env, VERCEL_GIT_COMMIT_REF: branch }, stdio: "ignore" });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? -1;
  }
};

describe("Vercel does not build the branches of snapshots (#3257)", () => {
  it("deploymentEnabled turns off shots/**, *-shots and **/*-shots", () => {
    expect(cfg.git?.deploymentEnabled).toEqual({ "shots/**": false, "*-shots": false, "**/*-shots": false });
  });
  it.each(["shots/1354", "shots/3228", "claude/client-card-shots", "screens9/2129-docs-shots", "e5-shots"])("%s: no build", (b) => {
    expect(ignore(b)).toBe(0);
  });
  it.each(["claude/fix-x", "main", "checks/vercel-shots-3257", "shotsx/1", "claude/shots-list"])("%s: builds as before", (b) => {
    expect(ignore(b)).toBe(1);
  });
  it("the app build itself is unchanged", () => {
    expect(cfg.buildCommand).toBe("npx expo export --platform web");
  });
});
