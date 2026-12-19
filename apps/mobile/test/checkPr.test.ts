/** #4741 мера 1: `npm run check:pr` + pre-push hook run the CI process guards before the push. */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const root = new URL("../../../", import.meta.url);
const { GUARD_TESTS, taskFromBranch, hookDecision, rule22Source, typesEnabled } = require("../../../scripts/checkPr.cjs") as {
  GUARD_TESTS: string[];
  typesEnabled: (e: Record<string, string | undefined>) => boolean;
  taskFromBranch: (b: string) => number | null;
  rule22Source: (a: { pr?: unknown; task?: number | null }) => string;
  hookDecision: (a: { branch: string; deleting?: boolean; hasModules: boolean; override?: string }) => { action: string; message: string; log?: boolean };
};
const text = (p: string) => readFileSync(new URL(p, root), "utf8");

describe("check:pr and the pre-push hook (#4741)", () => {
  it("package.json: check:pr script, and the hooks path is set on install", () => {
    const s = JSON.parse(text("package.json")).scripts;
    expect(s["check:pr"]).toBe("node scripts/checkPr.cjs");
    expect(s.prepare).toContain("core.hooksPath scripts/hooks");
  });
  it("the hook exists, is executable and calls checkPr in hook mode", () => {
    expect(existsSync(new URL("scripts/hooks/pre-push", root))).toBe(true);
    expect(statSync(new URL("scripts/hooks/pre-push", root)).mode & 0o111).not.toBe(0);
    expect(text("scripts/hooks/pre-push")).toMatch(/checkPr\.cjs" --hook/);
  });
  it("runs only for claude/* pushes; a delete is skipped", () => {
    expect(hookDecision({ branch: "main", hasModules: true }).action).toBe("skip");
    expect(hookDecision({ branch: "claude/x-1234", deleting: true, hasModules: true }).action).toBe("skip");
    expect(hookDecision({ branch: "claude/x-1234", hasModules: true }).action).toBe("run");
  });
  it("no node_modules: a clear message, the push is allowed", () => {
    const d = hookDecision({ branch: "claude/x-1234", hasModules: false });
    expect(d.action).toBe("allow");
    expect(d.message).toContain("npm install");
  });
  it("PUSH_OVERRIDE lets the push through and is logged", () => {
    const d = hookDecision({ branch: "claude/x-1234", hasModules: true, override: "CI down" });
    expect(d).toMatchObject({ action: "allow", log: true });
    expect(d.message).toContain("CI down");
  });
  it("the task comes from the end of the branch name", () => {
    expect(taskFromBranch("claude/cards-logic-4692")).toBe(4692);
    expect(taskFromBranch("claude/fix-thing")).toBeNull();
  });
  it("the same guards as CI: every source guard test exists; the runner calls numbers, scenarios, rule22", () => {
    for (const t of GUARD_TESTS) expect(existsSync(new URL(`apps/mobile/test/${t}.test.ts`, root)), t).toBe(true);
    const src = text("scripts/checkPr.cjs");
    for (const g of ["numbersGuard.cjs", "scenarioGuard.cjs", "rule22.cjs"]) expect(src).toContain(g);
  });
  it("a branch without a PR and without a task number is a warning, never a blocked push", () => {
    expect(rule22Source({ pr: undefined, task: taskFromBranch("claude/fix-thing") })).toBe("none");
    expect(rule22Source({ pr: undefined, task: 4741 })).toBe("task");
    expect(rule22Source({ pr: {}, task: null })).toBe("pr");
    const src = text("scripts/checkPr.cjs");
    expect(src).toMatch(/=== "none"\) return console\.log\(/); // returns without failures.push
  });
  it("gh is called as `env -u GH_TOKEN gh api` first (cloud chats), plain gh as a fallback", () => {
    const src = text("scripts/checkPr.cjs");
    expect(src).toContain('"env", ["-u", "GH_TOKEN", "gh", "api"');
    expect(src).toContain('ghRun("gh", ["api", p])');
  });
  it("check:pr runs the type check too (vitest does not check types — #4769, 19.12); CHECK_PR_TYPES=0 skips it", () => {
    expect(typesEnabled({})).toBe(true);
    expect(typesEnabled({ CHECK_PR_TYPES: "1" })).toBe(true);
    expect(typesEnabled({ CHECK_PR_TYPES: "0" })).toBe(false);
    const src = text("scripts/checkPr.cjs");
    expect(src).toContain('step("types (tsc, ~40 s; CHECK_PR_TYPES=0 skips)", "npm", ["run", "typecheck"])');
  });
  it("the header of checks.yml no longer says a PR builds the bundle (#4779)", () => {
    const y = text(".github/workflows/checks.yml");
    expect(y).toContain("the bundle only with the label «натив»");
    expect(y).toContain("a plain PR does not build it");
    expect(y).not.toContain("the usual run with e2e and the bundle");
  });
});
